#!/bin/bash
# Deinstalator Astemity dla macOS. Usuwa panel z folderu rozszerzen CEP.
# O ustawienia pyta osobno - domyslna odpowiedz je ZOSTAWIA.
set -u

ID="pl.mateusz.prtoolkit"
DST="$HOME/Library/Application Support/Adobe/CEP/extensions/$ID"
CFG="$HOME/Library/Application Support/pr-toolkit"

echo "Astemity - deinstalacja"
echo

if [ -L "$DST" ]; then
  echo "UWAGA: to nie jest kopia, tylko link do folderu roboczego:"
  echo "  $(readlink "$DST")"
  echo "Usuwam sam link. Twoje pliki zostaja."
  rm -f "$DST"
elif [ -d "$DST" ]; then
  rm -rf "$DST"
  echo "Panel usuniety z: $DST"
else
  echo "Panelu nie ma w: $DST"
fi

if [ -d "$CFG" ]; then
  echo
  echo "Ustawienia (zestawy efektow, presety Grid) leza w:"
  echo "  $CFG"
  printf "Usunac takze ustawienia? [t/N]: "
  read -r ODP
  case "$ODP" in
    t|T) rm -rf "$CFG"; echo "Ustawienia usuniete." ;;
    *)   echo "Ustawienia zostaja na miejscu." ;;
  esac
fi

echo
read -n 1 -s -r -p "Nacisnij dowolny klawisz, zeby zamknac."
