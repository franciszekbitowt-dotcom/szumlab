/**
 * Minimal crisp inline SVG icon registry (zero external dependencies).
 */

const ICON_PATHS = {
  rain: '<path d="M20 14.5A4.5 4.5 0 0 0 16.5 6a5.5 5.5 0 0 0-10.7 1.2A3.8 3.8 0 0 0 6.8 14.5"/><path d="M8 17.5l-1 3M12.5 17.5l-1 3M17 17.5l-1 3"/>',
  ocean: '<path d="M2.5 10c2-2.2 4-2.2 6 0s4 2.2 6 0 4-2.2 7 0"/><path d="M2.5 15c2-2.2 4-2.2 6 0s4 2.2 6 0 4-2.2 7 0"/><path d="M6 6.5c1.5-1.4 3-1.4 4.5 0"/>',
  fireplace: '<path d="M12 3c2.5 3.2 5 5.7 5 9.5a5 5 0 0 1-10 0c0-2 .9-3.6 2-5 .2 1.6 1 2.7 2 3.2-.6-2.8-.2-5.2 1-7.7Z"/><path d="M5 20h14M7 18.5l10-1"/>',
  wind: '<path d="M3 8.5h11a2.5 2.5 0 1 0-2.5-2.5"/><path d="M3 13h14.5a2.5 2.5 0 1 1-2.5 2.5"/><path d="M3 17.5h8"/>',
  brown: '<circle cx="12" cy="12" r="8"/><path d="M7.5 12c1-2.6 2.5-2.6 3.5 0s2.5 2.6 3.5 0 1.5-1.6 2 0"/>',
  train: '<rect x="6" y="4" width="12" height="12" rx="3"/><path d="M6 10.5h12M9 16l-2 4M15 16l2 4M9.5 13.5h.01M14.5 13.5h.01"/>',
  pad: '<path d="M3 12c2.5-5 5.5-5 9 0s6.5 5 9 0"/><path d="M3 12c2.5 5 5.5 5 9 0s6.5-5 9 0" opacity=".45"/>',
  thunder: '<path d="M19 13.5A4 4 0 0 0 16 6a5.5 5.5 0 0 0-10.5 1.1A3.6 3.6 0 0 0 6.5 14"/><path d="M13 11.5l-3.2 5h3.2L11 21l4.8-6h-3.2l1.8-3.5"/>',
  play: '<path d="M7 5l12 7-12 7V5Z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
  volume: '<path d="M4.5 9.5H8l4.5-3.8v12.6L8 14.5H4.5z"/><path d="M15.8 9a4.2 4.2 0 0 1 0 6M18.6 6.4a7.8 7.8 0 0 1 0 11.2"/>',
  mute: '<path d="M4.5 9.5H8l4.5-3.8v12.6L8 14.5H4.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  share: '<path d="M15 5l4 4-4 4"/><path d="M19 9h-7a5 5 0 0 0-5 5v1"/><path d="M19 15v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h3"/>',
  bell: '<path d="M18 16v-5a6 6 0 1 0-12 0v5l-2 2h16l-2-2Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  moon: '<path d="M20 14.5A8.2 8.2 0 1 1 9.5 4a6.4 6.4 0 0 0 10.5 10.5Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  collapse: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  reset: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5"/><path d="M3.5 3.5v5h5"/>',
  trash: '<path d="M4 7h16M9 7V4.8h6V7M6.5 7l.8 12.2A1.8 1.8 0 0 0 9.1 21h5.8a1.8 1.8 0 0 0 1.8-1.8L17.5 7"/>',
  timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4.2l2.6 1.6M9.5 3h5M12 3v2.5"/>',
  download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M4.5 19.5h15"/>',
  upload: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M4.5 19.5h15"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
};

/**
 * Returns an inline SVG markup string for the requested icon name.
 * @param {string} name
 * @param {string} [className]
 * @returns {string}
 */
export function iconSvg(name, className = '') {
  const path = ICON_PATHS[name] ?? ICON_PATHS.spark;
  const cls = className ? ` class="${className}"` : '';
  return `<svg${cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}
