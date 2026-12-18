import { setFatalError, clearFatalError, fatalError } from '../utils/fatalError.js';
import { householdDayKey, nowMs } from '../utils/householdTime.js';

const CALENDAR_ERROR_MSG = 'Calendar failed to load';
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Last good response per range, so a failed refresh keeps showing events.
const lastGood = new Map();

function revive(event) {
  return { ...event, start: new Date(event.start), end: new Date(event.end) };
}

/**
 * Calendar data for `days` household days starting at `fromKey` ("YYYY-MM-DD").
 * The server expands recurring events and adds household-time labels and day keys.
 * @returns {Promise<{ today: string|null, todayTheme: string, events: object[] }>}
 */
export async function getCalendarRange(fromKey, days) {
  const cacheKey = `${fromKey}|${days}`;
  try {
    const response = await fetch(`/api/calendar?from=${encodeURIComponent(fromKey)}&days=${days}`);
    if (!response.ok) {
      throw new Error(`Failed to fetch calendar: ${response.status} ${response.statusText}`);
    }
    const data = await response.json();
    const payload = { today: data.today, todayTheme: data.todayTheme, events: data.events.map(revive) };
    lastGood.set(cacheKey, payload);
    if (fatalError.value === CALENDAR_ERROR_MSG) clearFatalError();
    return payload;
  } catch (error) {
    console.error('Error fetching calendar events:', error);
    const previous = lastGood.get(cacheKey);
    if (previous) return previous;
    if (!lastGood.size) setFatalError(CALENDAR_ERROR_MSG);
    return { today: null, todayTheme: 'default', events: [] };
  }
}

/** Events that have not ended and start within the next `days` days. */
export async function getUpcomingEvents(days = 15) {
  const now = nowMs();
  const { events } = await getCalendarRange(householdDayKey(now), days + 1);
  const cutoff = now + days * MS_PER_DAY;
  return events.filter(event => event.end.getTime() > now && event.start.getTime() <= cutoff);
}
