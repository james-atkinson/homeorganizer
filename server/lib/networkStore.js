import Database from 'better-sqlite3';

/** How long ping and speed-test history is kept. */
export const HISTORY_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS network_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    online INTEGER NOT NULL DEFAULT 0,
    last_ping_at INTEGER,
    last_ping_ms REAL,
    internet_failure_reason TEXT,
    local_checked_at INTEGER,
    local_online INTEGER,
    local_ping_ms REAL,
    local_target TEXT,
    local_failure_reason TEXT,
    speed_tested_at INTEGER,
    download_mbps REAL,
    upload_mbps REAL,
    speed_ping_ms REAL,
    server_name TEXT
  );

  CREATE TABLE IF NOT EXISTS network_ping_history (
    checked_at INTEGER PRIMARY KEY,
    internet_online INTEGER NOT NULL,
    internet_ping_ms REAL,
    internet_failure_reason TEXT,
    local_online INTEGER,
    local_ping_ms REAL,
    local_target TEXT,
    local_failure_reason TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_network_ping_history_checked_at
    ON network_ping_history (checked_at);

  CREATE TABLE IF NOT EXISTS network_speed_history (
    tested_at INTEGER PRIMARY KEY,
    download_mbps REAL NOT NULL,
    upload_mbps REAL NOT NULL,
    ping_ms REAL,
    server_name TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_network_speed_history_tested_at
    ON network_speed_history (tested_at);
`;

// Columns added to network_state after the first release; older databases get them here.
const ADDED_STATE_COLUMNS = [
  ['internet_failure_reason', 'TEXT'],
  ['local_checked_at', 'INTEGER'],
  ['local_online', 'INTEGER'],
  ['local_ping_ms', 'REAL'],
  ['local_target', 'TEXT'],
  ['local_failure_reason', 'TEXT']
];

const toFlag = value => (value == null ? null : value ? 1 : 0);

/**
 * SQLite store for network checks: the latest state (one row) plus 7 days of
 * ping and speed-test history. Pass ':memory:' for tests.
 */
export function openNetworkStore(path) {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);

  const existing = new Set(db.prepare('PRAGMA table_info(network_state)').all().map(c => c.name));
  for (const [name, type] of ADDED_STATE_COLUMNS) {
    if (!existing.has(name)) db.exec(`ALTER TABLE network_state ADD COLUMN ${name} ${type}`);
  }

  const statements = {
    upsertPing: db.prepare(`
      INSERT INTO network_state (
        id, online, last_ping_at, last_ping_ms, internet_failure_reason,
        local_checked_at, local_online, local_ping_ms, local_target, local_failure_reason
      )
      VALUES (
        1, @online, @last_ping_at, @last_ping_ms, @internet_failure_reason,
        @local_checked_at, @local_online, @local_ping_ms, @local_target, @local_failure_reason
      )
      ON CONFLICT(id) DO UPDATE SET
        online = excluded.online,
        last_ping_at = excluded.last_ping_at,
        last_ping_ms = excluded.last_ping_ms,
        internet_failure_reason = excluded.internet_failure_reason,
        local_checked_at = excluded.local_checked_at,
        local_online = excluded.local_online,
        local_ping_ms = excluded.local_ping_ms,
        local_target = excluded.local_target,
        local_failure_reason = excluded.local_failure_reason
    `),
    insertPingHistory: db.prepare(`
      INSERT OR REPLACE INTO network_ping_history (
        checked_at, internet_online, internet_ping_ms, internet_failure_reason,
        local_online, local_ping_ms, local_target, local_failure_reason
      )
      VALUES (
        @checked_at, @internet_online, @internet_ping_ms, @internet_failure_reason,
        @local_online, @local_ping_ms, @local_target, @local_failure_reason
      )
    `),
    prunePingHistory: db.prepare('DELETE FROM network_ping_history WHERE checked_at < ?'),
    upsertSpeedTest: db.prepare(`
      INSERT INTO network_state (id, speed_tested_at, download_mbps, upload_mbps, speed_ping_ms, server_name)
      VALUES (1, @tested_at, @download_mbps, @upload_mbps, @ping_ms, @server_name)
      ON CONFLICT(id) DO UPDATE SET
        speed_tested_at = excluded.speed_tested_at,
        download_mbps = excluded.download_mbps,
        upload_mbps = excluded.upload_mbps,
        speed_ping_ms = excluded.speed_ping_ms,
        server_name = excluded.server_name
    `),
    insertSpeedHistory: db.prepare(`
      INSERT OR REPLACE INTO network_speed_history (tested_at, download_mbps, upload_mbps, ping_ms, server_name)
      VALUES (@tested_at, @download_mbps, @upload_mbps, @ping_ms, @server_name)
    `),
    pruneSpeedHistory: db.prepare('DELETE FROM network_speed_history WHERE tested_at < ?'),
    selectState: db.prepare('SELECT * FROM network_state WHERE id = 1'),
    selectPreviousSpeedTests: db.prepare(`
      SELECT download_mbps, upload_mbps
      FROM network_speed_history
      WHERE tested_at < ?
      ORDER BY tested_at DESC
      LIMIT ?
    `),
    selectPingHistorySince: db.prepare(`
      SELECT checked_at, internet_online
      FROM network_ping_history
      WHERE checked_at >= ?
      ORDER BY checked_at ASC
    `)
  };

  /** Save one connectivity check and prune old history, atomically. */
  const recordPing = db.transaction(({ checkedAt, internet, local }) => {
    const localRow = {
      local_online: toFlag(local.online),
      local_ping_ms: local.pingMs,
      local_target: local.target,
      local_failure_reason: local.failureReason
    };
    statements.upsertPing.run({
      online: internet.online ? 1 : 0,
      last_ping_at: checkedAt,
      last_ping_ms: internet.pingMs,
      internet_failure_reason: internet.failureReason,
      local_checked_at: local.enabled ? checkedAt : null,
      ...localRow
    });
    statements.insertPingHistory.run({
      checked_at: checkedAt,
      internet_online: internet.online ? 1 : 0,
      internet_ping_ms: internet.pingMs,
      internet_failure_reason: internet.failureReason,
      ...localRow
    });
    statements.prunePingHistory.run(checkedAt - HISTORY_RETENTION_MS);
  });

  /** Save one speed test and prune old history, atomically. */
  const recordSpeedTest = db.transaction(({ testedAt, downloadMbps, uploadMbps, pingMs, serverName }) => {
    const row = {
      tested_at: testedAt,
      download_mbps: downloadMbps,
      upload_mbps: uploadMbps,
      ping_ms: pingMs,
      server_name: serverName
    };
    statements.upsertSpeedTest.run(row);
    statements.insertSpeedHistory.run(row);
    statements.pruneSpeedHistory.run(testedAt - HISTORY_RETENTION_MS);
  });

  return {
    recordPing,
    recordSpeedTest,
    /** The latest state row, or undefined before the first check. */
    getState: () => statements.selectState.get(),
    /** Speed tests before `testedAt`, newest first. */
    previousSpeedTests: (testedAt, limit) => statements.selectPreviousSpeedTests.all(testedAt, limit),
    /** Ping samples since `since`, oldest first. */
    pingHistorySince: since => statements.selectPingHistorySince.all(since),
    close: () => db.close()
  };
}
