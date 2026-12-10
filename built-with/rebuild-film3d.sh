#!/bin/sh
# Rebuild the silent 13.5 second 3D promo film this site serves.
#
#   built-with/rebuild-film3d.sh <unpacked avelrik 1.3.35 tree> [output dir]
#
# The film was rendered on avelrik 1.3.35, in the tree unpacked from
# avelrik-1.3.35-04e11328.tgz, and not on the release this site publishes. That tree
# is not published here either, so this script cannot run from the site's own tree:
# pass the 1.3.35 tree unpacked, and it stops unless bin/avelrik.js and lib/model.avk
# are the two files the film was rendered with. Every number it checks comes from
# built-with/film3d-build.txt, the same file the page reads.
#
# What it runs is what the film line ran, in that order: the tree's own compiler over
# the program for the 405 frames, then ffmpeg for the mux. It then compares the result
# with the film the site serves, byte count and SHA-256, and exits 2 with both hashes
# if they differ, rather than leave a different film behind under the same name.
#
# The encode is checked as well as the frames: libx264's output depends on its own
# build, and the mux that made the served file ran on ffmpeg 8.1.3-instinct. A
# different encoder can produce different bytes from identical frames, and the script
# reports that rather than calling the frames wrong.
#
# This script has not been run from this repository. The tree it needs is not here,
# and it is not on the site, so a stranger can read every gate and cannot repeat the
# build; the page says that rather than implying the recipe is repeatable from here.
#
# On a slow machine, render in pieces. START and END bound the frame range, and the
# mux runs only when all 405 frames are in the output folder, so the last run is the
# one that makes the film:
#
#   START=0   END=100 built-with/rebuild-film3d.sh ~/avelrik-1.3.35 /tmp/rebuild
#   START=100 END=200 built-with/rebuild-film3d.sh ~/avelrik-1.3.35 /tmp/rebuild
#   START=200 END=300 built-with/rebuild-film3d.sh ~/avelrik-1.3.35 /tmp/rebuild
#   START=300 END=405 built-with/rebuild-film3d.sh ~/avelrik-1.3.35 /tmp/rebuild

set -e

TREE=${1:?usage: rebuild-film3d.sh <unpacked avelrik 1.3.35 tree> [output dir]}
OUT=${2:-/tmp/film3d-final-rebuild}
START=${START:-0}
END=${END:-}

cd "$(dirname "$0")/.." || exit 2

REC=built-with/film3d-build.txt
[ -f "$REC" ] || { echo "rebuild: $REC is missing: there is nothing to check against" >&2; exit 2; }
. "./$REC"
[ -n "$END" ] || END=$FRAMES

sha() { sha256sum "$1" | cut -d' ' -f1; }
need() {
  if [ ! -f "$2" ]; then echo "rebuild: $2 is missing" >&2; exit 2; fi
  if [ "$(sha "$2")" != "$1" ]; then
    echo "rebuild: $2 is not the file this film was made from." >&2
    echo "rebuild: expected sha256 $1" >&2
    echo "rebuild: found    sha256 $(sha "$2")" >&2
    exit 2
  fi
}

[ -f "$TREE/bin/avelrik.js" ] || {
  echo "rebuild: $TREE/bin/avelrik.js is not there: pass the unpacked $TREE_TARBALL" >&2
  exit 2
}
need "$COMPILER_SHA" "$TREE/bin/avelrik.js"
need "$LIB_SHA" "$TREE/lib/model.avk"
need "$PROGRAM_SHA" built-with/film3d-final.txt

mkdir -p "$OUT"

# A copy of the tree, so the release the caller passed in is left exactly as it was.
# The compiler splices `use model` from its own lib/, and the program writes its frames
# under models/frames3d relative to the directory it runs in.
[ -d "$OUT/tree" ] || cp -a "$TREE" "$OUT/tree"
mkdir -p "$OUT/tree/models/frames3d"

if [ "$START" = "0" ] && [ "$END" = "$FRAMES" ]; then
  cp built-with/film3d-final.txt "$OUT/tree/models/film3d.avk"
else
  sed "s/^var START = 0\$/var START = $START/; s/^var END = 405\$/var END = $END/" \
    built-with/film3d-final.txt > "$OUT/tree/models/film3d.avk"
fi

echo "rebuild: rendering frames $START to $END with the tree's own compiler"
( cd "$OUT/tree" && node bin/avelrik.js run models/film3d.avk )

have=$(ls "$OUT/tree/models/frames3d" 2>/dev/null | grep -c '^promo-[0-9]*\.png$' || true)
echo "rebuild: $have of $FRAMES frames in $OUT/tree/models/frames3d"
if [ "$have" -ne "$FRAMES" ]; then
  echo "rebuild: not muxing: $FRAMES frames are needed and $have are there; render the rest and run again" >&2
  exit 3
fi

echo "rebuild: muxing, on ffmpeg $(ffmpeg -version 2>/dev/null | head -1 | cut -d' ' -f3), the build that made the served file was $FFMPEG"
( cd "$OUT/tree" && ffmpeg -y -framerate 30 -start_number 0 -i models/frames3d/promo-%d.png \
    -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -movflags +faststart \
    "$OUT/promo3d-final-1080.mp4" )

got_bytes=$(wc -c < "$OUT/promo3d-final-1080.mp4" | tr -d ' ')
got_sha=$(sha "$OUT/promo3d-final-1080.mp4")
echo "rebuild: wrote $OUT/promo3d-final-1080.mp4"
echo "rebuild: $got_bytes bytes, sha256 $got_sha"
if [ "$got_bytes" != "$FILM_BYTES" ] || [ "$got_sha" != "$FILM_SHA" ]; then
  echo "rebuild: this is not the film the site serves." >&2
  echo "rebuild: the site serves $FILM_BYTES bytes, sha256 $FILM_SHA" >&2
  echo "rebuild: the frames and the encode are both in that hash, so a different encoder build or a different model library gives a different file, and neither is the film" >&2
  exit 2
fi
echo "rebuild: identical to the film the site serves, $FILM_BYTES bytes, sha256 $FILM_SHA"
