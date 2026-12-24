/**
 * SzumLab application controller: wires Web Audio engine, Canvas visualizer,
 * Pomodoro state machine, localStorage persistence, URL sharing, and UI.
 */

import { SzumEngine } from './audio/engine.js';
import { buildShareHash, decodeMix, sanitizeName } from './core/codec.js';
import { t } from './core/i18n.js';
import {
  getLastNDays,
  getTotals,
  parseAndMergeStats,
  recordSession,
  serializeStats,
} from './core/stats.js';
import {
  createTimerState,
  formatClock,
  getProgress,
  getRemainingMs,
  pauseTimer,
  resetTimer,
  startTimer,
  switchMode,
  tickTimer,
  updateDurations,
} from './core/timer.js';
import {
  CHANNEL_IDS,
  CHANNEL_MAP,
  CHANNELS,
  PRESETS,
  countActiveChannels,
  createEmptyMix,
  getInitialMix,
  normalizeMix,
} from './data/channels.js';
import { iconSvg } from './ui/icons.js';
import { AmbientVisualizer } from './ui/visualizer.js';

const STORAGE_KEY = 'szumlab_state_v1';
const RING_CIRCUMFERENCE = 2 * Math.PI * 76;

function loadPersisted() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

const persisted = loadPersisted();

const state = {
  lang: persisted?.lang === 'en' ? 'en' : 'pl',
  theme: persisted?.theme === 'light' ? 'light' : 'dark',
  masterVolume: Number.isFinite(persisted?.masterVolume) ? persisted.masterVolume : 72,
  chimeOnEnd: persisted?.chimeOnEnd !== false,
  mix: normalizeMix(persisted?.mix ?? getInitialMix()),
  activePresetId: typeof persisted?.activePresetId === 'string' ? persisted.activePresetId : PRESETS[0].id,
  activePresetName: '',
  customPresets: Array.isArray(persisted?.customPresets) ? persisted.customPresets.slice(0, 24) : [],
  sessions: Array.isArray(persisted?.sessions) ? persisted.sessions : [],
  timer: createTimerState(persisted?.durations),
  soloId: null,
  isPlaying: false,
  isMuted: false,
  isZen: false,
  sleepEndAt: null,
  sleepDurationMin: 0,
};

// Remember last non-zero volume when user toggles a channel off and back on.
const lastNonZeroVolume = {};
for (const channel of CHANNELS) {
  lastNonZeroVolume[channel.id] = state.mix[channel.id].volume > 0
    ? state.mix[channel.id].volume
    : (channel.defaultGain > 0 ? channel.defaultGain : 45);
}

// Check URL hash for a shared mix right on startup.
const sharedOnBoot = decodeMix(window.location.hash);
if (sharedOnBoot) {
  state.mix = normalizeMix(sharedOnBoot.mix);
  state.activePresetId = 'shared';
  state.activePresetName = sharedOnBoot.name;
}

const engine = new SzumEngine();
engine.setMasterVolume(state.masterVolume);
engine.applyMix(state.mix);

// DOM references
const el = {
  shell: document.getElementById('app-shell'),
  canvas: document.getElementById('visualizer-canvas'),
  langToggle: document.getElementById('lang-toggle'),
  langLabel: document.getElementById('lang-label'),
  themeToggle: document.getElementById('theme-toggle'),
  zenToggle: document.getElementById('zen-toggle'),
  playToggle: document.getElementById('play-toggle'),
  playIcon: document.getElementById('play-icon'),
  muteToggle: document.getElementById('mute-toggle'),
  masterVolume: document.getElementById('master-volume'),
  masterVolumeLabel: document.getElementById('master-volume-label'),
  statusText: document.getElementById('status-text'),
  activePresetChip: document.getElementById('active-preset-chip'),
  sleepSelect: document.getElementById('sleep-select'),
  sleepCountdown: document.getElementById('sleep-countdown'),
  chimeBtn: document.getElementById('chime-btn'),
  chimeIcon: document.getElementById('chime-icon'),
  shareBtn: document.getElementById('share-btn'),
  shareIcon: document.getElementById('share-icon'),
  presetsGrid: document.getElementById('presets-grid'),
  savePresetForm: document.getElementById('save-preset-form'),
  customPresetInput: document.getElementById('custom-preset-name'),
  resetMixBtn: document.getElementById('reset-mix-btn'),
  mixerGrid: document.getElementById('mixer-grid'),
  activeCountLabel: document.getElementById('active-count-label'),
  silenceAllBtn: document.getElementById('silence-all-btn'),
  modeTabs: Array.from(document.querySelectorAll('.mode-tab')),
  timerProgressRing: document.getElementById('timer-progress-ring'),
  timerDigits: document.getElementById('timer-digits'),
  zenClock: document.getElementById('zen-clock'),
  cycleLabel: document.getElementById('cycle-label'),
  cycleDots: Array.from(document.querySelectorAll('#cycle-dots span')),
  timerStartBtn: document.getElementById('timer-start-btn'),
  timerResetBtn: document.getElementById('timer-reset-btn'),
  durFocus: document.getElementById('dur-focus'),
  durShort: document.getElementById('dur-short'),
  durLong: document.getElementById('dur-long'),
  chimeOnEnd: document.getElementById('chime-on-end'),
  statToday: document.getElementById('stat-today'),
  statWeek: document.getElementById('stat-week'),
  statStreak: document.getElementById('stat-streak'),
  statTotal: document.getElementById('stat-total'),
  weekChart: document.getElementById('week-chart'),
  emptyWeekHint: document.getElementById('empty-week-hint'),
  exportStatsBtn: document.getElementById('export-stats-btn'),
  importStatsInput: document.getElementById('import-stats-input'),
  clearStatsBtn: document.getElementById('clear-stats-btn'),
  exportIcon: document.getElementById('export-icon'),
  importIcon: document.getElementById('import-icon'),
  toastRegion: document.getElementById('toast-region'),
};

// Keep channel card DOM refs for snappy slider updates without re-rendering cards.
const channelRefs = new Map();

function saveState() {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        lang: state.lang,
        theme: state.theme,
        masterVolume: state.masterVolume,
        chimeOnEnd: state.chimeOnEnd,
        mix: state.mix,
        activePresetId: state.activePresetId,
        customPresets: state.customPresets,
        sessions: state.sessions,
        durations: state.timer.durations,
      })
    );
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

function showToast(message) {
  const node = document.createElement('div');
  node.className = 'toast';
  node.textContent = message;
  el.toastRegion.appendChild(node);
  window.setTimeout(() => {
    node.style.opacity = '0';
    node.style.transform = 'translateY(8px)';
    node.style.transition = 'opacity 220ms ease, transform 220ms ease';
    window.setTimeout(() => node.remove(), 260);
  }, 3000);
}

function getActivePresetLabel() {
  if (state.activePresetId === 'shared') {
    return state.activePresetName || (state.lang === 'en' ? 'Shared mix' : 'Udostępniony miks');
  }
  const builtIn = PRESETS.find((p) => p.id === state.activePresetId);
  if (builtIn) return builtIn.name[state.lang] ?? builtIn.name.pl;
  const custom = state.customPresets.find((p) => p.id === state.activePresetId);
  if (custom) return custom.name;
  return state.lang === 'en' ? 'Custom mix' : 'Własny miks';
}

function syncStaticIcons() {
  el.chimeIcon.innerHTML = iconSvg('bell');
  el.shareIcon.innerHTML = iconSvg('share');
  el.exportIcon.innerHTML = iconSvg('download');
  el.importIcon.innerHTML = iconSvg('upload');
  el.playIcon.innerHTML = iconSvg(state.isPlaying ? 'pause' : 'play');
  el.muteToggle.innerHTML = iconSvg(state.isMuted || state.masterVolume === 0 ? 'mute' : 'volume');
  el.themeToggle.innerHTML = iconSvg(state.theme === 'dark' ? 'sun' : 'moon');
  el.zenToggle.innerHTML = iconSvg(state.isZen ? 'collapse' : 'expand');
}

function applyTranslations() {
  document.documentElement.lang = state.lang;
  el.langLabel.textContent = state.lang.toUpperCase();
  el.canvas.setAttribute('aria-label', t(state.lang, 'visualizerTitle'));

  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const key = node.getAttribute('data-i18n');
    if (key) node.textContent = t(state.lang, key);
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
    const key = node.getAttribute('data-i18n-placeholder');
    if (key) node.setAttribute('placeholder', t(state.lang, key));
  });

  document.querySelectorAll('[data-i18n-aria]').forEach((node) => {
    const key = node.getAttribute('data-i18n-aria');
    if (key) node.setAttribute('aria-label', t(state.lang, key));
  });

  document.querySelectorAll('[data-i18n-title]').forEach((node) => {
    const key = node.getAttribute('data-i18n-title');
    if (key) node.setAttribute('title', t(state.lang, key));
  });

  renderTransport();
  renderPresets();
  renderMixer();
  renderTimer(Date.now());
  renderStats();
}

function renderTransport() {
  el.shell.classList.toggle('is-playing', state.isPlaying);
  el.shell.classList.toggle('is-zen', state.isZen);
  el.playToggle.setAttribute('aria-pressed', String(state.isPlaying));
  el.playToggle.setAttribute('aria-label', t(state.lang, state.isPlaying ? 'pause' : 'play'));
  el.muteToggle.setAttribute('aria-pressed', String(state.isMuted));
  el.muteToggle.setAttribute('aria-label', t(state.lang, state.isMuted ? 'unmute' : 'mute'));
  el.themeToggle.setAttribute(
    'aria-label',
    t(state.lang, state.theme === 'dark' ? 'themeLight' : 'themeDark')
  );
  el.zenToggle.setAttribute(
    'aria-label',
    t(state.lang, state.isZen ? 'exitZen' : 'zenMode')
  );
  el.playIcon.innerHTML = iconSvg(state.isPlaying ? 'pause' : 'play');
  el.muteToggle.innerHTML = iconSvg(state.isMuted || state.masterVolume === 0 ? 'mute' : 'volume');
  el.zenToggle.innerHTML = iconSvg(state.isZen ? 'collapse' : 'expand');
  el.themeToggle.innerHTML = iconSvg(state.theme === 'dark' ? 'sun' : 'moon');

  el.statusText.textContent = state.isPlaying
    ? t(state.lang, 'statusPlaying')
    : t(state.lang, 'statusIdle');
  el.activePresetChip.textContent = getActivePresetLabel();

  el.masterVolume.value = String(state.masterVolume);
  el.masterVolume.style.setProperty('--pct', `${state.masterVolume}%`);
  el.masterVolumeLabel.textContent = `${Math.round(state.masterVolume)}%`;
}

function renderPresets() {
  el.presetsGrid.innerHTML = '';

  const buildCard = ({ id, name, desc, channels, isCustom }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-card${state.activePresetId === id ? ' active' : ''}`;
    btn.setAttribute('aria-pressed', String(state.activePresetId === id));

    const dots = Object.entries(channels)
      .filter(([, cfg]) => ((typeof cfg === 'number' ? cfg : cfg?.volume) ?? 0) > 0)
      .slice(0, 5)
      .map(([chId]) => {
        const meta = CHANNEL_MAP[chId];
        return meta ? `<span class="preset-dot" style="background:${meta.color}"></span>` : '';
      })
      .join('');

    btn.innerHTML = `
      <div class="preset-card-top">
        <span class="preset-name"></span>
        ${isCustom ? `<span class="custom-tag">${t(state.lang, 'customBadge')}</span>` : ''}
      </div>
      <span class="preset-desc"></span>
      <div class="preset-dots">${dots}</div>
    `;
    btn.querySelector('.preset-name').textContent = name;
    btn.querySelector('.preset-desc').textContent = desc;

    btn.addEventListener('click', () => {
      applyPreset(id, channels, isCustom ? name : '');
    });

    if (isCustom) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'preset-delete';
      del.setAttribute('aria-label', t(state.lang, 'deletePreset'));
      del.innerHTML = iconSvg('trash');
      del.addEventListener('click', (event) => {
        event.stopPropagation();
        state.customPresets = state.customPresets.filter((p) => p.id !== id);
        if (state.activePresetId === id) {
          state.activePresetId = 'custom';
        }
        saveState();
        renderPresets();
        renderTransport();
        showToast(t(state.lang, 'toastPresetDeleted', { name }));
      });
      btn.appendChild(del);
    }

    el.presetsGrid.appendChild(btn);
  };

  for (const preset of PRESETS) {
    buildCard({
      id: preset.id,
      name: preset.name[state.lang] ?? preset.name.pl,
      desc: preset.desc[state.lang] ?? preset.desc.pl,
      channels: preset.channels,
      isCustom: false,
    });
  }

  for (const preset of state.customPresets) {
    const activeNames = CHANNEL_IDS
      .filter((id) => (preset.channels?.[id]?.volume ?? 0) > 0)
      .slice(0, 3)
      .map((id) => CHANNEL_MAP[id]?.name[state.lang] ?? id)
      .join(', ');
    buildCard({
      id: preset.id,
      name: preset.name,
      desc: activeNames || '—',
      channels: preset.channels,
      isCustom: true,
    });
  }
}

function renderMixer() {
  el.mixerGrid.innerHTML = '';
  channelRefs.clear();

  for (const channel of CHANNELS) {
    const cfg = state.mix[channel.id];
    const card = document.createElement('article');
    card.className = 'channel-card';
    card.style.setProperty('--ch-color', channel.color);
    card.setAttribute('aria-label', t(state.lang, 'channelLabelAria', { name: channel.name[state.lang] }));

    card.innerHTML = `
      <div class="channel-top">
        <div class="channel-identity">
          <button type="button" class="channel-toggle" aria-pressed="false"></button>
          <div>
            <div class="channel-name-row">
              <span class="channel-name"></span>
              <span class="kbd">${channel.shortcut}</span>
            </div>
            <p class="channel-desc"></p>
          </div>
        </div>
        <div class="channel-right">
          <button type="button" class="solo-btn" aria-pressed="false">${t(state.lang, 'solo')}</button>
          <span class="mono-value vol-label"></span>
        </div>
      </div>
      <input type="range" class="slider channel-slider" min="0" max="100" />
      <div class="pan-row">
        <span>${t(state.lang, 'panLeft')}</span>
        <input type="range" class="slider pan-slider" min="-100" max="100" />
        <span>${t(state.lang, 'panRight')}</span>
        <span class="pan-label">${t(state.lang, 'panCenter')}</span>
      </div>
    `;

    const toggleBtn = card.querySelector('.channel-toggle');
    const nameEl = card.querySelector('.channel-name');
    const descEl = card.querySelector('.channel-desc');
    const soloBtn = card.querySelector('.solo-btn');
    const volLabel = card.querySelector('.vol-label');
    const volSlider = card.querySelector('.channel-slider');
    const panSlider = card.querySelector('.pan-slider');
    const panLabel = card.querySelector('.pan-label');

    toggleBtn.innerHTML = iconSvg(channel.id);
    nameEl.textContent = channel.name[state.lang];
    descEl.textContent = channel.desc[state.lang];
    volSlider.setAttribute('aria-label', t(state.lang, 'volumeLabelAria', { name: channel.name[state.lang] }));
    panSlider.setAttribute('aria-label', t(state.lang, 'panLabelAria', { name: channel.name[state.lang] }));

    toggleBtn.addEventListener('click', () => toggleChannel(channel.id));
    soloBtn.addEventListener('click', () => toggleSolo(channel.id));

    volSlider.addEventListener('input', () => {
      const value = Number(volSlider.value);
      updateChannel(channel.id, value, state.mix[channel.id].pan, true);
    });

    panSlider.addEventListener('input', () => {
      const pan = Number(panSlider.value);
      updateChannel(channel.id, state.mix[channel.id].volume, pan, false);
    });

    channelRefs.set(channel.id, {
      card,
      toggleBtn,
      soloBtn,
      volLabel,
      volSlider,
      panSlider,
      panLabel,
    });

    el.mixerGrid.appendChild(card);
    syncChannelCard(channel.id, cfg);
  }

  updateActiveCount();
}

function formatPanLabel(pan) {
  if (Math.abs(pan) <= 4) return t(state.lang, 'panCenter');
  return pan < 0 ? `${t(state.lang, 'panLeft')}${Math.abs(pan)}` : `${t(state.lang, 'panRight')}${pan}`;
}

function syncChannelCard(id, cfg) {
  const ref = channelRefs.get(id);
  if (!ref) return;
  const active = cfg.volume > 0;
  const dimmed = state.soloId !== null && state.soloId !== id;

  ref.card.classList.toggle('active', active);
  ref.card.classList.toggle('dimmed', dimmed);
  ref.toggleBtn.setAttribute('aria-pressed', String(active));
  ref.soloBtn.classList.toggle('active', state.soloId === id);
  ref.soloBtn.setAttribute('aria-pressed', String(state.soloId === id));
  ref.volSlider.value = String(cfg.volume);
  ref.volSlider.style.setProperty('--pct', `${cfg.volume}%`);
  ref.volLabel.textContent = `${cfg.volume}%`;
  ref.panSlider.value = String(cfg.pan);
  ref.panLabel.textContent = formatPanLabel(cfg.pan);
}

function updateActiveCount() {
  const count = countActiveChannels(state.mix);
  el.activeCountLabel.textContent = t(state.lang, 'activeCount', {
    count,
    total: CHANNELS.length,
  });
}

function updateChannel(id, volume, pan, markCustom) {
  const prevVol = state.mix[id].volume;
  state.mix[id] = { volume, pan };
  if (volume > 0) lastNonZeroVolume[id] = volume;
  if (markCustom && state.activePresetId !== 'custom') {
    state.activePresetId = 'custom';
    renderPresets();
    renderTransport();
  }
  engine.setChannel(id, volume, pan);
  syncChannelCard(id, state.mix[id]);
  updateActiveCount();
  saveState();

  // Give gentle instant feedback when thunder is raised from 0 while playing.
  if (id === 'thunder' && prevVol === 0 && volume >= 25 && state.isPlaying) {
    engine.previewThunder();
  }
}

function toggleChannel(id) {
  const current = state.mix[id];
  const nextVolume = current.volume > 0 ? 0 : (lastNonZeroVolume[id] || 45);
  updateChannel(id, nextVolume, current.pan, true);
}

function toggleSolo(id) {
  state.soloId = state.soloId === id ? null : id;
  engine.setSolo(state.soloId);
  for (const chId of CHANNEL_IDS) {
    syncChannelCard(chId, state.mix[chId]);
  }
}

function applyPreset(presetId, channels, presetName = '') {
  state.soloId = null;
  engine.setSolo(null);
  state.mix = normalizeMix(channels);
  state.activePresetId = presetId;
  state.activePresetName = presetName;
  for (const id of CHANNEL_IDS) {
    if (state.mix[id].volume > 0) {
      lastNonZeroVolume[id] = state.mix[id].volume;
    }
    syncChannelCard(id, state.mix[id]);
  }
  engine.applyMix(state.mix);
  updateActiveCount();
  renderPresets();
  renderTransport();
  saveState();
}

async function togglePlayback() {
  try {
    if (state.isPlaying) {
      state.isPlaying = false;
      engine.pause();
    } else {
      await engine.play();
      state.isPlaying = true;
    }
    renderTransport();
  } catch {
    showToast(t(state.lang, 'toastAudioError'));
  }
}

function renderTimer(nowMs) {
  const remaining = getRemainingMs(state.timer, nowMs);
  const progress = getProgress(state.timer, nowMs);
  const formatted = formatClock(remaining);

  el.timerDigits.textContent = formatted;
  el.zenClock.textContent = formatted;
  el.timerProgressRing.style.strokeDasharray = String(RING_CIRCUMFERENCE);
  el.timerProgressRing.style.strokeDashoffset = String(RING_CIRCUMFERENCE * progress);

  for (const tab of el.modeTabs) {
    const active = tab.dataset.mode === state.timer.mode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  }

  const startKey = state.timer.status === 'running'
    ? 'timerPause'
    : state.timer.status === 'paused'
      ? 'timerResume'
      : 'timerStart';
  el.timerStartBtn.textContent = t(state.lang, startKey);

  const cyclePos = state.timer.completedFocusSessions % 4;
  el.cycleLabel.textContent = t(state.lang, 'cycleLabel', { count: cyclePos });
  el.cycleDots.forEach((dot, idx) => {
    dot.classList.toggle('done', idx < cyclePos);
  });

  el.durFocus.value = String(state.timer.durations.focus);
  el.durShort.value = String(state.timer.durations.shortBreak);
  el.durLong.value = String(state.timer.durations.longBreak);
  el.chimeOnEnd.checked = state.chimeOnEnd;

  if (state.timer.status === 'running') {
    document.title = `${formatted} · SzumLab`;
  } else {
    document.title = t(state.lang, 'pageTitle');
  }
}

function renderStats() {
  const now = Date.now();
  const totals = getTotals(state.sessions, now);
  const days = getLastNDays(state.sessions, 7, now, state.lang);
  const maxMinutes = Math.max(25, ...days.map((d) => d.minutes));

  el.statToday.textContent = t(state.lang, 'minutesShort', { min: totals.todayMinutes });
  el.statWeek.textContent = t(state.lang, 'minutesShort', { min: totals.weekMinutes });
  el.statStreak.textContent = t(state.lang, 'daysShort', { days: totals.streak });
  el.statTotal.textContent = t(state.lang, 'minutesShort', { min: totals.totalMinutes });

  el.weekChart.innerHTML = '';
  for (const day of days) {
    const col = document.createElement('div');
    col.className = 'chart-col';
    col.title = `${day.key}: ${day.minutes} min (${day.count})`;
    const pct = day.minutes > 0 ? Math.max(10, Math.round((day.minutes / maxMinutes) * 100)) : 4;
    col.innerHTML = `
      <div class="chart-bar-wrap">
        <div class="chart-bar${day.minutes > 0 ? ' has-data' : ''}" style="height:${pct}%"></div>
      </div>
      <span class="chart-label${day.isToday ? ' today' : ''}">${day.label}</span>
    `;
    el.weekChart.appendChild(col);
  }

  el.emptyWeekHint.hidden = totals.weekMinutes > 0;
}

function updateSleepDisplay(nowMs) {
  if (!state.sleepEndAt) {
    el.sleepCountdown.hidden = true;
    return;
  }
  const remaining = state.sleepEndAt - nowMs;
  if (remaining <= 0) {
    state.sleepEndAt = null;
    state.sleepDurationMin = 0;
    el.sleepSelect.value = '0';
    el.sleepCountdown.hidden = true;
    if (state.isPlaying) {
      state.isPlaying = false;
      engine.pause();
      renderTransport();
    }
    showToast(t(state.lang, 'toastSleepDone'));
    return;
  }
  el.sleepCountdown.hidden = false;
  el.sleepCountdown.textContent = formatClock(remaining);
}

// Event bindings
el.playToggle.addEventListener('click', togglePlayback);

el.muteToggle.addEventListener('click', () => {
  state.isMuted = !state.isMuted;
  engine.setMuted(state.isMuted);
  renderTransport();
});

el.masterVolume.addEventListener('input', () => {
  state.masterVolume = Number(el.masterVolume.value);
  if (state.isMuted && state.masterVolume > 0) {
    state.isMuted = false;
    engine.setMuted(false);
  }
  engine.setMasterVolume(state.masterVolume);
  renderTransport();
  saveState();
});

el.sleepSelect.addEventListener('change', () => {
  const min = Number(el.sleepSelect.value);
  if (min <= 0) {
    state.sleepEndAt = null;
    state.sleepDurationMin = 0;
    el.sleepCountdown.hidden = true;
    return;
  }
  state.sleepDurationMin = min;
  state.sleepEndAt = Date.now() + min * 60 * 1000;
  updateSleepDisplay(Date.now());
  showToast(t(state.lang, 'toastSleepStarted', { min }));
});

el.chimeBtn.addEventListener('click', () => {
  engine.playChime('test').catch(() => showToast(t(state.lang, 'toastAudioError')));
});

el.shareBtn.addEventListener('click', async () => {
  const label = state.activePresetId === 'custom' ? '' : getActivePresetLabel();
  const hash = buildShareHash(state.mix, label);
  const nextUrl = `${window.location.origin}${window.location.pathname}${hash}`;
  window.history.replaceState(null, '', hash);
  try {
    await navigator.clipboard.writeText(nextUrl);
    showToast(t(state.lang, 'toastLinkCopied'));
  } catch {
    showToast(t(state.lang, 'toastLinkFailed'));
  }
});

el.themeToggle.addEventListener('click', () => {
  state.theme = state.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', state.theme);
  saveState();
  applyTranslations();
});

el.langToggle.addEventListener('click', () => {
  state.lang = state.lang === 'pl' ? 'en' : 'pl';
  saveState();
  applyTranslations();
});

el.zenToggle.addEventListener('click', () => {
  state.isZen = !state.isZen;
  renderTransport();
  visualizer.resize();
});

el.resetMixBtn.addEventListener('click', () => {
  const fallback = PRESETS.find((p) => p.id === state.activePresetId) ?? PRESETS[0];
  applyPreset(fallback.id, fallback.channels);
});

el.silenceAllBtn.addEventListener('click', () => {
  applyPreset('custom', createEmptyMix());
});

el.savePresetForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const clean = sanitizeName(el.customPresetInput.value);
  if (!clean) {
    showToast(t(state.lang, 'toastPresetNeedName'));
    el.customPresetInput.focus();
    return;
  }
  const id = `custom-${Date.now()}`;
  const snapshot = {};
  for (const chId of CHANNEL_IDS) {
    if (state.mix[chId].volume > 0) {
      snapshot[chId] = { ...state.mix[chId] };
    }
  }
  state.customPresets.unshift({ id, name: clean, channels: snapshot });
  state.customPresets = state.customPresets.slice(0, 24);
  state.activePresetId = id;
  el.customPresetInput.value = '';
  saveState();
  renderPresets();
  renderTransport();
  showToast(t(state.lang, 'toastPresetSaved', { name: clean }));
});

// Timer events
el.modeTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    state.timer = switchMode(state.timer, tab.dataset.mode);
    renderTimer(Date.now());
  });
});

el.timerStartBtn.addEventListener('click', () => {
  const now = Date.now();
  state.timer = state.timer.status === 'running'
    ? pauseTimer(state.timer, now)
    : startTimer(state.timer, now);
  renderTimer(now);
});

el.timerResetBtn.addEventListener('click', () => {
  state.timer = resetTimer(state.timer);
  renderTimer(Date.now());
});

const onDurationChange = () => {
  state.timer = updateDurations(state.timer, {
    focus: Number(el.durFocus.value),
    shortBreak: Number(el.durShort.value),
    longBreak: Number(el.durLong.value),
  });
  saveState();
  renderTimer(Date.now());
};

el.durFocus.addEventListener('change', onDurationChange);
el.durShort.addEventListener('change', onDurationChange);
el.durLong.addEventListener('change', onDurationChange);

el.chimeOnEnd.addEventListener('change', () => {
  state.chimeOnEnd = el.chimeOnEnd.checked;
  saveState();
});

// Stats events
el.exportStatsBtn.addEventListener('click', () => {
  const json = serializeStats(state.sessions);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `szumlab-stats-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(t(state.lang, 'toastExported'));
});

el.importStatsInput.addEventListener('change', async () => {
  const file = el.importStatsInput.files?.[0];
  el.importStatsInput.value = '';
  if (!file) return;
  try {
    const text = await file.text();
    const merged = parseAndMergeStats(text, state.sessions);
    if (!merged) {
      showToast(t(state.lang, 'toastImportError'));
      return;
    }
    state.sessions = merged.sessions;
    saveState();
    renderStats();
    showToast(t(state.lang, 'toastImported', { count: merged.added }));
  } catch {
    showToast(t(state.lang, 'toastImportError'));
  }
});

el.clearStatsBtn.addEventListener('click', () => {
  if (state.sessions.length === 0) return;
  if (!window.confirm(t(state.lang, 'confirmClearStats'))) return;
  state.sessions = [];
  saveState();
  renderStats();
  showToast(t(state.lang, 'toastClearedStats'));
});

// Keyboard shortcuts
document.addEventListener('keydown', (event) => {
  const tag = event.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;

  const key = event.key.toLowerCase();
  if (event.code === 'Space') {
    event.preventDefault();
    togglePlayback();
  } else if (key === 'm') {
    el.muteToggle.click();
  } else if (key === 't') {
    el.timerStartBtn.click();
  } else if (key === 'f') {
    el.zenToggle.click();
  } else if (key === 'r') {
    el.resetMixBtn.click();
  } else if (key >= '1' && key <= '8') {
    const idx = Number(key) - 1;
    if (CHANNELS[idx]) toggleChannel(CHANNELS[idx].id);
  }
});

// Live timer & sleep countdown heartbeat
window.setInterval(() => {
  const now = Date.now();
  if (state.timer.status === 'running') {
    const res = tickTimer(state.timer, now);
    state.timer = res.state;
    if (res.completedMode) {
      if (state.chimeOnEnd) {
        engine.playChime(res.completedMode === 'focus' ? 'focus' : 'break').catch(() => {});
      }
      if (res.completedMode === 'focus') {
        state.sessions = recordSession(state.sessions, {
          endedAt: now,
          durationMin: res.completedDurationMin,
          presetName: getActivePresetLabel(),
        });
        saveState();
        renderStats();
        showToast(t(state.lang, 'toastFocusDone'));
      } else {
        showToast(t(state.lang, 'toastBreakDone'));
      }
    }
    renderTimer(now);
  }
  updateSleepDisplay(now);
}, 250);

// Live ambient Canvas visualizer
const visualizer = new AmbientVisualizer(el.canvas, {
  getEnergyData: (arr) => engine.getFrequencyData(arr),
  getActivePalette: () => CHANNELS
    .filter((ch) => (state.mix[ch.id]?.volume ?? 0) > 0)
    .sort((a, b) => (state.mix[b.id]?.volume ?? 0) - (state.mix[a.id]?.volume ?? 0))
    .map((ch) => ({
      rgb: ch.rgb,
      weight: (state.mix[ch.id]?.volume ?? 0) / 100,
    })),
  getTheme: () => state.theme,
  isPlaying: () => state.isPlaying && !state.isMuted,
});

// Boot
document.documentElement.setAttribute('data-theme', state.theme);
syncStaticIcons();
applyTranslations();
visualizer.start();

if (sharedOnBoot) {
  const suffix = sharedOnBoot.name ? `: „${sharedOnBoot.name}”` : '';
  showToast(t(state.lang, 'toastSharedLoaded', { name: suffix }));
}
