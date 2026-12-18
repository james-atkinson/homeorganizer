#!/bin/bash

# Family Calendar Display Board - Installation Script for Ubuntu Server
# Target: Ubuntu Server 20.04 or newer (headless; no display/Chromium)
# Installs Node.js 24 LTS, builds the app, and adds a systemd user service to run on boot.
# The Raspberry Pi display only opens this server's URL; see deploy/install.sh.

set -e

REQUIRED_NODE_MAJOR=24

# Run from project root (script lives in deploy/)
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

echo "Installing Family Calendar Display Board (Ubuntu Server)..."

if [ -f /etc/os-release ]; then
  . /etc/os-release
  if [ "$ID" != "ubuntu" ]; then
    echo "This script is for Ubuntu. Detected: $ID"
    exit 1
  fi
  # Parse major version (e.g. 22.04 -> 22, 20.04 -> 20)
  UBUNTU_MAJOR="${VERSION_ID%%.*}"
  if [ -z "$UBUNTU_MAJOR" ] || [ "$UBUNTU_MAJOR" -lt 20 ]; then
    echo "Ubuntu 20.04 or newer is required. Detected: $VERSION_ID"
    exit 1
  fi
fi

# NodeSource's package installs Node here. Another, older Node (nvm, /usr/local,
# snap) may come first on PATH; the app must not end up running on that one.
SYSTEM_NODE=/usr/bin/node

node_major() {
  "$1" -v 2>/dev/null | sed -E 's/^v([0-9]+).*/\1/'
}

new_enough() {
  [ -x "$1" ] && [ "$(node_major "$1")" -ge "$REQUIRED_NODE_MAJOR" ] 2>/dev/null
}

# The Node on PATH if it is new enough, otherwise the system one if that is.
pick_node() {
  local on_path
  on_path="$(command -v node 2>/dev/null || true)"
  if [ -n "$on_path" ] && new_enough "$on_path"; then
    echo "$on_path"
  elif new_enough "$SYSTEM_NODE"; then
    echo "$SYSTEM_NODE"
  fi
}

NODE_BIN="$(pick_node)"
if [ -z "$NODE_BIN" ]; then
  echo "Installing Node.js $REQUIRED_NODE_MAJOR LTS..."
  sudo apt-get update
  # Plain sudo (not -E), so root's gpg files don't end up in your home directory.
  curl -fsSL "https://deb.nodesource.com/setup_${REQUIRED_NODE_MAJOR}.x" | sudo bash -
  sudo apt-get install -y nodejs
  NODE_BIN="$(pick_node)"
fi

if [ -z "$NODE_BIN" ]; then
  echo "Node.js $REQUIRED_NODE_MAJOR+ is required but was not found."
  echo "  node on PATH: $(command -v node 2>/dev/null || echo none) $(node -v 2>/dev/null)"
  echo "  $SYSTEM_NODE: $("$SYSTEM_NODE" -v 2>/dev/null || echo missing)"
  exit 1
fi

ON_PATH="$(command -v node 2>/dev/null || true)"
if [ -n "$ON_PATH" ] && [ "$ON_PATH" != "$NODE_BIN" ]; then
  echo "Note: $ON_PATH is Node $("$ON_PATH" -v); using $NODE_BIN ($("$NODE_BIN" -v)) for this app."
fi

# Put the chosen Node first so pnpm, Vite and every "#!/usr/bin/env node" script
# below run on it too.
NODE_DIR="$(dirname "$NODE_BIN")"
export PATH="$NODE_DIR:$PATH"
echo "Node.js version: $(node -v) ($NODE_BIN)"

# pnpm: corepack (bundled with Node 24) installs the version pinned in package.json's
# "packageManager" field, so every machine uses the same pnpm. Its shim goes next
# to this Node.
COREPACK="$NODE_DIR/corepack"
if [ ! -x "$COREPACK" ]; then
  echo "corepack was not found next to $NODE_BIN. Reinstall Node.js $REQUIRED_NODE_MAJOR (sudo apt-get install --reinstall nodejs)."
  exit 1
fi
if [ -w "$NODE_DIR" ]; then
  "$COREPACK" enable pnpm
else
  sudo "$COREPACK" enable pnpm
fi
echo "pnpm version: $(pnpm -v) ($(command -v pnpm))"

# config.json used to live in public/, which Vite copies into dist/. It now
# belongs at the project root. Move an old one before building.
if [ -f public/config.json ]; then
  if [ -f config.json ]; then
    echo "ERROR: both public/config.json and config.json exist."
    echo "The server uses ./config.json. Delete public/config.json (it holds secrets"
    echo "and would be copied into dist/), then run this script again."
    exit 1
  fi
  echo "Moving public/config.json to the project root (./config.json)..."
  mv public/config.json config.json
  chmod 600 config.json
fi
if [ ! -f config.json ]; then
  echo "NOTE: no config.json yet; the server will start with defaults (no calendar or weather)."
fi

# Dependencies and build
echo "Installing dependencies and building..."
pnpm install --frozen-lockfile
pnpm run build

# systemd user service (runs on boot, restarts on failure)
SYSTEMD_USER_DIR="$HOME/.config/systemd/user"
mkdir -p "$SYSTEMD_USER_DIR"
SERVICE_FILE="$SYSTEMD_USER_DIR/homeorganizer.service"

cat > "$SERVICE_FILE" << EOF
[Unit]
Description=Family Calendar Display Board
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$PROJECT_DIR
ExecStart=$NODE_BIN server/index.js
Restart=on-failure
RestartSec=5
Environment=PORT=3000
Environment=NODE_ENV=production

[Install]
WantedBy=default.target
EOF

echo "Created $SERVICE_FILE"
systemctl --user daemon-reload
systemctl --user enable homeorganizer.service
systemctl --user restart homeorganizer.service

# So the user service runs at boot without being logged in (optional but recommended on headless)
if ! loginctl show-user "$USER" 2>/dev/null | grep -q 'Linger=yes'; then
  echo "Enabling user linger so the app starts on boot (sudo required once)..."
  sudo loginctl enable-linger "$USER" 2>/dev/null || true
fi

echo ""
echo "Installation complete."
echo "  App URL: http://$(hostname -s):3000  (or use this machine's IP/hostname)"
echo "  Create config.json at project root with API keys, calendar URL and \"timezone\""
echo "  (e.g. \"America/Edmonton\"; without it times show in the server's timezone)."
echo ""
echo "Commands:"
echo "  status:  systemctl --user status homeorganizer"
echo "  stop:    systemctl --user stop homeorganizer"
echo "  start:   systemctl --user start homeorganizer"
echo "  logs:    journalctl --user -u homeorganizer -f"
echo ""
