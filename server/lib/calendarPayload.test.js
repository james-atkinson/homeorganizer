import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCalendarPayload } from './calendarPayload.js';
import { parseCalendar } from './calendarEvents.js';

process.env.TZ = 'America/Denver';

const calendar = parseCalendar([
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:dinner',
  'SUMMARY:Dinner',
  'LOCATION:Home',
  'DTSTART:20261219T013000Z', // 18:30 MST Dec 18
  'DTEND:20261219T030000Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:trip',
  'SUMMARY:Trip',
  'DTSTART;VALUE=DATE:20261230',
  'DTEND;VALUE=DATE:20270102',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:dentist',
  'SUMMARY:Dentist checkup',
  'DTSTART:20261218T170000Z',
  'DTEND:20261218T180000Z',
  'END:VEVENT',
  'END:VCALENDAR'
].join('\r\n'));

const noHolidays = { holidayChecker: { isHoliday: () => false } };

test('events carry household day keys and time labels', () => {
  const payload = buildCalendarPayload(calendar, {
    rangeStart: new Date(2026, 11, 13),
    days: 7,
    now: new Date(2026, 11, 18, 9),
    ...noHolidays
  });
  const dinner = payload.events.find(e => e.summary === 'Dinner');
  assert.deepEqual(dinner.days, ['2026-12-18']);
  assert.equal(dinner.startDay, '2026-12-18');
  assert.equal(dinner.startLabel, '6:30 PM');
  assert.equal(dinner.endLabel, '8:00 PM');
  assert.equal(dinner.location, 'Home');
  assert.equal(dinner.start, '2026-12-19T01:30:00.000Z');
  assert.equal(dinner.spanDays, null);
  assert.equal('description' in dinner, false);
});

test('multi-day all-day events list only the days inside the range', () => {
  const payload = buildCalendarPayload(calendar, {
    rangeStart: new Date(2026, 11, 27),
    days: 7, // Dec 27 – Jan 2
    now: new Date(2026, 11, 18, 9),
    ...noHolidays
  });
  const trip = payload.events.find(e => e.summary === 'Trip');
  assert.deepEqual(trip.days, ['2026-12-30', '2026-12-31', '2027-01-01']);
  assert.equal(trip.spanDays, 3);
  assert.equal(trip.startLabel, null);
  assert.equal(payload.events.some(e => e.summary === 'Dinner'), false);
});

test('today and its highlight theme come from the household date', () => {
  const payload = buildCalendarPayload(calendar, {
    rangeStart: new Date(2026, 11, 27),
    days: 7,
    now: new Date(2026, 11, 18, 23, 30),
    ...noHolidays
  });
  assert.equal(payload.today, '2026-12-18');
  // Today's dentist event drives the theme even though it is outside the range.
  assert.equal(payload.todayTheme, 'dental');
});

test('public holidays come from the configured country', () => {
  const payload = buildCalendarPayload(calendar, {
    rangeStart: new Date(2026, 11, 20),
    days: 7,
    now: new Date(2026, 11, 25, 9),
    holidayCountry: 'CA'
  });
  assert.equal(payload.todayTheme, 'christmas');
});
