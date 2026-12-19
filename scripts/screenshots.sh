#!/usr/bin/env bash
# Regenerate the README screenshots from the running app.
# Usage: start the app first (npm start), then run this script.
# Set CHROME to your Chromium/Chrome binary if it is not on PATH.
set -euo pipefail
cd "$(dirname "$0")/.."
CHROME="${CHROME:-chromium}"
BASE="${BASE:-http://127.0.0.1:4173}"
mkdir -p docs/screenshots

shot() {
  "$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars \
    --window-size="$2" --virtual-time-budget=4000 \
    --screenshot="docs/screenshots/$1" "$BASE/$3"
}

shot dashboard.png 1440,1650 "#dashboard"
shot vendor-detail.png 1440,1950 "#vendor/sample-boateng"
shot vendors.png 1440,1450 "#vendors"
shot mobile.png 390,1200 "#vendors"
echo "Screenshots written to docs/screenshots/"
