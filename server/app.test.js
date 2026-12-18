import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalizeConfig } from '../shared/config.js';
import { createApp } from './app.js';

process.env.TZ = 'America/Denver';

const ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VEVENT', 'UID:dinner', 'SUMMARY:Dinner', 'DTSTART:20261219T013000Z', 'DTEND:20261219T030000Z', 'END:VEVENT',
  'END:VCALENDAR'
].join('\r\n');
const RSS = '<rss><channel><item><title>Headline</title><link>https://n/1</link><pubDate>Fri, 18 Dec 2026 15:00:00 GMT</pubDate></item></channel></rss>';

const config = normalizeConfig({
  calendar: { icsUrl: 'https://calendar.example/private-abc123/basic.ics' },
  weather: { apiKey: 'weather-secret', location: { city: 'Lamont', country: 'CA' } },
  news: { rssFeeds: [{ name: 'Example', url: 'https://news.example/rss' }] }
});

let server;
let base;
let distDir;
const seen = { calendarUrls: [], feedUrls: [] };

before(async () => {
  distDir = mkdtempSync(join(tmpdir(), 'homeorganizer-dist-'));
  writeFileSync(join(distDir, 'index.html'), '<!DOCTYPE html><title>display</title>');
  const { app } = createApp({
    getConfig: () => config,
    timezone: 'America/Denver',
    monitor: { getStatus: () => ({ online: true }) },
    distPath: distDir,
    services: {
      fetchCalendarText: async url => { seen.calendarUrls.push(url); return ICS; },
      fetchFeedText: async url => { seen.feedUrls.push(url); return RSS; },
      buildWallpaperPool: async () => [{ url: 'https://img/1.jpg', credit: 'c' }],
      loadWeather: async weather => ({ location: weather.location.city })
    }
  });
  await new Promise(resolve => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server?.close();
  rmSync(distDir, { recursive: true, force: true });
});

const get = path => fetch(base + path);

test('/api/config sends only display settings', async () => {
  const response = await get('/api/config');
  assert.equal(response.status, 200);
  const text = await response.text();
  for (const secret of ['weather-secret', 'private-abc123', 'news.example', 'icsUrl', 'apiKey']) {
    assert.equal(text.includes(secret), false, `${secret} leaked`);
  }
  assert.equal(JSON.parse(text).weather.location.city, 'Lamont');
});

test('/api/time reports the household offset', async () => {
  const body = await (await get('/api/time')).json();
  assert.equal(body.timezone, 'America/Denver');
  assert.ok([-420, -360].includes(body.utcOffsetMinutes));
  assert.ok(Math.abs(body.now - Date.now()) < 5000);
});

test('/api/calendar validates input and returns household-time events', async () => {
  assert.equal((await get('/api/calendar')).status, 400);
  assert.equal((await get('/api/calendar?from=2026-02-30')).status, 400);
  const body = await (await get('/api/calendar?from=2026-12-13&days=7')).json();
  assert.equal(body.timezone, 'America/Denver');
  assert.deepEqual(body.events.map(e => [e.summary, e.days, e.startLabel]), [['Dinner', ['2026-12-18'], '6:30 PM']]);
  await get('/api/calendar?from=2026-12-13&days=7');
  assert.equal(seen.calendarUrls.length, 1, 'the feed is cached between requests');
});

test('/api/news, /api/wallpapers, /api/weather and /api/network-status', async () => {
  const news = await (await get('/api/news')).json();
  assert.deepEqual(news.headlines.map(h => [h.title, h.source]), [['Headline', 'Example']]);
  assert.deepEqual(seen.feedUrls, ['https://news.example/rss']);
  assert.equal((await (await get('/api/wallpapers')).json()).images.length, 1);
  assert.deepEqual(await (await get('/api/weather')).json(), { location: 'Lamont' });
  assert.deepEqual(await (await get('/api/network-status')).json(), { online: true });
});

test('unknown API paths are JSON 404s; other paths get the display', async () => {
  const missing = await get('/api/rss');
  assert.equal(missing.status, 404);
  assert.match(missing.headers.get('content-type'), /json/);
  const page = await get('/some/page');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /display/);
  assert.equal((await get('/config.json')).status, 404);
  assert.equal(page.headers.get('x-powered-by'), null);
});
