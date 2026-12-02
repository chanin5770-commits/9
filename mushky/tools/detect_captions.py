"""Find the burned-in gold captions in the supplied clip (WA0051): time spans and bounding boxes.
Text pixels = warm gold, bright, next to a dark outline. Bottom subtitle band is excluded."""
import subprocess, json, pathlib, sys
import numpy as np
root = pathlib.Path(__file__).resolve().parent.parent
SRC = root / 'footage/wa0051.mp4'
W, H, FPS = 360, 640, 5
raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', str(SRC), '-vf', f'fps={FPS},scale={W}:{H}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                     capture_output=True, check=True).stdout
F = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3).astype(np.int16)
print('frames', len(F), file=sys.stderr)
def mask(f):
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    gold = (r > 170) & (g > 110) & (g < 225) & (b < 140) & (r - b > 80)
    lum = f.mean(2)
    # dark outline nearby
    d = np.zeros_like(gold)
    for dy, dx in [(-2, 0), (2, 0), (0, -2), (0, 2)]:
        d |= np.roll(np.roll(lum, dy, 0), dx, 1) < 90
    m = gold & d
    m[int(H * 0.81):] = False  # bottom subtitle band handled separately
    return m
M = np.array([mask(f) for f in F])
cnt = M.reshape(len(M), -1).sum(1)
on = cnt > 60
# smooth: close small gaps
spans, s = [], None
for i, v in enumerate(on):
    if v and s is None: s = i
    if not v and s is not None:
        if i - s >= 4: spans.append((s, i))
        s = None
if s is not None: spans.append((s, len(on)))
merged = []
for a, b in spans:
    if merged and a - merged[-1][1] <= 2: merged[-1] = (merged[-1][0], b)
    else: merged.append((a, b))
out = []
for a, b in merged:
    acc = M[a:b].mean(0) > 0.3
    ys, xs = np.nonzero(acc)
    if len(xs) < 40: continue
    # robust bbox
    x0, x1 = np.percentile(xs, [0.5, 99.5]); y0, y1 = np.percentile(ys, [0.5, 99.5])
    sc = 720 / W
    out.append({'t0': round(a / FPS, 2), 't1': round(b / FPS, 2), 'box': [int(x0 * sc), int(y0 * sc), int(x1 * sc), int(y1 * sc)]})
for o in out: print(o)
json.dump(out, open(root / 'data/wa_captions_detected.json', 'w'), indent=1)
