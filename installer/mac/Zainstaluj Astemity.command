#!/bin/bash
# Instalator Astemity dla macOS. Lezy w obrazie DMG obok folderu z panelem.
# Kopiuje panel do folderu rozszerzen CEP i wlacza tryb debug
# (panel jest niepodpisany - bez tego Premiere go nie wczyta).
set -u

ID="pl.mateusz.prtoolkit"
SRC="$(cd "$(dirname "$0")" && pwd)/Astemity"
DST="$HOME/Library/Application Support/Adobe/CEP/extensions/$ID"

echo "Astemity - instalacja"
echo

if [ ! -f "$SRC/CSXS/manifest.xml" ]; then
  echo "BLAD: obok tego pliku nie ma folderu Astemity z panelem."
  echo "Otworz obraz DMG i uruchom skrypt z jego wnetrza."
  read -n 1 -s -r -p "Nacisnij dowolny klawisz, zeby zamknac."
  exit 1
fi

for v in 9 10 11 12; do
  defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1 2>/dev/null || true
done
killall cfprefsd 2>/dev/null || true
echo "Tryb debug wlaczony dla CSXS 9-12."

# Kopia zastepuje stara wersje. Ustawienia leza gdzie indziej
# (~/Library/Application Support/pr-toolkit) i nie sa ruszane.
rm -rf "$DST"
mkdir -p "$(dirname "$DST")"
if ! ditto "$SRC" "$DST"; then
  echo "BLAD: nie udalo sie skopiowac panelu do:"
  echo "  $DST"
  read -n 1 -s -r -p "Nacisnij dowolny klawisz, zeby zamknac."
  exit 1
fi

# System oznacza pliki z pobranego DMG kwarantanna - Premiere
# potrafi wtedy odmowic wczytania panelu.
xattr -dr com.apple.quarantine "$DST" 2>/dev/null || true

echo "Zainstalowano w:"
echo "  $DST"
echo
echo "Zamknij Premiere Pro calkowicie i odpal ponownie,"
echo "potem: Okno > Rozszerzenia > Astemity"
echo
read -n 1 -s -r -p "Nacisnij dowolny klawisz, zeby zamknac."
