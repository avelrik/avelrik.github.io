#!/bin/sh
# cut3.sh - headers from the one translation unit that names every header the
# emitter and the native runtime can reach (built by cut2's -M run).
set -u
BASE=${1:-/tmp/av/mini3}
OUT=${2:-/tmp/av/cut3}
INC0="$BASE/x86_64-w64-mingw32/include"
# gcc on Windows writes CRLF, and a trailing CR on a path makes every [ -f ] test
# fail silently: the first attempt kept 185 of 309 headers and the builds broke
# on winhttp.h
tr ' ' '\n' < /tmp/all.d | tr -d '\r' | sed 's|^Z:||' | grep -v '^$' | sort -u > /tmp/keep.raw
: > /tmp/keep.txt
while IFS= read -r f; do
  case "$f" in
    "$INC0"/*) [ -f "$f" ] && echo "$f" >> /tmp/keep.txt ;;
  esac
done < /tmp/keep.raw
echo "headers kept: $(wc -l < /tmp/keep.txt) (winhttp: $(grep -c 'winhttp.h' /tmp/keep.txt), dwmapi: $(grep -c 'dwmapi.h' /tmp/keep.txt))"

rm -rf "$OUT"
cp -a "$BASE" "$OUT"
INC="$OUT/x86_64-w64-mingw32/include"
BEFORE=$(du -sm "$INC" | cut -f1)
STAGE=$(mktemp -d)
while IFS= read -r f; do
  rel=${f#"$INC0/"}
  mkdir -p "$STAGE/$(dirname "$rel")"
  cp -a "$f" "$STAGE/$rel"
done < /tmp/keep.txt
rm -rf "$INC"
cp -a "$STAGE" "$INC"
rm -rf "$STAGE"
echo "include: ${BEFORE} MB -> $(du -sm "$INC" | cut -f1) MB"
echo "toolchain: $(du -sm "$OUT" | cut -f1) MB"
echo '--- validating ---'
sh /tmp/rel/validate.sh "$OUT"
