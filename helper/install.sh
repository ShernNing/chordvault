#!/bin/bash
# Starts the YouTube helper whenever you log in to this Mac.
#   bash helper/install.sh              set it up, or update it
#   bash helper/install.sh --uninstall  remove it
set -euo pipefail

NAME=com.chordvault.youtube-helper
PLIST="$HOME/Library/LaunchAgents/$NAME.plist"
# macOS stops background programs from reading Documents, so run a copy from here.
APP="$HOME/Library/Application Support/ChordVault YouTube helper"
LOG="$HOME/Library/Logs/$NAME.log"

launchctl bootout "gui/$UID/$NAME" 2>/dev/null || true

if [ "${1:-}" = "--uninstall" ]; then
  rm -f "$PLIST" "$LOG" "$APP/server.mjs"
  rmdir "$APP" 2>/dev/null || true
  echo "The YouTube helper is removed."
  exit 0
fi

NODE=$(command -v node) || { echo "Install Node first: brew install node"; exit 1; }
"$NODE" -e 'process.exit(parseInt(process.versions.node) >= 22 ? 0 : 1)' || { echo "Node 22 or newer is needed."; exit 1; }
[ -x /opt/homebrew/bin/yt-dlp ] || [ -x /usr/local/bin/yt-dlp ] || { echo "Install yt-dlp first: brew install yt-dlp"; exit 1; }

mkdir -p "$APP" "$(dirname "$PLIST")" "$(dirname "$LOG")"
cp "$(cd "$(dirname "$0")" && pwd)/server.js" "$APP/server.mjs"

xml() { printf '%s' "$1" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g'; }
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$NAME</string>
  <key>ProgramArguments</key>
  <array><string>$(xml "$NODE")</string><string>$(xml "$APP/server.mjs")</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>$(xml "$LOG")</string>
  <key>StandardErrorPath</key><string>$(xml "$LOG")</string>
</dict>
</plist>
PLIST

launchctl bootstrap "gui/$UID" "$PLIST"
echo "The YouTube helper is running, and will start each time you log in."
