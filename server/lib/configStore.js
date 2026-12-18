import { readFileSync, statSync } from 'node:fs';
import { normalizeConfig } from '../../shared/config.js';

/**
 * config.json, normalized and cached. get() is cheap: it re-reads the file
 * only when its modification time or size changes, so edits apply without a
 * restart (except `timezone`, which is applied at startup). If an edit leaves
 * invalid JSON, the last good config stays in use and the error is logged once.
 */
export function createConfigStore(path, { log = console.error } = {}) {
  let config = normalizeConfig(null);
  let signature = null; // "mtime:size" of the version in use, or "missing"

  return {
    get() {
      let stats;
      try {
        stats = statSync(path);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        if (signature !== 'missing') {
          if (signature !== null) log(`Config file ${path} is missing; using defaults.`);
          config = normalizeConfig(null);
          signature = 'missing';
        }
        return config;
      }

      const current = `${stats.mtimeMs}:${stats.size}`;
      if (current !== signature) {
        signature = current;
        try {
          config = normalizeConfig(JSON.parse(readFileSync(path, 'utf-8')));
        } catch (error) {
          log(`Failed to load ${path}; keeping the previous config:`, error.message);
        }
      }
      return config;
    }
  };
}
