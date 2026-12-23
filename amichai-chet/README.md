# עמיחי – מלך האות ח׳

A vertical photo music-video (1080×1920, 30fps) in the same style as `../zvi-hei` and `../vav-zayin`.

- Opening: the letters א–ז are reviewed, the palace gates open on ח, then Amichai is revealed.
- Objects: חֲטִיף בַּמְבָּה, חִתַּ״ת, חֲגוֹרָה, חֶבֶל.
- Every ח in every caption, including the name עמיחי, is highlighted: larger, bright gold and glowing. See `goldText`.

## Not in git (privacy – the repo is public)
- `photos/` – the 25 photos
- `audio/song.mp3` – the background song (AUD-20261104-WA0042, 152 BPM, 2:56). Use this song for this clip and for every future clip.
- `out/` – renders

## Build
```
python3 tools/enhance.py
node tools/render.cjs --stills 22,47       # QA frames -> out/qa
node tools/render.cjs --workers 3          # out/amichai-melech-chet.mp4 + out/amichai-cover.jpg
```
Timeline: `PLAN` in `src/video.js`. Each entry is `[bars, scene]`, with 1 bar = 1.579s. Song sections (bars): 30 chorus, 55 dip, 64 peak, 89 final section, end about 111.
