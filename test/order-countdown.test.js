import test from 'node:test';
import assert from 'node:assert/strict';
import { formatOrderCountdown, orderRemainingSeconds, orderScheduledDelaySeconds } from '../src/lib/order-countdown.js';

test('order countdown uses actual start time and booked duration', () => {
  const startedAt = '2026-12-13T03:00:00.000Z';
  assert.equal(orderRemainingSeconds(startedAt, 2, Date.parse('2026-12-13T04:30:00.000Z')), 1800);
  assert.equal(orderRemainingSeconds(startedAt, 2, Date.parse('2026-12-13T05:00:00.000Z')), 0);
  assert.equal(formatOrderCountdown(90061), '25:01:01');
});

test('order countdown rejects invalid timestamps and durations', () => {
  assert.equal(orderRemainingSeconds('invalid', 2), null);
  assert.equal(orderRemainingSeconds('2026-12-13T03:00:00.000Z', 0), null);
  assert.equal(formatOrderCountdown(-1), null);
});

test('scheduled delay uses the WIB appointment time', () => {
  const now = Date.parse('2026-12-13T03:20:00.000Z');
  assert.equal(orderScheduledDelaySeconds('2026-12-13', '10:00', now), 1200);
  assert.equal(orderScheduledDelaySeconds('2026-12-13', '10:30', now), 0);
  assert.equal(orderScheduledDelaySeconds('bad-date', '10:00', now), null);
});
