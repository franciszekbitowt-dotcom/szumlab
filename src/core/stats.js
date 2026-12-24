/**
 * Pure focus session statistics, streak calculation, and safe JSON import/export.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_STORED_SESSIONS = 1000;

/**
 * Converts a timestamp (ms) or Date into local `YYYY-MM-DD`.
 * @param {number | Date} value
 * @returns {string}
 */
export function toDayKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Validates and normalizes a single session record.
 * @param {unknown} raw
 * @returns {{ id: string, endedAt: number, durationMin: number, presetName: string } | null}
 */
export function normalizeSession(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const endedAt = Number(raw.endedAt);
  const durationMin = Math.round(Number(raw.durationMin));
  if (!Number.isFinite(endedAt) || endedAt <= 0) return null;
  if (!Number.isFinite(durationMin) || durationMin <= 0 || durationMin > 240) return null;

  const presetName = typeof raw.presetName === 'string'
    ? raw.presetName.trim().slice(0, 48)
    : '';
  const id = typeof raw.id === 'string' && raw.id.length > 0 && raw.id.length <= 64
    ? raw.id
    : `${endedAt}-${durationMin}`;

  return { id, endedAt, durationMin, presetName };
}

/**
 * Records a completed focus session immutably, keeping newest entries capped.
 * @param {Array<{ id: string, endedAt: number, durationMin: number, presetName?: string }>} sessions
 * @param {{ endedAt?: number, durationMin: number, presetName?: string, id?: string }} entry
 */
export function recordSession(sessions, entry) {
  const list = Array.isArray(sessions) ? sessions : [];
  const normalized = normalizeSession({
    id: entry?.id,
    endedAt: entry?.endedAt ?? Date.now(),
    durationMin: entry?.durationMin,
    presetName: entry?.presetName ?? '',
  });
  if (!normalized) return list.slice();

  const next = [...list, normalized].sort((a, b) => a.endedAt - b.endedAt);
  return next.slice(-MAX_STORED_SESSIONS);
}

/**
 * Aggregates focus minutes and session count for the last `n` local calendar days.
 * @param {Array<{ endedAt: number, durationMin: number }>} sessions
 * @param {number} n
 * @param {number} nowMs
 * @param {'pl' | 'en'} [lang]
 */
export function getLastNDays(sessions, n, nowMs, lang = 'pl') {
  const list = Array.isArray(sessions) ? sessions : [];
  const totalsByDay = new Map();

  for (const session of list) {
    const norm = normalizeSession(session);
    if (!norm) continue;
    const key = toDayKey(norm.endedAt);
    const prev = totalsByDay.get(key) ?? { minutes: 0, count: 0 };
    totalsByDay.set(key, {
      minutes: prev.minutes + norm.durationMin,
      count: prev.count + 1,
    });
  }

  const locale = lang === 'en' ? 'en-US' : 'pl-PL';
  const anchor = new Date(nowMs);
  anchor.setHours(12, 0, 0, 0);

  const days = [];
  for (let offset = n - 1; offset >= 0; offset -= 1) {
    const d = new Date(anchor.getTime() - offset * DAY_MS);
    const key = toDayKey(d);
    const bucket = totalsByDay.get(key) ?? { minutes: 0, count: 0 };
    const weekday = d.toLocaleDateString(locale, { weekday: 'short' }).replace('.', '');
    days.push({
      key,
      label: weekday,
      minutes: bucket.minutes,
      count: bucket.count,
      isToday: offset === 0,
    });
  }
  return days;
}

/**
 * Computes consecutive calendar days with at least one session.
 * Keeps streak alive if the user completed a session yesterday and hasn't finished one today yet.
 * @param {Array<{ endedAt: number, durationMin: number }>} sessions
 * @param {number} nowMs
 * @returns {number}
 */
export function calculateStreak(sessions, nowMs) {
  const list = Array.isArray(sessions) ? sessions : [];
  const activeDays = new Set();
  for (const session of list) {
    const norm = normalizeSession(session);
    if (norm) activeDays.add(toDayKey(norm.endedAt));
  }
  if (activeDays.size === 0) return 0;

  const cursor = new Date(nowMs);
  cursor.setHours(12, 0, 0, 0);

  if (!activeDays.has(toDayKey(cursor))) {
    cursor.setTime(cursor.getTime() - DAY_MS);
    if (!activeDays.has(toDayKey(cursor))) return 0;
  }

  let streak = 0;
  while (activeDays.has(toDayKey(cursor))) {
    streak += 1;
    cursor.setTime(cursor.getTime() - DAY_MS);
  }
  return streak;
}

/**
 * Calculates summary statistics for the UI dashboard.
 * @param {Array<{ endedAt: number, durationMin: number }>} sessions
 * @param {number} nowMs
 */
export function getTotals(sessions, nowMs) {
  const list = Array.isArray(sessions) ? sessions : [];
  const todayKey = toDayKey(nowMs);
  const weekDays = getLastNDays(list, 7, nowMs);
  const weekMinutes = weekDays.reduce((sum, day) => sum + day.minutes, 0);

  let totalMinutes = 0;
  let totalSessions = 0;
  let todayMinutes = 0;
  let todaySessions = 0;

  for (const session of list) {
    const norm = normalizeSession(session);
    if (!norm) continue;
    totalMinutes += norm.durationMin;
    totalSessions += 1;
    if (toDayKey(norm.endedAt) === todayKey) {
      todayMinutes += norm.durationMin;
      todaySessions += 1;
    }
  }

  return {
    totalMinutes,
    totalSessions,
    todayMinutes,
    todaySessions,
    weekMinutes,
    streak: calculateStreak(list, nowMs),
  };
}

/**
 * Serializes session stats for portable JSON backup.
 * @param {Array<{ id: string, endedAt: number, durationMin: number, presetName?: string }>} sessions
 * @returns {string}
 */
export function serializeStats(sessions) {
  const clean = (Array.isArray(sessions) ? sessions : [])
    .map(normalizeSession)
    .filter(Boolean);
  return JSON.stringify(
    {
      app: 'szumlab',
      version: 1,
      exportedAt: new Date().toISOString(),
      sessions: clean,
    },
    null,
    2
  );
}

/**
 * Parses an exported JSON backup and merges it safely with existing sessions.
 * @param {string} jsonText
 * @param {Array<{ id: string, endedAt: number, durationMin: number, presetName?: string }>} existing
 * @returns {{ sessions: Array<{ id: string, endedAt: number, durationMin: number, presetName: string }>, added: number } | null}
 */
export function parseAndMergeStats(jsonText, existing = []) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return null;
  }

  const incomingRaw = Array.isArray(parsed)
    ? parsed
    : (parsed && typeof parsed === 'object' && Array.isArray(parsed.sessions) ? parsed.sessions : null);

  if (!incomingRaw) return null;

  const byKey = new Map();
  for (const item of existing) {
    const norm = normalizeSession(item);
    if (norm) byKey.set(norm.id, norm);
  }

  let added = 0;
  for (const item of incomingRaw) {
    const norm = normalizeSession(item);
    if (!norm) continue;
    if (!byKey.has(norm.id)) {
      byKey.set(norm.id, norm);
      added += 1;
    }
  }

  const sessions = Array.from(byKey.values())
    .sort((a, b) => a.endedAt - b.endedAt)
    .slice(-MAX_STORED_SESSIONS);

  return { sessions, added };
}
