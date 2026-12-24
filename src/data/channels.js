/**
 * Channel metadata and curated built-in ambient presets for SzumLab.
 */

export const CHANNELS = [
  {
    id: 'rain',
    shortcut: '1',
    name: { pl: 'Deszcz', en: 'Rain' },
    desc: { pl: 'Równy deszcz na szybie i drobne krople', en: 'Steady window rain and soft droplets' },
    color: '#6ca6cd',
    rgb: [108, 166, 205],
    defaultGain: 55,
    defaultPan: -12,
  },
  {
    id: 'ocean',
    shortcut: '2',
    name: { pl: 'Ocean', en: 'Ocean Waves' },
    desc: { pl: 'Powolny przypływ i odpływ fal', en: 'Slow rolling tidal swells' },
    color: '#4ea8a6',
    rgb: [78, 168, 166],
    defaultGain: 0,
    defaultPan: 0,
  },
  {
    id: 'fireplace',
    shortcut: '3',
    name: { pl: 'Kominek', en: 'Fireplace' },
    desc: { pl: 'Ciepły żar i trzaskające iskry', en: 'Warm embers and gentle crackles' },
    color: '#e08b55',
    rgb: [224, 139, 85],
    defaultGain: 35,
    defaultPan: 18,
  },
  {
    id: 'wind',
    shortcut: '4',
    name: { pl: 'Wiatr w lesie', en: 'Forest Wind' },
    desc: { pl: 'Przewiew wśród koron sosen', en: 'Drifting breeze through pine canopies' },
    color: '#7ab58b',
    rgb: [122, 181, 139],
    defaultGain: 0,
    defaultPan: -22,
  },
  {
    id: 'brown',
    shortcut: '5',
    name: { pl: 'Brązowy szum', en: 'Brown Noise' },
    desc: { pl: 'Głęboki koc dźwiękowy do skupienia', en: 'Deep low-end focus blanket' },
    color: '#a8927c',
    rgb: [168, 146, 124],
    defaultGain: 28,
    defaultPan: 0,
  },
  {
    id: 'train',
    shortcut: '6',
    name: { pl: 'Pociąg nocą', en: 'Night Train' },
    desc: { pl: 'Hipnotyczny stukot kół po szynach', en: 'Hypnotic sleeper-car rail rhythm' },
    color: '#9b8cc4',
    rgb: [155, 140, 196],
    defaultGain: 0,
    defaultPan: 0,
  },
  {
    id: 'pad',
    shortcut: '7',
    name: { pl: 'Ciepły pad', en: 'Warm Pad' },
    desc: { pl: 'Oddychający akord harmoniczny Fmaj9', en: 'Breathing Fmaj9 harmonic drone' },
    color: '#c9a66b',
    rgb: [201, 166, 107],
    defaultGain: 22,
    defaultPan: 0,
  },
  {
    id: 'thunder',
    shortcut: '8',
    name: { pl: 'Grzmot w oddali', en: 'Distant Thunder' },
    desc: { pl: 'Rzadkie, miękkie pomruki burzy', en: 'Rare soft horizon storm rumbles' },
    color: '#7e90b8',
    rgb: [126, 144, 184],
    defaultGain: 18,
    defaultPan: 25,
  },
];

export const CHANNEL_IDS = CHANNELS.map((channel) => channel.id);

export const CHANNEL_MAP = Object.fromEntries(
  CHANNELS.map((channel) => [channel.id, channel])
);

export const PRESETS = [
  {
    id: 'lake-storm',
    name: { pl: 'Burza nad jeziorem', en: 'Lake Storm' },
    desc: { pl: 'Deszcz, kominek i odległe grzmoty', en: 'Rain, hearth and horizon thunder' },
    channels: {
      rain: { volume: 65, pan: -12 },
      fireplace: { volume: 40, pan: 18 },
      brown: { volume: 22, pan: 0 },
      thunder: { volume: 38, pan: 26 },
    },
  },
  {
    id: 'deep-focus',
    name: { pl: 'Głębokie skupienie', en: 'Deep Focus' },
    desc: { pl: 'Brązowy szum, lekki deszcz i pad', en: 'Brown blanket, soft rain and pad' },
    channels: {
      rain: { volume: 32, pan: -10 },
      brown: { volume: 58, pan: 0 },
      pad: { volume: 30, pan: 0 },
    },
  },
  {
    id: 'night-express',
    name: { pl: 'Nocny ekspres', en: 'Night Express' },
    desc: { pl: 'Przedział w ruchu i deszcz za oknem', en: 'Sleeper cabin with passing rain' },
    channels: {
      rain: { volume: 46, pan: -20 },
      train: { volume: 68, pan: 0 },
      brown: { volume: 20, pan: 0 },
    },
  },
  {
    id: 'hearth-study',
    name: { pl: 'Czytelnia przy kominku', en: 'Hearth Study' },
    desc: { pl: 'Ciepłe drewno, wiatr i spokojny ton', en: 'Crackling wood, wind and warm tone' },
    channels: {
      fireplace: { volume: 66, pan: 12 },
      wind: { volume: 26, pan: -28 },
      pad: { volume: 20, pan: 0 },
    },
  },
  {
    id: 'pine-morning',
    name: { pl: 'Poranek w lesie', en: 'Pine Morning' },
    desc: { pl: 'Lekki wiatr, fale brzegu i ciepły pad', en: 'Forest breeze, distant shore and pad' },
    channels: {
      ocean: { volume: 42, pan: 14 },
      wind: { volume: 56, pan: -20 },
      pad: { volume: 24, pan: 0 },
    },
  },
  {
    id: 'quiet-sleep',
    name: { pl: 'Cichy sen', en: 'Quiet Sleep' },
    desc: { pl: 'Miękkie fale oceanu i niski szum', en: 'Gentle ocean tide and deep hum' },
    channels: {
      ocean: { volume: 62, pan: 0 },
      brown: { volume: 45, pan: 0 },
      wind: { volume: 18, pan: -15 },
    },
  },
];

/**
 * Creates a zeroed mix object with default stereo pans.
 * @returns {Record<string, { volume: number, pan: number }>}
 */
export function createEmptyMix() {
  const mix = {};
  for (const channel of CHANNELS) {
    mix[channel.id] = { volume: 0, pan: channel.defaultPan };
  }
  return mix;
}

/**
 * Clamps a numeric value between min and max.
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Normalizes a partial mix map into a full, safely clamped mix object.
 * @param {Record<string, { volume?: number, pan?: number } | number>} partial
 * @returns {Record<string, { volume: number, pan: number }>}
 */
export function normalizeMix(partial = {}) {
  const mix = createEmptyMix();
  if (!partial || typeof partial !== 'object') return mix;

  for (const channel of CHANNELS) {
    const entry = partial[channel.id];
    if (typeof entry === 'number') {
      mix[channel.id] = {
        volume: Math.round(clamp(entry, 0, 100)),
        pan: channel.defaultPan,
      };
    } else if (entry && typeof entry === 'object') {
      mix[channel.id] = {
        volume: Math.round(clamp(Number(entry.volume ?? 0), 0, 100)),
        pan: Math.round(clamp(Number(entry.pan ?? channel.defaultPan), -100, 100)),
      };
    }
  }
  return mix;
}

/**
 * Builds the default initial mix based on the first curated preset.
 * @returns {Record<string, { volume: number, pan: number }>}
 */
export function getInitialMix() {
  return normalizeMix(PRESETS[0].channels);
}

/**
 * Counts how many channels currently have audible volume (> 0).
 * @param {Record<string, { volume: number, pan: number }>} mix
 * @returns {number}
 */
export function countActiveChannels(mix) {
  return CHANNEL_IDS.reduce((acc, id) => acc + ((mix[id]?.volume ?? 0) > 0 ? 1 : 0), 0);
}
