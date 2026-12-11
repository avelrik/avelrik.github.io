#!/bin/sh
# cut-headers.sh - keep only the headers the Avelrik emitter and its Windows
# runtime can reach.
#
#   sh cut-headers.sh <toolchain-dir> [out-dir]
#
#   <toolchain-dir>  a mingw64 tree, as make-toolchain.sh writes it
#   [out-dir]        where to write the cut tree; default <toolchain-dir>-headers
#
# Set CC_RUN=wine if the tree is a Windows build being used on Linux. Leave it
# unset on Windows, where the tree's gcc runs as it is.
#
# Optional, for the last 18 KB of the download:
#   STRIP_EXE=<path to a mingw strip.exe>
# strips the seven binaries the language loads. It is worth 17,846 bytes of the
# setup and nothing more, and it is off by default because a tree that ships the
# zip's own binaries is the one a clean runner reproduces without help.
#
# WHY THE LIST IS GENERATED HERE
# The first version of this cut read a dependency list from a file that existed
# only on the machine that made it. That is not a cut, it is a copy of one
# machine's scratch space: a clean runner cannot reproduce it, and a runner that
# silently skips it ships a setup several megabytes too large. So this script
# asks the tree's own gcc for the list, every time, from a translation unit
# written below.
#
# WHY A SYNTHETIC TRANSLATION UNIT, NOT A REAL PROGRAM
# The -M list of one program is not enough. winhttp.h and dwmapi.h sit behind
# conditionals that a given program may not take, and the first attempt at this
# cut broke hello-world on a missing swprintf.inl for exactly that reason. So
# the unit names every header the emitter and the native runtime can reach,
# plus windows.h, which pulls in urlmon.h, which pulls in msxml.h - keep that
# one even though nothing names it directly.
#
# The count is checked afterwards: a list that collapses to a handful of headers
# means the gcc run failed, and a cut tree with a failed list must not be
# shipped. It exits non-zero instead.
set -eu

T=${1:?usage: sh cut-headers.sh <toolchain-dir> [out-dir]}
OUT=${2:-${T}-headers}
# both paths are resolved against the current directory before anything cd's
# anywhere: a relative argument otherwise breaks the moment the gcc run moves
case "$T" in /*|[A-Za-z]:[\\/]*) ;; *) T=$(cd "$T" && pwd) ;; esac
case "$OUT" in /*|[A-Za-z]:[\\/]*) ;; *) OUT="$(pwd)/$OUT" ;; esac
CC_RUN=${CC_RUN:-}
CC="$T/bin/x86_64-w64-mingw32-gcc.exe"
INC_REL=x86_64-w64-mingw32/include
INC="$T/$INC_REL"
[ -f "$CC" ] || { echo "no compiler at $CC" >&2; exit 1; }
[ -d "$INC" ] || { echo "no include directory at $INC" >&2; exit 1; }

# timeout is GNU coreutils and present in Git Bash and on Linux; guard it anyway
if command -v timeout > /dev/null 2>&1; then
  T_() { timeout 180 "$@"; }
else
  T_() { "$@"; }
fi

W=$(mktemp -d)
trap 'rm -rf "$W"' EXIT

# every header the emitter, the native runtime and the GUI runtime name, plus
# the console and math headers a generated program uses
cat > "$W/all.c" <<'EOF'
#include <direct.h>
#include <dirent.h>
#include <dwmapi.h>
#include <math.h>
#include <mmsystem.h>
#include <psapi.h>
#include <setjmp.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <time.h>
#include <windows.h>
#include <winhttp.h>
EOF

echo "asking $CC for the dependency list"
if [ -n "$CC_RUN" ]; then
  ( cd "$W" && T_ $CC_RUN "$CC" -M all.c ) > "$W/deps.raw" 2> "$W/deps.err" || {
    echo "the gcc -M run failed:" >&2; sed -n '1,10p' "$W/deps.err" >&2; exit 1; }
else
  ( cd "$W" && T_ "$CC" -M all.c ) > "$W/deps.raw" 2> "$W/deps.err" || {
    echo "the gcc -M run failed:" >&2; sed -n '1,10p' "$W/deps.err" >&2; exit 1; }
fi

# Windows paths, CRLF line ends and backslashes all have to go before anything
# is compared: a trailing CR made every [ -f ] test fail silently once, and the
# cut kept 185 of 309 headers while the builds broke on winhttp.h
tr ' ' '\n' < "$W/deps.raw" \
  | tr -d '\r' \
  | sed -e 's|\\\\|/|g' -e 's|\\|/|g' \
  | sed -e "s|^.*/$INC_REL/||" \
  | grep -v '^$' | grep -v '^/' | grep -v '^[A-Za-z]:' | sort -u > "$W/cand.txt"

# a candidate is real only if the file is inside this tree at that relative path
: > "$W/keep.txt"
while IFS= read -r rel; do
  case "$rel" in
    *'*'*|*'?'*) continue ;;
  esac
  [ -f "$INC/$rel" ] && printf '%s\n' "$rel" >> "$W/keep.txt"
done < "$W/cand.txt"

kept=$(wc -l < "$W/keep.txt")
echo "headers named by the emitter and runtime: $kept"
if [ "$kept" -lt 120 ]; then
  echo "refusing to cut: $kept headers is too few, the dependency list is broken" >&2
  exit 1
fi
for want in windows.h winhttp.h dwmapi.h psapi.h mmsystem.h msxml.h urlmon.h stdio.h; do
  grep -qx "$want" "$W/keep.txt" || { echo "refusing to cut: $want is not in the list" >&2; exit 1; }
done

BEFORE_FILES=$(find "$INC" -type f | wc -l)
BEFORE_BYTES=$(du -sb "$INC" | cut -f1)

rm -rf "$OUT"
mkdir -p "$OUT"
( cd "$T" && find . -type d -print0 | xargs -0 -r mkdir -p "$OUT/{}" 2>/dev/null ) || true
# copy the tree, then swap the include directory for the kept headers
( cd "$T" && find . -path "./$INC_REL" -prune -o -type f -print0 | xargs -0 -r cp -a --parents "$OUT" ) 2>/dev/null \
  || ( cd "$T" && find . -path "./$INC_REL" -prune -o -type f -print | while IFS= read -r f; do
         mkdir -p "$OUT/$(dirname "$f")"; cp -a "$f" "$OUT/$f"; done )
( cd "$INC" && while IFS= read -r rel; do
    mkdir -p "$OUT/$INC_REL/$(dirname "$rel")"
    cp -a "$rel" "$OUT/$INC_REL/$rel"
  done < "$W/keep.txt" )

# Optional strip. Measured on this toolchain: the seven files keep their exact
# size and the download loses 17,846 bytes, because strip rewrites the symbol
# tables rather than removing sections. strip.exe is not in the cut tree, so it
# comes from the winlibs zip the tree was unpacked from; that keeps the step
# reproducible instead of depending on one machine's copy.
if [ -n "${STRIP_EXE:-}" ]; then
  [ -f "$STRIP_EXE" ] || { echo "no strip at $STRIP_EXE" >&2; exit 1; }
  echo "stripping with $STRIP_EXE"
  for f in bin/gcc.exe bin/x86_64-w64-mingw32-gcc.exe \
           libexec/gcc/x86_64-w64-mingw32/*/cc1.exe \
           libexec/gcc/x86_64-w64-mingw32/*/collect2.exe \
           libexec/gcc/x86_64-w64-mingw32/*/lto-wrapper.exe \
           x86_64-w64-mingw32/bin/as.exe x86_64-w64-mingw32/bin/ld.exe; do
    [ -f "$OUT/$f" ] || continue
    if [ -n "$CC_RUN" ]; then
      T_ $CC_RUN "$STRIP_EXE" --strip-all "$OUT/$f" > /dev/null 2>&1 \
        || { echo "strip failed on $f" >&2; exit 1; }
    else
      T_ "$STRIP_EXE" --strip-all "$OUT/$f" > /dev/null 2>&1 \
        || { echo "strip failed on $f" >&2; exit 1; }
    fi
  done
fi

AFTER_FILES=$(find "$OUT/$INC_REL" -type f | wc -l)
AFTER_BYTES=$(du -sb "$OUT/$INC_REL" | cut -f1)
printf 'include: %s files, %s MB -> %s files, %s MB\n' \
  "$BEFORE_FILES" "$((BEFORE_BYTES / 1048576))" "$AFTER_FILES" "$((AFTER_BYTES / 1048576))"
printf 'toolchain: %s MB (%s files)\n' "$(du -sm "$OUT" | cut -f1)" "$(find "$OUT" -type f | wc -l)"
# the kept list is written only where asked for, and never beside the tree:
# a file written next to it lands in toolchain/ and gets swept into the payload
# by a recursive copy, which is how a run ended up with 1,787 payload files
# instead of 1,786
if [ -n "${KEEP_LIST:-}" ]; then
  cp "$W/keep.txt" "$KEEP_LIST"
  echo "the kept headers are listed in $KEEP_LIST"
fi

# A canonical digest of the whole tree, computed here rather than by hand, so
# two machines cannot disagree about how to take it. The listing is sorted in
# the C locale: a UTF-8 collation ignores punctuation for its primary weight, so
# the same file list can come out in a different order on a Windows runner and
# produce a different digest over an identical tree. The second digest ignores
# paths altogether - it sorts the file hashes, which are hex and order the same
# under every locale - so a disagreement there means the files differ, not the
# order.
TREE=$(cd "$OUT" && find . -type f | LC_ALL=C sort | xargs sha256sum | LC_ALL=C sha256sum | cut -d' ' -f1)
TREE_NOPATH=$(cd "$OUT" && find . -type f -print0 | xargs -0 sha256sum | awk '{print $1}' | LC_ALL=C sort | sha256sum | cut -d' ' -f1)
TREE_BYTES=$(cd "$OUT" && find . -type f -printf '%s\n' | awk '{s+=$1} END {print s}')
echo "tree digest, path order, C locale: $TREE"
echo "tree digest, paths ignored:        $TREE_NOPATH"
echo "tree bytes, sum of file sizes:     $TREE_BYTES"
echo "cut tree: $OUT"
