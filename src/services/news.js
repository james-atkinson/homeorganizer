import { clearError, reportError } from '../utils/errors.js';

let cachedHeadlines = [];

/**
 * Headlines from every configured feed, newest first. The server fetches and
 * parses the feeds and caches them between refreshes; a failed request keeps
 * the last good list.
 */
export async function fetchHeadlines() {
  try {
    const response = await fetch('/api/news');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const headlines = data.headlines.map(h => ({ ...h, date: h.date ? new Date(h.date) : null }));
    if (headlines.length) {
      cachedHeadlines = headlines;
      clearError('news');
    }
  } catch (error) {
    console.error('Error fetching headlines:', error);
  }
  if (!cachedHeadlines.length) reportError('news', 'News feeds failed to load');
  return cachedHeadlines;
}
