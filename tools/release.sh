#!/bin/bash
# Wydanie nowej wersji panelu na GitHub. Uruchamiaj tylko swiadomie.
#   tools/release.sh 0.3.1 "Co sie zmienilo"
# Kroki: wersja w manifescie, commit, tag vX.Y.Z, zip z tagu (bez test/,
# tools/, CLAUDE.md), push, gh release z plikiem astemity-X.Y.Z.zip.
# Panele z tokenem zobacza pasek "Jest X.Y.Z - Aktualizuj" przy starcie.
set -euo pipefail

V="${1:-}"
NOTES="${2:-Astemity $V}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GH="$(command -v gh || echo /opt/homebrew/bin/gh)"
MANIFEST="$ROOT/CSXS/manifest.xml"
NAME="astemity-$V"

die() { echo "BLAD: $*" >&2; exit 1; }

[[ "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "podaj wersje X.Y.Z, np. tools/release.sh 0.3.1"
cd "$ROOT"
[ -x "$GH" ] || die "brak gh (brew install gh)"
"$GH" auth status >/dev/null 2>&1 || die "gh niezalogowany (gh auth login)"
[ -z "$(git status --porcelain)" ] || die "niezacommitowane zmiany - najpierw commit"
[ "$(git branch --show-current)" = "main" ] || die "wydanie tylko z galezi main"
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
rm -rf "$TMP/$NAME/test" "$TMP/$NAME/tools" "$TMP/$NAME/CLAUDE.md" "$TMP/$NAME/.gitignore"
[ -f "$TMP/$NAME/CSXS/manifest.xml" ] || die "paczka bez manifestu"
[ ! -e "$TMP/$NAME/.env" ] || die ".env w paczce"
(cd "$TMP" && zip -qr -X "$NAME.zip" "$NAME")
ls -lh "$TMP/$NAME.zip" | awk '{print "   " $5}'

echo "== Push"
git push -q origin main
git push -q origin "v$V"

echo "== Wydanie na GitHubie"
"$GH" release create "v$V" "$TMP/$NAME.zip" --title "Astemity $V" --notes "$NOTES"
echo "Gotowe: v$V"
