#!/bin/bash
# Wydanie nowej wersji panelu na GitHub. Uruchamiaj tylko swiadomie.
#   tools/release.sh 0.3.1 "Co sie zmienilo"
#
# Dwa repozytoria:
#   mateuszcopik7/astemity          prywatne - kod, commity, tagi
#   mateuszcopik7/astemity-releases publiczne - same wydania (paczki)
#
# Kroki: wersja w manifescie, commit, tag vX.Y.Z, push do prywatnego,
# zip z tagu (bez test/, tools/, installer/, CLAUDE.md), DMG dla macOS,
# wydanie w repo publicznym z oboma plikami. Instalator Windows (.exe)
# dokleja do tego wydania GitHub Actions w repo publicznym (Inno Setup
# kompiluje sie tylko na Windowsie).
#
# Poprawka do wydanej wersji bez tego, co juz jest na main: galaz wydanie/X.Y.Z
# od taga poprzedniego wydania, cherry-pick, release.sh z tej galezi, na koniec
# merge tej galezi do main (wersja w manifescie).
#
# Panele zobacza pasek "Jest X.Y.Z - Aktualizuj" przy starcie.
set -euo pipefail

V="${1:-}"
NOTES="${2:-Astemity $V}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GH="$(command -v gh || echo /opt/homebrew/bin/gh)"
MANIFEST="$ROOT/CSXS/manifest.xml"
NAME="astemity-$V"
PUB="mateuszcopik7/astemity-releases"

die() { echo "BLAD: $*" >&2; exit 1; }

[[ "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "podaj wersje X.Y.Z, np. tools/release.sh 0.3.1"
cd "$ROOT"
[ -x "$GH" ] || die "brak gh (brew install gh)"
"$GH" auth status >/dev/null 2>&1 || die "gh niezalogowany (gh auth login)"
[ -z "$(git status --porcelain)" ] || die "niezacommitowane zmiany - najpierw commit"
BRANCH="$(git branch --show-current)"
[ "$BRANCH" = "main" ] || [ "$BRANCH" = "wydanie/$V" ] || die "wydanie tylko z galezi main albo wydanie/$V"
git rev-parse "v$V" >/dev/null 2>&1 && die "tag v$V juz istnieje"

OLD="$(sed -n 's/.*ExtensionBundleVersion="\([^"]*\)".*/\1/p' "$MANIFEST")"
NEWEST="$(printf '%s\n%s\n' "$OLD" "$V" | sort -V | tail -1)"
[ "$V" != "$OLD" ] && [ "$NEWEST" = "$V" ] || die "wersja $V nie jest nowsza niz $OLD"

echo "== Test logiki"
for f in test/test-*.js; do node "$f" >/dev/null || die "test nie przeszedl: $f"; done

echo "== Wersja $OLD -> $V"
sed -i '' "s/ExtensionBundleVersion=\"$OLD\"/ExtensionBundleVersion=\"$V\"/; s/Version=\"$OLD\"\/>/Version=\"$V\"\/>/" "$MANIFEST"
grep -q "ExtensionBundleVersion=\"$V\"" "$MANIFEST" || die "nie podmienilem wersji w manifescie"
git add "$MANIFEST"
git commit -q -m "Release v$V"
git tag -a "v$V" -m "$NOTES"

echo "== Paczka $NAME.zip"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
# Z tagu, nie z folderu: tylko pliki z repo, nigdy .env ani smieci.
git archive --format=tar --prefix="$NAME/" "v$V" | tar -x -C "$TMP"
rm -rf "$TMP/$NAME/test" "$TMP/$NAME/tools" "$TMP/$NAME/installer" \
       "$TMP/$NAME/CLAUDE.md" "$TMP/$NAME/.gitignore" \
       "$TMP/$NAME/docs" "$TMP/$NAME/.github" "$TMP/$NAME/README.en.md"
[ -f "$TMP/$NAME/CSXS/manifest.xml" ] || die "paczka bez manifestu"
[ ! -e "$TMP/$NAME/.env" ] || die ".env w paczce"
(cd "$TMP" && zip -qr -X "$NAME.zip" "$NAME")
ls -lh "$TMP/$NAME.zip" | awk '{print "   " $5}'

echo "== Obraz DMG dla macOS"
DMG="$TMP/Astemity-$V.dmg"
bash "$ROOT/installer/build-dmg.sh" "$V" "$TMP/$NAME" "$DMG" >/dev/null
ls -lh "$DMG" | awk '{print "   " $5}'

echo "== Push do repo prywatnego"
git push -q origin "$BRANCH"
git push -q origin "v$V"

echo "== Wydanie w repo publicznym ($PUB)"
"$GH" release create "v$V" "$TMP/$NAME.zip" "$DMG" \
  --repo "$PUB" --target main --title "Astemity $V" --notes "$NOTES"

echo "== Instalator Windows (GitHub Actions)"
echo "   .exe doklei sie do wydania za 2-4 minuty. Podglad:"
echo "   $GH run watch --repo $PUB"
echo "Gotowe: v$V"
echo "Do rozdania: https://github.com/$PUB/releases/latest"
