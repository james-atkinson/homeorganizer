import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWallpaperPool, configuredImageProviders, isSupportedImage, shuffle } from './wallpapers.js';

const image = (url, extra = {}) => ({ url, title: 't', creator: 'c', provider: 'p', attribution: `credit ${url}`, width: 1920, height: 1080, filetype: 'image/jpeg', ...extra });

test('configuredImageProviders keeps known providers with keys, without duplicates', () => {
  const env = { PEXELS_API_KEY: 'k' };
  assert.deepEqual(configuredImageProviders(['pexels', 'pixabay', 'esa', 'nasa', 'pexels'], env), ['pexels', 'esa']);
  assert.deepEqual(configuredImageProviders(undefined, {}), ['esa']);
});

test('isSupportedImage filters size, shape, format and safety', () => {
  assert.equal(isSupportedImage(image('https://x/a.jpg')), true);
  assert.equal(isSupportedImage(image('http://x/a', { filetype: 'image/webp' })), true);
  assert.equal(isSupportedImage(image('ftp://x/a.jpg')), false);
  assert.equal(isSupportedImage(image('https://x/a.gif', { filetype: 'image/gif' })), false);
  assert.equal(isSupportedImage(image('https://x/a', { filetype: '' })), false);
  assert.equal(isSupportedImage(image('https://x/a.jpg', { width: 640, height: 360 })), false);
  assert.equal(isSupportedImage(image('https://x/a.jpg', { width: 1080, height: 1920 })), false); // portrait
  assert.equal(isSupportedImage(image('https://x/a.jpg', { mature: true })), false);
});

test('shuffle is a permutation and leaves the input alone', () => {
  const input = [1, 2, 3, 4, 5];
  const out = shuffle(input, () => 0.3);
  assert.deepEqual([...out].sort(), input);
  assert.deepEqual(input, [1, 2, 3, 4, 5]);
});

test('buildWallpaperPool searches configured providers in parallel, filters and de-duplicates', async () => {
  const calls = [];
  let active = 0;
  let maxActive = 0;
  const adapter = (name, envKey, makeImages) => ({
    envKey,
    async search(query, opts, apiKey) {
      calls.push({ name, query, opts, apiKey });
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise(resolve => setTimeout(resolve, 5));
      active -= 1;
      return makeImages(query);
    }
  });
  const adapters = {
    keyed: adapter('keyed', 'KEYED_KEY', q => [image(`https://k/${q}.jpg`), image('https://shared/dup.jpg')]),
    free: adapter('free', null, q => [image(`https://f/${q}.jpg`), image('https://shared/dup.jpg'), image(`https://f/${q}-small.jpg`, { width: 300, height: 200 })]),
    missingKey: adapter('missingKey', 'MISSING_KEY', () => [image('https://m/x.jpg')]),
    broken: adapter('broken', null, () => { throw new Error('boom'); })
  };
  const warnings = [];
  const pool = await buildWallpaperPool({
    providers: ['keyed', 'free', 'missingKey', 'broken'],
    queries: ['lake', 'forest'],
    env: { KEYED_KEY: 'secret' },
    adapters,
    log: (...args) => warnings.push(args)
  });

  assert.equal(calls.filter(c => c.name === 'missingKey').length, 0);
  assert.deepEqual(new Set(calls.map(c => c.name)), new Set(['keyed', 'free', 'broken']));
  assert.ok(calls.filter(c => c.name === 'keyed').every(c => c.apiKey === 'secret' && c.opts.limit === 8));
  assert.ok(maxActive > 1, 'searches should overlap');
  assert.equal(warnings.length, 2); // broken × 2 queries

  const urls = pool.map(p => p.url).sort();
  assert.deepEqual(urls, ['https://f/forest.jpg', 'https://f/lake.jpg', 'https://k/forest.jpg', 'https://k/lake.jpg', 'https://shared/dup.jpg']);
  assert.ok(pool.every(p => p.credit.startsWith('credit ')));
});
