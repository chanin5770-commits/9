"""Render the golden light / sparkle FX track (black where no effect).

Usage: python3 fx.py schedule.json total_frames | ffmpeg -f rawvideo ...
Renders at 960x540; it is upscaled and screen-blended over the film.
Schedule entries: {"t0","t1","sp","leak","edge","fade"}  (seconds)
  sp   = sparkle intensity, leak = warm light-leak intensity,
  edge = 1 keeps sparkles away from the centre of frame (faces / action).
"""
import sys, json, math
import numpy as np

W, H, FPS = 960, 540, 30
sched = json.load(open(sys.argv[1]))
N = int(sys.argv[2])
rng = np.random.default_rng(7)

def env(t):
    sp = lk = ed = 0.0
    for s in sched:
        t0, t1, f = s["t0"], s["t1"], s.get("fade", 0.6)
        if t < t0 or t > t1:
            continue
        a = min(1.0, (t - t0) / f if f > 0 else 1, (t1 - t) / f if f > 0 else 1)
        a = 0.5 - 0.5 * math.cos(math.pi * max(0.0, a))
        if s.get("sp", 0) * a > sp:
            sp = s.get("sp", 0) * a
            ed = s.get("edge", 0)
        lk = max(lk, s.get("leak", 0) * a)
    return sp, lk, ed

# --- sprites -------------------------------------------------------------
def gauss_sprite(r):
    n = int(r * 3) * 2 + 1
    y, x = np.mgrid[:n, :n] - n // 2
    g = np.exp(-(x * x + y * y) / (2 * r * r))
    return g.astype(np.float32)

def star_sprite(r):
    n = int(r * 6) * 2 + 1
    y, x = np.mgrid[:n, :n] - n // 2
    core = np.exp(-(x * x + y * y) / (2 * (r * 0.6) ** 2))
    rays = np.exp(-(y * y) / (2 * 0.6 ** 2)) * np.exp(-np.abs(x) / (r * 1.8)) + \
           np.exp(-(x * x) / (2 * 0.6 ** 2)) * np.exp(-np.abs(y) / (r * 1.8))
    return np.clip(core + 0.55 * rays, 0, 1).astype(np.float32)

GOLD = np.array([1.0, 0.80, 0.45], np.float32)
WARM = np.array([1.0, 0.62, 0.28], np.float32)

# particles: sparkles (small, twinkling stars) and bokeh (big soft discs)
NS, NB = 140, 26
sp_x = rng.uniform(0, W, NS); sp_y = rng.uniform(0, H, NS)
sp_vy = rng.uniform(-14, -4, NS); sp_vx = rng.uniform(-4, 4, NS)
sp_r = rng.uniform(1.4, 3.6, NS); sp_ph = rng.uniform(0, 6.28, NS); sp_f = rng.uniform(0.6, 2.2, NS)
sp_spr = [star_sprite(r) for r in sp_r]
bk_x = rng.uniform(0, W, NB); bk_y = rng.uniform(0, H, NB)
bk_vy = rng.uniform(-8, -2, NB); bk_vx = rng.uniform(-3, 3, NB)
bk_r = rng.uniform(8, 22, NB); bk_ph = rng.uniform(0, 6.28, NB)
bk_spr = [gauss_sprite(r) for r in bk_r]

yy, xx = np.mgrid[:H, :W].astype(np.float32)
cx, cy = (xx - W / 2) / (W / 2), (yy - H / 2) / (H / 2)
# edge mask: 0 in the central ellipse, 1 at borders/top
edge_mask = np.clip((np.sqrt((cx / 0.85) ** 2 + (cy / 0.95) ** 2) - 0.55) / 0.45, 0, 1)
edge_mask = np.maximum(edge_mask, np.clip((-cy - 0.55) / 0.35, 0, 1))
soft_centre = 0.55 + 0.45 * edge_mask  # full-frame mode: lighter over the centre

def stamp(buf, spr, x, y, a):
    n = spr.shape[0]; h = n // 2
    x0, y0 = int(x) - h, int(y) - h
    xa, ya = max(0, x0), max(0, y0)
    xb, yb = min(W, x0 + n), min(H, y0 + n)
    if xa >= xb or ya >= yb:
        return
    buf[ya:yb, xa:xb] += a * spr[ya - y0:yb - y0, xa - x0:xb - x0]

black = bytes(W * H * 3)
out = sys.stdout.buffer
for i in range(N):
    t = i / FPS
    sp, lk, ed = env(t)
    if sp < 0.004 and lk < 0.004:
        out.write(black)
        continue
    img = np.zeros((H, W, 3), np.float32)
    if sp > 0:
        lum = np.zeros((H, W), np.float32)
        for k in range(NS):
            x = (sp_x[k] + sp_vx[k] * t) % W
            y = (sp_y[k] + sp_vy[k] * t) % H
            tw = max(0.0, math.sin(sp_ph[k] + t * sp_f[k] * 3.1)) ** 3
            stamp(lum, sp_spr[k], x, y, 1.4 * tw)
        blum = np.zeros((H, W), np.float32)
        for k in range(NB):
            x = (bk_x[k] + bk_vx[k] * t) % W
            y = (bk_y[k] + bk_vy[k] * t) % H
            a = 0.16 + 0.10 * math.sin(bk_ph[k] + t * 0.9)
            stamp(blum, bk_spr[k], x, y, a)
        m = edge_mask if ed else soft_centre
        img += (sp * m)[..., None] * (lum[..., None] * GOLD + blum[..., None] * WARM)
    if lk > 0:
        # two drifting warm blobs entering from the sides (light leak)
        ph = t * 0.35
        bx1, by1 = -0.9 + 0.35 * math.sin(ph), -0.4 + 0.2 * math.cos(ph * 1.3)
        bx2, by2 = 1.0 + 0.3 * math.cos(ph * 0.8), 0.5 + 0.25 * math.sin(ph * 1.1)
        g1 = np.exp(-(((cx - bx1) / 0.9) ** 2 + ((cy - by1) / 1.1) ** 2))
        g2 = np.exp(-(((cx - bx2) / 0.8) ** 2 + ((cy - by2) / 1.0) ** 2))
        glow = 0.12 * np.exp(-((cx / 1.4) ** 2 + (cy / 1.2) ** 2))
        img += lk * ((0.85 * g1 + 0.6 * g2)[..., None] * WARM + glow[..., None] * GOLD)
    out.write((np.clip(img, 0, 1) * 255).astype(np.uint8).tobytes())
