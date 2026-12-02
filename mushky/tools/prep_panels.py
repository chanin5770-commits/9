"""Prepare the storyboard panels (cut from the two supplied collages) for the vertical film.
Only removes things that must not be there; nothing is added:
  - the timestamp pill in each panel's corner (inpainted from surrounding pixels)
  - B7: the cross on the cupola (inpainted from the sky)
  - A8: cropped to the right so the bell tower is out of frame
Then upscales to 1080 px width and makes a blurred full-frame background from the same panel."""
import pathlib
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance
root = pathlib.Path(__file__).resolve().parent.parent
SB = root / 'storyboard'
OUT = root / 'storyboard/prepared'; OUT.mkdir(exist_ok=True)
USE = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A8', 'A9', 'B1', 'B2', 'B3', 'B4', 'B6', 'B7', 'B8', 'B9', 'B10', 'B11', 'B12']

def inpaint(a, x0, y0, x1, y1, iters=600):
    a = a.copy()
    h, w = a.shape[:2]
    x0, y0 = max(0, x0), max(0, y0); x1, y1 = min(w, x1), min(h, y1)
    m = np.zeros((h, w), bool); m[y0:y1, x0:x1] = True
    # initialise with the mean of the border ring
    ring = np.zeros_like(m); ring[max(0, y0 - 3):min(h, y1 + 3), max(0, x0 - 3):min(w, x1 + 3)] = True; ring &= ~m
    a[m] = a[ring].mean(0)
    for _ in range(iters):
        p = np.pad(a, ((1, 1), (1, 1), (0, 0)), mode='edge')
        avg = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4
        a[m] = avg[m]
    # gentle grain so the patch is not plastic
    rng = np.random.default_rng(1)
    a[m] += rng.normal(0, 2.0, (m.sum(), 3))
    return a

def pill_bbox(a):
    h, w = a.shape[:2]
    reg = a[:int(h * 0.14), :int(w * 0.36)]
    mx, mn = reg.max(2), reg.min(2)
    sat = (mx - mn) / (mx + 1e-3)
    dark = (mx < 165) & (sat < 0.22)
    ys, xs = np.nonzero(dark)
    if len(xs) < 30: return None
    return xs.min() - 4, ys.min() - 4, xs.max() + 6, ys.max() + 5

for n in USE:
    a = np.asarray(Image.open(SB / f'{n}.png').convert('RGB')).astype(float)
    h, w = a.shape[:2]
    bb = (0, 0, int(w * (0.225 if n[0] == 'A' else 0.30)), int(h * (0.12 if n[0] == 'A' else 0.125)))
    a = inpaint(a, *bb, iters=1500)
    if n == 'B7': a = inpaint(a, 91, 33, 113, 57)
    if n == 'A8': a = a[:, 100:]
    img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    W = 1080; H = round(img.height * W / img.width)
    big = img.resize((W, H), Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2.2, percent=70, threshold=2))
    big.save(OUT / f'{n}.png')
    # background: cover 1080x1920, heavy blur, darker
    s = max(1080 / img.width, 1920 / img.height) * 1.1
    bg = img.resize((round(img.width * s), round(img.height * s)), Image.BICUBIC)
    l, t = (bg.width - 1080) // 2, (bg.height - 1920) // 2
    bg = bg.crop((l, t, l + 1080, t + 1920)).filter(ImageFilter.GaussianBlur(38))
    bg = ImageEnhance.Brightness(bg).enhance(0.72)
    bg.save(OUT / f'{n}-bg.jpg', quality=90)
    print(n, 'pill' if bb else '-', big.size)
