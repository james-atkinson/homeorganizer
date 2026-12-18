import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig } from '../../shared/config.js';
import { createNetworkMonitor } from './networkMonitor.js';
import { HISTORY_RETENTION_MS, openNetworkStore } from './networkStore.js';

const config = normalizeConfig(null).networkStatus;

function setup(probeOverrides = {}) {
  const store = openNetworkStore(':memory:');
  const probes = {
    internet: async () => ({ online: true, pingMs: 42, failureReason: null }),
    local: async () => ({ enabled: true, target: '192.168.1.1', online: true, pingMs: 2.5, failureReason: null }),
    speedTest: async () => ({ downloadMbps: 120, uploadMbps: 20, pingMs: 15, serverName: 'Test' }),
    ...probeOverrides
  };
  const monitor = createNetworkMonitor({ store, getConfig: () => config, probes, log: () => {} });
  return { store, monitor };
}

test('status before any checks', () => {
  const { monitor } = setup();
  const status = monitor.getStatus();
  assert.equal(status.online, false);
  assert.equal(status.pingStale, true);
  assert.equal(status.failureContext, 'No network checks have completed yet');
  assert.equal(status.speedTest, null);
  assert.equal(status.uptime.sampleCount, 0);
  assert.deepEqual(status.thresholds, config.thresholds);
});

test('a connectivity check is stored and reported', async () => {
  const { monitor } = setup();
  await monitor.checkConnectivity();
  const status = monitor.getStatus();
  assert.equal(status.online, true);
  assert.equal(status.pingStale, false);
  assert.ok(status.pingStaleAfterMs > 0, 'tells the display when results go stale');
  assert.equal(status.pingMs, 42);
  assert.equal(status.failureContext, null);
  assert.deepEqual(status.localNetwork, {
    enabled: true, checkedAt: status.lastPingAt, target: '192.168.1.1', online: true, pingMs: 2.5, failureReason: null
  });
  assert.equal(status.uptime.sampleCount, 1);
  assert.equal(status.uptime.uptimePercent, 100);
});

test('failure context distinguishes internet and local outages', async () => {
  const { monitor } = setup({
    internet: async () => ({ online: false, pingMs: null, failureReason: 'Internet probe timed out' })
  });
  await monitor.checkConnectivity();
  assert.equal(monitor.getStatus().failureContext, 'Internet unreachable; local network reachable');
});

test('status goes stale when checks stop', async () => {
  const { monitor } = setup();
  await monitor.checkConnectivity();
  const status = monitor.getStatus(Date.now() + 60 * 60 * 1000);
  assert.equal(status.pingStale, true);
  assert.equal(status.failureContext, 'Network status is stale');
});

test('speed tests are stored with a trend against earlier tests', async () => {
  const { store, monitor } = setup();
  store.recordSpeedTest({ testedAt: Date.now() - 2 * 60 * 60 * 1000, downloadMbps: 100, uploadMbps: 25, pingMs: 10, serverName: 'Test' });
  await monitor.measureSpeed();
  const { speedTest } = monitor.getStatus();
  assert.equal(speedTest.downloadMbps, 120);
  assert.equal(speedTest.stale, false);
  assert.deepEqual(speedTest.trend, { sampleCount: 1, downloadPct: 20, uploadPct: -20 });
});

test('history older than the retention window is pruned', () => {
  const { store } = setup();
  const now = Date.now();
  const ping = { internet: { online: true, pingMs: 1, failureReason: null }, local: { enabled: false, target: null, online: null, pingMs: null, failureReason: null } };
  store.recordPing({ checkedAt: now - HISTORY_RETENTION_MS - 1000, ...ping });
  store.recordPing({ checkedAt: now, ...ping });
  assert.equal(store.pingHistorySince(0).length, 1);
});
