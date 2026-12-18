import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, normalizeConfig, toClientConfig } from './config.js';

test('normalizeConfig fills every default from nothing', () => {
  for (const raw of [null, undefined, {}, 'nonsense', []]) {
    const config = normalizeConfig(raw);
    assert.equal(config.timezone, null);
    assert.equal(config.calendar.holidayCountry, 'CA');
    assert.equal(config.news.rssFeeds.length, 7);
    assert.equal(config.wallpaper.rotationInterval, DEFAULTS.wallpaper.rotationInterval);
    assert.deepEqual(config.networkStatus.thresholds, DEFAULTS.networkStatus.thresholds);
  }
});

test('normalizeConfig keeps valid values and replaces invalid ones', () => {
  const config = normalizeConfig({
    timezone: ' America/Edmonton ',
    calendar: { icsUrl: 'https://cal.example/basic.ics', holidayState: 'AB' },
    weather: { apiKey: 'k', location: { city: 'Lamont', country: 'CA' } },
    news: {
      rssFeeds: [{ name: 'A', url: 'https://a/rss' }, { url: 'https://b/rss', enabled: false }, { name: 'no url' }, 'junk'],
      refreshInterval: -5,
      headlineDisplayInterval: '8000'
    },
    wallpaper: { enabled: false, providers: [], queries: ['lake', '  ', 42], rotationInterval: 0 },
    networkStatus: { uptimeWindowHours: 'x', localCheck: { enabled: false, target: '' }, thresholds: { ping: { goodMs: 40 }, upload: 'bad' } }
  });
  assert.equal(config.timezone, 'America/Edmonton');
  assert.equal(config.calendar.holidayState, 'AB');
  assert.deepEqual(config.news.rssFeeds, [
    { name: 'A', url: 'https://a/rss', enabled: true },
    { name: 'https://b/rss', url: 'https://b/rss', enabled: false }
  ]);
  assert.equal(config.news.refreshInterval, DEFAULTS.news.refreshInterval);
  assert.equal(config.news.headlineDisplayInterval, 8000);
  assert.equal(config.wallpaper.enabled, false);
  assert.deepEqual(config.wallpaper.providers, DEFAULTS.wallpaper.providers);
  assert.deepEqual(config.wallpaper.queries, ['lake']);
  assert.equal(config.wallpaper.rotationInterval, DEFAULTS.wallpaper.rotationInterval);
  assert.equal(config.networkStatus.uptimeWindowHours, 24);
  assert.deepEqual(config.networkStatus.localCheck, { enabled: false, target: 'auto' });
  assert.deepEqual(config.networkStatus.thresholds.ping, { goodMs: 40, slowMs: 150 });
  assert.deepEqual(config.networkStatus.thresholds.upload, DEFAULTS.networkStatus.thresholds.upload);
});

test('an empty feed list stays empty (news turned off)', () => {
  assert.deepEqual(normalizeConfig({ news: { rssFeeds: [] } }).news.rssFeeds, []);
});

test('toClientConfig exposes only display settings, never secrets', () => {
  const client = toClientConfig(normalizeConfig({
    calendar: { icsUrl: 'https://calendar.google.com/private-secret/basic.ics' },
    weather: { apiKey: 'secret-key', location: { city: 'Lamont', country: 'CA' } },
    news: { rssFeeds: [{ name: 'A', url: 'https://a/rss' }] },
    somethingNew: { token: 'secret-token' }
  }));
  const json = JSON.stringify(client);
  for (const secret of ['secret', 'icsUrl', 'apiKey', 'rssFeeds', 'somethingNew', 'queries']) {
    assert.equal(json.includes(secret), false, `${secret} leaked`);
  }
  assert.deepEqual(Object.keys(client).sort(), ['networkStatus', 'news', 'wallpaper', 'weather']);
  assert.equal(client.weather.location.city, 'Lamont');
});
