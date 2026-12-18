import { XMLParser } from 'fast-xml-parser';

const ITEMS_PER_FEED = 10;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  // "dc:date" -> "date", "rdf:RDF" -> "RDF", so RSS 1.0 reads like RSS 2.0.
  removeNSPrefix: true,
  htmlEntities: true,
  trimValues: true,
  parseTagValue: false
});

const asArray = value => (value == null ? [] : Array.isArray(value) ? value : [value]);

/** Text content of a parsed node: a string, or an object holding "#text". */
function text(node) {
  if (node == null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node).trim();
  if (Array.isArray(node)) return text(node[0]);
  if (typeof node === 'object' && '#text' in node) return text(node['#text']);
  return '';
}

function atomLink(link) {
  const links = asArray(link);
  const alternate = links.find(l => l?.['@_rel'] == null || l['@_rel'] === 'alternate') || links[0];
  return typeof alternate === 'object' ? alternate?.['@_href'] || '' : text(alternate);
}

function parseDate(value) {
  const raw = text(value);
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Items from an RSS 2.0, RSS 1.0 (RDF) or Atom document.
 * @returns {Array<{ title: string, link: string, date: Date | null }>}
 */
export function parseFeed(xml) {
  const doc = parser.parse(xml);
  if (doc?.rss?.channel) {
    return asArray(doc.rss.channel.item).map(item => ({
      title: text(item.title),
      link: text(item.link),
      date: parseDate(item.pubDate ?? item.date)
    }));
  }
  if (doc?.RDF) {
    return asArray(doc.RDF.item).map(item => ({
      title: text(item.title),
      link: text(item.link),
      date: parseDate(item.date ?? item.pubDate)
    }));
  }
  if (doc?.feed) {
    return asArray(doc.feed.entry).map(entry => ({
      title: text(entry.title),
      link: atomLink(entry.link),
      date: parseDate(entry.updated ?? entry.published)
    }));
  }
  throw new Error('Unrecognized feed format');
}

/**
 * Fetch every enabled feed in parallel and merge the first items of each,
 * newest first (undated items last). Feeds that fail are skipped and named in
 * `failedFeeds`; if every feed fails, this throws.
 *
 * @param {Array<{ name: string, url: string, enabled?: boolean }>} feeds
 * @param {(url: string) => Promise<string>} fetchText
 */
export async function aggregateHeadlines(feeds, fetchText, { log = console.error } = {}) {
  const enabled = asArray(feeds).filter(feed => feed?.url && feed.enabled !== false);
  if (!enabled.length) return { headlines: [], failedFeeds: [] };

  const results = await Promise.allSettled(enabled.map(async feed => {
    const items = parseFeed(await fetchText(feed.url));
    return items
      .filter(item => item.title)
      .slice(0, ITEMS_PER_FEED)
      .map(item => ({ title: item.title, source: feed.name, link: item.link, date: item.date }));
  }));

  const headlines = [];
  const failedFeeds = [];
  results.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      headlines.push(...result.value);
    } else {
      failedFeeds.push(enabled[i].name);
      log(`News feed "${enabled[i].name}" failed:`, result.reason?.message);
    }
  });

  if (!headlines.length && failedFeeds.length) {
    throw new Error('All news feeds failed');
  }

  headlines.sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
  return {
    headlines: headlines.map(h => ({ ...h, date: h.date ? h.date.toISOString() : null })),
    failedFeeds
  };
}
