import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createConfigStore } from './lib/configStore.js';
import { applyHouseholdTimezone, missingTimezoneWarning } from './lib/householdTime.js';
import { createNetworkMonitor } from './lib/networkMonitor.js';
import { openNetworkStore } from './lib/networkStore.js';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = process.env.PORT || 3000;

// Optional provider keys. Variables already set in the real environment win.
try {
  process.loadEnvFile(join(projectRoot, '.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

// config.json at the project root (never served). Re-read when it changes.
const config = createConfigStore(join(projectRoot, 'config.json'));
const getConfig = () => config.get();

// Run in the household's timezone so dates and labels computed here are
// household time. Applied once: restart after changing `timezone`.
const timezone = applyHouseholdTimezone(getConfig().timezone);

mkdirSync(join(projectRoot, 'data'), { recursive: true });
const monitor = createNetworkMonitor({
  store: openNetworkStore(join(projectRoot, 'data', 'speedtests.sqlite')),
  getConfig: () => getConfig().networkStatus
});

const { app, warm, hasBuild } = createApp({
  getConfig,
  timezone,
  monitor,
  distPath: join(projectRoot, 'dist')
});

app.listen(PORT, error => {
  if (error) throw error;
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Household timezone: ${timezone}`);
  const timezoneWarning = missingTimezoneWarning(getConfig().timezone, timezone);
  if (timezoneWarning) console.warn(timezoneWarning);
  monitor.start();
  warm();
  if (existsSync(join(projectRoot, 'public', 'config.json'))) {
    console.warn('WARNING: public/config.json is no longer read and gets copied into dist/ by the build. Move it to the project root (./config.json).');
  }
  if (!hasBuild) {
    console.warn('WARNING: dist/ has no index.html. Run "pnpm run build". Browsers will see a "Build required" page.');
  }
});
