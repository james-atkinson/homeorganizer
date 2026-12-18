export function percentChange(current, baseline) {
  const c = Number(current);
  const b = Number(baseline);
  if (!Number.isFinite(c) || !Number.isFinite(b) || b <= 0) return null;
  return Math.round(((c - b) / b) * 100);
}

/**
 * Compare the latest speed test against the average of earlier samples.
 * @param {Array<{download_mbps: number, upload_mbps: number}>} previousRows newest first
 */
export function summarizeSpeedTrend(previousRows, downloadMbps, uploadMbps) {
  if (!previousRows.length) {
    return { sampleCount: 0, downloadPct: null, uploadPct: null };
  }
  const avg = key => previousRows.reduce((sum, row) => sum + row[key], 0) / previousRows.length;
  return {
    sampleCount: previousRows.length,
    downloadPct: percentChange(downloadMbps, avg('download_mbps')),
    uploadPct: percentChange(uploadMbps, avg('upload_mbps'))
  };
}

/**
 * Uptime percentage, outage count and current outage length from ping samples.
 * @param {Array<{checked_at: number, internet_online: number}>} rows oldest first
 */
export function summarizeUptime(rows, generatedAt, windowHours) {
  if (!rows.length) {
    return {
      windowHours,
      sampleCount: 0,
      uptimePercent: null,
      outageCount: 0,
      currentOutageDurationMs: null
    };
  }

  let onlineSamples = 0;
  let outageCount = 0;
  let previousOnline = true;
  let outageStartedAt = null;
  for (const row of rows) {
    const online = row.internet_online === 1;
    if (online) {
      onlineSamples += 1;
      outageStartedAt = null;
    } else if (previousOnline) {
      outageCount += 1;
      outageStartedAt = row.checked_at;
    }
    previousOnline = online;
  }

  return {
    windowHours,
    sampleCount: rows.length,
    uptimePercent: Math.round((onlineSamples / rows.length) * 1000) / 10,
    outageCount,
    currentOutageDurationMs: outageStartedAt == null ? null : generatedAt - outageStartedAt
  };
}
