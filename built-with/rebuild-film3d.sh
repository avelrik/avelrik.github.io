#!/bin/sh
# Rebuild the 13.5 s promo film from the tree, end to end.
# Pixels come from the film program, samples from the score program, and ffmpeg
# only joins and muxes them. Takes about 11 minutes, most of it the 405 frames.
set -e
cd /home/sandbox/av4
mkdir -p /tmp/qfilm models/frames3d films
node bin/avelrik.js build media/promo/score.avk --target c -o /tmp/score.c
gcc -O3 -o /tmp/score /tmp/score.c -lm
/tmp/score
node bin/avelrik.js run models/film3d.avk
ffmpeg -y -hide_banner -loglevel error -framerate 30 -i models/frames3d/promo-%d.png \
  -i /tmp/qfilm/score.wav -c:v libx264 -preset fast -crf 18 -pix_fmt yuv420p \
  -c:a aac -b:a 192k -shortest -movflags +faststart films/promo3d_1080p.mp4
ffprobe -hide_banner -show_entries stream=codec_type,codec_name,duration,nb_frames -of default=nw=1 films/promo3d_1080p.mp4
