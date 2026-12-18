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
