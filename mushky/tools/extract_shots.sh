#!/bin/bash
# Cuts the supplied Gemini clips into vertical 1080x1920 shots, slowed down with motion interpolation.
# name clip start end cropX(expr in t, source px) cropY cropW cropH slow
set -e
# --frames-only: rebuild JPEG frames from the committed shot videos (no re-encode)
if [ "$1" = "--frames-only" ]; then
  cd "$(dirname "$0")/.."
  for f in footage/shots/*.mp4; do n=$(basename $f .mp4); rm -rf footage/shots/$n; mkdir -p footage/shots/$n; ffmpeg -loglevel error -y -i $f -q:v 3 footage/shots/$n/%04d.jpg; echo $n; done; exit 0
fi
cd "$(dirname "$0")/.."
mkdir -p footage/shots
shot() {
  local name=$1 clip=$2 ss=$3 to=$4 x=$5 y=$6 w=$7 h=$8 slow=$9
  ffmpeg -loglevel error -y -ss $ss -to $to -i footage/$clip.mp4 -an \
    -vf "crop=$w:$h:'$x':$y,scale=540:960:flags=lanczos,setpts=${slow}*PTS,minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,scale=1080:1920:flags=lanczos,unsharp=5:5:0.6,eq=saturation=1.05" \
    -c:v libx264 -crf 16 -preset slow -pix_fmt yuv420p footage/shots/$name.mp4
  rm -rf footage/shots/$name; mkdir -p footage/shots/$name
  ffmpeg -loglevel error -y -i footage/shots/$name.mp4 -q:v 3 footage/shots/$name/%04d.jpg
  echo "$name $(ls footage/shots/$name | wc -l) frames"
}
shot window clip1 0.00 0.72 170 0 405 720 4
shot cups    clip2 2.17 3.08 290 0 405 720 3
shot swing   clip2 3.17 4.08 330 0 405 720 3
shot phone   clip2 4.17 5.08 330 0 405 720 3
shot suitcase clip2 5.17 6.08 405 0 405 720 3
shot cake2   clip2 6.17 7.05 560 0 405 720 3
shot house   clip1 6.35 6.85 "800-610*t" 180 304 540 6
shot cake    clip1 7.70 8.60 860 0 405 720 3
