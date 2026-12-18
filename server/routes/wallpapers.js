import { Router } from 'express';
import { createCachedResource } from '../lib/cache.js';
import { buildWallpaperPool } from '../lib/wallpapers.js';

/** One shuffled pool from all configured image providers, refreshed in the background. */
export function createWallpaperRoutes({ getConfig, buildPool = buildWallpaperPool }) {
  const router = Router();
  const pool = createCachedResource(
    () => {
      const { providers, queries } = getConfig().wallpaper;
      return buildPool({ providers, queries });
    },
    {
      ttlMs: () => getConfig().wallpaper.imagePoolRefreshInterval,
      onError: error => console.error('Wallpaper pool refresh failed:', error.message)
    }
  );

  router.get('/wallpapers', async (req, res) => {
    try {
      const images = await pool.get();
      res.json({ generatedAt: pool.loadedAt, images });
    } catch {
      res.status(502).json({ error: 'Wallpapers failed to load' });
    }
  });

  return { router, warm: () => pool.warm() };
}
