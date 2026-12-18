import express from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createCalendarRoutes } from './routes/calendar.js';
import { createNetworkRoutes } from './routes/network.js';
import { createNewsRoutes } from './routes/news.js';
import { createSystemRoutes } from './routes/system.js';
import { createWallpaperRoutes } from './routes/wallpapers.js';
import { createWeatherRoutes } from './routes/weather.js';

const BUILD_REQUIRED_PAGE = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Build required</title></head>'
  + '<body style="font-family:sans-serif;padding:2rem;max-width:40em;">'
  + '<h1>Build required</h1><p>No built app found. From the project directory run:</p><pre>pnpm run build</pre>'
  + '<p>Then restart the server.</p><p>On a fresh server, <code>./deploy/install-ubuntu.sh</code> does both.</p></body></html>';

/**
 * The Express app: API routes under /api, the built display from `distPath`,
 * and an SPA fallback. Upstream fetchers can be replaced for tests via `services`.
 *
 * @param {{
 *   getConfig: () => object,
 *   timezone: string,
 *   monitor: { getStatus: () => object },
 *   distPath: string,
 *   services?: { fetchCalendarText?: Function, fetchFeedText?: Function, buildWallpaperPool?: Function, loadWeather?: Function }
 * }} options
 * @returns {{ app: import('express').Express, warm: () => void, hasBuild: boolean }}
 */
export function createApp({ getConfig, timezone, monitor, distPath, services = {} }) {
  const app = express();
  app.disable('x-powered-by');

  const news = createNewsRoutes({ getConfig, fetchText: services.fetchFeedText });
  const wallpapers = createWallpaperRoutes({ getConfig, buildPool: services.buildWallpaperPool });

  // Secrets live in config.json at the project root; refuse it even if one ends up in dist/.
  app.get('/config.json', (req, res) => res.status(404).end());

  app.use('/api', [
    createSystemRoutes({ getConfig, timezone }),
    createCalendarRoutes({ getConfig, timezone, fetchText: services.fetchCalendarText }),
    news.router,
    wallpapers.router,
    createWeatherRoutes({ getConfig, loadWeather: services.loadWeather }),
    createNetworkRoutes({ monitor })
  ]);

  // Unknown API paths get a JSON 404 rather than the app's HTML.
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  app.use(express.static(distPath));

  // Serve the display for all other routes. Express 5 needs a named wildcard;
  // the braces also match "/".
  const indexPath = join(distPath, 'index.html');
  const hasBuild = existsSync(indexPath);
  app.get('/{*splat}', (req, res) => {
    if (hasBuild) return res.sendFile(indexPath);
    res.status(503).type('html').send(BUILD_REQUIRED_PAGE);
  });

  // Anything a route throws ends up here (Express 5 forwards async errors too).
  app.use((error, req, res, next) => {
    console.error(`Error handling ${req.method} ${req.path}:`, error.message);
    if (res.headersSent) return next(error);
    res.status(500).json({ error: 'Internal server error' });
  });

  return {
    app,
    hasBuild,
    /** Start loading the slow pools so the display's first requests are instant. */
    warm() {
      news.warm();
      wallpapers.warm();
    }
  };
}
