#!/bin/sh
# Rebuild the 13.5 second 3D promo film from this tree.
#
#   built-with/rebuild-film3d.sh <release tree> [output dir]
#
# <release tree> is an unpacked Avelrik release: the directory that holds
# bin/avelrik.js. Everything else comes from this tree: built-with/film3d.txt is
# the program, media/promo/score.avk writes the score, and ffmpeg joins and muxes
# them. Nothing is fetched.
#
# The film was rendered against lib/model.avk 1.3.2, whose sha256 is checked below
# and which this site does not publish: the model library is a built artifact, not
# a source listing. Pass that file in AVELRIK_LIB, or leave it at
# <release tree>/lib/model.avk. The script stops rather than render with a different
# library, because a different library is a different film.
#
# On a slow machine, render in pieces. The script writes the frames in the range it
# was given, then muxes whatever it finds and refuses to mux fewer than 405, so the
# last run of a sequence is the one that produces the film:
#
#   START=0   END=100 built-with/rebuild-film3d.sh ~/avelrik-1.3.20 /tmp/rebuild
#   START=100 END=200 built-with/rebuild-film3d.sh ~/avelrik-1.3.20 /tmp/rebuild
#   START=200 END=300 built-with/rebuild-film3d.sh ~/avelrik-1.3.20 /tmp/rebuild
#   START=300 END=405 built-with/rebuild-film3d.sh ~/avelrik-1.3.20 /tmp/rebuild
#
# A whole rebuild here took 245 seconds of rendering and 17 of encoding.

set -e

TREE=${1:?usage: rebuild-film3d.sh <release tree holding bin/avelrik.js> [output dir]}
OUT=${2:-/tmp/film3d-rebuild}
START=${START:-0}
END=${END:-405}

FILM_SHA=c1f1a7c5552a3605eac544ca32548fe03bb3de73e3e41a3e5d482fc1e2972a17
SCORE_SHA=24dbc4a289138208f6757ab10e45246dffd6c9aa9937abe5cc882d68440c57b1
LIB_SHA=e6f7ad132c273407ada389847908458f037cbbcd6a8bbe5681430548c5755488

cd "$(dirname "$0")/.." || exit 2

sha() { sha256sum "$1" | cut -d' ' -f1; }
need() {
  if [ ! -f "$2" ]; then echo "rebuild: $2 is missing" >&2; exit 2; fi
  if [ "$(sha "$2")" != "$1" ]; then
    echo "rebuild: $2 is not the file this film was made from: expected sha256 $1" >&2
    exit 2
  fi
}

[ -f "$TREE/bin/avelrik.js" ] || {
  echo "rebuild: $TREE/bin/avelrik.js is not there: pass an unpacked release tree" >&2
  exit 2
}
need "$FILM_SHA" built-with/film3d.txt
need "$SCORE_SHA" media/promo/score.avk
LIB=${AVELRIK_LIB:-$TREE/lib/model.avk}
need "$LIB_SHA" "$LIB"

mkdir -p "$OUT/models/frames3d" "$OUT/films"

# The compiler splices the module from its own lib/, so the tree it runs from has to
# hold the library this film was rendered with. A copy of the tree, so the release
# the caller passed in is left exactly as it was.
[ -d "$OUT/tree" ] || cp -a "$TREE" "$OUT/tree"
cp "$LIB" "$OUT/tree/lib/model.avk"
cp built-with/film3d.txt "$OUT/film3d.avk"

# The score program writes its wav to a fixed path of its own.
mkdir -p /tmp/qfilm
if [ ! -f "$OUT/score.wav" ]; then
  echo "rebuild: compiling the score"
  node "$OUT/tree/bin/avelrik.js" build media/promo/score.avk --target c -o "$OUT/score.c"
  gcc -O3 -o "$OUT/score" "$OUT/score.c" -lm
  "$OUT/score"
  cp /tmp/qfilm/score.wav "$OUT/score.wav"
fi

echo "rebuild: rendering frames $START to $END"
sed "s/^var START = 0\$/var START = $START/; s/^var END = 405\$/var END = $END/" \
  "$OUT/film3d.avk" > "$OUT/film3d.chunk.avk"
( cd "$OUT" && node "$OUT/tree/bin/avelrik.js" run "$OUT/film3d.chunk.avk" )

have=$(ls "$OUT/models/frames3d" | grep -c '^promo-[0-9]*\.png$' || true)
echo "rebuild: $have frames in $OUT/models/frames3d"
if [ "$have" -ne 405 ]; then
  echo "rebuild: not muxing: 405 frames are needed and $have are there; render the rest and run again" >&2
  exit 3
fi

echo "rebuild: muxing"
ffmpeg -y -hide_banner -loglevel error -framerate 30 -i "$OUT/models/frames3d/promo-%d.png" \
  -i "$OUT/score.wav" -c:v libx264 -preset fast -crf 18 -pix_fmt yuv420p \
  -c:a aac -b:a 192k -shortest -movflags +faststart "$OUT/films/promo3d_1080p.mp4"

echo "rebuild: wrote $OUT/films/promo3d_1080p.mp4"
ffprobe -hide_banner -loglevel error -show_entries format=duration,size \
  -show_entries stream=codec_type,codec_name,width,height,nb_frames,duration \
  -of default=nw=1 "$OUT/films/promo3d_1080p.mp4"
sha256sum "$OUT/films/promo3d_1080p.mp4"
