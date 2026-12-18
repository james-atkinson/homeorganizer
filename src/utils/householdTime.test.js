import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToKey,
  dayOfMonth,
  daysBetweenKeys,
  firstOfMonthKey,
  formatClock,
  formatDayKey,
  formatLongDate,
  householdDayKey,
  lastOfMonthKey,
  nowMs,
  setHouseholdTime,
  weekdayOfKey
} from './householdTime.js';

// The browser's own timezone must not matter: pretend it is Tokyo while the
// household (per the server) is UTC-6.
process.env.TZ = 'Asia/Tokyo';

test('household day and clock follow the server offset, not the browser timezone', () => {
  setHouseholdTime({ now: Date.UTC(2026, 11, 19, 4, 52), utcOffsetMinutes: -360 }, Date.UTC(2026, 11, 19, 4, 52));
  const instant = Date.UTC(2026, 11, 19, 4, 52); // 22:52 on Dec 18 at UTC-6
  assert.equal(householdDayKey(instant), '2026-12-18');
  assert.equal(formatClock(instant), '10:52 PM');
  assert.equal(formatLongDate(instant), 'Friday, December 18');
});

test('nowMs corrects for a browser clock that is off', () => {
  const clientNow = Date.now();
  setHouseholdTime({ now: clientNow + 90_000, utcOffsetMinutes: -360 }, clientNow);
  const skew = nowMs() - Date.now();
  assert.ok(Math.abs(skew - 90_000) < 50, `skew was ${skew}`);
  setHouseholdTime({ now: Date.now(), utcOffsetMinutes: -360 });
});

test('partial or bad sync data keeps previous values', () => {
  setHouseholdTime({ now: Date.UTC(2026, 6, 1), utcOffsetMinutes: -360 }, Date.UTC(2026, 6, 1));
  setHouseholdTime({ now: 'nope', utcOffsetMinutes: undefined });
  assert.equal(householdDayKey(Date.UTC(2026, 6, 1, 3)), '2026-06-30');
});

test('day-key arithmetic', () => {
  assert.equal(addDaysToKey('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysToKey('2026-03-01', -1), '2026-02-28');
  assert.equal(addDaysToKey('2026-03-07', 2), '2026-03-09'); // across a DST change
  assert.equal(daysBetweenKeys('2026-12-18', '2026-12-21'), 3);
  assert.equal(daysBetweenKeys('2026-12-21', '2026-12-18'), -3);
  assert.equal(weekdayOfKey('2026-12-18'), 5); // Friday
  assert.equal(dayOfMonth('2026-12-08'), 8);
  assert.equal(firstOfMonthKey('2026-12-18'), '2026-12-01');
  assert.equal(lastOfMonthKey('2026-02-10'), '2026-02-28');
  assert.equal(lastOfMonthKey('2028-02-10'), '2028-02-29');
  assert.equal(formatDayKey('2026-12-01', { month: 'long', year: 'numeric' }), 'December 2026');
  assert.equal(formatDayKey('2026-12-01', { month: 'short' }), 'Dec');
});
