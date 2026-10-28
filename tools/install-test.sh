#!/bin/bash
# Instaluje drugi panel "Astemity Test" obok zwyklego Astemity (macOS).
# Pliki panelu to symlinki do tego folderu: edytujesz kod, w tescie widac
# go po Reload. Zwykly Astemity (zainstalowana kopia) zostaje bez zmian.
# Wlasny manifest z ID pl.mateusz.astemity.test, ustawienia w pr-toolkit-test.
# Usuniecie:  bash tools/install-test.sh remove
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)"
DST="$HOME/Library/Application Support/Adobe/CEP/extensions/pl.mateusz.astemity.test"
CFG="$HOME/Library/Application Support"

rm -rf "$DST"
if [ "$1" = "remove" ]; then echo "Usunieto: $DST"; exit 0; fi

for v in 10 11 12; do defaults write com.adobe.CSXS.$v PlayerDebugMode 1 2>/dev/null || true; done
killall cfprefsd 2>/dev/null || true

mkdir -p "$DST/CSXS"
# Wszystko poza manifestem, testami i narzedziami jako symlink.
# .git tez - updater widzi folder roboczy i sie wylacza (nie nadpisze repo).
for f in "$SRC"/* "$SRC"/.git "$SRC"/.env; do
  n="$(basename "$f")"
  case "$n" in CSXS|test|tools|installer|install.sh|install.bat) continue ;; esac
  [ -e "$f" ] && ln -s "$f" "$DST/$n"
done

sed -e 's/ExtensionBundleId="pl.mateusz.prtoolkit"/ExtensionBundleId="pl.mateusz.astemity.test"/' \
    -e 's/pl\.mateusz\.prtoolkit\.panel/pl.mateusz.astemity.test/g' \
    -e 's/ExtensionBundleName="Astemity"/ExtensionBundleName="Astemity Test"/' \
    -e 's|<Menu>Astemity</Menu>|<Menu>Astemity Test</Menu>|' \
    "$SRC/CSXS/manifest.xml" > "$DST/CSXS/manifest.xml"

# Start ustawien testowych: kopia prawdziwych, tylko za pierwszym razem.
if [ ! -d "$CFG/pr-toolkit-test" ] && [ -d "$CFG/pr-toolkit" ]; then
  cp -R "$CFG/pr-toolkit" "$CFG/pr-toolkit-test"
  echo "Skopiowano ustawienia do: $CFG/pr-toolkit-test"
fi

echo "Zainstalowano: $DST -> $SRC"
echo "Zrestartuj Premiere Pro, potem: Okno > Rozszerzenia > Astemity Test"
