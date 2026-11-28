#!/bin/bash
# PNG z grafik marki (po tools/brand.js): LOGO.png panelu, ikona, social preview.
# Renderuje Google Chrome bez okna. Tylko macOS.
#   bash tools/brand-png.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
A="$ROOT/.github/assets"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
[ -x "$CHROME" ] || { echo "BLAD: brak Google Chrome" >&2; exit 1; }

# shot <svg> <png> <szer> <wys> <skala> <tlo RRGGBBAA>
shot() {
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --virtual-time-budget=5000 \
    --force-device-scale-factor="$5" --default-background-color="$6" \
    --window-size="$3,$4" --screenshot="$2" "file://$1" >/dev/null 2>&1
  echo "$(basename "$2")"
}
size() { sed -n 's/.*<svg[^>]* width="\([0-9]*\)" height="\([0-9]*\)".*/\1 \2/p' "$1" | head -1; }

read W H < <(size "$A/logo-panel.svg")
shot "$A/logo-panel.svg" "$ROOT/LOGO.png" "$W" "$H" 2 00000000
shot "$A/icon.svg" "$A/icon.png" 512 512 1 00000000
shot "$A/social.svg" "$A/social.png" 1280 640 1 0b0b0dff
