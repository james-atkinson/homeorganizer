import { assertSafeOutboundUrl } from '../urlSafety.js';

const DEFAULT_TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 5;

/** A non-2xx response from an upstream service. */
export class UpstreamError extends Error {
  constructor(status, statusText) {
    super(`Upstream responded ${status}${statusText ? ` ${statusText}` : ''}`);
    this.name = 'UpstreamError';
    this.status = status;
    this.statusText = statusText;
  }
}

export function isTimeoutError(error) {
  return error?.name === 'TimeoutError' || error?.name === 'AbortError';
}

/** fetch() with a timeout. Does not throw on non-2xx responses. */
export function fetchWithTimeout(url, { timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch, ...init } = {}) {
  return fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}

/** fetch() with a timeout that throws UpstreamError on non-2xx responses. */
export async function fetchOk(url, options) {
  const response = await fetchWithTimeout(url, options);
  if (!response.ok) {
    await response.body?.cancel();
    throw new UpstreamError(response.status, response.statusText);
  }
  return response;
}

/**
 * Fetch a URL that must resolve to a public host. Redirects are followed by hand
 * so every hop is re-checked; automatic redirects could land on a private address.
 */
export async function fetchPublicUrl(rawUrl, options = {}) {
  let current = assertSafeOutboundUrl(rawUrl).toString();
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetchWithTimeout(current, { ...options, redirect: 'manual' });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      current = assertSafeOutboundUrl(new URL(location, current)).toString();
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new UpstreamError(response.status, response.statusText);
    }
    return response;
  }
  throw new Error('Too many redirects');
}

/** Map an upstream failure to the status and message a route should return. */
export function upstreamFailure(error, fallbackMessage) {
  if (error instanceof UpstreamError) {
    return { status: error.status, message: error.statusText || fallbackMessage };
  }
  if (isTimeoutError(error)) {
    return { status: 504, message: `${fallbackMessage} (timed out)` };
  }
  return { status: 500, message: fallbackMessage };
}
