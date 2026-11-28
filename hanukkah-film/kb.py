"""Ken Burns move on a still photo, sub-pixel smooth. Writes raw rgb24 1920x1080 frames to stdout.
Usage: kb.py photo.jpg frames mode(in|out|left|right)
4:3 photos are shown whole over a blurred, dimmed copy of themselves (no stretching, no cropping)."""
import sys, math
from PIL import Image, ImageFilter, ImageEnhance

W, H = 1920, 1080
src, n, mode = sys.argv[1], int(sys.argv[2]), sys.argv[3]
im = Image.open(src).convert("RGB")
im.thumbnail((2600, 2600), Image.LANCZOS)
iw, ih = im.size
wide = iw / ih > 1.7

bg = None
if not wide:
    s = max(W / iw, H / ih)
    bg = im.resize((int(iw * s) + 1, int(ih * s) + 1), Image.BILINEAR)
    bg = bg.crop(((bg.width - W) // 2, (bg.height - H) // 2, (bg.width - W) // 2 + W, (bg.height - H) // 2 + H))
    bg = ImageEnhance.Brightness(bg.filter(ImageFilter.GaussianBlur(40))).enhance(0.55)
    fw, fh = int(H * iw / ih), H  # foreground box on screen
else:
    fw, fh = W, H

out = sys.stdout.buffer
Z = 0.07
for i in range(n):
    p = i / max(1, n - 1)
    e = 0.5 - 0.5 * math.cos(math.pi * p)  # ease in/out
    if mode == "in":
        z, dx = 1 + Z * e, 0
    elif mode == "out":
        z, dx = 1 + Z * (1 - e), 0
    elif mode == "left":
        z, dx = 1 + Z * 0.8, (0.5 - e)
    else:
        z, dx = 1 + Z * 0.8, (e - 0.5)
    # source window with the foreground aspect (fw:fh)
    sw = iw / z
    sh = sw * fh / fw
    if sh > ih:
        sh = ih; sw = sh * fw / fh
    x0 = (iw - sw) / 2 + dx * (iw - sw)
    y0 = (ih - sh) / 2
    fr = im.transform((fw, fh), Image.EXTENT, (x0, y0, x0 + sw, y0 + sh), Image.BICUBIC)
    if bg is not None:
        f = bg.copy()
        f.paste(fr, ((W - fw) // 2, 0))
        fr = f
    out.write(fr.tobytes())
