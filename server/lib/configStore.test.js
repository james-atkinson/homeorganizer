import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createConfigStore } from './configStore.js';

function withTempConfig(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'homeorganizer-config-'));
  try {
    return fn(join(dir, 'config.json'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Give each write a distinct mtime so the change is always detected.
let tick = 1_700_000_000;
function write(path, value) {
  writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value));
  tick += 10;
  utimesSync(path, tick, tick);
}

test('missing file gives defaults', () => withTempConfig(path => {
  const store = createConfigStore(path, { log: () => {} });
  assert.equal(store.get().calendar.holidayCountry, 'CA');
}));

test('picks up edits and keeps the last good config on invalid JSON', () => withTempConfig(path => {
  const logs = [];
  const store = createConfigStore(path, { log: (...args) => logs.push(args) });
  write(path, { weather: { location: { city: 'Lamont' } } });
  assert.equal(store.get().weather.location.city, 'Lamont');

  write(path, { weather: { location: { city: 'Edmonton' } } });
  assert.equal(store.get().weather.location.city, 'Edmonton');

  write(path, '{ "weather": ');
  assert.equal(store.get().weather.location.city, 'Edmonton');
  assert.equal(store.get().weather.location.city, 'Edmonton');
  assert.equal(logs.length, 1, 'a broken file is reported once, not on every read');
}));

test('returns the same object while the file is unchanged', () => withTempConfig(path => {
  const store = createConfigStore(path);
  write(path, { timezone: 'America/Edmonton' });
  assert.equal(store.get(), store.get());
}));
