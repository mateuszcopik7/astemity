#!/bin/bash
# Buduje obraz DMG z panelem i skryptami instalacji dla macOS.
#   installer/build-dmg.sh <wersja> <folder-z-panelem> <plik-wyjsciowy.dmg>
# Wolane z tools/release.sh. Dziala tylko na macOS (hdiutil).
set -euo pipefail

V="${1:?podaj wersje}"
SRC="${2:?podaj folder z panelem}"
OUT="${3:?podaj plik wyjsciowy}"
HERE="$(cd "$(dirname "$0")" && pwd)"

[ -f "$SRC/CSXS/manifest.xml" ] && [ -f "$HERE/mac/Zainstaluj Astemity.command" ] || {
  echo "BLAD: brak panelu albo skryptow instalacji" >&2; exit 1; }

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
DIR="$STAGE/Astemity $V"
mkdir -p "$DIR"

ditto "$SRC" "$DIR/Astemity"
cp "$HERE/mac/Zainstaluj Astemity.command" "$DIR/"
cp "$HERE/mac/Odinstaluj Astemity.command" "$DIR/"
chmod +x "$DIR"/*.command

cat > "$DIR/PRZECZYTAJ-MNIE.txt" <<TXT
Astemity $V - panel do Adobe Premiere Pro (macOS)

INSTALACJA
1. Kliknij prawym przyciskiem na "Zainstaluj Astemity.command" i wybierz
   "Otworz". Zwykle dwuklikniecie zablokuje system, bo plik nie jest
   podpisany - w oknie z ostrzezeniem kliknij "Otworz" jeszcze raz.
2. Poczekaj na napis "Zainstalowano w: ...".
3. Zamknij Premiere Pro calkowicie i odpal ponownie.
4. Okno > Rozszerzenia > Astemity

Gdyby macOS nie dal otworzyc pliku w ogole:
Ustawienia systemowe > Prywatnosc i ochrona > przewin na dol >
przy komunikacie o zablokowanym pliku kliknij "Otworz mimo to".

AKTUALIZACJE
Panel sam sprawdza nowa wersje przy starcie. Pasek "Jest X.Y.Z - Aktualizuj"
w menu > Panel robi wszystko jednym klikiem. Instalator jest potrzebny
tylko raz.

DEINSTALACJA
"Odinstaluj Astemity.command" (tez prawym przyciskiem > Otworz).
Zapyta, czy usunac takze ustawienia - domyslnie je zostawia.
TXT

rm -f "$OUT"
hdiutil create -quiet -volname "Astemity $V" -srcfolder "$STAGE" -ov -format UDZO "$OUT"
echo "DMG: $OUT"
