import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addLocalDays,
  allDaySpanDays,
  compareWithinDay,
  expandOccurrences,
  occursOnDay,
  parseCalendar
} from './calendarEvents.js';

// Mountain time with DST. America/Denver is used rather than America/Edmonton
// because Alberta stopped changing clocks in Nov 2026 (tzdata 2026e), so
// Edmonton's rules differ between Node versions. Node applies a runtime TZ change.
process.env.TZ = 'America/Denver';

const VTIMEZONE_DENVER = `BEGIN:VTIMEZONE
TZID:America/Denver
BEGIN:DAYLIGHT
TZOFFSETFROM:-0700
TZOFFSETTO:-0600
TZNAME:MDT
DTSTART:19700308T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:-0600
TZOFFSETTO:-0700
TZNAME:MST
DTSTART:19701101T020000
RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU
END:STANDARD
END:VTIMEZONE`;

const VTIMEZONE_TORONTO = `BEGIN:VTIMEZONE
TZID:America/Toronto
BEGIN:DAYLIGHT
TZOFFSETFROM:-0500
TZOFFSETTO:-0400
TZNAME:EDT
DTSTART:19700308T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:-0400
TZOFFSETTO:-0500
TZNAME:EST
DTSTART:19701101T020000
RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU
END:STANDARD
END:VTIMEZONE`;

function ics(...parts) {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//test//EN', ...parts, 'END:VCALENDAR']
    .join('\n')
    .replace(/\n/g, '\r\n');
}

function vevent(fields) {
  return ['BEGIN:VEVENT', ...Object.entries(fields).map(([k, v]) => `${k}:${v}`), 'END:VEVENT'].join('\n');
}

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const DEC_2026 = [local(2026, 12, 1), local(2027, 1, 1)];

function expand(text, [start, end] = DEC_2026) {
  return expandOccurrences(parseCalendar(text), start, end);
}

describe('timed events land on their local day', () => {
  test('an evening event stored in UTC stays on its local date', () => {
    // 18:30 MST on Dec 18 is 01:30 UTC on Dec 19.
    const [event] = expand(ics(vevent({ UID: 'dinner', SUMMARY: 'Dinner', DTSTART: '20261219T013000Z', DTEND: '20261219T030000Z' })));
    assert.equal(event.start.getDate(), 18);
    assert.equal(occursOnDay(event, local(2026, 12, 18)), true);
    assert.equal(occursOnDay(event, local(2026, 12, 19)), false);
  });

  test('TZID times use the feed\'s timezone definitions, not the display\'s', () => {
    const [event] = expand(ics(
      VTIMEZONE_TORONTO,
      vevent({ UID: 'call', SUMMARY: 'Call', 'DTSTART;TZID=America/Toronto': '20261210T090000', 'DTEND;TZID=America/Toronto': '20261210T100000' })
    ));
    // 09:00 in Toronto is 07:00 in Denver.
    assert.equal(event.start.getHours(), 7);
  });

  test('an event ending exactly at midnight does not spill into the next day', () => {
    const [event] = expand(ics(vevent({ UID: 'late', SUMMARY: 'Late', 'DTSTART;TZID=America/Denver': '20261205T220000', 'DTEND;TZID=America/Denver': '20261206T000000' }), VTIMEZONE_DENVER));
    assert.equal(occursOnDay(event, local(2026, 12, 5)), true);
    assert.equal(occursOnDay(event, local(2026, 12, 6)), false);
  });

  test('a zero-length event appears on its day', () => {
    const [event] = expand(ics(vevent({ UID: 'ping', SUMMARY: 'Reminder', DTSTART: '20261210T160000Z', DTEND: '20261210T160000Z' })));
    assert.equal(occursOnDay(event, local(2026, 12, 10)), true);
  });

  test('an overnight event shows on both days', () => {
    const [event] = expand(ics(VTIMEZONE_DENVER, vevent({ UID: 'shift', SUMMARY: 'Night shift', 'DTSTART;TZID=America/Denver': '20261211T220000', 'DTEND;TZID=America/Denver': '20261212T060000' })));
    assert.equal(occursOnDay(event, local(2026, 12, 11)), true);
    assert.equal(occursOnDay(event, local(2026, 12, 12)), true);
    assert.equal(occursOnDay(event, local(2026, 12, 13)), false);
  });
});

describe('all-day events', () => {
  test('a multi-day event covers each day up to its exclusive end, across months', () => {
    const [event] = expand(ics(vevent({ UID: 'trip', SUMMARY: 'Trip', 'DTSTART;VALUE=DATE': '20261228', 'DTEND;VALUE=DATE': '20270102' })), [local(2026, 12, 27), local(2027, 1, 10)]);
    assert.equal(event.isAllDay, true);
    assert.equal(allDaySpanDays(event), 5);
    assert.equal(occursOnDay(event, local(2026, 12, 27)), false);
    assert.equal(occursOnDay(event, local(2026, 12, 28)), true);
    assert.equal(occursOnDay(event, local(2027, 1, 1)), true);
    assert.equal(occursOnDay(event, local(2027, 1, 2)), false);
  });

  test('an event that started last month still shows this month', () => {
    const events = expand(ics(vevent({ UID: 'trip', SUMMARY: 'Trip', 'DTSTART;VALUE=DATE': '20261128', 'DTEND;VALUE=DATE': '20261203' })));
    assert.equal(events.length, 1);
    assert.equal(occursOnDay(events[0], local(2026, 12, 2)), true);
  });

  test('an all-day event without DTEND lasts one day', () => {
    const [event] = expand(ics(vevent({ UID: 'day', SUMMARY: 'Day', 'DTSTART;VALUE=DATE': '20261215' })));
    assert.equal(allDaySpanDays(event), 1);
    assert.equal(occursOnDay(event, local(2026, 12, 16)), false);
  });
});

describe('recurring events', () => {
  const weekly = ics(
    VTIMEZONE_DENVER,
    vevent({
      UID: 'swim',
      SUMMARY: 'Swimming',
      'DTSTART;TZID=America/Denver': '20260105T170000',
      'DTEND;TZID=America/Denver': '20260105T180000',
      RRULE: 'FREQ=WEEKLY;BYDAY=MO',
      'EXDATE;TZID=America/Denver': '20261214T170000'
    }),
    // Dec 7 moved to Tuesday Dec 8 at 18:00.
    vevent({
      UID: 'swim',
      SUMMARY: 'Swimming (moved)',
      'RECURRENCE-ID;TZID=America/Denver': '20261207T170000',
      'DTSTART;TZID=America/Denver': '20261208T180000',
      'DTEND;TZID=America/Denver': '20261208T190000'
    }),
    // Dec 21 cancelled.
    vevent({
      UID: 'swim',
      SUMMARY: 'Swimming',
      STATUS: 'CANCELLED',
      'RECURRENCE-ID;TZID=America/Denver': '20261221T170000',
      'DTSTART;TZID=America/Denver': '20261221T170000',
      'DTEND;TZID=America/Denver': '20261221T180000'
    })
  );

  test('expands a weekly series, skipping EXDATEs and cancelled occurrences', () => {
    const days = expand(weekly).map(e => `${e.start.getDate()}@${e.start.getHours()}`);
    // Mondays in Dec 2026: 7 (moved to 8th), 14 (EXDATE), 21 (cancelled), 28.
    assert.deepEqual(days, ['8@18', '28@17']);
  });

  test('an edited occurrence keeps its own details and is not duplicated', () => {
    const moved = expand(weekly).find(e => e.start.getDate() === 8);
    assert.equal(moved.summary, 'Swimming (moved)');
    assert.equal(expand(weekly, [local(2026, 12, 7), local(2026, 12, 8)]).length, 0);
  });

  test('an occurrence moved into the range from outside it is included', () => {
    const text = ics(
      VTIMEZONE_DENVER,
      vevent({ UID: 'club', SUMMARY: 'Club', 'DTSTART;TZID=America/Denver': '20260107T190000', 'DTEND;TZID=America/Denver': '20260107T200000', RRULE: 'FREQ=WEEKLY;BYDAY=WE;UNTIL=20270201T000000Z' }),
      // The Jan 6 2027 meeting was pulled forward to Dec 30.
      vevent({ UID: 'club', SUMMARY: 'Club', 'RECURRENCE-ID;TZID=America/Denver': '20270106T190000', 'DTSTART;TZID=America/Denver': '20261230T120000', 'DTEND;TZID=America/Denver': '20261230T130000' })
    );
    const dec30 = expand(text, [local(2026, 12, 30), local(2026, 12, 31)]).map(e => e.start.getHours());
    assert.deepEqual(dec30, [12, 19]);
  });

  test('an exception is only applied to the series with the same UID', () => {
    const text = ics(
      VTIMEZONE_DENVER,
      vevent({ UID: 'a', SUMMARY: 'A', 'DTSTART;TZID=America/Denver': '20261207T170000', 'DTEND;TZID=America/Denver': '20261207T180000', RRULE: 'FREQ=WEEKLY;COUNT=2' }),
      vevent({ UID: 'b', SUMMARY: 'B', 'DTSTART;TZID=America/Denver': '20261207T170000', 'DTEND;TZID=America/Denver': '20261207T180000', RRULE: 'FREQ=WEEKLY;COUNT=2' }),
      vevent({ UID: 'b', SUMMARY: 'B moved', 'RECURRENCE-ID;TZID=America/Denver': '20261207T170000', 'DTSTART;TZID=America/Denver': '20261209T170000', 'DTEND;TZID=America/Denver': '20261209T180000' })
    );
    const summaries = expand(text).map(e => `${e.summary} ${e.start.getDate()}`);
    assert.deepEqual(summaries, ['A 7', 'B moved 9', 'A 14', 'B 14']);
  });

  test('a yearly all-day birthday from years ago appears this year', () => {
    const text = ics(vevent({ UID: 'bday', SUMMARY: "Sam's birthday", 'DTSTART;VALUE=DATE': '20101212', 'DTEND;VALUE=DATE': '20101213', RRULE: 'FREQ=YEARLY' }));
    const [event] = expand(text);
    assert.equal(event.start.getFullYear(), 2026);
    assert.equal(event.start.getDate(), 12);
    assert.equal(event.isAllDay, true);
  });

  test('local time holds across a DST change', () => {
    const text = ics(VTIMEZONE_DENVER, vevent({ UID: 'yoga', SUMMARY: 'Yoga', 'DTSTART;TZID=America/Denver': '20260302T090000', 'DTEND;TZID=America/Denver': '20260302T100000', RRULE: 'FREQ=WEEKLY;COUNT=3' }));
    const hours = expand(text, [local(2026, 3, 1), local(2026, 3, 31)]).map(e => e.start.getHours());
    assert.deepEqual(hours, [9, 9, 9]); // Mar 2, Mar 9 (after the Mar 8 change), Mar 16
  });

  test('every occurrence gets a unique id', () => {
    const ids = expand(weekly, [local(2026, 1, 1), local(2027, 1, 1)]).map(e => e.id);
    assert.ok(ids.length > 40);
    assert.equal(new Set(ids).size, ids.length);
  });
});

test('categories are parsed and normalized', () => {
  const [event] = expand(ics(vevent({ UID: 'c', SUMMARY: 'Pay bill', DTSTART: '20261210T160000Z', DTEND: '20261210T170000Z', CATEGORIES: 'Reminder, Chores' })));
  assert.deepEqual(event.categories, ['reminder', 'chores']);
});

test('compareWithinDay puts all-day events first, then by time', () => {
  const ev = (isAllDay, hour) => ({ isAllDay, start: local(2026, 12, 10, hour) });
  const sorted = [ev(false, 15), ev(true, 0), ev(false, 9)].sort(compareWithinDay);
  assert.deepEqual(sorted.map(e => (e.isAllDay ? 'all' : e.start.getHours())), ['all', 9, 15]);
});

test('addLocalDays stays on local midnight across DST', () => {
  const next = addLocalDays(local(2026, 3, 7), 1);
  assert.equal(next.getDate(), 8);
  assert.equal(next.getHours(), 0);
  assert.equal(addLocalDays(local(2026, 3, 8), 1).getHours(), 0);
});
