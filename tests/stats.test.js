import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  calculateStreak,
  getLastNDays,
  getTotals,
  parseAndMergeStats,
  recordSession,
  serializeStats,
  toDayKey,
} from '../src/core/stats.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('focus statistics and backups', () => {
  it('computes totals, weekly buckets, and active streaks', () => {
    const anchor = new Date(2026, 11, 24, 15, 0, 0).getTime();
    let sessions = [];
    sessions = recordSession(sessions, { id: 's1', endedAt: anchor, durationMin: 25 });
    sessions = recordSession(sessions, { id: 's2', endedAt: anchor - 3_600_000, durationMin: 15 });
    sessions = recordSession(sessions, { id: 's3', endedAt: anchor - DAY_MS, durationMin: 30 });
    sessions = recordSession(sessions, { id: 's4', endedAt: anchor - 2 * DAY_MS, durationMin: 20 });
    // Gap at day -3 breaks streak before day -4
    sessions = recordSession(sessions, { id: 's5', endedAt: anchor - 4 * DAY_MS, durationMin: 45 });

    const totals = getTotals(sessions, anchor);
    assert.equal(totals.todayMinutes, 40);
    assert.equal(totals.todaySessions, 2);
    assert.equal(totals.weekMinutes, 135);
    assert.equal(totals.totalSessions, 5);
    assert.equal(totals.streak, 3);

    const last7 = getLastNDays(sessions, 7, anchor, 'pl');
    assert.equal(last7.length, 7);
    assert.equal(last7[6].key, toDayKey(anchor));
    assert.equal(last7[6].minutes, 40);
    assert.equal(last7[6].isToday, true);
  });

  it('keeps streak alive if yesterday had a session and today is still empty', () => {
    const anchor = new Date(2026, 11, 24, 9, 0, 0).getTime();
    const sessions = [
      { id: 'y1', endedAt: anchor - DAY_MS, durationMin: 25 },
      { id: 'y2', endedAt: anchor - 2 * DAY_MS, durationMin: 25 },
    ];
    assert.equal(calculateStreak(sessions, anchor), 2);
  });

  it('exports, validates, and deduplicates imported JSON backups', () => {
    const existing = [
      { id: 'a1', endedAt: 1_700_000_000_000, durationMin: 25, presetName: 'Focus' },
    ];
    const backup = serializeStats([
      ...existing,
      { id: 'a2', endedAt: 1_700_000_500_000, durationMin: 30, presetName: 'Ocean' },
      { id: 'bad', endedAt: -10, durationMin: 999 },
    ]);

    const merged = parseAndMergeStats(backup, existing);
    assert.ok(merged);
    assert.equal(merged.added, 1);
    assert.equal(merged.sessions.length, 2);

    assert.equal(parseAndMergeStats('{broken json', existing), null);
    assert.equal(parseAndMergeStats('{"nope": true}', existing), null);
  });
});
