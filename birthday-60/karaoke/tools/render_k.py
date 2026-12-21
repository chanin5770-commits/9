#!/usr/bin/env python3
"""Karaoke video: two lines, word-by-word (syllable-paced) gold fill, countdowns, plain background."""
import json, sys, math, subprocess, numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
S = "/tmp/claude-0/s/836581576181/scratchpad/kara"
W, H, FPS = 1920, 1080, 30
SPEED = float(sys.argv[1]); AUDIO = sys.argv[2]; OUT = sys.argv[3]
BG = (26, 15, 11)                    # BGR deep navy, uniform
WHITE = (255, 255, 255); GOLD = (0, 196, 255)   # BGR
GAP_AT, GAP_LEN = 165.5, 18.0        # playback has 18 s more music before the grandchildren's part
def pb(t): return (t if t < GAP_AT else t + GAP_LEN) / SPEED
T = json.load(open(f"{S}/final_timing.json"))
LINES = []
for L in T:
    ws = []
    for w in L["words"]:
        s, e = pb(w["s"]), pb(w["e"])
        ch = [[pb(a), pb(b)] for a, b in w["chars"]] if w.get("chars") else None
        ws.append(dict(w=w["w"].replace(",", ""), s=s, e=e, ch=ch))
    LINES.append(ws)
DUR = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", AUDIO]).decode())
NF = int(DUR * FPS)
BEAT = 2 * 60 / 161.5 / SPEED
# ---------- text
FH = f"{S}/fonts/heebo-hebrew.woff2"; FL = f"{S}/fonts/heebo-latin.woff2"
def font(path, size):
    f = ImageFont.truetype(path, size)
    try: f.set_variation_by_axes([800])
    except Exception: pass
    return f
def word_img(txt, size, col):
    digit = txt.isdigit(); f = font(FL if digit else FH, size)
    kw = {} if digit else dict(direction="rtl")
    bb = f.getbbox(txt, stroke_width=5, **kw)
    w, h = bb[2] - bb[0] + 4, int(size * 1.55)
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((2 - bb[0], int(size * 0.22)), txt, font=f, fill=col + (255,), stroke_width=5, stroke_fill=(10, 10, 20, 255), **kw)
    return np.asarray(im).astype(np.float32) / 255
CACHE = {}
def line_layer(i, size):
    key = (i, size)
    if key not in CACHE:
        ws = LINES[i]; space = int(size * 0.33)
        whites = [word_img(w["w"], size, (255, 255, 255)) for w in ws]
        golds = [word_img(w["w"], size, (255, 196, 0)) for w in ws]
        tot = sum(a.shape[1] for a in whites) + space * (len(ws) - 1)
        sc = min(1.0, 1780 / tot)
        if sc < 1.0:
            CACHE[key] = line_layer_scaled(i, int(size * sc)); return CACHE[key]
        h = whites[0].shape[0]
        wl = np.zeros((h, tot, 4), np.float32); gl = np.zeros_like(wl)
        x = tot; ext = []
        for a, g in zip(whites, golds):          # first word on the right
            x0 = x - a.shape[1]
            wl[:, x0:x] = np.maximum(wl[:, x0:x], a); gl[:, x0:x] = np.maximum(gl[:, x0:x], g)
            ext.append((x0, x)); x = x0 - space
        CACHE[key] = (wl, gl, ext)
    return CACHE[key]
def line_layer_scaled(i, size):
    return line_layer(i, size)
def fill_x(i, t, ext):
    """x (in line coords) left of which the line is still white; RTL fill from the right edge"""
    ws = LINES[i]; xf = ext[0][1]
    for w, (x0, x1) in zip(ws, ext):
        if t < w["s"]: break
        if t >= w["e"]: xf = x0; continue
        if w["ch"]:
            n = len(w["ch"]); p = 0.0
            for j, (a, b) in enumerate(w["ch"]):
                if t >= b: p = (j + 1) / n
                elif t >= a: p = (j + (t - a) / max(b - a, 1e-3)) / n; break
                else: p = j / n; break
            # stretch so the word is fully gold by its end
            p = max(p, (t - w["s"]) / max(w["e"] - w["s"], 1e-3) * 0.0)
        else:
            p = (t - w["s"]) / max(w["e"] - w["s"], 1e-3)
        xf = x1 - p * (x1 - x0); break
    return xf
def blit(f, layer, cx, cy, alpha):
    h, w = layer.shape[:2]; x0 = int(cx - w / 2); y0 = int(cy - h / 2)
    xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + w), min(H, y0 + h)
    if xa >= xb or ya >= yb or alpha <= 0: return
    L = layer[ya - y0:yb - y0, xa - x0:xb - x0]; a = L[..., 3:4] * alpha
    reg = f[ya:yb, xa:xb]; reg[:] = reg * (1 - a) + L[..., [2, 1, 0]] * 255 * a
def draw_line(f, i, cy, alpha, t, size, sung=True):
    wl, gl, ext = line_layer(i, size)
    lay = wl
    if sung:
        xf = fill_x(i, t, ext)
        if xf < wl.shape[1]:
            lay = wl.copy(); xi = int(max(xf, 0)); lay[:, xi:] = gl[:, xi:]
            if 0 < xf < wl.shape[1] and xi < wl.shape[1]:
                fr = xf - math.floor(xf); lay[:, xi] = wl[:, xi] * fr + gl[:, xi] * (1 - fr)
    blit(f, lay, W / 2, cy, alpha)
# ---------- schedule: which line is "current"
starts = [l[0]["s"] for l in LINES]; ends = [l[-1]["e"] for l in LINES]
ENTRY = [i for i in range(len(LINES)) if i == 0 or starts[i] - ends[i - 1] > 4.0]   # lines after a long break
LEAD = 4.0 / max(SPEED, 1)
Y_TOP, Y_BOT = 470, 650; BIG, SMALL = 128, 112
def smooth(u): u = min(max(u, 0), 1); return u * u * (3 - 2 * u)
def frame(t):
    f = np.empty((H, W, 3), np.float32); f[:] = BG
    # current line index: last line whose start - lead has passed, scrolled at switch time
    cur = None
    for i in range(len(LINES)):
        sw = switch_time(i)
        if t >= sw: cur = i
    if cur is None: return f
    nxt = cur + 1 if cur + 1 < len(LINES) else None
    # break handling: after a line that precedes a long gap, fade out; show the next pair LEAD before entry
    if nxt is not None and nxt in ENTRY:
        out_t = ends[cur] + 1.0
        if t > out_t:
            # blank, then the upcoming pair appears
            return f
    a_cur = 1.0
    if cur in ENTRY:
        a_cur = smooth((t - (starts[cur] - LEAD)) / 0.5)
    if nxt is not None and nxt in ENTRY:
        a_cur *= 1 - smooth((t - (ends[cur] + 0.4)) / 0.6)
    if nxt is None:
        a_cur *= 1 - smooth((t - (ends[cur] + 1.5)) / 1.0)
    # scroll animation (0.3 s) as this line became current
    sw = switch_time(cur); u = smooth((t - sw) / 0.3) if cur not in ENTRY else 1.0
    y_cur = Y_BOT + (Y_TOP - Y_BOT) * u
    size_cur = int(SMALL + (BIG - SMALL) * u)
    if u < 1 and cur > 0:
        draw_line(f, cur - 1, Y_TOP - 140 * u, 1 - u, t, BIG)
    draw_line(f, cur, y_cur, a_cur, t, size_cur)
    if nxt is not None and nxt not in ENTRY:
        draw_line(f, nxt, Y_BOT, a_cur * smooth((t - sw) / 0.3) * 0.82 if cur not in ENTRY else a_cur * 0.82, t, SMALL, sung=False)
    # countdown before an entry
    if cur in ENTRY:
        e = starts[cur]
        for n in (3, 2, 1):
            t0 = e - n * BEAT
            if t0 <= t < t0 + BEAT:
                q = (t - t0) / BEAT
                draw_count(f, n, 1 - smooth((q - 0.7) / 0.3), 1 + 0.25 * (1 - smooth(q / 0.25)))
    return f
CNT = {}
def draw_count(f, n, alpha, scale):
    if n not in CNT:
        im = Image.new("RGBA", (300, 300), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
        d.ellipse((20, 20, 280, 280), outline=(255, 196, 0, 255), width=10)
        fo = font(FL, 170); d.text((150, 150), str(n), font=fo, fill=(255, 196, 0, 255), anchor="mm")
        CNT[n] = np.asarray(im).astype(np.float32) / 255
    lay = cv2.resize(CNT[n], None, fx=scale * 0.62, fy=scale * 0.62, interpolation=cv2.INTER_AREA)
    blit(f, lay, W / 2, 230, alpha)
SW = {}
def switch_time(i):
    if i in SW: return SW[i]
    if i in ENTRY: v = starts[i] - LEAD
    else:
        pe = ends[i - 1]; s = starts[i]
        v = min(max(pe + 0.05, s - 0.6), s - 0.32)
    SW[i] = v; return v
if __name__ == "__main__":
    if len(sys.argv) > 4:
        for t in map(float, sys.argv[4].split(",")):
            cv2.imwrite(f"{S}/st_{t:07.2f}.jpg", np.clip(frame(t), 0, 255).astype(np.uint8))
        sys.exit()
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
           "-i", AUDIO, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p",
           "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", OUT]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(NF):
        p.stdin.write(np.clip(frame(i / FPS), 0, 255).astype(np.uint8).tobytes())
        if i % 900 == 0: print("frame", i, flush=True)
    p.stdin.close(); p.wait()
