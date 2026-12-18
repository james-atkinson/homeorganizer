#!/bin/bash

# Family Calendar Display Board - Raspberry Pi display setup
# Target: Raspberry Pi OS / Debian with a desktop session and Chromium.
# The app itself runs on a separate server (see deploy/install-ubuntu.sh);
# this only sets up a full-screen Chromium kiosk that opens the server's URL
# on login. Node.js is not needed on the Pi.
#
# Usage: ./deploy/install.sh http://<server-hostname-or-IP>:3000/

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

URL="$1"
if [ -z "$URL" ]; then
  read -r -p "Server URL (e.g. http://192.168.1.20:3000/): " URL
fi
if [ -z "$URL" ]; then
  echo "A server URL is required." >&2
  exit 1
fi

echo "Setting up the Family Calendar Display kiosk for $URL ..."

if ! command -v chromium-browser &>/dev/null && ! command -v chromium &>/dev/null; then
  echo "Chromium not found. Install it with: sudo apt install chromium-browser" >&2
  exit 1
fi
if ! command -v curl &>/dev/null; then
  echo "curl not found. Install it with: sudo apt install curl" >&2
  exit 1
fi

# Remember the URL for the launcher
echo "$URL" > "$SCRIPT_DIR/display-url"

chmod +x "$SCRIPT_DIR/launch-display.sh"

# Autostart the launcher on login
AUTOSTART_DIR="$HOME/.config/autostart"
mkdir -p "$AUTOSTART_DIR"
sed "s|__PROJECT_DIR__|$PROJECT_DIR|g" "$SCRIPT_DIR/autostart.desktop" > "$AUTOSTART_DIR/homeorganizer.desktop"
chmod +x "$AUTOSTART_DIR/homeorganizer.desktop"

echo "Setup complete."
echo ""
echo "To start the display:"
echo "  1. Reboot (autostart will launch the kiosk), or"
echo "  2. Run manually: $SCRIPT_DIR/launch-display.sh"
echo ""
echo "To point at a different server later, edit $SCRIPT_DIR/display-url"
