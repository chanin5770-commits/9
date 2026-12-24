# אודיה – מלכת האות ג׳

The script that renders the clip (1920×1080, 30fps, set to the song "מלכת האותיות").
The photos, videos and song are not stored in the repo. The script expects them in the scratchpad folder: `media/`, `song.mp3`, `beats.json`, `vframes/`, `fonts/`.

- `clip.py`: the timeline (scenes, captions, transitions synced to the song's beats, 152 BPM) and the frame renderer
- `gfx.py`: graphics: Hebrew text (RTL, highlighted ג), photo frames, 3D tilt, sparkles, confetti, crown and icons

```
python3 clip.py shots                 # list the shots
python3 clip.py still OUTDIR 30 66    # still frames at the given seconds
python3 clip.py chunk 0 6418 out.mp4  # render a range of frames
```

Portrait story version (1080×1920): `VERT=1 python3 clip.py chunk ...`

`clip_dh.py`: the joint clip for איילה (מלכת האות ד׳) and מלכי (מלכת האות ה׳). Run: `CLIP_MEDIA=<photos folder> CLIP_HL="#" python3 clip_dh.py ...`. Letters to highlight in pink are marked with braces, e.g. `{ה}רבי`.

## ליבי רחל (ו׳) + בתיה (ז׳)
- `clip_vz.py` – timeline for the joint ו/ז clip (same template as `clip_dh.py`).
- `mk_mag.py` – draws the magnifying-glass illustration used for "זכוכית מגדלת" (no photo was supplied).
- Render: `CLIP_MEDIA=<media dir> CLIP_HL='#' python3 clip_vz.py chunk A B out.mp4` (add `VERT=1` for story).
- `clip_vzs.py` – fast-cut story version of the ו/ז clip (every shot ≤3s, captions on every shot). Render with `VERT=1`.
