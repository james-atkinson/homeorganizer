import { Router } from 'express';
import { createCachedResource } from '../lib/cache.js';
import { fetchPublicUrl } from '../lib/http.js';
import { aggregateHeadlines } from '../lib/news.js';

export async function fetchFeedText(url) {
  // Some publishers (e.g. The Guardian) reject a bare fake browser user agent,
  // so identify honestly and ask for feed formats.
  const response = await fetchPublicUrl(url, {
    headers: {
      'User-Agent': 'homeorganizer/1.0 (RSS reader)',
      Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8'
    }
  });
  return response.text();
}

/** Every configured feed, fetched in parallel and cached between refreshes. */
export function createNewsRoutes({ getConfig, fetchText = fetchFeedText }) {
  const router = Router();
  const headlines = createCachedResource(
    () => aggregateHeadlines(getConfig().news.rssFeeds, fetchText),
    {
      ttlMs: () => getConfig().news.refreshInterval,
      onError: error => console.error('News refresh failed:', error.message)
    }
  );

  router.get('/news', async (req, res) => {
    try {
      const result = await headlines.get();
      res.json({ generatedAt: headlines.loadedAt, ...result });
    } catch {
      res.status(502).json({ error: 'News feeds failed to load' });
    }
  });

  return { router, warm: () => headlines.warm() };
}
