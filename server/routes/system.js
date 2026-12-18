import { Router } from 'express';
import { toClientConfig } from '../../shared/config.js';
import { utcOffsetMinutes } from '../lib/householdTime.js';

export function createSystemRoutes({ getConfig, timezone }) {
  const router = Router();

  // Household time for the display: server clock, timezone and current UTC offset.
  // The Pi's Chromium 72 has outdated timezone rules, so it uses these instead.
  router.get('/time', (req, res) => {
    const now = new Date();
    res.json({ now: now.getTime(), timezone, utcOffsetMinutes: utcOffsetMinutes(now) });
  });

  // Only the settings the display uses; never keys, URLs or feed lists.
  router.get('/config', (req, res) => {
    res.json(toClientConfig(getConfig()));
  });

  return router;
}
