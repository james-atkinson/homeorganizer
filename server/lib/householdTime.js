/**
 * Household time. The server process runs in the household's timezone
 * (config `timezone`, applied once at startup), so "local" Date methods here
 * mean household time. Node's timezone data is current, unlike the display
 * Pi's Chromium 72, so the browser is given ready-made labels, day keys and
 * the current UTC offset instead of relying on its own timezone rules.
 */

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidTimezone(timezone) {
  if (typeof timezone !== 'string' || !timezone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Run this process in `timezone` (an IANA name such as "America/Edmonton").
 * Falls back to the system timezone when it is missing or unknown.
 * @returns {string} the effective timezone
 */
export function applyHouseholdTimezone(timezone, { warn = console.warn } = {}) {
  if (timezone != null && timezone !== '') {
    if (isValidTimezone(timezone)) {
      process.env.TZ = timezone;
    } else {
      warn(`Unknown timezone "${timezone}" in config.json; using the system timezone.`);
    }
  }
  return currentTimezone();
}

const UTC_ZONES = /^(UTC|GMT|Etc\/(UTC|GMT|Universal|Zulu)|Universal|Zulu)$/i;

/**
 * A startup warning when no household timezone is configured and the server
 * runs on UTC (normal for servers): every time on the display would be off.
 * @returns {string|null}
 */
export function missingTimezoneWarning(configured, effective) {
  if (configured || !UTC_ZONES.test(effective ?? '')) return null;
  return `WARNING: no "timezone" in config.json and the server clock is ${effective}, ` +
    'so the clock and calendar will show UTC times. Add e.g. "timezone": "America/Edmonton" ' +
    'to config.json and restart the service.';
}

export function currentTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Minutes east of UTC at `date` in household time (e.g. -360 for UTC-6). */
export function utcOffsetMinutes(date = new Date()) {
  return -date.getTimezoneOffset();
}

const pad = n => String(n).padStart(2, '0');

/** Household calendar date of `date` as "YYYY-MM-DD". */
export function dayKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Household midnight for a "YYYY-MM-DD" key, or null if the key is malformed. */
export function dateFromDayKey(key) {
  const match = DAY_KEY.exec(String(key ?? ''));
  if (!match) return null;
  const [, y, m, d] = match.map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

/** "9:05 PM" in household time. */
export function formatClock(date) {
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}
