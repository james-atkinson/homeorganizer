#!/bin/bash
# Kiosk launcher for the Raspberry Pi display.
# The app runs on a separate server; this only opens its URL full screen.
#
# Usage: launch-display.sh [URL]
# The URL can also come from HOMEORGANIZER_URL, or from deploy/display-url
# (written by install.sh). Falls back to http://127.0.0.1:3000/.
# Tries chromium-browser (Raspberry Pi OS) then chromium (Debian).

if [ -z "$DISPLAY" ]; then
  export DISPLAY=:0
fi

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
URL_FILE="$SCRIPT_DIR/display-url"

URL="${1:-$HOMEORGANIZER_URL}"
if [ -z "$URL" ] && [ -f "$URL_FILE" ]; then
  URL="$(head -n 1 "$URL_FILE")"
fi
URL="${URL:-http://127.0.0.1:3000/}"

# Wait for the server to answer (max 60s) so the kiosk doesn't open on an error page
# while the Pi's network is still coming up after boot.
for i in $(seq 1 60); do
  if curl -fsS -o /dev/null --max-time 2 "$URL" 2>/dev/null; then
    break
  fi
  sleep 1
done

# Flags that often fix white/blank screen on Raspberry Pi.
# --ignore-certificate-errors: allow page to load when Pi's SSL to external (e.g. Google Fonts) fails.
CHROMIUM_FLAGS="--kiosk --noerrdialogs --disable-infobars --disable-session-crashed-bubble --disable-restore-session-state --no-sandbox --disable-dev-shm-usage --disable-gpu --disable-software-rasterizer --disable-extensions --ignore-certificate-errors --ignore-ssl-errors"

if command -v chromium-browser &>/dev/null; then
  exec chromium-browser $CHROMIUM_FLAGS "$URL"
elif command -v chromium &>/dev/null; then
  exec chromium $CHROMIUM_FLAGS "$URL"
else
  echo "No Chromium found. Install with: sudo apt install chromium-browser" >&2
  exit 1
fi
