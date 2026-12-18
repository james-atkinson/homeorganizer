import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  applyHouseholdTimezone,
  dateFromDayKey,
  dayKey,
  formatClock,
  isValidTimezone,
  missingTimezoneWarning,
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

test('missingTimezoneWarning only fires on a UTC server with no timezone set', () => {
  assert.match(missingTimezoneWarning(null, 'UTC'), /no "timezone" in config\.json/);
  assert.match(missingTimezoneWarning(undefined, 'Etc/UTC'), /UTC times/);
  assert.equal(missingTimezoneWarning('America/Edmonton', 'America/Edmonton'), null);
  assert.equal(missingTimezoneWarning(null, 'America/Edmonton'), null);
});

test('a UTC server shows household times once timezone is configured', () => {
  // Like the Ubuntu server: the process starts in UTC, every module is
  // imported, then config.json's timezone is applied at startup.
  const script = `
    const { parseCalendar } = await import('./calendarEvents.js');
    const { buildCalendarPayload } = await import('./calendarPayload.js');
    const time = await import('./householdTime.js');
    const before = time.currentTimezone();
    const zone = time.applyHouseholdTimezone('America/Edmonton');
    const calendar = parseCalendar([
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Appointment',
      'DTSTART:20261218T164900Z', 'DTEND:20261218T174900Z', 'END:VEVENT', 'END:VCALENDAR'
    ].join('\\r\\n'));
    const now = new Date('2026-12-18T16:49:00Z');
    const payload = buildCalendarPayload(calendar, {
      rangeStart: time.dateFromDayKey('2026-12-18'), days: 1, now,
      holidayChecker: { isHoliday: () => false }
    });
    const [event] = payload.events;
    console.log(JSON.stringify({ before, zone, clock: time.formatClock(now), offset: time.utcOffsetMinutes(now),
      today: payload.today, startDay: event.startDay, startLabel: event.startLabel }));
  `;
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: new URL('.', import.meta.url),
    env: { ...process.env, TZ: 'UTC' },
    encoding: 'utf8'
  });
  assert.deepEqual(JSON.parse(output), {
    before: 'UTC',
    zone: 'America/Edmonton',
    clock: '10:49 AM',
    offset: -360,
    today: '2026-12-18',
    startDay: '2026-12-18',
    startLabel: '10:49 AM'
  });
});
