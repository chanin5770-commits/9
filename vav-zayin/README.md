# פיני ושלוימי – מלכי האותיות ו׳ ו־ז׳

A vertical photo music-video (1080×1920, 30fps) in the same style as `../zvi-hei`.
A joint clip: the letters א–ה are reviewed, the palace gates open on **ו** (Pini),
then on **ז** (Shloimi), and both kings share the finale.

The engine is a deterministic Canvas 2D renderer (`src/video.js`). It is run in headless Chromium
and encoded with FFmpeg.

## Not in git (privacy – the repo is public)
- `photos/original/*.jpg` – the 33 photos, renamed (pini_*, shloimi_*, color*, train*, floor*, ...)
- `audio/song-zvi.mp3` – the background song (152 BPM, 2:46, original speed, uncut)
- `out/` – renders

## Build
```
python3 tools/enhance.py                 # photos/original -> photos/enhanced (+ blurred bg plates)
node tools/render.cjs --stills 22,70.5    # QA frames -> out/qa
node tools/render.cjs --workers 3         # out/vav-zayin-melachim.mp4 + out/vav-zayin-cover.jpg
```

## Editing
- Timeline: `PLAN` in `src/video.js`. Each entry is `[bars, scene]`, with 1 bar = 1.579s.
- Kings, names and letters: `KINGS`.
- Object captions: `first` is the gold letter with its vowel, `rest` is the remainder of the word.
- Finale photos: `FIN` / `FIN2`.
