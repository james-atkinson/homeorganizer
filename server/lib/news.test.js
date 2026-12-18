import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregateHeadlines, parseFeed } from './news.js';

const RSS2 = `<?xml version="1.0"?>
<rss version="2.0"><channel><title>Example</title>
  <item><title><![CDATA[Floods & storms hit coast]]></title><link>https://news.example/a</link>
    <pubDate>Fri, 18 Dec 2026 15:00:00 GMT</pubDate></item>
  <item><title>Markets steady &#8212; for now</title><link>https://news.example/b</link></item>
</channel></rss>`;

const RDF = `<?xml version="1.0"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel rdf:about="https://dw.example"><title>DW</title></channel>
  <item rdf:about="https://dw.example/1"><title>Summit opens</title><link>https://dw.example/1</link>
    <dc:date>2026-12-18T16:30:00Z</dc:date></item>
</rdf:RDF>`;

const ATOM = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom</title>
  <entry><title type="html">Launch delayed</title>
    <link rel="alternate" href="https://atom.example/launch"/><link rel="self" href="https://atom.example/self"/>
    <updated>2026-12-18T14:00:00Z</updated></entry>
</feed>`;

test('parseFeed reads RSS 2.0, decoding CDATA and entities', () => {
  const items = parseFeed(RSS2);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'Floods & storms hit coast');
  assert.equal(items[0].link, 'https://news.example/a');
  assert.equal(items[0].date.toISOString(), '2026-12-18T15:00:00.000Z');
  assert.equal(items[1].title, 'Markets steady \u2014 for now');
  assert.equal(items[1].date, null);
});

test('parseFeed reads RSS 1.0 (RDF) with dc:date', () => {
  const [item] = parseFeed(RDF);
  assert.equal(item.title, 'Summit opens');
  assert.equal(item.date.toISOString(), '2026-12-18T16:30:00.000Z');
});

test('parseFeed reads Atom and prefers the alternate link', () => {
  const [entry] = parseFeed(ATOM);
  assert.equal(entry.title, 'Launch delayed');
  assert.equal(entry.link, 'https://atom.example/launch');
  assert.equal(entry.date.toISOString(), '2026-12-18T14:00:00.000Z');
});

test('parseFeed handles a single-item feed and rejects unknown documents', () => {
  const single = parseFeed('<rss><channel><item><title>Only one</title></item></channel></rss>');
  assert.equal(single.length, 1);
  assert.throws(() => parseFeed('<html><body>nope</body></html>'), /Unrecognized feed/);
});

test('aggregateHeadlines merges feeds newest first and skips failures', async () => {
  const docs = { 'https://a/rss': RSS2, 'https://b/rdf': RDF, 'https://c/atom': ATOM };
  const logged = [];
  const result = await aggregateHeadlines([
    { name: 'A', url: 'https://a/rss' },
    { name: 'B', url: 'https://b/rdf', enabled: true },
    { name: 'C', url: 'https://c/atom' },
    { name: 'Down', url: 'https://down/rss' },
    { name: 'Off', url: 'https://off/rss', enabled: false }
  ], async url => {
    if (!docs[url]) throw new Error('503');
    return docs[url];
  }, { log: (...args) => logged.push(args) });

  assert.deepEqual(result.headlines.map(h => h.source), ['B', 'A', 'C', 'A']);
  assert.equal(result.headlines[0].date, '2026-12-18T16:30:00.000Z');
  assert.equal(result.headlines.at(-1).date, null);
  assert.deepEqual(result.failedFeeds, ['Down']);
  assert.equal(logged.length, 1);
});

test('aggregateHeadlines caps items per feed', async () => {
  const many = `<rss><channel>${Array.from({ length: 15 }, (_, i) => `<item><title>Item ${i}</title></item>`).join('')}</channel></rss>`;
  const { headlines } = await aggregateHeadlines([{ name: 'Many', url: 'https://m' }], async () => many);
  assert.equal(headlines.length, 10);
});

test('aggregateHeadlines throws only when every feed fails', async () => {
  await assert.rejects(
    aggregateHeadlines([{ name: 'X', url: 'https://x' }], async () => { throw new Error('down'); }, { log: () => {} }),
    /All news feeds failed/
  );
  assert.deepEqual(await aggregateHeadlines([], async () => ''), { headlines: [], failedFeeds: [] });
});
