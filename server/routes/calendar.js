import { Router } from 'express';
import { createCachedResource } from '../lib/cache.js';
import { parseCalendar } from '../lib/calendarEvents.js';
import { buildCalendarPayload, MAX_RANGE_DAYS } from '../lib/calendarPayload.js';
import { dateFromDayKey } from '../lib/householdTime.js';
import { fetchPublicUrl, upstreamFailure } from '../lib/http.js';

const CACHE_TTL_MS = 5 * 60 * 1000;

export async function fetchCalendarText(url) {
  const response = await fetchPublicUrl(url, { headers: { 'User-Agent': 'homeorganizer/1.0 (calendar)' } });
  return response.text();
}

function clampInteger(raw, fallback, min, max) {
  const parsed = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

export function createCalendarRoutes({ getConfig, timezone, fetchText = fetchCalendarText }) {
  const router = Router();

  // The feed is parsed once per refresh; a new URL in config.json gets a fresh cache.
  let cache = { url: null, resource: null };
  function calendarFor(url) {
    if (cache.url !== url) {
      cache = {
        url,
        resource: createCachedResource(async () => parseCalendar(await fetchText(url)), {
          ttlMs: CACHE_TTL_MS,
          // Log only the message: the private calendar URL must not reach the logs.
          onError: error => console.error('Calendar refresh failed:', error.message)
        })
      };
    }
    return cache.resource.get();
  }

  // GET /api/calendar?from=YYYY-MM-DD&days=N  (household dates)
  router.get('/calendar', async (req, res) => {
    const { calendar: settings } = getConfig();
    if (!settings.icsUrl) {
      return res.status(400).json({ error: 'Calendar URL not configured' });
    }
    const rangeStart = dateFromDayKey(req.query.from);
    if (!rangeStart) {
      return res.status(400).json({ error: 'from must be a YYYY-MM-DD date' });
    }
    const days = clampInteger(req.query.days, 35, 1, MAX_RANGE_DAYS);

    try {
      const calendar = await calendarFor(settings.icsUrl);
      res.json({
        generatedAt: Date.now(),
        timezone,
        ...buildCalendarPayload(calendar, {
          rangeStart,
          days,
          holidayCountry: settings.holidayCountry,
          holidayState: settings.holidayState
        })
      });
    } catch (error) {
      console.error('Error loading calendar:', error.message);
      const { status, message } = upstreamFailure(error, 'Failed to fetch calendar');
      res.status(status).json({ error: message });
    }
  });

  return router;
}
