/**
 * A cached value from a slow upstream, refreshed in the background.
 *
 * - The first get() waits for the loader.
 * - While the value is fresh, get() returns it.
 * - Once stale, get() still returns it at once and starts one background
 *   refresh, so a slow or failing upstream never blocks the display.
 * - A failed load keeps the last good value; get() only rejects when there
 *   has never been one.
 * - Concurrent callers share a single in-flight load.
 *
 * @template T
 * @param {() => Promise<T>} loader
 * @param {{ ttlMs: number | (() => number), now?: () => number, onError?: (error: Error) => void }} options
 */
export function createCachedResource(loader, { ttlMs, now = Date.now, onError = () => {} }) {
  let value;
  let hasValue = false;
  let loadedAt = 0;
  let inFlight = null;

  const ttl = () => (typeof ttlMs === 'function' ? ttlMs() : ttlMs);

  function load() {
    if (!inFlight) {
      inFlight = Promise.resolve()
        .then(loader)
        .then(result => {
          value = result;
          hasValue = true;
          loadedAt = now();
          return result;
        })
        .finally(() => {
          inFlight = null;
        });
    }
    return inFlight;
  }

  return {
    async get() {
      if (!hasValue) return load();
      if (now() - loadedAt >= ttl()) {
        load().catch(onError);
      }
      return value;
    },
    /** Start loading without waiting (e.g. at server start). */
    warm() {
      load().catch(onError);
    },
    get loadedAt() {
      return hasValue ? loadedAt : null;
    }
  };
}
