import ICAL from 'ical.js';

/**
 * Pure calendar helpers: parse an .ics feed, expand recurring events into
 * occurrences for a date range, and bucket occurrences into local days.
 * No browser APIs, so this runs (and is tested) in Node too.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;
// Upper bound on occurrences generated per recurring series per expansion, so
// a malformed rule (or a very old daily series) cannot stall the display.
const MAX_OCCURRENCES_PER_SERIES = 5000;

/** Local midnight at the start of the given date. */
export function startOfLocalDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Local midnight `days` calendar days after `date` (DST-safe). */
export function addLocalDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Whole calendar days between two dates' local midnights (DST-safe). */
export function localDaysBetween(from, to) {
  return Math.round((startOfLocalDay(to) - startOfLocalDay(from)) / MS_PER_DAY);
}

function isCancelled(event) {
  return String(event.component.getFirstPropertyValue('status') || '').toUpperCase() === 'CANCELLED';
}

/** @param {ICAL.Component} vevent */
function parseCategories(vevent) {
  const tokens = new Set();
  for (const prop of vevent.getAllProperties('categories')) {
    for (const value of prop.getValues()) {
      for (const piece of String(value).split(',')) {
        const token = piece.trim().toLowerCase();
        if (token) tokens.add(token);
      }
    }
  }
  return Array.from(tokens);
}

/**
 * Parse an .ics document.
 *
 * Registers the feed's VTIMEZONE definitions so TZID times convert to the
 * right instant, and pairs each edited occurrence (RECURRENCE-ID) with its own
 * series by UID. ical.js would otherwise attach every exception in the file to
 * every event.
 *
 * @param {string} icsText
 * @returns {{ events: ICAL.Event[], exceptions: ICAL.Event[] }}
 */
export function parseCalendar(icsText) {
  const root = new ICAL.Component(ICAL.parse(icsText));

  for (const vtimezone of root.getAllSubcomponents('vtimezone')) {
    ICAL.TimezoneService.register(vtimezone);
  }

  const vevents = root.getAllSubcomponents('vevent');
  const exceptionsByUid = new Map();
  for (const vevent of vevents) {
    if (!vevent.hasProperty('recurrence-id')) continue;
    const uid = vevent.getFirstPropertyValue('uid');
    if (!exceptionsByUid.has(uid)) exceptionsByUid.set(uid, []);
    exceptionsByUid.get(uid).push(vevent);
  }

  const events = [];
  const exceptions = [];
  for (const vevent of vevents) {
    if (vevent.hasProperty('recurrence-id')) {
      exceptions.push(new ICAL.Event(vevent, { exceptions: [] }));
    } else {
      const uid = vevent.getFirstPropertyValue('uid');
      events.push(new ICAL.Event(vevent, {
        exceptions: exceptionsByUid.get(uid) || [],
        strictExceptions: true
      }));
    }
  }
  return { events, exceptions };
}

function toOccurrence(item, startTime, endTime) {
  const start = startTime.toJSDate();
  let end = endTime.toJSDate();
  if (end < start) end = start;
  const uid = item.uid || item.summary || 'event';
  return {
    id: `${uid}|${start.toISOString()}`,
    uid,
    summary: item.summary || 'No Title',
    start,
    end,
    location: item.location || '',
    description: item.description || '',
    isAllDay: Boolean(startTime.isDate),
    categories: parseCategories(item.component)
  };
}

/** True when an occurrence overlaps [rangeStart, rangeEnd). Zero-length events count at their start. */
export function overlapsRange(occurrence, rangeStart, rangeEnd) {
  if (occurrence.start >= rangeEnd) return false;
  if (occurrence.end > rangeStart) return true;
  return occurrence.end.getTime() === occurrence.start.getTime() && occurrence.start >= rangeStart;
}

/**
 * Every occurrence that overlaps [rangeStart, rangeEnd), sorted by start.
 * Recurring series are expanded (EXDATEs skipped); edited occurrences appear at
 * their edited time, even if the original slot was outside the range.
 *
 * @param {{ events: ICAL.Event[], exceptions: ICAL.Event[] }} calendar from parseCalendar
 * @param {Date} rangeStart
 * @param {Date} rangeEnd exclusive
 */
export function expandOccurrences(calendar, rangeStart, rangeEnd) {
  const results = [];
  // ical.js compares floating times as if they were UTC, so stop iterating a
  // day past the range; overlapsRange() does the exact filtering on JS dates.
  const stopAfter = ICAL.Time.fromJSDate(new Date(rangeEnd.getTime() + MS_PER_DAY), true);
  const add = occurrence => {
    if (overlapsRange(occurrence, rangeStart, rangeEnd)) results.push(occurrence);
  };

  for (const event of calendar.events) {
    if (isCancelled(event)) continue;

    if (!event.isRecurring()) {
      add(toOccurrence(event, event.startDate, event.endDate));
      continue;
    }

    const iterator = event.iterator();
    for (let count = 0; count < MAX_OCCURRENCES_PER_SERIES; count++) {
      const next = iterator.next();
      if (!next || next.compare(stopAfter) >= 0) break;
      const details = event.getOccurrenceDetails(next);
      // Edited occurrences are added from calendar.exceptions below, at their new time.
      if (details.item !== event) continue;
      add(toOccurrence(event, details.startDate, details.endDate));
    }
  }

  for (const exception of calendar.exceptions) {
    if (isCancelled(exception)) continue;
    add(toOccurrence(exception, exception.startDate, exception.endDate));
  }

  return results.sort((a, b) => a.start - b.start);
}

/**
 * True when an occurrence falls on the local day starting at `dayStart`.
 * All-day events use their exclusive end date; a timed event ending exactly
 * at midnight does not spill into the next day.
 */
export function occursOnDay(occurrence, dayStart) {
  return overlapsRange(occurrence, dayStart, addLocalDays(dayStart, 1));
}

/** All-day events first, then timed events by start time. */
export function compareWithinDay(a, b) {
  if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
  if (a.isAllDay) return 0;
  return a.start - b.start;
}

/** Number of calendar days an all-day occurrence covers (at least 1). */
export function allDaySpanDays(occurrence) {
  return Math.max(1, localDaysBetween(occurrence.start, occurrence.end));
}
