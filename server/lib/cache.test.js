import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCachedResource } from './cache.js';

function setup({ ttlMs = 1000 } = {}) {
  let clock = 0;
  let calls = 0;
  let next = () => `v${calls}`;
  const errors = [];
  const resource = createCachedResource(async () => {
    calls += 1;
    return next();
  }, { ttlMs, now: () => clock, onError: e => errors.push(e) });
  return {
    resource,
    errors,
    get calls() { return calls; },
    advance(ms) { clock += ms; },
    setLoader(fn) { next = fn; }
  };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('first get waits for the loader, then serves the cached value', async () => {
  const s = setup();
  assert.equal(await s.resource.get(), 'v1');
  s.advance(500);
  assert.equal(await s.resource.get(), 'v1');
  assert.equal(s.calls, 1);
});

test('a stale value is returned immediately while one refresh runs', async () => {
  const s = setup();
  await s.resource.get();
  s.advance(1000);
  const [a, b] = await Promise.all([s.resource.get(), s.resource.get()]);
  assert.deepEqual([a, b], ['v1', 'v1']);
  await settle();
  assert.equal(s.calls, 2);
  assert.equal(await s.resource.get(), 'v2');
});

test('a failed refresh keeps the last good value and reports the error', async () => {
  const s = setup();
  await s.resource.get();
  s.setLoader(() => { throw new Error('upstream down'); });
  s.advance(1000);
  assert.equal(await s.resource.get(), 'v1');
  await settle();
  assert.equal(s.errors.length, 1);
  assert.equal(await s.resource.get(), 'v1');
});

test('get rejects only when there has never been a value', async () => {
  const s = setup();
  s.setLoader(() => { throw new Error('upstream down'); });
  await assert.rejects(s.resource.get(), /upstream down/);
  s.setLoader(() => 'recovered');
  assert.equal(await s.resource.get(), 'recovered');
});

test('concurrent first loads share one request', async () => {
  const s = setup();
  const results = await Promise.all([s.resource.get(), s.resource.get(), s.resource.get()]);
  assert.deepEqual(results, ['v1', 'v1', 'v1']);
  assert.equal(s.calls, 1);
});

test('ttl can be a function so config changes apply without a restart', async () => {
  let ttl = 1000;
  let clock = 0;
  let calls = 0;
  const resource = createCachedResource(async () => ++calls, { ttlMs: () => ttl, now: () => clock });
  await resource.get();
  ttl = 100;
  clock = 150;
  await resource.get();
  await settle();
  assert.equal(calls, 2);
});
