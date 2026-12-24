/**
 * Real-time procedural Web Audio API engine for SzumLab.
 * Zero external audio assets: synthesizes 8 ambient layers and a Tibetan singing bowl chime.
 */

import { CHANNEL_IDS, clamp } from '../data/channels.js';

/**
 * Generates a seamlessly loopable noise buffer (crossfades end into start).
 * @param {AudioContext} ctx
 * @param {'white' | 'pink' | 'brown'} type
 * @param {number} seconds
 */
function createNoiseBuffer(ctx, type, seconds = 4) {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * seconds);
  const fadeSamples = Math.floor(sampleRate * 0.16);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    const raw = new Float32Array(length + fadeSamples);

    if (type === 'white') {
      for (let i = 0; i < raw.length; i += 1) {
        raw[i] = Math.random() * 2 - 1;
      }
    } else if (type === 'pink') {
      // Paul Kellet's refined pink noise filter
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < raw.length; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
    } else {
      // Brown noise (warm low-end rumble)
      let lastOut = 0;
      for (let i = 0; i < raw.length; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        raw[i] = lastOut * 3.1;
      }
    }

    for (let i = 0; i < length; i += 1) {
      if (i < fadeSamples) {
        const t = i / fadeSamples;
        const fadeIn = Math.sin(t * Math.PI * 0.5);
        const fadeOut = Math.cos(t * Math.PI * 0.5);
        data[i] = raw[i] * fadeIn + raw[length + i] * fadeOut;
      } else {
        data[i] = raw[i];
      }
    }
  }

  return buffer;
}

/**
 * Generates a periodic rhythmic rail-track envelope buffer (`ta-dum ... ta-dum`).
 * @param {AudioContext} ctx
 */
function createTrainEnvelopeBuffer(ctx) {
  const sampleRate = ctx.sampleRate;
  const periodSec = 1.65;
  const length = Math.floor(sampleRate * periodSec);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  const pulseCenters = [0.12, 0.28, 0.94, 1.10];
  for (let i = 0; i < length; i += 1) {
    const time = i / sampleRate;
    let env = 0.28; // warm continuous carriage bed
    for (const center of pulseCenters) {
      const dist = time - center;
      const sigma = dist < 0 ? 0.02 : 0.065;
      env += 0.52 * Math.exp(-(dist * dist) / (2 * sigma * sigma));
    }
    data[i] = Math.min(1, env);
  }
  return buffer;
}

function createLoopingNoise(ctx, buffer, target) {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.connect(target);
  src.start();
  return src;
}

function createLfo(ctx, frequency, depth, param) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = frequency;
  gain.gain.value = depth;
  osc.connect(gain);
  gain.connect(param);
  osc.start();
  return { osc, gain };
}

export class SzumEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.analyser = null;
    this.compressor = null;
    this.channels = new Map();
    this.timers = [];
    this.noiseBuffers = null;

    this.isPlaying = false;
    this.isMuted = false;
    this.masterVolume = 0.72;
    this.channelLevels = {};
    this.soloId = null;

    for (const id of CHANNEL_IDS) {
      this.channelLevels[id] = { volume: 0, pan: 0 };
    }
  }

  /**
   * Lazily initializes the AudioContext and all 8 procedural synthesis graphs.
   */
  _ensureContext() {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio API is unavailable in this browser.');
    }

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master dynamics protection so layering all 8 channels never clips.
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.03;
    compressor.release.value = 0.25;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.86;

    compressor.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.compressor = compressor;
    this.masterGain = masterGain;
    this.analyser = analyser;

    this.noiseBuffers = {
      white: createNoiseBuffer(ctx, 'white', 4),
      pink: createNoiseBuffer(ctx, 'pink', 5),
      brown: createNoiseBuffer(ctx, 'brown', 6),
    };

    for (const id of CHANNEL_IDS) {
      this._buildChannel(id);
    }

    this._startStochasticSchedulers();
    this._syncAllChannels();
    return ctx;
  }

  _buildChannel(id) {
    const ctx = this.ctx;
    const gainNode = ctx.createGain();
    gainNode.gain.value = 0.0001;

    const panner = ctx.createStereoPanner
      ? ctx.createStereoPanner()
      : null;

    if (panner) {
      panner.pan.value = 0;
      gainNode.connect(panner);
      panner.connect(this.compressor);
    } else {
      gainNode.connect(this.compressor);
    }

    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(gainNode);

    if (id === 'rain') {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 240;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3900;
      lp.Q.value = 0.5;

      const tilt = ctx.createBiquadFilter();
      tilt.type = 'highshelf';
      tilt.frequency.value = 2600;
      tilt.gain.value = -4.5;

      hp.connect(lp);
      lp.connect(tilt);
      tilt.connect(bus);

      createLoopingNoise(ctx, this.noiseBuffers.pink, hp);
      // Soft mid-band body simulating steady rain on window/roof
      const bodyFilter = ctx.createBiquadFilter();
      bodyFilter.type = 'bandpass';
      bodyFilter.frequency.value = 950;
      bodyFilter.Q.value = 0.45;
      const bodyGain = ctx.createGain();
      bodyGain.gain.value = 0.35;
      bodyFilter.connect(bodyGain);
      bodyGain.connect(bus);
      createLoopingNoise(ctx, this.noiseBuffers.brown, bodyFilter);
    } else if (id === 'ocean') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;
      lp.Q.value = 0.6;

      const swellGain = ctx.createGain();
      swellGain.gain.value = 0.62;

      lp.connect(swellGain);
      swellGain.connect(bus);

      createLoopingNoise(ctx, this.noiseBuffers.pink, lp);
      const deepGain = ctx.createGain();
      deepGain.gain.value = 0.55;
      deepGain.connect(lp);
      createLoopingNoise(ctx, this.noiseBuffers.brown, deepGain);

      // Slow dual LFOs for organic non-repeating surf rhythm
      createLfo(ctx, 0.085, 340, lp.frequency);
      createLfo(ctx, 0.085, 0.36, swellGain.gain);
      createLfo(ctx, 0.032, 0.14, swellGain.gain);
    } else if (id === 'fireplace') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 185;
      const rumbleGain = ctx.createGain();
      rumbleGain.gain.value = 0.72;
      lp.connect(rumbleGain);
      rumbleGain.connect(bus);
      createLoopingNoise(ctx, this.noiseBuffers.brown, lp);

      // Gentle flickering warmth
      createLfo(ctx, 0.27, 45, lp.frequency);
      createLfo(ctx, 1.35, 0.12, rumbleGain.gain);
    } else if (id === 'wind') {
      const bp1 = ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.frequency.value = 420;
      bp1.Q.value = 3.1;

      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.value = 720;
      bp2.Q.value = 2.6;

      const g1 = ctx.createGain();
      g1.gain.value = 0.58;
      const g2 = ctx.createGain();
      g2.gain.value = 0.34;

      bp1.connect(g1);
      g1.connect(bus);
      bp2.connect(g2);
      g2.connect(bus);

      createLoopingNoise(ctx, this.noiseBuffers.pink, bp1);
      createLoopingNoise(ctx, this.noiseBuffers.pink, bp2);

      createLfo(ctx, 0.06, 175, bp1.frequency);
      createLfo(ctx, 0.095, 220, bp2.frequency);
      createLfo(ctx, 0.045, 0.22, g1.gain);
      createLfo(ctx, 0.072, 0.16, g2.gain);
    } else if (id === 'brown') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 350;
      lp.Q.value = 0.4;

      const warmth = ctx.createBiquadFilter();
      warmth.type = 'lowshelf';
      warmth.frequency.value = 115;
      warmth.gain.value = 3.5;

      const level = ctx.createGain();
      level.gain.value = 0.92;

      lp.connect(warmth);
      warmth.connect(level);
      level.connect(bus);

      createLoopingNoise(ctx, this.noiseBuffers.brown, lp);
    } else if (id === 'train') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;
      lp.Q.value = 0.7;

      const rhythmGain = ctx.createGain();
      rhythmGain.gain.value = 0.0;

      const envSrc = ctx.createBufferSource();
      envSrc.buffer = createTrainEnvelopeBuffer(ctx);
      envSrc.loop = true;

      const envScale = ctx.createGain();
      envScale.gain.value = 1.0;

      envSrc.connect(envScale);
      envScale.connect(rhythmGain.gain);
      envSrc.start();

      lp.connect(rhythmGain);
      rhythmGain.connect(bus);

      createLoopingNoise(ctx, this.noiseBuffers.brown, lp);

      // Faint airy window hush inside the carriage
      const air = ctx.createBiquadFilter();
      air.type = 'bandpass';
      air.frequency.value = 520;
      air.Q.value = 0.9;
      const airGain = ctx.createGain();
      airGain.gain.value = 0.16;
      air.connect(airGain);
      airGain.connect(bus);
      createLoopingNoise(ctx, this.noiseBuffers.pink, air);
    } else if (id === 'pad') {
      const padLp = ctx.createBiquadFilter();
      padLp.type = 'lowpass';
      padLp.frequency.value = 430;
      padLp.Q.value = 0.8;

      const padSum = ctx.createGain();
      padSum.gain.value = 0.13;

      padLp.connect(padSum);
      padSum.connect(bus);

      // Warm Fmaj9 chord frequencies with subtle organic detuning
      const freqs = [87.31, 130.81, 164.81, 196.00, 220.00];
      freqs.forEach((freq, idx) => {
        const oscA = ctx.createOscillator();
        oscA.type = idx === 0 ? 'sine' : 'triangle';
        oscA.frequency.value = freq;
        oscA.detune.value = (idx % 2 === 0 ? -1 : 1) * (3 + idx);

        const oscB = ctx.createOscillator();
        oscB.type = 'sine';
        oscB.frequency.value = freq * (idx === 0 ? 1 : 2);
        oscB.detune.value = (idx % 2 === 0 ? 1 : -1) * 4;

        const voiceGain = ctx.createGain();
        voiceGain.gain.value = idx === 0 ? 0.52 : 0.24;
        const shimmerGain = ctx.createGain();
        shimmerGain.gain.value = idx === 0 ? 0.24 : 0.08;

        oscA.connect(voiceGain);
        voiceGain.connect(padLp);
        oscB.connect(shimmerGain);
        shimmerGain.connect(padLp);

        oscA.start();
        oscB.start();
      });

      createLfo(ctx, 0.042, 160, padLp.frequency);
      createLfo(ctx, 0.068, 0.035, padSum.gain);
    } else if (id === 'thunder') {
      // Event-driven distant thunder swells attach to `bus` from the scheduler.
      const ambience = ctx.createBiquadFilter();
      ambience.type = 'lowpass';
      ambience.frequency.value = 110;
      const ambGain = ctx.createGain();
      ambGain.gain.value = 0.14;
      ambience.connect(ambGain);
      ambGain.connect(bus);
      createLoopingNoise(ctx, this.noiseBuffers.brown, ambience);
    }

    this.channels.set(id, { gainNode, panner, bus });
  }

  _startStochasticSchedulers() {
    // 1. Rain droplet plinks
    const scheduleDrop = () => {
      const delay = 180 + Math.random() * 520;
      const id = window.setTimeout(() => {
        if (this.isPlaying && !this.isMuted && this._isAudible('rain')) {
          this._spawnRainDrop();
        }
        scheduleDrop();
      }, delay);
      this.timers.push(id);
    };
    scheduleDrop();

    // 2. Fireplace crackles and woody pops
    const scheduleCrackle = () => {
      const delay = 110 + Math.random() * 480;
      const id = window.setTimeout(() => {
        if (this.isPlaying && !this.isMuted && this._isAudible('fireplace')) {
          this._spawnCrackle();
        }
        scheduleCrackle();
      }, delay);
      this.timers.push(id);
    };
    scheduleCrackle();

    // 3. Distant horizon thunder
    const scheduleThunder = () => {
      const delay = 11000 + Math.random() * 17000;
      const id = window.setTimeout(() => {
        if (this.isPlaying && !this.isMuted && this._isAudible('thunder')) {
          this._spawnThunder();
        }
        scheduleThunder();
      }, delay);
      this.timers.push(id);
    };
    scheduleThunder();
  }

  _isAudible(id) {
    const entry = this.channelLevels[id];
    if (!entry || entry.volume <= 0) return false;
    if (this.soloId && this.soloId !== id) return false;
    return true;
  }

  _spawnRainDrop() {
    const ctx = this.ctx;
    const ch = this.channels.get('rain');
    if (!ctx || !ch) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;

    const startFreq = 900 + Math.random() * 1600;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.62, now + 0.08);

    const amp = 0.015 + Math.random() * 0.025;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    osc.connect(gain);
    if (pan) {
      pan.pan.value = Math.random() * 1.4 - 0.7;
      gain.connect(pan);
      pan.connect(ch.bus);
    } else {
      gain.connect(ch.bus);
    }

    osc.start(now);
    osc.stop(now + 0.11);
  }

  _spawnCrackle() {
    const ctx = this.ctx;
    const ch = this.channels.get('fireplace');
    if (!ctx || !ch) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffers.white;

    const filter = ctx.createBiquadFilter();
    const isWoodPop = Math.random() < 0.22;
    filter.type = isWoodPop ? 'bandpass' : 'highpass';
    filter.frequency.value = isWoodPop ? 260 + Math.random() * 340 : 2400 + Math.random() * 3200;
    filter.Q.value = isWoodPop ? 3.5 : 1.0;

    const gain = ctx.createGain();
    const dur = isWoodPop ? 0.055 : 0.018 + Math.random() * 0.028;
    const amp = isWoodPop ? 0.22 + Math.random() * 0.2 : 0.08 + Math.random() * 0.16;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(amp, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ch.bus);

    const offset = Math.random() * 3.0;
    src.start(now, offset, dur + 0.02);
  }

  _spawnThunder() {
    const ctx = this.ctx;
    const ch = this.channels.get('thunder');
    if (!ctx || !ch) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffers.brown;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(140, now);
    lp.frequency.linearRampToValueAtTime(220, now + 0.8);
    lp.frequency.exponentialRampToValueAtTime(62, now + 5.6);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.85, now + 0.65);
    gain.gain.linearRampToValueAtTime(0.45, now + 1.5);
    gain.gain.linearRampToValueAtTime(0.62, now + 2.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 6.1);

    src.connect(lp);
    lp.connect(gain);
    gain.connect(ch.bus);

    src.start(now, Math.random() * 1.5, 6.2);
  }

  _channelTargetGain(id) {
    const entry = this.channelLevels[id];
    if (!entry) return 0;
    if (this.soloId && this.soloId !== id) return 0;
    const norm = clamp(entry.volume, 0, 100) / 100;
    // Perceptual volume curve feels much smoother than linear mapping.
    return Math.pow(norm, 1.55) * 0.82;
  }

  _syncAllChannels() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const id of CHANNEL_IDS) {
      const node = this.channels.get(id);
      if (!node) continue;
      const target = this._channelTargetGain(id);
      node.gainNode.gain.setTargetAtTime(Math.max(0.0001, target), now, 0.08);
      if (node.panner) {
        const pan = clamp(this.channelLevels[id]?.pan ?? 0, -100, 100) / 100;
        node.panner.pan.setTargetAtTime(pan * 0.85, now, 0.08);
      }
    }
  }

  _syncMaster(timeConstant = 0.09) {
    if (!this.ctx || !this.masterGain) return;
    const target = this.isPlaying && !this.isMuted
      ? Math.pow(clamp(this.masterVolume, 0, 1), 1.35)
      : 0.0001;
    this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.masterGain.gain.setTargetAtTime(Math.max(0.0001, target), this.ctx.currentTime, timeConstant);
  }

  /**
   * Starts or resumes audio playback.
   */
  async play() {
    const ctx = this._ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    this.isPlaying = true;
    this._syncAllChannels();
    this._syncMaster(0.18);
  }

  /**
   * Smoothly fades down and pauses synthesis.
   */
  pause() {
    this.isPlaying = false;
    this._syncMaster(0.12);
    if (this.ctx) {
      window.setTimeout(() => {
        if (!this.isPlaying && this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      }, 450);
    }
  }

  /**
   * Toggles mute state without stopping oscillators.
   * @param {boolean} muted
   */
  setMuted(muted) {
    this.isMuted = Boolean(muted);
    this._syncMaster(0.06);
  }

  /**
   * Sets master volume in [0, 100].
   * @param {number} percent
   */
  setMasterVolume(percent) {
    this.masterVolume = clamp(percent, 0, 100) / 100;
    this._syncMaster(0.06);
  }

  /**
   * Updates solo channel id (or null for normal mix).
   * @param {string | null} channelId
   */
  setSolo(channelId) {
    this.soloId = channelId;
    this._syncAllChannels();
  }

  /**
   * Applies a full normalized mix map.
   * @param {Record<string, { volume: number, pan: number }>} mix
   */
  applyMix(mix) {
    for (const id of CHANNEL_IDS) {
      this.channelLevels[id] = {
        volume: clamp(mix?.[id]?.volume ?? 0, 0, 100),
        pan: clamp(mix?.[id]?.pan ?? 0, -100, 100),
      };
    }
    this._syncAllChannels();
  }

  /**
   * Updates one channel's volume/pan smoothly.
   * @param {string} id
   * @param {number} volume
   * @param {number} pan
   */
  setChannel(id, volume, pan) {
    this.channelLevels[id] = {
      volume: clamp(volume, 0, 100),
      pan: clamp(pan, -100, 100),
    };
    if (!this.ctx) return;
    const node = this.channels.get(id);
    if (!node) return;
    const now = this.ctx.currentTime;
    node.gainNode.gain.setTargetAtTime(
      Math.max(0.0001, this._channelTargetGain(id)),
      now,
      0.06
    );
    if (node.panner) {
      node.panner.pan.setTargetAtTime((clamp(pan, -100, 100) / 100) * 0.85, now, 0.06);
    }
  }

  /**
   * Synthesizes a warm Tibetan singing bowl chime directly to destination.
   * @param {'focus' | 'break' | 'test'} [variant]
   */
  async playChime(variant = 'test') {
    const ctx = this._ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const now = ctx.currentTime;
    const root = variant === 'focus' ? 288 : variant === 'break' ? 256 : 264;
    const partials = [
      { ratio: 1, gain: 0.24, decay: 3.8 },
      { ratio: 2.756, gain: 0.11, decay: 2.4 },
      { ratio: 5.404, gain: 0.05, decay: 1.5 },
    ];

    const bowlGain = ctx.createGain();
    bowlGain.gain.value = 0.72 * Math.max(0.35, this.masterVolume);
    bowlGain.connect(ctx.destination);

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = root * p.ratio;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(p.gain, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);
      osc.connect(g);
      g.connect(bowlGain);
      osc.start(now);
      osc.stop(now + p.decay + 0.1);
    }

    // Trigger immediate distant thunder swell on user clicking thunder preview is avoided;
    // chime stays pure and calming.
  }

  /**
   * Triggers a soft thunder rumble on demand (e.g., if user cranks thunder up).
   */
  previewThunder() {
    if (this.ctx && this.isPlaying && !this.isMuted && this._isAudible('thunder')) {
      this._spawnThunder();
    }
  }

  /**
   * Copies live frequency bytes into the provided Uint8Array.
   * @param {Uint8Array} target
   * @returns {boolean}
   */
  getFrequencyData(target) {
    if (!this.analyser || !this.isPlaying || this.isMuted) {
      target.fill(0);
      return false;
    }
    this.analyser.getByteFrequencyData(target);
    return true;
  }

  /**
   * Cleans up scheduled timers and audio context if unmounted.
   */
  dispose() {
    for (const id of this.timers) {
      window.clearTimeout(id);
    }
    this.timers = [];
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
