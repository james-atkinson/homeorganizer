/**
 * Household time for the display.
 *
 * The Pi's Chromium 72 ships timezone rules from around 2018 (it still thinks
 * Alberta changes clocks), and the Pi's own clock may drift. So "now" and the
 * household UTC offset come from the server (/api/time), and every date here is
 * computed from those, never from the browser's timezone. Formatting uses UTC
 * getters / timeZone: 'UTC' on a Date shifted by the household offset.
 *
 * Calendar dates are "YYYY-MM-DD" day keys, handled with plain date math.
 */

const SYNC_INTERVAL_MS = 10 * 60 * 1000;
const SYNC_TIMEOUT_MS = 5000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Until the first sync, fall back to the browser's own clock and offset.
let clockSkewMs = 0;
let offsetMinutes = -new Date().getTimezoneOffset();

/** Apply a /api/time response received when the browser clock read `clientNow`. */
export function setHouseholdTime({ now, utcOffsetMinutes }, clientNow = Date.now()) {
  if (Number.isFinite(now)) clockSkewMs = now - clientNow;
  if (Number.isFinite(utcOffsetMinutes)) offsetMinutes = utcOffsetMinutes;
}

/** Fetch /api/time once. Never rejects; on failure the previous values stay. */
export function syncHouseholdTime() {
  const started = Date.now();
  const request = fetch('/api/time')
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(data => {
      // Assume the server read its clock halfway through the round trip.
      const received = Date.now();
      setHouseholdTime(data, received - (received - started) / 2);
    });
  const timeout = new Promise((resolve, reject) => {
    setTimeout(() => reject(new Error('timed out')), SYNC_TIMEOUT_MS);
  });
  return Promise.race([request, timeout]).catch(error => {
    console.warn('Household time sync failed:', error.message);
  });
}

/** Sync now and every 10 minutes (picks up DST changes and clock drift). */
export function startHouseholdTimeSync() {
  setInterval(syncHouseholdTime, SYNC_INTERVAL_MS);
  return syncHouseholdTime();
}

/** Current instant (ms since epoch), corrected to the server's clock. */
export function nowMs() {
  return Date.now() + clockSkewMs;
}

/** A Date whose UTC fields read as household wall-clock time at `instantMs`. */
function wallClock(instantMs) {
  return new Date(instantMs + offsetMinutes * 60 * 1000);
}

const pad = n => (n < 10 ? `0${n}` : String(n));

function keyFromUtcDate(date) {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function utcDateFromKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Household date of `instantMs` (default: now) as "YYYY-MM-DD". */
export function householdDayKey(instantMs = nowMs()) {
  return keyFromUtcDate(wallClock(instantMs));
}

/** "9:05 PM" in household time. */
export function formatClock(instantMs = nowMs()) {
  return wallClock(instantMs).toLocaleTimeString('en-US', {
    timeZone: 'UTC', hour: 'numeric', minute: '2-digit', hour12: true
  });
}

/** "Friday, December 18" in household time. */
export function formatLongDate(instantMs = nowMs()) {
  return wallClock(instantMs).toLocaleDateString('en-US', {
    timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric'
  });
}

// --- Day-key arithmetic (no timezones involved) ---

export function addDaysToKey(key, days) {
  return keyFromUtcDate(new Date(utcDateFromKey(key).getTime() + days * MS_PER_DAY));
}

/** Whole days from `fromKey` to `toKey` (negative if earlier). */
export function daysBetweenKeys(fromKey, toKey) {
  return Math.round((utcDateFromKey(toKey) - utcDateFromKey(fromKey)) / MS_PER_DAY);
}

/** 0 = Sunday … 6 = Saturday */
export function weekdayOfKey(key) {
  return utcDateFromKey(key).getUTCDay();
}

export function dayOfMonth(key) {
  return Number(key.slice(8, 10));
}

/** "YYYY-MM-01" for the month containing `key`. */
export function firstOfMonthKey(key) {
  return `${key.slice(0, 8)}01`;
}

/** Last day of the month containing `key`. */
export function lastOfMonthKey(key) {
  const [y, m] = key.split('-').map(Number);
  return keyFromUtcDate(new Date(Date.UTC(y, m, 0)));
}

/** Format a day key with toLocaleDateString options, e.g. { month: 'short' }. */
export function formatDayKey(key, options) {
  return utcDateFromKey(key).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
}
