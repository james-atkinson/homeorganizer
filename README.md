# Family Calendar Display Board

A Vue 3 application for a kitchen display board featuring calendar, weather, configurable RSS news feeds, and rotating background images. The app runs on a server; a Raspberry Pi shows it full screen in Chromium. This is a non-interactive display - all content updates automatically with no user interaction required.

## Features

- **Monthly Calendar View**: Displays events from a Google Calendar .ics file
- **Date & Time Display**: Large, readable current date and time
- **Upcoming Events List**: Shows all events up to 15 days out
- **Weather Widget**: Current weather and 5-day forecast from OpenWeatherMap
- **News Headlines**: Rotating headlines from configurable RSS feeds
- **Rotating Background**: Space images from ESA/Hubble and ESA/Webb, plus optional Pexels, Pixabay and Unsplash
- **Network Status**: Internet/local network health, speed trends, and 24-hour uptime summary
- **1080p Optimized**: Designed specifically for 1920x1080 displays

## Prerequisites

- Node.js 24 LTS (see `.nvmrc`; `nvm use` picks it up)
- pnpm, at the version pinned in `package.json`'s `packageManager` field. With Node 24, `corepack enable pnpm` installs it automatically.
- OpenWeatherMap API key (free tier available at [openweathermap.org](https://openweathermap.org/api))
- Google Calendar .ics file URL (public or private share link)

## Architecture

- **Backend API Server** (Express 5, Node 24): Runs on port 3000 and serves the built frontend. It does the heavy lifting so the Pi only renders: it parses the calendar (expanding recurring events and resolving holidays), fetches and parses every RSS feed in parallel, builds the wallpaper pool from all image providers, and proxies weather. Results are cached and refreshed in the background, and API keys and the private calendar URL never leave the server. Endpoints: `/api/time`, `/api/config`, `/api/calendar?from=YYYY-MM-DD&days=N`, `/api/news`, `/api/wallpapers`, `/api/weather`, `/api/network-status`
- **Frontend** (Vue 3 + Vite 8): The display interface that calls the backend API endpoints
- **Display** (Raspberry Pi, Chromium 72): Opens the server's URL in kiosk mode. Nothing else runs on the Pi.

### Chromium 72 compatibility

The Pi's browser is Chromium 72, so the production build targets it directly (`build.target` / `build.cssTarget` in `vite.config.js`), and `@vitejs/plugin-legacy` adds polyfills for newer JavaScript APIs that dependencies use (for example `Object.fromEntries`). CSS that Chromium 72 cannot handle at all, such as flexbox `gap`, still has to be avoided in source; see `.cursor/rules/chromium72-compatibility.mdc`.

## Installation

### Development Setup

1. Clone or download this repository
2. Use Node 24 and enable pnpm:
   ```bash
   nvm use
   corepack enable pnpm
   ```
3. Install dependencies:
   ```bash
   pnpm install
   ```
4. Configure your settings in `config.json` at the project root (see Configuration section). The file is not served to the web; the app receives a sanitized config from `/api/config`.
5. Start the development servers (both backend API and frontend):
   ```bash
   pnpm run dev
   ```
   This starts:
   - Backend API server on `http://localhost:3000`
   - Frontend dev server on `http://localhost:5173`
6. Open `http://localhost:5173` in your browser (the frontend will proxy API calls to the backend)

### Production Build

1. Build the production bundle:
   ```bash
   pnpm run build
   ```
2. Start the production server:
   ```bash
   pnpm start
   ```
   This starts the Express server on `http://localhost:3000` which serves both the API and the built frontend.

### Ubuntu Server (runs the app)

Target: **Ubuntu Server 20.04 or newer**. Installs the app as a systemd user service.

1. Copy or clone the project to the server
2. From the project root, run:
   ```bash
   chmod +x deploy/install-ubuntu.sh
   ./deploy/install-ubuntu.sh
   ```
3. Create `config.json` at the project root (see Configuration section)
4. Open `http://<server-hostname-or-IP>:3000` in a browser

The installer installs Node.js 24 LTS (from NodeSource) if needed, enables pnpm through corepack, installs dependencies from the lockfile, builds the app, and enables a user systemd service so it starts on boot. Use `systemctl --user status homeorganizer` to check status and `journalctl --user -u homeorganizer -f` for logs.

If an older Node.js comes first on your `PATH` (for example from nvm), the installer leaves it alone and uses NodeSource's `/usr/bin/node` for the build and the service; it prints a note when it does this.

To update after pulling new code, run the installer again (it rebuilds and restarts the service). Check that it ends with "Installation complete." and that `systemctl --user status homeorganizer` shows a fresh start time.

### Raspberry Pi display (kiosk)

The Pi only runs Chromium; it does not need Node.js or a copy of the built app.

1. Copy the `deploy/` folder (or the whole project) to the Pi
2. Install Chromium and curl if needed: `sudo apt install chromium-browser curl`
3. Run the setup script with your server's URL:
   ```bash
   ./deploy/install.sh http://<server-hostname-or-IP>:3000/
   ```
4. Reboot (or run `./deploy/launch-display.sh` to start manually)

Chromium opens the URL in full-screen kiosk mode on login. The URL is saved in `deploy/display-url`; edit it to point at a different server. The launcher uses `chromium-browser` (Raspberry Pi OS) or `chromium` (Debian), whichever is installed.

## Configuration

Create or edit `config.json` at the **project root**. Never put it in `public/`: Vite serves and copies everything in that folder, so the file would be readable by anyone on your network. The server reads `config.json` and never serves it directly; the web interface receives a sanitized copy from `/api/config` (API keys and private calendar URLs are omitted). `config.json` is in `.gitignore` so secrets are not committed.

Every setting is optional: anything missing or invalid falls back to the defaults in `shared/config.js`. The server picks up changes to `config.json` without a restart (except `timezone`); reload the display to apply display intervals.

### Timezone

```json
{
  "timezone": "America/Edmonton"
}
```

IANA timezone for the household. **Set this if the server's clock is UTC** (the usual setup for a server), otherwise the clock and every event will show UTC times; the server logs a warning at startup when it is missing on a UTC machine. Without it the server's system timezone is used. The server computes calendar days, event times and the clock in this zone and sends them to the display, so the Pi's own (outdated) timezone settings don't matter. Restart the server after changing it.

### Calendar

```json
{
  "calendar": {
    "icsUrl": "https://calendar.google.com/calendar/ical/YOUR_CALENDAR_ID/basic.ics",
    "holidayCountry": "CA",
    "holidayState": "AB"
  }
}
```

- `holidayCountry` / `holidayState` (optional): which public holidays theme today's calendar cell (defaults: `CA`, no province). Uses [date-holidays](https://github.com/commenthol/date-holidays) codes.

To get your Google Calendar .ics URL:
1. Open Google Calendar
2. Go to Settings → Settings for my calendars
3. Select your calendar
4. Scroll to "Integrate calendar"
5. Copy the "Public URL to .ics file" or "Secret address in iCal format"

### Weather

```json
{
  "weather": {
    "apiKey": "YOUR_OPENWEATHER_API_KEY",
    "location": {
      "city": "Edmonton",
      "country": "CA"
    }
  }
}
```

Get your free API key at [openweathermap.org](https://openweathermap.org/api)

### News

```json
{
  "news": {
    "rssFeeds": [
      {
        "name": "CBC Canada News",
        "url": "https://www.cbc.ca/webfeed/rss/rss-canada",
        "enabled": true
      },
      {
        "name": "CBC World News",
        "url": "https://www.cbc.ca/webfeed/rss/rss-world",
        "enabled": true
      },
      {
        "name": "BBC World",
        "url": "https://feeds.bbci.co.uk/news/world/rss.xml",
        "enabled": true
      },
      {
        "name": "Al Jazeera",
        "url": "https://www.aljazeera.com/xml/rss/all.xml",
        "enabled": true
      },
      {
        "name": "The Guardian World",
        "url": "https://www.theguardian.com/world/rss",
        "enabled": true
      },
      {
        "name": "NPR World",
        "url": "https://feeds.npr.org/1004/rss.xml",
        "enabled": true
      },
      {
        "name": "DW World",
        "url": "https://rss.dw.com/rdf/rss-en-world",
        "enabled": true
      }
    ],
    "refreshInterval": 600000,
    "headlineDisplayInterval": 6000
  }
}
```

- `rssFeeds`: Array of RSS feeds to fetch headlines from
- `refreshInterval`: How often to refresh headlines (milliseconds)
- `headlineDisplayInterval`: How long to display each headline (milliseconds)

Recommended Canadian sources include CBC Canada/World/local feeds, CTV top stories/Canada, and Global News feeds. Good non-US-centric world sources include BBC World, Al Jazeera, The Guardian World, and Deutsche Welle. NPR World is included as one US-based world news source.

### Wallpaper

```json
{
  "wallpaper": {
    "enabled": true,
    "providers": ["pexels", "pixabay", "unsplash", "esa"],
    "queries": [
      "landscape",
      "scenic landscape",
      "panoramic view",
      "city skyline",
      "city at night",
      "street photography",
      "architecture",
      "modern architecture",
      "historic architecture",
      "ocean",
      "coastline",
      "beach",
      "waterfall",
      "river",
      "lake",
      "forest",
      "autumn forest",
      "misty forest",
      "mountains",
      "snowy mountains",
      "desert",
      "canyon",
      "prairie",
      "field",
      "sunrise",
      "sunset",
      "clouds",
      "storm clouds",
      "space",
      "deep space",
      "stars",
      "galaxy",
      "nebula",
      "hubble",
      "james webb telescope",
      "earth from space",
      "mars",
      "moon",
      "aurora",
      "abstract texture",
      "abstract pattern",
      "geometric pattern",
      "colorful abstract",
      "wildlife",
      "birds",
      "flowers",
      "botanical",
      "northern lights",
      "weather",
      "travel",
      "train",
      "bridge",
      "harbour",
      "island",
      "garden",
      "macro photography",
      "aerial photography",
      "night photography",
      "winter scene",
      "spring flowers",
      "summer landscape",
      "autumn landscape"
    ],
    "rotationInterval": 600000,
    "imagePoolRefreshInterval": 7200000
  }
}
```

- `providers`: Image providers to use. `esa` works without a key; `pexels`, `pixabay`, and `unsplash` require server-side API keys and are skipped when their key is missing.
- `queries`: Broad image search terms. Keep these varied for a wide background mix.
- `enabled`: Set to `false` to show a plain gradient instead of photos.
- `rotationInterval`: How often to change the background image (milliseconds, default 10 minutes). The pool is shuffled on the server and shown in order, so no image repeats until all have been shown.
- `imagePoolRefreshInterval`: How often to refresh the image pool (milliseconds, default 2 hours)

Image provider notes:

- **ESA**: No API key required. Uses the ESA/Hubble and ESA/Webb image feeds (CC BY 4.0). These feeds have no text search, so queries only soft-filter the pool by keyword.
- **Pexels**: Free API key required. Sign up at [pexels.com/api](https://www.pexels.com/api/), create an API key, then set `PEXELS_API_KEY` in `.env`.
- **Pixabay**: Free API key required. Sign up at [pixabay.com/api/docs](https://pixabay.com/api/docs/), copy your API key, then set `PIXABAY_API_KEY` in `.env`.
- **Unsplash**: Free access key required. Create an app at [unsplash.com/developers](https://unsplash.com/developers), copy the Access Key, then set `UNSPLASH_ACCESS_KEY` in `.env`. Unsplash demo apps have rate limits, so keep ESA enabled as a fallback.

Create `.env` at the project root (or copy `.env.example`) and fill in any provider keys you want to use:

```dotenv
PEXELS_API_KEY=your_pexels_key
PIXABAY_API_KEY=your_pixabay_key
UNSPLASH_ACCESS_KEY=your_unsplash_access_key
```

The server loads `.env` automatically before reading provider keys. Real environment variables still override `.env` values if both are set. Keep image provider API keys in `.env`, not in `config.json`. The dashboard shows returned credit text in the lower-right corner when available. Reddit sources were removed because Reddit blocks anonymous/scripted JSON requests with anti-bot and network-security protections.

### Network Status

```json
{
  "networkStatus": {
    "uptimeWindowHours": 24,
    "localCheck": {
      "enabled": true,
      "target": "auto"
    },
    "thresholds": {
      "ping": {
        "goodMs": 60,
        "slowMs": 150
      },
      "download": {
        "goodMbps": 50,
        "limitedMbps": 15
      },
      "upload": {
        "goodMbps": 10,
        "limitedMbps": 3
      }
    }
  }
}
```

- `uptimeWindowHours`: Window used for the persistent uptime percentage and outage count.
- `localCheck.enabled`: Enables a local network probe in addition to the internet probe.
- `localCheck.target`: Use `"auto"` to detect the default gateway, or set a router/gateway hostname or IP address.
- `thresholds`: Controls the `Good`, `Limited`, `Slow`, and `Poor` labels shown by the widget.

The backend stores recent ping and speed-test history in `data/speedtests.sqlite`. Ping history powers the uptime summary and outage count; speed-test history powers download/upload trend indicators.

## Development

### Project Structure

```
homeorganizer/
├── shared/
│   └── config.js        # Config defaults and validation, used by server and display
├── server/
│   ├── index.js         # Startup: config, network monitor, listen
│   ├── app.js           # Express app: mounts the API routes and serves dist/
│   ├── routes/          # One router per /api endpoint group
│   └── lib/             # Calendar, news, wallpapers, weather, network monitor, caching, HTTP helpers
├── src/
│   ├── components/      # Vue components
│   ├── composables/     # usePolling and the shared clock (useNow)
│   ├── services/        # API service modules
│   ├── utils/           # Household time, config, error banner
│   └── styles/          # Global styles
├── config.json          # Configuration (project root; not served; see .gitignore)
├── .env                 # Optional local API keys (ignored; copy from .env.example)
├── .env.example         # Example local environment file
├── public/
├── deploy/              # Deployment scripts
└── dist/                # Production build output
```

### Available Scripts

- `pnpm run dev` - Start the API server and the Vite dev server
- `pnpm run build` - Build for production
- `pnpm run preview` - Preview production build
- `pnpm test` - Run unit tests (Node's built-in test runner)

### Testing

`pnpm test` runs every `*.test.js` file under `src/`, `server/` and `shared/`.

The application can also be checked locally in any modern browser:
- Use browser fullscreen mode (F11) to simulate kiosk experience
- Test at 100% zoom to verify 1080p layout
- Use browser dev tools to debug API calls and component state

## Troubleshooting

### `apt update` fails with "does no longer have a Release file" (Raspbian Stretch)

If you see a 404 for `raspbian stretch Release`, your Raspberry Pi is on **Raspbian Stretch** (Debian 9), which is end-of-life. Use the **legacy** mirror (neither the old mirror nor `archive.raspbian.org` host Stretch anymore):

```bash
sudo sed -i 's|http://archive.raspbian.org/raspbian|http://legacy.raspbian.org/raspbian|g' /etc/apt/sources.list
sudo sed -i 's|http://mirrordirector.raspbian.org/raspbian|http://legacy.raspbian.org/raspbian|g' /etc/apt/sources.list
```

If you have files in `/etc/apt/sources.list.d/` that reference `archive.raspbian.org` or `mirrordirector.raspbian.org` for Raspbian, change those to `http://legacy.raspbian.org/raspbian` as well. Then run `sudo apt update` again. Stretch no longer receives security updates; since the Pi only runs Chromium, upgrading it is optional for this app.

### Calendar events not showing

- Verify the .ics URL is accessible
- Check browser console for CORS errors
- Ensure the calendar URL is correct and publicly accessible

### Weather not loading

- Verify your OpenWeatherMap API key is correct
- Check that the API key has not exceeded rate limits
- Ensure the city and country are spelled correctly

### Wallpapers not loading

- Verify network connectivity
- Check the server log for ESA feed errors (the feeds are retried once after a delay)
- If using Pexels, Pixabay, or Unsplash, verify the matching environment variable is set on the server
- Check browser console for errors

### Application not starting on boot

- Verify the autostart desktop file exists in `~/.config/autostart/homeorganizer.desktop`
- Check that Chromium is installed: `which chromium-browser` or `which chromium` (Debian/Raspberry Pi OS)
- Ensure the launcher is executable: `chmod +x /path/to/project/deploy/launch-display.sh`
- Verify the project path in the autostart file matches your install
- Check system logs for errors

### White or blank page on the Pi only

If the app works in a browser on a laptop at `http://<server-ip>:3000/` but shows a white page in Chromium on the Pi:

1. **Read the error box** – The page shows a dark "load-error" box if a script fails or throws. That message is usually the cause, e.g. a JavaScript feature Chromium 72 lacks.
2. **Rebuild on the server** – Pull the latest code on the server, run `pnpm run build`, and restart the service (`systemctl --user restart homeorganizer`), then reload on the Pi.
3. **Check the built output** – After changing dependencies or CSS, search `dist/assets/*.css` for `inset:` and flexbox `gap` (both unsupported on Chromium 72), and look for new JavaScript APIs newer than Chrome 72. `@vitejs/plugin-legacy` polyfills most APIs, but syntax and CSS it cannot fix.
4. **"Build required" page** – The server has no `dist/` build. Run `pnpm run build` on the server and restart it.
5. **Pi clock or certificates** – If other sites fail too, set the Pi's time (`sudo timedatectl set-ntp true`); the launcher already passes `--ignore-certificate-errors` and `--disable-gpu`.
6. **Check Chromium's version** – `chromium-browser --version`. The build targets Chromium 72; anything older may need `build.target` lowered in `vite.config.js`.

## License

This project is for personal use.
