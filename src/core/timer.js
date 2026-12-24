/**
 * Pure drift-free Pomodoro / deep-focus timer state machine.
 */

import { clamp } from '../data/channels.js';

export const TIMER_MODES = ['focus', 'shortBreak', 'longBreak'];

export const DEFAULT_DURATIONS = {
  focus: 25,
  shortBreak: 5,
  longBreak: 15,
};

/**
 * Sanitizes custom timer durations (minutes, clamped to 1..120).
 * @param {Partial<Record<'focus' | 'shortBreak' | 'longBreak', number>>} input
 * @returns {{ focus: number, shortBreak: number, longBreak: number }}
 */
export function normalizeDurations(input = {}) {
  return {
    focus: Math.round(clamp(Number(input.focus ?? DEFAULT_DURATIONS.focus), 1, 120)),
    shortBreak: Math.round(clamp(Number(input.shortBreak ?? DEFAULT_DURATIONS.shortBreak), 1, 60)),
    longBreak: Math.round(clamp(Number(input.longBreak ?? DEFAULT_DURATIONS.longBreak), 1, 60)),
  };
}

/**
 * Returns the full duration of a mode in milliseconds.
 * @param {{ focus: number, shortBreak: number, longBreak: number }} durations
 * @param {'focus' | 'shortBreak' | 'longBreak'} mode
 * @returns {number}
 */
export function getModeDurationMs(durations, mode) {
  const safeMode = TIMER_MODES.includes(mode) ? mode : 'focus';
  return durations[safeMode] * 60 * 1000;
}

/**
 * Creates the initial idle timer state.
 * @param {Partial<Record<'focus' | 'shortBreak' | 'longBreak', number>>} [customDurations]
 */
export function createTimerState(customDurations = {}) {
  const durations = normalizeDurations(customDurations);
  const mode = 'focus';
  return {
    mode,
    status: 'idle', // 'idle' | 'running' | 'paused'
    durations,
    remainingMs: getModeDurationMs(durations, mode),
    endAtMs: null,
    completedFocusSessions: 0,
  };
}

/**
 * Computes live remaining milliseconds without mutating state.
 * @param {ReturnType<typeof createTimerState>} state
 * @param {number} nowMs
 * @returns {number}
 */
export function getRemainingMs(state, nowMs) {
  if (state.status === 'running' && state.endAtMs !== null) {
    return Math.max(0, state.endAtMs - nowMs);
  }
  return Math.max(0, state.remainingMs);
}

/**
 * Computes elapsed progress fraction in [0, 1].
 * @param {ReturnType<typeof createTimerState>} state
 * @param {number} nowMs
 * @returns {number}
 */
export function getProgress(state, nowMs) {
  const total = getModeDurationMs(state.durations, state.mode);
  if (total <= 0) return 1;
  const remaining = getRemainingMs(state, nowMs);
  return clamp(1 - remaining / total, 0, 1);
}

/**
 * Starts or resumes the timer.
 * @param {ReturnType<typeof createTimerState>} state
 * @param {number} nowMs
 */
export function startTimer(state, nowMs) {
  if (state.status === 'running') return state;
  const remaining = state.remainingMs > 0
    ? state.remainingMs
    : getModeDurationMs(state.durations, state.mode);
  return {
    ...state,
    status: 'running',
    remainingMs: remaining,
    endAtMs: nowMs + remaining,
  };
}

/**
 * Pauses a running timer, freezing the exact remaining milliseconds.
 * @param {ReturnType<typeof createTimerState>} state
 * @param {number} nowMs
 */
export function pauseTimer(state, nowMs) {
  if (state.status !== 'running') return state;
  return {
    ...state,
    status: 'paused',
    remainingMs: getRemainingMs(state, nowMs),
    endAtMs: null,
  };
}

/**
 * Resets the current mode back to its full configured duration.
 * @param {ReturnType<typeof createTimerState>} state
 */
export function resetTimer(state) {
  return {
    ...state,
    status: 'idle',
    remainingMs: getModeDurationMs(state.durations, state.mode),
    endAtMs: null,
  };
}

/**
 * Switches to a specific timer mode and resets it to idle.
 * @param {ReturnType<typeof createTimerState>} state
 * @param {'focus' | 'shortBreak' | 'longBreak'} mode
 */
export function switchMode(state, mode) {
  const nextMode = TIMER_MODES.includes(mode) ? mode : 'focus';
  return {
    ...state,
    mode: nextMode,
    status: 'idle',
    remainingMs: getModeDurationMs(state.durations, nextMode),
    endAtMs: null,
  };
}

/**
 * Updates configured durations and resets the clock when idle.
 * @param {ReturnType<typeof createTimerState>} state
 * @param {Partial<Record<'focus' | 'shortBreak' | 'longBreak', number>>} partial
 */
export function updateDurations(state, partial) {
  const durations = normalizeDurations({ ...state.durations, ...partial });
  if (state.status === 'idle') {
    return {
      ...state,
      durations,
      remainingMs: getModeDurationMs(durations, state.mode),
    };
  }
  return {
    ...state,
    durations,
  };
}

/**
 * Advances the timer against wall-clock `nowMs` and transitions phases on completion.
 * @param {ReturnType<typeof createTimerState>} state
 * @param {number} nowMs
 * @returns {{ state: ReturnType<typeof createTimerState>, completedMode: 'focus' | 'shortBreak' | 'longBreak' | null, completedDurationMin: number }}
 */
export function tickTimer(state, nowMs) {
  if (state.status !== 'running' || state.endAtMs === null) {
    return { state, completedMode: null, completedDurationMin: 0 };
  }

  const remaining = state.endAtMs - nowMs;
  if (remaining > 0) {
    return {
      state: { ...state, remainingMs: remaining },
      completedMode: null,
      completedDurationMin: 0,
    };
  }

  const completedMode = state.mode;
  const completedDurationMin = state.durations[completedMode];
  const nextFocusCount = completedMode === 'focus'
    ? state.completedFocusSessions + 1
    : state.completedFocusSessions;

  let nextMode = 'focus';
  if (completedMode === 'focus') {
    nextMode = nextFocusCount % 4 === 0 ? 'longBreak' : 'shortBreak';
  }

  return {
    completedMode,
    completedDurationMin,
    state: {
      ...state,
      mode: nextMode,
      status: 'idle',
      completedFocusSessions: nextFocusCount,
      remainingMs: getModeDurationMs(state.durations, nextMode),
      endAtMs: null,
    },
  };
}

/**
 * Formats milliseconds into `MM:SS` (ceiling seconds so remaining > 0 never displays `00:00`).
 * @param {number} ms
 * @returns {string}
 */
export function formatClock(ms) {
  const safeMs = Math.max(0, Number.isFinite(ms) ? ms : 0);
  const totalSeconds = Math.ceil(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
