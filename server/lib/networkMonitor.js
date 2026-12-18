import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fetchOk, isTimeoutError } from './http.js';
import { summarizeSpeedTrend, summarizeUptime } from './networkStats.js';

const execFileAsync = promisify(execFile);

export const SPEED_TEST_INTERVAL_MS = 60 * 60 * 1000;
export const PING_INTERVAL_MS = 3 * 60 * 1000;
const CONNECTIVITY_PING_TIMEOUT_MS = 10000;
const LOCAL_NETWORK_PING_TIMEOUT_MS = 3000;
const PING_STALE_MS = (PING_INTERVAL_MS * 2) + CONNECTIVITY_PING_TIMEOUT_MS;
const SPEED_TEST_STALE_MS = SPEED_TEST_INTERVAL_MS * 3;
const SPEED_TREND_SAMPLE_COUNT = 7;
const PROBE_URL = 'https://speed.cloudflare.com/__down?bytes=1';

const round2 = value => Math.round(value * 100) / 100;
const toMbps = bitsPerSecond => round2(bitsPerSecond / 1_000_000);

function probeErrorMessage(error, label) {
  // isTimeoutError covers fetch timeouts; ETIMEDOUT/killed come from the ping child process.
  if (isTimeoutError(error) || error?.code === 'ETIMEDOUT' || error?.killed) {
    return `${label} timed out`;
  }
  return `${label} failed`;
}

// --- Probes ---

async function probeInternet() {
  const startedAt = Date.now();
  try {
    await (await fetchOk(PROBE_URL, { timeoutMs: CONNECTIVITY_PING_TIMEOUT_MS })).arrayBuffer();
    return { online: true, pingMs: round2(Date.now() - startedAt), failureReason: null };
  } catch (error) {
    return { online: false, pingMs: null, failureReason: probeErrorMessage(error, 'Internet probe') };
  }
}

// Only hostnames and IPs reach the ping command line.
const isSafeNetworkTarget = target => /^[a-zA-Z0-9.-]{1,253}$/.test(target);

async function detectDefaultGateway() {
  try {
    const { stdout } = await execFileAsync('ip', ['route', 'show', 'default'], { timeout: 1000 });
    const match = stdout.match(/\bdefault\s+via\s+([^\s]+)/);
    if (match?.[1] && isSafeNetworkTarget(match[1])) return match[1];
  } catch {
    // Fall through to the BSD/macOS route command.
  }
  try {
    const { stdout } = await execFileAsync('route', ['-n', 'get', 'default'], { timeout: 1000 });
    const match = stdout.match(/gateway:\s*([^\s]+)/);
    if (match?.[1] && isSafeNetworkTarget(match[1])) return match[1];
  } catch {
    // No supported gateway discovery command was available.
  }
  return null;
}

async function pingTarget(target) {
  const startedAt = Date.now();
  const waitArg = process.platform === 'darwin'
    ? String(LOCAL_NETWORK_PING_TIMEOUT_MS)
    : String(Math.ceil(LOCAL_NETWORK_PING_TIMEOUT_MS / 1000));
  const { stdout } = await execFileAsync('ping', ['-c', '1', '-W', waitArg, target], {
    timeout: LOCAL_NETWORK_PING_TIMEOUT_MS + 1000
  });
  const match = stdout.match(/time[=<]([0-9.]+)\s*ms/);
  return match ? Number(match[1]) : round2(Date.now() - startedAt);
}

async function probeLocal(localCheck) {
  if (!localCheck.enabled) {
    return { enabled: false, target: null, online: null, pingMs: null, failureReason: null };
  }
  const configured = localCheck.target;
  const target = configured === 'auto' ? await detectDefaultGateway() : configured;
  if (!target || !isSafeNetworkTarget(target)) {
    return {
      enabled: true,
      target: configured === 'auto' ? null : configured,
      online: null,
      pingMs: null,
      failureReason: 'Local gateway unavailable'
    };
  }
  try {
    return { enabled: true, target, online: true, pingMs: round2(await pingTarget(target)), failureReason: null };
  } catch (error) {
    return { enabled: true, target, online: false, pingMs: null, failureReason: probeErrorMessage(error, 'Local network probe') };
  }
}

async function runSpeedTest() {
  const downloadBytes = 20 * 1024 * 1024;
  const uploadBytes = 5 * 1024 * 1024;

  const pingStart = Date.now();
  await (await fetchOk(PROBE_URL, { timeoutMs: 10000 })).arrayBuffer();
  const pingMs = Date.now() - pingStart;

  // Timing includes reading the whole body, not just the response headers.
  const downloadStart = Date.now();
  await (await fetchOk(`https://speed.cloudflare.com/__down?bytes=${downloadBytes}`, { timeoutMs: 30000 })).arrayBuffer();
  const downloadSec = Math.max((Date.now() - downloadStart) / 1000, 0.001);

  const uploadStart = Date.now();
  await (await fetchOk('https://speed.cloudflare.com/__up', {
    method: 'POST',
    body: Buffer.alloc(uploadBytes, 'a'),
    headers: { 'Content-Type': 'application/octet-stream' },
    timeoutMs: 30000
  })).arrayBuffer();
  const uploadSec = Math.max((Date.now() - uploadStart) / 1000, 0.001);

  return {
    downloadMbps: toMbps((downloadBytes * 8) / downloadSec),
    uploadMbps: toMbps((uploadBytes * 8) / uploadSec),
    pingMs: round2(pingMs),
    serverName: 'Cloudflare probe'
  };
}

export const DEFAULT_PROBES = { internet: probeInternet, local: probeLocal, speedTest: runSpeedTest };

// --- Status payload ---

function failureContext(row, pingStale) {
  if (pingStale) return 'Network status is stale';
  if (row.online === 1) {
    return row.local_online === 0 ? 'Internet reachable; local gateway check failed' : null;
  }
  if (row.local_online === 1) return 'Internet unreachable; local network reachable';
  if (row.local_online === 0) return 'Internet and local network checks failed';
  return row.internet_failure_reason || 'Internet probe failed';
}

/** The /api/network-status payload from the stored state. */
export function buildNetworkStatus(store, config, now = Date.now()) {
  const uptime = summarizeUptime(
    store.pingHistorySince(now - config.uptimeWindowHours * 60 * 60 * 1000),
    now,
    config.uptimeWindowHours
  );
  const row = store.getState();
  if (!row) {
    return {
      online: false,
      generatedAt: now,
      lastPingAt: null,
      lastPingAgeMs: null,
      pingStale: true,
      pingStaleAfterMs: PING_STALE_MS,
      pingMs: null,
      failureReason: null,
      failureContext: 'No network checks have completed yet',
      localNetwork: { enabled: config.localCheck.enabled, checkedAt: null, target: null, online: null, pingMs: null, failureReason: null },
      uptime,
      thresholds: config.thresholds,
      speedTest: null
    };
  }

  const lastPingAgeMs = row.last_ping_at != null ? now - row.last_ping_at : null;
  const pingStale = lastPingAgeMs == null || lastPingAgeMs > PING_STALE_MS;
  const speedTest = row.speed_tested_at != null
    ? {
        testedAt: row.speed_tested_at,
        ageMs: now - row.speed_tested_at,
        stale: now - row.speed_tested_at > SPEED_TEST_STALE_MS,
        downloadMbps: row.download_mbps,
        uploadMbps: row.upload_mbps,
        pingMs: row.speed_ping_ms,
        serverName: row.server_name,
        trend: summarizeSpeedTrend(
          store.previousSpeedTests(row.speed_tested_at, SPEED_TREND_SAMPLE_COUNT),
          row.download_mbps,
          row.upload_mbps
        )
      }
    : null;

  return {
    online: row.online === 1,
    generatedAt: now,
    lastPingAt: row.last_ping_at ?? null,
    lastPingAgeMs,
    pingStale,
    pingStaleAfterMs: PING_STALE_MS,
    pingMs: row.last_ping_ms ?? null,
    failureReason: row.internet_failure_reason ?? null,
    failureContext: failureContext(row, pingStale),
    localNetwork: {
      enabled: config.localCheck.enabled,
      checkedAt: row.local_checked_at ?? null,
      target: row.local_target ?? null,
      online: row.local_online == null ? null : row.local_online === 1,
      pingMs: row.local_ping_ms ?? null,
      failureReason: row.local_failure_reason ?? null
    },
    uptime,
    thresholds: config.thresholds,
    speedTest
  };
}

// --- Scheduling ---

/** Run `task` now and every `intervalMs`, skipping a run while the previous one is still going. */
function schedule(task, intervalMs, label, log) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await task();
    } catch (error) {
      log(`${label} failed:`, error.message);
    } finally {
      running = false;
    }
  };
  run();
  return setInterval(run, intervalMs);
}

/**
 * Connectivity checks every 3 minutes and a speed test every hour, stored in `store`.
 * @param {{ store: ReturnType<import('./networkStore.js').openNetworkStore>, getConfig: () => object, probes?: typeof DEFAULT_PROBES, log?: Function }} options
 */
export function createNetworkMonitor({ store, getConfig, probes = DEFAULT_PROBES, log = console.error }) {
  async function checkConnectivity() {
    const checkedAt = Date.now();
    const [internet, local] = await Promise.all([probes.internet(), probes.local(getConfig().localCheck)]);
    store.recordPing({ checkedAt, internet, local });
  }

  async function measureSpeed() {
    const testedAt = Date.now();
    store.recordSpeedTest({ testedAt, ...(await probes.speedTest()) });
    console.log('Hourly speed test completed.');
  }

  let timers = [];
  return {
    checkConnectivity,
    measureSpeed,
    start() {
      timers = [
        schedule(measureSpeed, SPEED_TEST_INTERVAL_MS, 'Speed test', log),
        schedule(checkConnectivity, PING_INTERVAL_MS, 'Connectivity check', log)
      ];
    },
    stop() {
      timers.forEach(clearInterval);
      timers = [];
    },
    getStatus: (now = Date.now()) => buildNetworkStatus(store, getConfig(), now)
  };
}
