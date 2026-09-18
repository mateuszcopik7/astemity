#!/bin/bash
# Instaluje panel do Premiere. Domyslnie symlink (edytujesz - widac od razu).
# Jesli Premiere nie pokaze panelu, uruchom:  ./install.sh copy
set -e
SRC="$(cd "$(dirname "$0")" && pwd)"
DST="$HOME/Library/Application Support/Adobe/CEP/extensions/pl.mateusz.prtoolkit"

for v in 10 11 12; do defaults write com.adobe.CSXS.$v PlayerDebugMode 1 2>/dev/null || true; done
killall cfprefsd 2>/dev/null || true

rm -rf "$DST"
if [ "$1" = "copy" ]; then
  mkdir -p "$DST"
  rsync -a --exclude .git --exclude test --exclude install.sh "$SRC/" "$DST/"
  echo "Skopiowano do: $DST"
else
  ln -s "$SRC" "$DST"
  echo "Podlinkowano: $DST -> $SRC"
fi
echo "Zrestartuj Premiere Pro, potem: Okno > Rozszerzenia > PR Toolkit"
