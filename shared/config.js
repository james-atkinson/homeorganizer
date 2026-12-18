/**
 * Configuration defaults and normalization, shared by the server and the
 * display. config.json (project root, never served) is merged over DEFAULTS by
 * normalizeConfig(); the display only ever receives toClientConfig(), an
 * explicit allowlist with no keys, URLs or feed lists.
 */

export const DEFAULT_WALLPAPER_QUERIES = [
  'landscape',
  'scenic landscape',
  'panoramic view',
  'city skyline',
  'city at night',
  'street photography',
  'architecture',
  'modern architecture',
  'historic architecture',
  'ocean',
  'coastline',
  'beach',
  'waterfall',
  'river',
  'lake',
  'forest',
  'autumn forest',
  'misty forest',
  'mountains',
  'snowy mountains',
  'desert',
  'canyon',
  'prairie',
  'field',
  'sunrise',
  'sunset',
  'clouds',
  'storm clouds',
  'space',
  'deep space',
  'stars',
  'galaxy',
  'nebula',
  'hubble',
  'james webb telescope',
  'earth from space',
  'mars',
  'moon',
  'aurora',
  'abstract texture',
  'abstract pattern',
  'geometric pattern',
  'colorful abstract',
  'wildlife',
  'birds',
  'flowers',
  'botanical',
  'northern lights',
  'weather',
  'travel',
  'train',
  'bridge',
  'harbour',
  'island',
  'garden',
  'macro photography',
  'aerial photography',
  'night photography',
  'winter scene',
  'spring flowers',
  'summer landscape',
  'autumn landscape'
];

export const DEFAULT_RSS_FEEDS = [
    { name: 'CBC Canada News', url: 'https://www.cbc.ca/webfeed/rss/rss-canada', enabled: true },
    { name: 'CBC World News', url: 'https://www.cbc.ca/webfeed/rss/rss-world', enabled: true },
    { name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', enabled: true },
    { name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', enabled: true },
    { name: 'The Guardian World', url: 'https://www.theguardian.com/world/rss', enabled: true },
    { name: 'NPR World', url: 'https://feeds.npr.org/1004/rss.xml', enabled: true },
    { name: 'DW World', url: 'https://rss.dw.com/rdf/rss-en-world', enabled: true }
];

export const DEFAULTS = Object.freeze({
  /** IANA timezone for the household; null = the server's system timezone. */
  timezone: null,
  calendar: {
    icsUrl: '',
    holidayCountry: 'CA',
    holidayState: ''
  },
  weather: {
    apiKey: '',
    location: { city: '', country: '' }
  },
  news: {
    rssFeeds: DEFAULT_RSS_FEEDS,
    refreshInterval: 10 * 60 * 1000,
    headlineDisplayInterval: 6000
  },
  wallpaper: {
    enabled: true,
    providers: ['pexels', 'pixabay', 'unsplash', 'esa'],
    queries: DEFAULT_WALLPAPER_QUERIES,
    rotationInterval: 10 * 60 * 1000,
    imagePoolRefreshInterval: 2 * 60 * 60 * 1000
  },
  networkStatus: {
    uptimeWindowHours: 24,
    localCheck: { enabled: true, target: 'auto' },
    thresholds: {
      ping: { goodMs: 60, slowMs: 150 },
      download: { goodMbps: 50, limitedMbps: 15 },
      upload: { goodMbps: 10, limitedMbps: 3 }
    }
  }
});

const isObject = value => value != null && typeof value === 'object' && !Array.isArray(value);
const section = (raw, key) => (isObject(raw?.[key]) ? raw[key] : {});
const text = value => (typeof value === 'string' ? value.trim() : '');

export function positiveNumber(value, fallback) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
}

function stringList(value, fallback) {
  const list = Array.isArray(value) ? value.map(text).filter(Boolean) : [];
  return list.length ? list : fallback;
}

function normalizeFeeds(value) {
  if (!Array.isArray(value)) return DEFAULT_RSS_FEEDS;
  return value
    .filter(feed => isObject(feed) && text(feed.url))
    .map(feed => ({ name: text(feed.name) || text(feed.url), url: text(feed.url), enabled: feed.enabled !== false }));
}

function normalizeThresholds(raw) {
  const out = {};
  for (const [kind, defaults] of Object.entries(DEFAULTS.networkStatus.thresholds)) {
    const configured = section(raw, kind);
    out[kind] = {};
    for (const [field, fallback] of Object.entries(defaults)) {
      out[kind][field] = positiveNumber(configured[field], fallback);
    }
  }
  return out;
}

/** config.json contents (any shape, or null) merged over DEFAULTS and validated. */
export function normalizeConfig(raw) {
  const calendar = section(raw, 'calendar');
  const weather = section(raw, 'weather');
  const location = section(weather, 'location');
  const news = section(raw, 'news');
  const wallpaper = section(raw, 'wallpaper');
  const network = section(raw, 'networkStatus');
  const localCheck = section(network, 'localCheck');
  const d = DEFAULTS;

  return {
    timezone: text(raw?.timezone) || null,
    calendar: {
      icsUrl: text(calendar.icsUrl),
      holidayCountry: text(calendar.holidayCountry) || d.calendar.holidayCountry,
      holidayState: text(calendar.holidayState)
    },
    weather: {
      apiKey: text(weather.apiKey),
      location: { city: text(location.city), country: text(location.country) }
    },
    news: {
      rssFeeds: normalizeFeeds(news.rssFeeds),
      refreshInterval: positiveNumber(news.refreshInterval, d.news.refreshInterval),
      headlineDisplayInterval: positiveNumber(news.headlineDisplayInterval, d.news.headlineDisplayInterval)
    },
    wallpaper: {
      enabled: wallpaper.enabled !== false,
      providers: stringList(wallpaper.providers, d.wallpaper.providers),
      queries: stringList(wallpaper.queries, d.wallpaper.queries),
      rotationInterval: positiveNumber(wallpaper.rotationInterval, d.wallpaper.rotationInterval),
      imagePoolRefreshInterval: positiveNumber(wallpaper.imagePoolRefreshInterval, d.wallpaper.imagePoolRefreshInterval)
    },
    networkStatus: {
      uptimeWindowHours: positiveNumber(network.uptimeWindowHours, d.networkStatus.uptimeWindowHours),
      localCheck: {
        enabled: localCheck.enabled !== false,
        target: text(localCheck.target) || d.networkStatus.localCheck.target
      },
      thresholds: normalizeThresholds(network.thresholds)
    }
  };
}

/** The settings the display uses. An allowlist: nothing secret can slip through. */
export function toClientConfig(config) {
  return {
    weather: { location: { city: config.weather.location.city } },
    news: {
      refreshInterval: config.news.refreshInterval,
      headlineDisplayInterval: config.news.headlineDisplayInterval
    },
    wallpaper: {
      enabled: config.wallpaper.enabled,
      rotationInterval: config.wallpaper.rotationInterval
    },
    networkStatus: { thresholds: config.networkStatus.thresholds }
  };
}
