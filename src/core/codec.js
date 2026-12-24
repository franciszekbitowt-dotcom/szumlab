/**
 * Compact, human-readable URL hash codec for sharing ambient mixes.
 * Format: v1:rain=65~-12,fireplace=40|Optional%20Name
 */

import { CHANNEL_IDS, clamp, createEmptyMix } from '../data/channels.js';

const VALID_IDS = new Set(CHANNEL_IDS);
const CODEC_VERSION = 'v1';
const MAX_NAME_LENGTH = 40;

/**
 * Sanitizes an optional preset name for sharing.
 * @param {unknown} rawName
 * @returns {string}
 */
export function sanitizeName(rawName) {
  if (typeof rawName !== 'string') return '';
  return rawName.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH);
}

/**
 * Encodes a mix object and optional name into a compact URL-safe token.
 * @param {Record<string, { volume: number, pan?: number }>} mix
 * @param {string} [name]
 * @returns {string}
 */
export function encodeMix(mix, name = '') {
  const parts = [];
  for (const id of CHANNEL_IDS) {
    const entry = mix?.[id];
    if (!entry) continue;
    const volume = Math.round(clamp(Number(entry.volume ?? 0), 0, 100));
    if (volume <= 0) continue;
    const pan = Math.round(clamp(Number(entry.pan ?? 0), -100, 100));
    parts.push(pan === 0 ? `${id}=${volume}` : `${id}=${volume}~${pan}`);
  }

  const cleanName = sanitizeName(name);
  const body = `${CODEC_VERSION}:${parts.join(',')}`;
  return cleanName ? `${body}|${encodeURIComponent(cleanName)}` : body;
}

/**
 * Decodes a mix token or URL hash (`#mix=v1:...`) safely.
 * Returns null if the input does not match the v1 format.
 * @param {string} raw
 * @returns {{ mix: Record<string, { volume: number, pan: number }>, name: string } | null}
 */
export function decodeMix(raw) {
  if (typeof raw !== 'string') return null;

  let token = raw.trim();
  if (token.startsWith('#')) token = token.slice(1);
  if (token.startsWith('mix=')) token = token.slice(4);
  if (!token.startsWith(`${CODEC_VERSION}:`)) return null;

  const rest = token.slice(CODEC_VERSION.length + 1);
  const pipeIndex = rest.indexOf('|');
  const channelsPart = pipeIndex === -1 ? rest : rest.slice(0, pipeIndex);
  const encodedName = pipeIndex === -1 ? '' : rest.slice(pipeIndex + 1);

  let name = '';
  if (encodedName) {
    try {
      name = sanitizeName(decodeURIComponent(encodedName));
    } catch {
      return null;
    }
  }

  const mix = createEmptyMix();
  // Reset default pans to 0 so omitted pan in a shared link faithfully represents center.
  for (const id of CHANNEL_IDS) {
    mix[id].pan = 0;
  }

  if (channelsPart.length > 0) {
    const entries = channelsPart.split(',');
    let parsedAny = false;
    for (const entry of entries) {
      const match = /^([a-z]+)=(\d{1,3})(?:~(-?\d{1,3}))?$/.exec(entry);
      if (!match) return null;
      const [, id, volStr, panStr] = match;
      if (!VALID_IDS.has(id)) continue;
      const volume = Math.round(clamp(Number(volStr), 0, 100));
      const pan = panStr === undefined ? 0 : Math.round(clamp(Number(panStr), -100, 100));
      mix[id] = { volume, pan };
      parsedAny = true;
    }
    if (!parsedAny && entries.length > 0) {
      return null;
    }
  }

  return { mix, name };
}

/**
 * Builds the full URL hash string for sharing a mix.
 * @param {Record<string, { volume: number, pan?: number }>} mix
 * @param {string} [name]
 * @returns {string}
 */
export function buildShareHash(mix, name = '') {
  return `#mix=${encodeMix(mix, name)}`;
}
