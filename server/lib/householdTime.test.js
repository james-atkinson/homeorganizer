import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyHouseholdTimezone,
  dateFromDayKey,
  dayKey,
  formatClock,
  isValidTimezone,
  utcOffsetMinutes
} from './householdTime.js';

test('applyHouseholdTimezone switches the process timezone', () => {
  assert.equal(applyHouseholdTimezone('America/Denver'), 'America/Denver');
  assert.equal(utcOffsetMinutes(new Date('2026-12-10T12:00:00Z')), -420);
  assert.equal(utcOffsetMinutes(new Date('2026-07-10T12:00:00Z')), -360);
  // 03:30 UTC on Dec 11 is still Dec 10 in Denver.
  assert.equal(dayKey(new Date('2026-12-11T03:30:00Z')), '2026-12-10');
  assert.equal(formatClock(new Date('2026-12-11T03:30:00Z')), '8:30 PM');
});

test('applyHouseholdTimezone ignores unknown or empty names', () => {
  applyHouseholdTimezone('America/Denver');
  const warnings = [];
  assert.equal(applyHouseholdTimezone('Mars/Olympus_Mons', { warn: w => warnings.push(w) }), 'America/Denver');
  assert.equal(warnings.length, 1);
  assert.equal(applyHouseholdTimezone(''), 'America/Denver');
  assert.equal(applyHouseholdTimezone(undefined), 'America/Denver');
});

test('isValidTimezone', () => {
  assert.equal(isValidTimezone('America/Edmonton'), true);
  assert.equal(isValidTimezone('Nope/Nowhere'), false);
  assert.equal(isValidTimezone(42), false);
});

test('dateFromDayKey parses keys to household midnight and rejects bad ones', () => {
  applyHouseholdTimezone('America/Denver');
  const date = dateFromDayKey('2026-03-08'); // DST starts this day
  assert.equal(date.getHours(), 0);
  assert.equal(dayKey(date), '2026-03-08');
  assert.equal(dateFromDayKey('2026-02-30'), null);
  assert.equal(dateFromDayKey('2026-1-5'), null);
  assert.equal(dateFromDayKey(undefined), null);
});
