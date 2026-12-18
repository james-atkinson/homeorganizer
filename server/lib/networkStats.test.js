import { test } from 'node:test';
import assert from 'node:assert/strict';
import { percentChange, summarizeSpeedTrend, summarizeUptime } from './networkStats.js';

const rows = states => states.map((online, i) => ({ checked_at: 1000 + i * 100, internet_online: online }));

test('summarizeUptime with no samples', () => {
  assert.deepEqual(summarizeUptime([], 5000, 24), {
    windowHours: 24,
    sampleCount: 0,
    uptimePercent: null,
    outageCount: 0,
    currentOutageDurationMs: null
  });
});

test('summarizeUptime counts outages and percentage', () => {
  const summary = summarizeUptime(rows([1, 0, 0, 1, 1, 0, 1, 1]), 5000, 24);
  assert.equal(summary.sampleCount, 8);
  assert.equal(summary.uptimePercent, 62.5);
  assert.equal(summary.outageCount, 2);
  assert.equal(summary.currentOutageDurationMs, null);
});

test('summarizeUptime measures an ongoing outage from its first failed sample', () => {
  // Samples at 1000..1500; outage starts at 1300.
  const summary = summarizeUptime(rows([1, 0, 1, 0, 0, 0]), 2000, 24);
  assert.equal(summary.outageCount, 2);
  assert.equal(summary.currentOutageDurationMs, 700);
});

test('summarizeUptime when every sample failed', () => {
  const summary = summarizeUptime(rows([0, 0, 0]), 1500, 24);
  assert.equal(summary.uptimePercent, 0);
  assert.equal(summary.outageCount, 1);
  assert.equal(summary.currentOutageDurationMs, 500);
});

test('percentChange guards bad baselines', () => {
  assert.equal(percentChange(110, 100), 10);
  assert.equal(percentChange(50, 100), -50);
  assert.equal(percentChange(50, 0), null);
  assert.equal(percentChange('abc', 100), null);
});

test('summarizeSpeedTrend compares against the average of earlier tests', () => {
  assert.deepEqual(summarizeSpeedTrend([], 100, 10), { sampleCount: 0, downloadPct: null, uploadPct: null });
  assert.deepEqual(
    summarizeSpeedTrend([{ download_mbps: 90, upload_mbps: 10 }, { download_mbps: 110, upload_mbps: 20 }], 120, 15),
    { sampleCount: 2, downloadPct: 20, uploadPct: 0 }
  );
});
