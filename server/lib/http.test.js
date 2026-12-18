import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchOk, fetchPublicUrl, upstreamFailure, UpstreamError } from './http.js';

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    const route = routes[url];
    if (!route) throw new Error(`unexpected fetch ${url}`);
    return new Response(route.body ?? '', { status: route.status ?? 200, headers: route.headers });
  };
  return { impl, calls };
}

test('fetchPublicUrl follows public redirects and re-checks each hop', async () => {
  const { impl, calls } = fakeFetch({
    'https://feeds.example.com/rss': { status: 301, headers: { location: '/rss.xml' } },
    'https://feeds.example.com/rss.xml': { body: '<rss/>' }
  });
  const response = await fetchPublicUrl('https://feeds.example.com/rss', { fetchImpl: impl });
  assert.equal(await response.text(), '<rss/>');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].init.redirect, 'manual');
  assert.ok(calls[0].init.signal instanceof AbortSignal);
});

test('fetchPublicUrl refuses a redirect to a private address', async () => {
  const { impl } = fakeFetch({
    'https://feeds.example.com/rss': { status: 302, headers: { location: 'http://192.168.1.1/admin' } }
  });
  await assert.rejects(fetchPublicUrl('https://feeds.example.com/rss', { fetchImpl: impl }), /host not allowed/);
});

test('fetchPublicUrl refuses a private starting URL without fetching', async () => {
  const { impl, calls } = fakeFetch({});
  await assert.rejects(fetchPublicUrl('http://localhost:3000/', { fetchImpl: impl }), /host not allowed/);
  assert.equal(calls.length, 0);
});

test('fetchPublicUrl gives up after too many redirects', async () => {
  const { impl } = fakeFetch({
    'https://a.example.com/': { status: 302, headers: { location: 'https://a.example.com/' } }
  });
  await assert.rejects(fetchPublicUrl('https://a.example.com/', { fetchImpl: impl }), /Too many redirects/);
});

test('fetchOk throws UpstreamError on non-2xx', async () => {
  const { impl } = fakeFetch({ 'https://api.example.com/': { status: 503 } });
  await assert.rejects(fetchOk('https://api.example.com/', { fetchImpl: impl }), err => {
    assert.ok(err instanceof UpstreamError);
    assert.equal(err.status, 503);
    return true;
  });
});

test('upstreamFailure maps errors to route responses', () => {
  assert.deepEqual(upstreamFailure(new UpstreamError(404, 'Not Found'), 'Failed'), { status: 404, message: 'Not Found' });
  const timeout = new DOMException('timed out', 'TimeoutError');
  assert.deepEqual(upstreamFailure(timeout, 'Failed'), { status: 504, message: 'Failed (timed out)' });
  assert.deepEqual(upstreamFailure(new Error('boom'), 'Failed'), { status: 500, message: 'Failed' });
});
