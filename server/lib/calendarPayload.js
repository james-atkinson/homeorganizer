import {
  addLocalDays,
  allDaySpanDays,
  expandOccurrences,
  occursOnDay,
  startOfLocalDay
} from './calendarEvents.js';
import { resolveTodayHighlight, sanitizeTodayHighlightTheme } from './calendarTodayHighlight.js';
import { dayKey, formatClock } from './householdTime.js';

export const MAX_RANGE_DAYS = 62;

/** One occurrence, shaped for the display: instants plus household-time labels. */
function toEventPayload(occurrence, rangeDays) {
  const { isAllDay, start, end } = occurrence;
  return {
    id: occurrence.id,
    summary: occurrence.summary,
    location: occurrence.location,
    isAllDay,
    start: start.toISOString(),
    end: end.toISOString(),
    // Household dates (within the requested range) the event appears on.
    days: rangeDays.filter(day => occursOnDay(occurrence, day)).map(dayKey),
    startDay: dayKey(start),
    startLabel: isAllDay ? null : formatClock(start),
    endLabel: isAllDay || end <= start ? null : formatClock(end),
    spanDays: isAllDay ? allDaySpanDays(occurrence) : null
  };
}

/**
 * Calendar data for `days` household days starting at `rangeStart` (midnight).
 *
 * @param {{ events: object[], exceptions: object[] }} calendar from parseCalendar
 * @param {{ rangeStart: Date, days: number, now?: Date, holidayCountry?: string, holidayState?: string, holidayChecker?: object }} options
 */
export function buildCalendarPayload(calendar, { rangeStart, days, now = new Date(), ...holidayOptions }) {
  const rangeDays = [];
  for (let i = 0; i < days; i++) rangeDays.push(addLocalDays(rangeStart, i));
  const rangeEnd = addLocalDays(rangeStart, days);

  const events = expandOccurrences(calendar, rangeStart, rangeEnd)
    .map(occurrence => toEventPayload(occurrence, rangeDays));

  const todayStart = startOfLocalDay(now);
  const todayEvents = expandOccurrences(calendar, todayStart, addLocalDays(todayStart, 1));
  const todayTheme = sanitizeTodayHighlightTheme(resolveTodayHighlight(todayStart, todayEvents, holidayOptions));

  return {
    today: dayKey(now),
    todayTheme,
    events
  };
}
