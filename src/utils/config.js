import { DEFAULTS, toClientConfig } from '../../shared/config.js';

let configPromise = null;

/**
 * The display's settings from /api/config (only the non-secret fields the
 * server allows). Fetched once and shared by every component; if the server
 * cannot be reached the shared defaults are used.
 */
export function loadConfig() {
  if (!configPromise) {
    configPromise = fetch('/api/config')
      .then(response => {
        if (!response.ok) throw new Error(`Failed to load config: ${response.status}`);
        return response.json();
      })
      .catch(error => {
        console.error('Error loading config, using defaults:', error);
        configPromise = null; // try again next time
        return toClientConfig(DEFAULTS);
      });
  }
  return configPromise;
}

export const DEFAULT_CLIENT_CONFIG = toClientConfig(DEFAULTS);
