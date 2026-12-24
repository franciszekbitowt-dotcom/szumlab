import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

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
} from '../src/core/timer.js';

describe('focus timer state machine', () => {
  it('starts, pauses without drift, and resumes accurately', () => {
    const base = 1_000_000;
    let state = createTimerState({ focus: 1, shortBreak: 5, longBreak: 15 });
    assert.equal(state.remainingMs, 60_000);

    state = startTimer(state, base);
    assert.equal(state.status, 'running');
    assert.equal(getRemainingMs(state, base + 15_000), 45_000);
    assert.equal(getProgress(state, base + 15_000), 0.25);

    state = pauseTimer(state, base + 15_000);
    assert.equal(state.status, 'paused');
    assert.equal(getRemainingMs(state, base + 99_000), 45_000);

    state = startTimer(state, base + 100_000);
    assert.equal(getRemainingMs(state, base + 115_000), 30_000);
  });

  it('transitions to long break every 4th completed focus session', () => {
    let state = createTimerState({ focus: 2, shortBreak: 1, longBreak: 3 });
    let now = 0;

    for (let i = 1; i <= 4; i += 1) {
      state = startTimer(state, now);
      now += 2 * 60_000;
      const done = tickTimer(state, now);
      assert.equal(done.completedMode, 'focus');
      assert.equal(done.completedDurationMin, 2);
      state = done.state;

      if (i < 4) {
        assert.equal(state.mode, 'shortBreak');
        state = startTimer(state, now);
        now += 60_000;
        const brk = tickTimer(state, now);
        assert.equal(brk.completedMode, 'shortBreak');
        assert.equal(brk.state.mode, 'focus');
        state = brk.state;
      } else {
        assert.equal(state.mode, 'longBreak');
        assert.equal(state.completedFocusSessions, 4);
      }
    }
  });

  it('resets, switches modes, and clamps custom durations', () => {
    let state = createTimerState({ focus: 25, shortBreak: 5, longBreak: 15 });
    state = startTimer(state, 1000);
    state = pauseTimer(state, 11000);
    state = resetTimer(state);
    assert.equal(state.status, 'idle');
    assert.equal(state.remainingMs, 25 * 60_000);

    state = updateDurations(state, { focus: 999, shortBreak: 0 });
    assert.equal(state.durations.focus, 120);
    assert.equal(state.durations.shortBreak, 1);

    state = switchMode(state, 'shortBreak');
    assert.equal(state.mode, 'shortBreak');
    assert.equal(state.remainingMs, 60_000);
  });

  it('formats remaining milliseconds cleanly with ceiling seconds', () => {
    assert.equal(formatClock(0), '00:00');
    assert.equal(formatClock(1), '00:01');
    assert.equal(formatClock(59_001), '01:00');
    assert.equal(formatClock(25 * 60_000), '25:00');
    assert.equal(formatClock(-500), '00:00');
  });
});
