import { setFatalError, clearFatalError, fatalError } from '../utils/fatalError.js';

const NEWS_ERROR_MSG = 'News feeds failed to load';

let cachedHeadlines = [];

/**
 * Headlines from every configured feed, newest first. The server fetches and
 * parses the feeds and caches them between refreshes; a failed request keeps
 * the last good list.
 */
export async function fetchHeadlines() {
  try {
    const response = await fetch('/api/news');
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    const headlines = data.headlines.map(h => ({ ...h, date: h.date ? new Date(h.date) : null }));

    if (headlines.length === 0) {
      setFatalError(NEWS_ERROR_MSG);
    } else if (fatalError.value === NEWS_ERROR_MSG) {
      clearFatalError();
    }
    if (headlines.length) cachedHeadlines = headlines;
    return cachedHeadlines;
  } catch (error) {
    console.error('Error fetching headlines:', error);
    if (cachedHeadlines.length === 0) {
      setFatalError(NEWS_ERROR_MSG);
    }
    return cachedHeadlines;
  }
}
