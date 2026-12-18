import { setFatalError, clearFatalError, fatalError } from '../utils/fatalError.js';
import { expandOccurrences, parseCalendar } from '../utils/calendarEvents.js';

const CALENDAR_ERROR_MSG = 'Calendar failed to load';
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

let cachedCalendar = null;
let lastFetchTime = 0;
let inFlight = null;

async function fetchCalendar() {
  const response = await fetch('/api/calendar');
  if (!response.ok) {
    throw new Error(`Failed to fetch calendar: ${response.statusText}`);
  }
  return parseCalendar(await response.text());
}

/**
 * The parsed feed, refetched at most every five minutes. Concurrent callers
 * (month grid and upcoming list) share one request. On failure the last good
 * copy is kept; the error overlay only shows if there has never been one.
 */
async function loadCalendar() {
  if (cachedCalendar && Date.now() - lastFetchTime < CACHE_DURATION) {
    return cachedCalendar;
  }
  if (!inFlight) {
    inFlight = fetchCalendar()
      .then(calendar => {
        cachedCalendar = calendar;
        lastFetchTime = Date.now();
        if (fatalError.value === CALENDAR_ERROR_MSG) clearFatalError();
        return calendar;
      })
      .catch(error => {
        console.error('Error fetching calendar events:', error);
        if (!cachedCalendar) setFatalError(CALENDAR_ERROR_MSG);
        return cachedCalendar;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

/** Occurrences (recurring series expanded) overlapping [start, end), sorted by start. */
export async function getEventsInRange(start, end) {
  const calendar = await loadCalendar();
  return calendar ? expandOccurrences(calendar, start, end) : [];
}

/** Occurrences that have not ended yet and start within the next `days` days. */
export async function getUpcomingEvents(days = 15) {
  const now = new Date();
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() + days);
  const events = await getEventsInRange(now, cutoff);
  return events.filter(event => event.end > now);
}
