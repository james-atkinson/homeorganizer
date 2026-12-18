import { createCachedResource } from './cache.js';
import { mapEsaItem } from './esa.js';
import { fetchWithTimeout, UpstreamError } from './http.js';

const TARGET_ASPECT_RATIO = Math.round((1920 / 1080) * 10) / 10;
const IMAGES_PER_QUERY = 8;
const QUERIES_PER_PROVIDER = 4;
const MAX_RANDOM_PAGE = 10;

export const DEFAULT_PROVIDERS = ['pexels', 'pixabay', 'unsplash', 'esa'];

// --- Provider adapters: search(query, { limit, page }, apiKey) -> normalized images ---

async function fetchProviderJson(baseUrl, params, headers = {}) {
  const response = await fetchWithTimeout(`${baseUrl}?${new URLSearchParams(params)}`, {
    headers: { Accept: 'application/json', ...headers },
    timeoutMs: 10000
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new UpstreamError(response.status, response.statusText);
  }
  return response.json();
}

function expectArray(value, provider) {
  if (!Array.isArray(value)) throw new Error(`Unexpected ${provider} response`);
  return value;
}

const pexels = {
  envKey: 'PEXELS_API_KEY',
  async search(query, { limit, page }, apiKey) {
    const data = await fetchProviderJson('https://api.pexels.com/v1/search',
      { query, orientation: 'landscape', per_page: limit, page },
      { Authorization: apiKey });
    return expectArray(data?.photos, 'Pexels').map(photo => ({
      title: photo.alt || `Pexels photo by ${photo.photographer}`,
      url: photo.src?.landscape || photo.src?.large2x || photo.src?.large || photo.src?.original,
      creator: photo.photographer,
      provider: 'pexels',
      attribution: `Photo by ${photo.photographer} on Pexels`,
      width: photo.width,
      height: photo.height,
      filetype: 'image/jpeg'
    }));
  }
};

const pixabay = {
  envKey: 'PIXABAY_API_KEY',
  async search(query, { limit, page }, apiKey) {
    const data = await fetchProviderJson('https://pixabay.com/api/', {
      key: apiKey,
      q: query,
      image_type: 'photo',
      orientation: 'horizontal',
      safesearch: true,
      per_page: Math.max(limit, 3), // Pixabay's minimum
      page
    });
    return expectArray(data?.hits, 'Pixabay').map(image => ({
      title: image.tags || 'Pixabay photo',
      url: image.largeImageURL || image.webformatURL,
      creator: image.user,
      provider: 'pixabay',
      attribution: image.user ? `Image by ${image.user} on Pixabay` : 'Image from Pixabay',
      width: image.imageWidth,
      height: image.imageHeight,
      filetype: 'image/jpeg'
    }));
  }
};

const unsplash = {
  envKey: 'UNSPLASH_ACCESS_KEY',
  async search(query, { limit, page }, apiKey) {
    const data = await fetchProviderJson('https://api.unsplash.com/search/photos',
      { query, orientation: 'landscape', content_filter: 'high', per_page: limit, page },
      { Authorization: `Client-ID ${apiKey}` });
    return expectArray(data?.results, 'Unsplash').map(photo => ({
      title: photo.alt_description || photo.description || `Unsplash photo by ${photo.user?.name}`,
      url: photo.urls?.regular || photo.urls?.full,
      creator: photo.user?.name,
      provider: 'unsplash',
      attribution: photo.user?.name ? `Photo by ${photo.user.name} on Unsplash` : 'Photo from Unsplash',
      width: photo.width,
      height: photo.height,
      filetype: 'image/jpeg'
    }));
  }
};

// ESA/Hubble and ESA/Webb publish JSON feeds (CC BY 4.0) with no text search.
const ESA_IMAGE_FEEDS = [
  { url: 'https://esahubble.org/images/json/', source: 'esa/hubble' },
  { url: 'https://esawebb.org/images/json/', source: 'esa/webb' }
];
const ESA_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
// The feed itself is fast (~0.4s), but a cold request can time out when it races
// the server's hourly speed test, which saturates the link (worst case ~60s). So
// back off before the retry rather than firing it into the same congestion.
const ESA_FETCH_TIMEOUT_MS = 20000;
const ESA_RETRY_DELAY_MS = 45000;

async function fetchEsaFeed(feed) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await fetchWithTimeout(feed.url, {
        headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
        timeoutMs: ESA_FETCH_TIMEOUT_MS
      });
      if (response.status !== 200) {
        await response.body?.cancel();
        return [];
      }
      const data = await response.json();
      return Array.isArray(data) ? data.map(item => mapEsaItem(item, feed.source)).filter(Boolean) : [];
    } catch (error) {
      const willRetry = attempt < 2;
      console.error(`Error fetching ${feed.source} feed${willRetry ? ' (retrying)' : ''}:`, error.message);
      if (!willRetry) return [];
      await new Promise(resolve => setTimeout(resolve, ESA_RETRY_DELAY_MS));
    }
  }
  return [];
}

// Shared by every query in a pool build, so a cold cache fetches each feed once.
// An empty result throws, so it is never cached in place of the last good list.
const esaImages = createCachedResource(async () => {
  const images = (await Promise.all(ESA_IMAGE_FEEDS.map(fetchEsaFeed))).flat();
  if (!images.length) throw new Error('No ESA images available');
  return images;
}, { ttlMs: ESA_CACHE_TTL_MS, onError: error => console.error(error.message) });

const esa = {
  envKey: null,
  async search(query, { limit, page }) {
    let images = await esaImages.get();
    // Soft-filter by keyword, falling back to the whole feed so rotation never stalls.
    const keyword = String(query || '').trim().toLowerCase();
    if (keyword) {
      const matched = images.filter(image => image._keywords.includes(keyword));
      if (matched.length) images = matched;
    }
    // The feed only fills a few pages, so wrap the requested page around them
    // instead of returning nothing for pages past the end.
    const pages = Math.max(1, Math.ceil(images.length / limit));
    const start = ((page - 1) % pages) * limit;
    return images.slice(start, start + limit).map(({ _keywords, ...image }) => image);
  }
};

export const PROVIDERS = { pexels, pixabay, unsplash, esa };

// --- Pool building ---

/** Providers from `requested` that are known and have their API key set. */
export function configuredImageProviders(requested, env = process.env, adapters = PROVIDERS) {
  const list = Array.isArray(requested) && requested.length ? requested : DEFAULT_PROVIDERS;
  return [...new Set(list)].filter(name => {
    const adapter = adapters[name];
    return adapter && (!adapter.envKey || Boolean(env[adapter.envKey]));
  });
}

/** Landscape-ish, large enough, safe, and a format Chromium 72 can show. */
export function isSupportedImage(image) {
  const url = image?.url;
  if (!url || !/^https?:\/\//i.test(url)) return false;

  const filetype = String(image.filetype || '').toLowerCase();
  if (filetype && !/^image\/(jpeg|png|webp)/.test(filetype)) return false;
  if (!filetype && !/\.(jpe?g|png|webp)(?:[?#].*)?$/i.test(url)) return false;
  if (image.mature) return false;

  if (image.width && image.height) {
    if (image.width < 800 || image.height < 450) return false;
    const aspect = Math.round((image.width / image.height) * 10) / 10;
    if (aspect < 1.2 || Math.abs(aspect - TARGET_ASPECT_RATIO) > 0.8) return false;
  }
  return true;
}

/** Fisher–Yates shuffle (unbiased, unlike sort(() => Math.random() - 0.5)). */
export function shuffle(items, random = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Search each configured provider for a few random queries, all in parallel,
 * and return a shuffled, de-duplicated pool. Failed searches are skipped.
 */
export async function buildWallpaperPool({
  providers,
  queries,
  env = process.env,
  adapters = PROVIDERS,
  random = Math.random,
  log = console.warn
}) {
  const queryList = Array.isArray(queries) && queries.length ? queries : ['landscape'];
  const searches = configuredImageProviders(providers, env, adapters).flatMap(name =>
    shuffle(queryList, random).slice(0, QUERIES_PER_PROVIDER).map(query => ({ name, query }))
  );

  const results = await Promise.allSettled(searches.map(({ name, query }) => {
    const adapter = adapters[name];
    const page = Math.floor(random() * MAX_RANDOM_PAGE) + 1;
    return adapter.search(query, { limit: IMAGES_PER_QUERY, page }, adapter.envKey ? env[adapter.envKey] : undefined);
  }));

  const byUrl = new Map();
  results.forEach((result, i) => {
    if (result.status === 'rejected') {
      log(`${searches[i].name} search for "${searches[i].query}" failed:`, result.reason?.message);
      return;
    }
    for (const image of result.value.filter(isSupportedImage)) {
      if (byUrl.has(image.url)) continue;
      byUrl.set(image.url, {
        url: image.url,
        title: image.title,
        author: image.creator,
        provider: image.provider,
        credit: image.attribution || [image.title, image.creator && `by ${image.creator}`].filter(Boolean).join(' — ')
      });
    }
  });

  return shuffle([...byUrl.values()], random);
}
