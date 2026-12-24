/**
 * Serene, audio-reactive HTML5 Canvas ambient visualizer for SzumLab.
 * Draws layered horizon waves tinted by active channels and drifting atmospheric motes.
 */

import { CHANNELS } from '../data/channels.js';

export class AmbientVisualizer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ getEnergyData: (arr: Uint8Array) => boolean, getActivePalette: () => Array<{ rgb: number[], weight: number }>, getTheme: () => string, isPlaying: () => boolean }} hooks
   */
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hooks = hooks;
    this.freqData = new Uint8Array(128);
    this.rafId = null;
    this.phase = 0;
    this.smoothedEnergy = 0;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.particles = Array.from({ length: 34 }, (_, idx) => ({
      x: Math.random(),
      y: Math.random(),
      radius: 0.9 + Math.random() * 2.1,
      speedY: 0.00018 + Math.random() * 0.00045,
      drift: (Math.random() - 0.5) * 0.00025,
      alpha: 0.14 + Math.random() * 0.32,
      seed: idx * 1.7,
    }));

    this._onResize = this.resize.bind(this);
    window.addEventListener('resize', this._onResize);
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._renderFrame(0);
  }

  start() {
    if (this.rafId !== null) return;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this._renderFrame(this.reducedMotion ? 0 : dt);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  stop() {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  dispose() {
    this.stop();
    window.removeEventListener('resize', this._onResize);
  }

  _computeBandEnergy() {
    const live = this.hooks.getEnergyData(this.freqData);
    if (!live) return 0;
    let sum = 0;
    const bins = 48;
    for (let i = 0; i < bins; i += 1) {
      sum += this.freqData[i];
    }
    return sum / (bins * 255);
  }

  _renderFrame(dt) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    if (!ctx || w <= 0 || h <= 0) return;

    const isLight = this.hooks.getTheme() === 'light';
    const playing = this.hooks.isPlaying();
    const targetEnergy = this._computeBandEnergy();
    this.smoothedEnergy += (targetEnergy - this.smoothedEnergy) * 0.08;

    const speedBoost = playing ? 1 + this.smoothedEnergy * 1.4 : 0.25;
    this.phase += dt * speedBoost;

    ctx.clearRect(0, 0, w, h);

    const palette = this.hooks.getActivePalette();
    const layers = palette.length > 0
      ? palette.slice(0, 4)
      : [{ rgb: CHANNELS[0].rgb, weight: 0.45 }, { rgb: CHANNELS[2].rgb, weight: 0.35 }];

    // Soft atmospheric aura glow behind the play orb
    const cx = w * 0.5;
    const cy = h * 0.48;
    const auraRadius = Math.max(w, h) * (0.34 + this.smoothedEnergy * 0.14);
    const primary = layers[0].rgb;
    const aura = ctx.createRadialGradient(cx, cy, 8, cx, cy, auraRadius);
    aura.addColorStop(0, `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, ${isLight ? 0.18 : 0.22})`);
    aura.addColorStop(0.55, `rgba(${primary[0]}, ${primary[1]}, ${primary[2]}, ${isLight ? 0.06 : 0.08})`);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, w, h);

    // Layered smooth horizon waves modulated by live audio frequency bins
    const baseY = h * 0.62;
    const layerCount = Math.max(2, Math.min(4, layers.length + 1));

    for (let l = 0; l < layerCount; l += 1) {
      const colorEntry = layers[l % layers.length];
      const [r, g, b] = colorEntry.rgb;
      const ampBase = (16 + l * 8) * (0.55 + colorEntry.weight * 0.85);
      const liveLift = playing ? this.smoothedEnergy * 38 : 0;
      const yOffset = baseY + (l - layerCount * 0.42) * 18;
      const freqScale = 0.0045 + l * 0.0014;
      const layerPhase = this.phase * (0.55 + l * 0.16) + l * 1.9;

      ctx.beginPath();
      ctx.moveTo(0, h);
      const step = Math.max(12, Math.round(w / 46));
      for (let x = 0; x <= w + step; x += step) {
        const clampedX = Math.min(w, x);
        const binIndex = Math.min(this.freqData.length - 1, Math.floor((clampedX / w) * 44) + l * 3);
        const binEnergy = playing ? (this.freqData[binIndex] / 255) * 26 : 0;
        const y = yOffset
          + Math.sin(clampedX * freqScale + layerPhase) * (ampBase + liveLift * 0.4)
          + Math.cos(clampedX * freqScale * 1.8 - layerPhase * 0.7) * (ampBase * 0.35)
          - binEnergy * (0.4 + 0.6 * Math.sin((clampedX / w) * Math.PI));
        ctx.lineTo(clampedX, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, yOffset - 40, 0, h);
      const fillAlpha = isLight
        ? Math.max(0.08, 0.22 - l * 0.035)
        : Math.max(0.07, 0.2 - l * 0.03);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${fillAlpha})`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.01)`);
      ctx.fillStyle = grad;
      ctx.fill();

      // Delicate luminous crest stroke
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${isLight ? 0.32 : 0.28})`;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }

    // Drifting ambient motes (raindrops / warm hearth embers)
    const moteColor = isLight ? '78, 62, 42' : '236, 224, 200';
    for (const p of this.particles) {
      if (dt > 0) {
        const pace = playing ? 1 + this.smoothedEnergy * 2.2 : 0.22;
        p.y += p.speedY * pace * (dt * 60);
        p.x += (p.drift + Math.sin(this.phase + p.seed) * 0.00018) * (dt * 60);
        if (p.y > 1.05) {
          p.y = -0.04;
          p.x = Math.random();
        }
        if (p.x < -0.04) p.x = 1.04;
        if (p.x > 1.04) p.x = -0.04;
      }

      const alpha = p.alpha * (playing ? 0.65 + this.smoothedEnergy * 0.9 : 0.35);
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${moteColor}, ${Math.min(0.75, alpha)})`;
      ctx.fill();
    }
  }
}
