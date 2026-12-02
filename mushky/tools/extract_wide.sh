#!/bin/bash
# Supplied Gemini clips = animations of the storyboard panels. Keep the full 16:9 frame,
# slow down with motion interpolation, dump 1080x608 frames for the renderer.
set -e
cd "$(dirname "$0")/.."
mkdir -p footage/wide
w() { # name clip start end slow
  ffmpeg -loglevel error -y -ss $3 -to $4 -i footage/$2.mp4 -an \
    -vf "setpts=$5*PTS,minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,scale=1080:608:flags=lanczos,unsharp=5:5:0.4" \
    -c:v libx264 -crf 16 -preset slow -pix_fmt yuv420p footage/wide/$1.mp4
  rm -rf footage/wide/$1; mkdir -p footage/wide/$1
  ffmpeg -loglevel error -y -i footage/wide/$1.mp4 -q:v 2 footage/wide/$1/%04d.jpg
  echo "$1 $(ls footage/wide/$1 | wc -l)"
}
if [ "$1" = "--frames-only" ]; then
  for f in footage/wide/*.mp4; do n=$(basename $f .mp4); rm -rf footage/wide/$n; mkdir -p footage/wide/$n; ffmpeg -loglevel error -y -i $f -q:v 2 footage/wide/$n/%04d.jpg; done; exit 0
fi
w B1 clip1 0.00 0.70 4
w A2 clip2 1.04 2.08 3
w A3 clip2 2.17 3.08 3
w A4 clip2 3.17 4.08 3
w A5 clip2 4.17 5.08 3
w A6 clip2 5.17 6.08 3
w B9 clip1 7.85 8.55 4
w A9 clip2 8.35 9.95 2
