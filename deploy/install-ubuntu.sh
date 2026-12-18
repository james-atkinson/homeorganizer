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

node_major() {
  node -v | cut -d'v' -f2 | cut -d'.' -f1
}

# Install Node.js 24 LTS if missing or too old
if ! command -v node &> /dev/null || [ "$(node_major)" -lt "$REQUIRED_NODE_MAJOR" ]; then
  echo "Installing Node.js $REQUIRED_NODE_MAJOR LTS..."
  sudo apt-get update
  curl -fsSL "https://deb.nodesource.com/setup_${REQUIRED_NODE_MAJOR}.x" | sudo -E bash -
  sudo apt-get install -y nodejs
fi

if [ "$(node_major)" -lt "$REQUIRED_NODE_MAJOR" ]; then
  echo "Node.js $REQUIRED_NODE_MAJOR+ required. Current: $(node -v)"
  exit 1
fi
echo "Node.js version: $(node -v)"

# pnpm: corepack (bundled with Node 24) installs the version pinned in package.json's
# "packageManager" field, so every machine uses the same pnpm.
sudo corepack enable pnpm
echo "pnpm version: $(pnpm -v)"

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
NODE_PATH="$(command -v node)"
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
ExecStart=$NODE_PATH server/index.js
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
echo "  Create config.json at project root with API keys and calendar URL."
echo ""
echo "Commands:"
echo "  status:  systemctl --user status homeorganizer"
echo "  stop:    systemctl --user stop homeorganizer"
echo "  start:   systemctl --user start homeorganizer"
echo "  logs:    journalctl --user -u homeorganizer -f"
echo ""
