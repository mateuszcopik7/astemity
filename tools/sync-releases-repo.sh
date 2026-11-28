#!/bin/bash
# Wysyla zawartosc publicznego repo z wydaniami (instrukcja, skrypt Inno
# Setup, workflow budujacy .exe i whisper-cli, grafiki README). Zrodlo: installer/ w tym repo.
#   tools/sync-releases-repo.sh
# Uruchamiaj po zmianie czegokolwiek w installer/. Wydania robi release.sh.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GH="$(command -v gh || echo /opt/homebrew/bin/gh)"
PUB="mateuszcopik7/astemity-releases"

[ -x "$GH" ] || { echo "BLAD: brak gh" >&2; exit 1; }
"$GH" auth status >/dev/null 2>&1 || { echo "BLAD: gh niezalogowany" >&2; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

"$GH" repo clone "$PUB" "$TMP/repo" -- -q
cd "$TMP/repo"

# Repo swiezo zalozone nie ma jeszcze zadnej galezi.
git rev-parse --verify HEAD >/dev/null 2>&1 || git checkout -q -b main

mkdir -p installer .github/workflows
cp "$ROOT/installer/README-publiczne.md" README.md
cp "$ROOT/installer/README-publiczne.en.md" README.en.md
# Grafiki README (bez zrzutow pojedynczych ekranow - publiczne README ich nie uzywa).
mkdir -p .github/assets
cp "$ROOT"/.github/assets/{banner.svg,banner-en.svg,mark.svg,showcase.png,easing.gif,icon.png,social.png} .github/assets/
mkdir -p .github/assets/reviews
cp "$ROOT"/.github/assets/reviews/*.svg .github/assets/reviews/
cp "$ROOT/installer/astemity.iss" installer/astemity.iss
cp "$ROOT/installer/.github/workflows/build-exe.yml" .github/workflows/build-exe.yml
cp "$ROOT/installer/.github/workflows/build-whisper.yml" .github/workflows/build-whisper.yml
cp "$ROOT/installer/.github/workflows/downloads-badge.yml" .github/workflows/downloads-badge.yml

if [ -z "$(git status --porcelain)" ]; then
  echo "Nic sie nie zmienilo."
  exit 0
fi

git add -A
git commit -q -m "Aktualizacja instrukcji i instalatora"
git push -q -u origin HEAD:main
echo "Wyslane do https://github.com/$PUB"
