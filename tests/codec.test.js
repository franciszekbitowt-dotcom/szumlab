import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildShareHash, decodeMix, encodeMix, sanitizeName } from '../src/core/codec.js';
import { createEmptyMix, normalizeMix } from '../src/data/channels.js';

describe('mix URL codec', () => {
  it('round-trips volumes, stereo pan, and Polish preset name', () => {
    const mix = createEmptyMix();
    mix.rain = { volume: 65, pan: -24 };
    mix.fireplace = { volume: 40, pan: 0 };
    mix.pad = { volume: 18, pan: 35 };

    const token = encodeMix(mix, 'Burza o północy');
    assert.equal(token.startsWith('v1:'), true);

    const decoded = decodeMix(buildShareHash(mix, 'Burza o północy'));
    assert.ok(decoded);
    assert.equal(decoded.name, 'Burza o północy');
    assert.deepEqual(decoded.mix.rain, { volume: 65, pan: -24 });
    assert.deepEqual(decoded.mix.fireplace, { volume: 40, pan: 0 });
    assert.deepEqual(decoded.mix.pad, { volume: 18, pan: 35 });
    assert.deepEqual(decoded.mix.ocean, { volume: 0, pan: 0 });
  });

  it('omits muted channels and center pan', () => {
    const mix = normalizeMix({ rain: { volume: 50, pan: 0 }, ocean: { volume: 0, pan: 30 } });
    assert.equal(encodeMix(mix), 'v1:rain=50');
  });

  it('clamps out-of-range values and strips malformed tokens', () => {
    const clamped = decodeMix('#mix=v1:rain=999~-190,wind=30~200');
    assert.ok(clamped);
    assert.deepEqual(clamped.mix.rain, { volume: 100, pan: -100 });
    assert.deepEqual(clamped.mix.wind, { volume: 30, pan: 100 });

    assert.equal(decodeMix('invalid'), null);
    assert.equal(decodeMix('#mix=v2:rain=50'), null);
    assert.equal(decodeMix('#mix=v1:rain=abc'), null);
    assert.equal(decodeMix('#mix=v1:unknown=40'), null);
    assert.equal(decodeMix('#mix=v1:rain=50|%E0%A4%A'), null);
  });

  it('allows an intentionally empty mix', () => {
    const empty = decodeMix('#mix=v1:');
    assert.ok(empty);
    assert.equal(empty.name, '');
    assert.equal(empty.mix.rain.volume, 0);
  });

  it('sanitizes whitespace and caps preset name length', () => {
    assert.equal(sanitizeName('  Nocny   deszcz  '), 'Nocny deszcz');
    assert.equal(sanitizeName('x'.repeat(80)).length, 40);
  });
});
