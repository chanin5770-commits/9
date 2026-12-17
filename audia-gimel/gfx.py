# Graphics helpers: sprites, text, cards, particles, compositing.
import os, math, json, functools
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps, ImageEnhance

W, H, FPS = (1080, 1920, 30) if os.environ.get('VERT') == '1' else (1920, 1080, 30)
S = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MEDIA = os.environ.get('CLIP_MEDIA', S + '/media')
FONTS = S + '/fonts'
CACHE = S + '/cache'
os.makedirs(CACHE, exist_ok=True)

F_TITLE = FONTS + '/SuezOne-Regular.ttf.ttf'
F_BODY = FONTS + '/Fredoka.ttf'
F_ALT = FONTS + '/SecularOne-Regular.ttf.ttf'

# palette (RGB 0..1)
def C(h):
    h = h.lstrip('#'); return np.array([int(h[i:i+2], 16) / 255 for i in (0, 2, 4)], np.float32)
PEARL, POWDER, ROSE, MAGENTA, DEEP = C('fde8f1'), C('f8c3d8'), C('ec6fa5'), C('c2185b'), C('6a0f3d')
GOLD, GOLD_L, GOLD_D, WHITE = C('f5c84c'), C('fff2c0'), C('b8860b'), C('ffffff')
HOT = C('ff3d9a')

YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)

def ease(x):  # smoothstep
    x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)
def ease_out(x):
    x = np.clip(x, 0, 1); return 1 - (1 - x) ** 3
def ease_in(x):
    x = np.clip(x, 0, 1); return x ** 3
def ease_back(x, s=1.9):
    x = np.clip(x, 0, 1); x -= 1; return x * x * ((s + 1) * x + s) + 1

# ---------------------------------------------------------------- compositing
def over(dst, spr, x, y, alpha=1.0):
    """Composite premultiplied RGBA float sprite onto dst at top-left (x,y)."""
    if alpha <= 0.001: return
    h, w = spr.shape[:2]; x, y = int(round(x)), int(round(y))
    x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
    if x0 >= x1 or y0 >= y1: return
    s = spr[y0 - y:y1 - y, x0 - x:x1 - x]
    d = dst[y0:y1, x0:x1]
    a = s[..., 3:4] * alpha
    d *= (1 - a); d += s[..., :3] * alpha

def add(dst, spr, x, y, col, alpha=1.0):
    """Additive blend of single-channel float sprite tinted by col, centred at x,y."""
    h, w = spr.shape[:2]; x, y = int(x - w / 2), int(y - h / 2)
    x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
    if x0 >= x1 or y0 >= y1: return
    s = spr[y0 - y:y1 - y, x0 - x:x1 - x, None]
    dst[y0:y1, x0:x1] += s * (col * alpha)

def over_c(dst, spr, cx, cy, scale=1.0, alpha=1.0, rot=0.0):
    if alpha <= 0.001 or scale <= 0.01: return
    if abs(scale - 1) > 0.002 or abs(rot) > 0.01:
        h, w = spr.shape[:2]
        if abs(rot) > 0.01:
            M = cv2.getRotationMatrix2D((w / 2, h / 2), rot, scale)
            nw, nh = int(w * scale * 1.3) + 4, int(h * scale * 1.3) + 4
            M[0, 2] += nw / 2 - w / 2; M[1, 2] += nh / 2 - h / 2
            spr = cv2.warpAffine(spr, M, (nw, nh), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
        else:
            spr = cv2.resize(spr, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR)
    h, w = spr.shape[:2]
    over(dst, spr, cx - w / 2, cy - h / 2, alpha)

def to_premul(rgba_u8):
    a = rgba_u8.astype(np.float32) / 255
    a[..., :3] *= a[..., 3:4]
    return a

def pil_rgba(im):
    return to_premul(np.asarray(im.convert('RGBA')))

# ---------------------------------------------------------------- gradients / backgrounds
def vgrad(h, w, stops):
    """stops: list of (pos, rgb)"""
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    out = np.zeros((h, 1, 3), np.float32)
    ps = [p for p, _ in stops]
    for c in range(3):
        out[:, 0, c] = np.interp(t[:, 0], ps, [col[c] for _, col in stops])
    return np.repeat(out, w, axis=1)

@functools.lru_cache(None)
def magic_bg():
    r = np.sqrt(((XX - W / 2) / W) ** 2 + ((YY - H * 0.45) / H) ** 2 * 0.8)
    t = np.clip(r / 0.75, 0, 1)[..., None]
    c0, c1, c2 = C('fff4f9'), C('f6a9cb'), C('a8195f')
    bg = np.where(t < 0.5, c0 + (c1 - c0) * (t / 0.5), c1 + (c2 - c1) * ((t - 0.5) / 0.5))
    return bg.astype(np.float32)

@functools.lru_cache(None)
def rays_img():
    ang = np.arctan2(YY - H / 2, XX - W / 2)
    r = np.sqrt((XX - W / 2) ** 2 + (YY - H / 2) ** 2)
    rays = (0.5 + 0.5 * np.cos(ang * 14)) ** 6 * np.clip(1 - r / 1300, 0, 1) * np.clip(r / 120, 0, 1)
    big = np.zeros((int(H * 1.9), int(W * 1.2)), np.float32)
    # make square big canvas to rotate without corners missing
    D = 2300
    yy, xx = np.mgrid[0:D, 0:D].astype(np.float32)
    ang = np.arctan2(yy - D / 2, xx - D / 2); r = np.sqrt((xx - D / 2) ** 2 + (yy - D / 2) ** 2)
    return ((0.5 + 0.5 * np.cos(ang * 14)) ** 5 * np.clip(1 - r / 1250, 0, 1) ** 1.5 * np.clip(r / 100, 0, 1)).astype(np.float32)

def rays(t, cx=W / 2, cy=H / 2, speed=6.0):
    R = rays_img(); D = R.shape[0]
    M = cv2.getRotationMatrix2D((D / 2, D / 2), t * speed, 1.0)
    M[0, 2] += cx - D / 2; M[1, 2] += cy - D / 2
    return cv2.warpAffine(R, M, (W, H), flags=cv2.INTER_LINEAR)

@functools.lru_cache(None)
def vignette():
    r = np.sqrt(((XX - W / 2) / (W / 2)) ** 2 + ((YY - H / 2) / (H / 2)) ** 2)
    return np.clip((r - 0.75) / 0.7, 0, 1)[..., None] ** 1.6

def pink_vignette(img, k=0.55):
    v = vignette() * k
    img *= (1 - v); img += v * C('8a1450') * 0.9 + v * 0.0
    return img

# ---------------------------------------------------------------- sprites
@functools.lru_cache(None)
def sparkle_spr(size):
    s = size; c = s / 2
    y, x = np.mgrid[0:s, 0:s].astype(np.float32) - c
    r = np.sqrt(x * x + y * y) / c
    core = np.exp(-(r * 5.5) ** 2)
    sx = np.exp(-(y / (c * 0.05)) ** 2) * np.clip(1 - np.abs(x) / c, 0, 1) ** 2
    sy = np.exp(-(x / (c * 0.05)) ** 2) * np.clip(1 - np.abs(y) / c, 0, 1) ** 2
    glow = np.exp(-(r * 2.2) ** 2) * 0.35
    return np.clip(core + 0.9 * (sx + sy) + glow, 0, 1.5).astype(np.float32)

@functools.lru_cache(None)
def bokeh_spr(size):
    s = size; c = s / 2
    y, x = np.mgrid[0:s, 0:s].astype(np.float32) - c
    r = np.sqrt(x * x + y * y) / c
    disk = np.clip((1 - r) * 8, 0, 1) * (0.55 + 0.45 * r ** 3)
    return disk.astype(np.float32)

@functools.lru_cache(None)
def dot_spr(size):
    s = size; c = s / 2
    y, x = np.mgrid[0:s, 0:s].astype(np.float32) - c
    r = np.sqrt(x * x + y * y) / c
    return np.exp(-(r * 2.0) ** 2).astype(np.float32)

def scaled(spr_fn, size):
    return spr_fn(max(4, int(size) // 2 * 2))

# deterministic ambient particles
_rng = np.random.default_rng(7)
N_DUST = 90
DUST = dict(x=_rng.uniform(0, W, N_DUST), y=_rng.uniform(0, H, N_DUST), vy=_rng.uniform(-60, -18, N_DUST),
            vx=_rng.uniform(-12, 12, N_DUST), ph=_rng.uniform(0, 6.28, N_DUST), sz=_rng.uniform(14, 46, N_DUST),
            col=_rng.integers(0, 3, N_DUST))
N_BOK = 26
BOK = dict(x=_rng.uniform(0, W, N_BOK), y=_rng.uniform(0, H, N_BOK), vy=_rng.uniform(-25, -6, N_BOK),
           vx=_rng.uniform(-8, 8, N_BOK), sz=_rng.uniform(70, 220, N_BOK), ph=_rng.uniform(0, 6.28, N_BOK),
           col=_rng.integers(0, 3, N_BOK))
SPK_COLS = [GOLD_L * 1.0, C('ffd1e8'), WHITE]

def ambient(img, t, dust=1.0, bokeh=1.0):
    if bokeh > 0:
        for i in range(N_BOK):
            x = (BOK['x'][i] + BOK['vx'][i] * t) % (W + 300) - 150
            y = (BOK['y'][i] + BOK['vy'][i] * t) % (H + 300) - 150
            a = (0.10 + 0.06 * math.sin(t * 0.8 + BOK['ph'][i])) * bokeh
            add(img, scaled(bokeh_spr, BOK['sz'][i]), x, y, SPK_COLS[BOK['col'][i]], a)
    if dust > 0:
        for i in range(N_DUST):
            x = (DUST['x'][i] + DUST['vx'][i] * t + 20 * math.sin(t * 0.7 + DUST['ph'][i])) % W
            y = (DUST['y'][i] + DUST['vy'][i] * t) % H
            tw = 0.5 + 0.5 * math.sin(t * 3.1 + DUST['ph'][i] * 3)
            add(img, scaled(sparkle_spr, DUST['sz'][i] * (0.6 + 0.6 * tw)), x, y, SPK_COLS[DUST['col'][i]], 0.75 * tw * dust)

class Burst:
    def __init__(self, t0, x, y, n=60, speed=700, life=1.4, seed=1, size=(20, 70), ring=False, grav=150, spread=None):
        r = np.random.default_rng(seed)
        self.t0, self.life, self.grav = t0, life, grav
        a = r.uniform(0, 6.283, n) if spread is None else r.uniform(spread[0], spread[1], n)
        sp = r.uniform(0.25, 1.0, n) * speed if not ring else r.uniform(0.85, 1.0, n) * speed
        if np.ndim(x) == 0:
            self.x, self.y = np.full(n, x, np.float32), np.full(n, y, np.float32)
        else:
            self.x, self.y = np.asarray(x, np.float32), np.asarray(y, np.float32)
        self.vx, self.vy = np.cos(a) * sp, np.sin(a) * sp
        self.sz = r.uniform(*size, n); self.col = r.integers(0, 3, n); self.ph = r.uniform(0, 6.28, n)
        self.lf = r.uniform(0.6, 1.0, n) * life

    def draw(self, img, t):
        dt = t - self.t0
        if dt < 0 or dt > self.life: return
        k = 2.2  # drag
        f = (1 - math.exp(-k * dt)) / k
        xs = self.x + self.vx * f; ys = self.y + self.vy * f + 0.5 * self.grav * dt * dt
        for i in range(len(xs)):
            u = dt / self.lf[i]
            if u >= 1: continue
            a = (1 - u) ** 1.3 * (0.7 + 0.3 * math.sin(dt * 18 + self.ph[i]))
            add(img, scaled(sparkle_spr, self.sz[i] * (1 - 0.4 * u)), xs[i], ys[i], SPK_COLS[self.col[i]], a)

class Confetti:
    COLS = [C('ff7eb9'), C('ffc2dc'), C('f5c84c'), C('ffffff'), C('ff3d9a'), C('ffe28a')]
    def __init__(self, t0, n=260, seed=3, life=6.0, burst_from=None):
        r = np.random.default_rng(seed)
        self.t0, self.life = t0, life
        if burst_from is None:
            self.x = r.uniform(-100, W + 100, n); self.y = r.uniform(-900, -20, n)
            self.vx = r.uniform(-40, 40, n); self.vy = r.uniform(120, 260, n)
        else:
            bx, by = burst_from
            a = r.uniform(-math.pi * 0.95, -math.pi * 0.05, n); sp = r.uniform(500, 1500, n)
            self.x = np.full(n, bx, np.float32); self.y = np.full(n, by, np.float32)
            self.vx = np.cos(a) * sp; self.vy = np.sin(a) * sp
        self.burst = burst_from is not None
        self.w = r.uniform(10, 22, n); self.h = r.uniform(16, 34, n)
        self.rot = r.uniform(0, 6.28, n); self.vr = r.uniform(-6, 6, n); self.flip = r.uniform(2, 8, n)
        self.col = r.integers(0, len(self.COLS), n); self.sw = r.uniform(0, 6.28, n)

    def draw(self, img, t):
        dt = t - self.t0
        if dt < 0 or dt > self.life: return
        if self.burst:
            k = 1.6; f = (1 - math.exp(-k * dt)) / k
            xs = self.x + self.vx * f; ys = self.y + self.vy * f + 0.5 * 420 * dt * dt
            ys = np.minimum(ys, self.y + self.vy * f + 220 * dt)  # terminal-ish
        else:
            xs = self.x + self.vx * dt + 40 * np.sin(dt * 2 + self.sw); ys = self.y + self.vy * dt
        fade = min(1.0, (self.life - dt) / 1.0)
        for i in range(len(xs)):
            x, y = xs[i], ys[i]
            if x < -40 or x > W + 40 or y < -40 or y > H + 40: continue
            a = self.rot[i] + self.vr[i] * dt
            sx = self.w[i] * abs(math.cos(self.flip[i] * dt + self.sw[i])) + 2
            sy = self.h[i]
            ca, sa = math.cos(a), math.sin(a)
            pts = np.array([[-sx, -sy], [sx, -sy], [sx, sy], [-sx, sy]], np.float32) * 0.5
            pts = pts @ np.array([[ca, sa], [-sa, ca]], np.float32) + (x, y)
            col = self.COLS[self.col[i]]
            shade = 0.88 + 0.12 * math.cos(self.flip[i] * dt + self.sw[i])
            c = tuple(float(v) for v in (col * shade * fade + img[int(min(H - 1, max(0, y))), int(min(W - 1, max(0, x)))] * (1 - fade)))
            cv2.fillConvexPoly(img, pts.astype(np.int32), c, lineType=cv2.LINE_8)

# ---------------------------------------------------------------- text
HL_AUTO = os.environ.get('CLIP_HL', 'ג')

def _font(path, size, wght=None):
    f = ImageFont.truetype(path, size)
    if wght is not None:
        try:
            f.set_variation_by_axes([wght] if 'Rubik' in path else [100, wght])
        except Exception:
            try: f.set_variation_by_axes([wght])
            except Exception: pass
    return f

def _visual(text):
    # Hebrew has no contextual shaping; RTL visual order = reversed logical (no digits/latin used here)
    return text[::-1]

def text_masks(text, path, size, stroke, wght=None, hl_chars='ג', pad=None):
    f = _font(path, size, wght)
    # explicit highlight markup: {X} marks highlighted letters (BRACES mode); else auto by hl_chars
    chars, flags = [], []
    if '{' in text:
        on = False
        for ch in text:
            if ch == '{': on = True; continue
            if ch == '}': on = False; continue
            chars.append(ch); flags.append(on and bool(hl_chars))
    else:
        for ch in text:
            chars.append(ch); flags.append(ch in hl_chars)
    for i in range(1, len(chars)):
        if chars[i] == '׳' and flags[i - 1]: flags[i] = True
    vis = ''.join(chars)[::-1]; vflags = flags[::-1]
    adv = [f.getlength(ch) for ch in vis]
    asc, desc = f.getmetrics()
    pad = pad if pad is not None else stroke + 60
    tw = int(sum(adv)) + 2 * pad; th = asc + desc + 2 * pad
    fill = Image.new('L', (tw, th)); strk = Image.new('L', (tw, th)); hl = Image.new('L', (tw, th))
    df, ds, dh = ImageDraw.Draw(fill), ImageDraw.Draw(strk), ImageDraw.Draw(hl)
    x = pad; base = pad + asc
    for i, ch in enumerate(vis):
        df.text((x, base), ch, font=f, fill=255, anchor='ls')
        ds.text((x, base), ch, font=f, fill=255, anchor='ls', stroke_width=stroke, stroke_fill=255)
        # highlight ג and a geresh that follows it logically (geresh is visually left of ג => previous in vis)
        is_hl = vflags[i]
        if is_hl:
            dh.text((x, base), ch, font=f, fill=255, anchor='ls', stroke_width=stroke, stroke_fill=255)
        x += adv[i]
    return [np.asarray(m, np.float32) / 255 for m in (fill, strk, hl)]

def text_sprite(text, size=120, path=F_TITLE, style='gold', stroke=None, glow=None, hl=True, wght=None,
                plaque=False, shadow=True):
    stroke = stroke if stroke is not None else max(3, size // 18)
    glow = glow if glow is not None else size // 6
    fill, strk, hlm = text_masks(text, path, size, stroke, wght, HL_AUTO if hl else '', pad=stroke + int(glow * 3.2) + 10)
    h, w = fill.shape
    if style == 'gold':
        grad = vgrad(h, w, [(0, GOLD_L), (0.42, C('ffe08a')), (0.55, GOLD), (1, GOLD_D)])
        scol, gcol = DEEP, HOT
    elif style == 'white':
        grad = vgrad(h, w, [(0, WHITE), (0.6, C('fff3f8')), (1, C('ffd3e6'))])
        scol, gcol = C('8c1250'), C('ff5fae')
    elif style == 'rose':
        grad = vgrad(h, w, [(0, C('ff8cc6')), (1, MAGENTA)])
        scol, gcol = WHITE, C('ffffff')
    hgrad = vgrad(h, w, [(0, C('ffb3dc')), (0.5, HOT), (1, C('d10f73'))])
    hl_fill = np.minimum(fill, cv2.GaussianBlur(hlm, (0, 0), 1) * 1.0) if hl else np.zeros_like(fill)
    # layers
    out = np.zeros((h, w, 4), np.float32)
    def lay(col_img, a):
        a = a[..., None]
        out[..., :3] = out[..., :3] * (1 - a) + col_img * a
        out[..., 3:4] = out[..., 3:4] * (1 - a) + a
    if shadow:
        sh = np.roll(cv2.GaussianBlur(strk, (0, 0), glow * 0.5), (int(size * 0.05), int(size * 0.03)), (0, 1))
        lay(np.broadcast_to(C('4a0526'), (h, w, 3)), sh * 0.55)
    g = cv2.GaussianBlur(strk, (0, 0), glow)
    lay(np.broadcast_to(gcol, (h, w, 3)), np.clip(g * 1.3, 0, 1) * 0.85)
    if hl:
        gh = cv2.GaussianBlur(hlm, (0, 0), glow * 1.3)
        lay(np.broadcast_to(HOT, (h, w, 3)), np.clip(gh * 1.8, 0, 1) * 0.9)
    lay(np.broadcast_to(scol, (h, w, 3)), strk)
    if hl:
        lay(np.broadcast_to(WHITE, (h, w, 3)), hlm)
    lay(grad, fill)
    if hl:
        lay(hgrad, hl_fill)
    # premultiply
    out[..., :3] *= 1  # already "over"-composited colour; convert to premul
    out[..., :3] = out[..., :3] * out[..., 3:4]
    # crop to content
    ys, xs = np.where(out[..., 3] > 0.01)
    out = out[max(0, ys.min() - 4):ys.max() + 5, max(0, xs.min() - 4):xs.max() + 5]
    if plaque:
        out = add_plaque(out)
    return np.ascontiguousarray(out)

def add_plaque(spr, padx=70, pady=34):
    h, w = spr.shape[:2]
    PW, PH = w + 2 * padx, h + 2 * pady
    im = Image.new('RGBA', (PW * 2, PH * 2), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    r = PH
    d.rounded_rectangle([6, 6, PW * 2 - 6, PH * 2 - 6], radius=r, fill=(150, 20, 85, 200), outline=(245, 200, 76, 255), width=8)
    d.rounded_rectangle([22, 22, PW * 2 - 22, PH * 2 - 22], radius=r - 16, outline=(255, 220, 235, 150), width=3)
    im = im.resize((PW, PH), Image.LANCZOS)
    base = pil_rgba(im)
    # soft shadow
    out = np.zeros((PH + 40, PW + 40, 4), np.float32)
    sh = cv2.GaussianBlur(np.pad(base[..., 3], 20), (0, 0), 10) * 0.45
    out[..., 3] = sh; out[..., :3] = 0.15 * sh[..., None]
    over_np(out, base, 20, 14)
    over_np(out, spr, 20 + padx, 14 + pady)
    return out

def over_np(dst, spr, x, y):
    h, w = spr.shape[:2]
    d = dst[y:y + h, x:x + w]
    a = spr[..., 3:4]
    d[..., :3] = d[..., :3] * (1 - a) + spr[..., :3]
    d[..., 3:4] = d[..., 3:4] * (1 - a) + a

def shimmer(spr, p, width=0.12):
    """Moving diagonal light band across sprite (p in 0..1)."""
    h, w = spr.shape[:2]
    x = np.linspace(0, 1, w, dtype=np.float32)[None, :] + np.linspace(0, 0.25, h, dtype=np.float32)[:, None]
    band = np.exp(-((x - (p * 1.6 - 0.3)) / width) ** 2)[..., None] * 0.65
    out = spr.copy()
    out[..., :3] += band * out[..., 3:4]
    return out

def reveal_rtl(spr, p, soft=0.06):
    """Reveal from right to left (Hebrew writing direction)."""
    h, w = spr.shape[:2]
    x = np.linspace(1, 0, w, dtype=np.float32)[None, :]  # 0 at right
    m = np.clip((p * (1 + soft) - x) / soft, 0, 1)[..., None]
    return spr * m

# ---------------------------------------------------------------- vector icons
def crown_sprite(width=420):
    S2 = 4; w, h = width * S2, int(width * 0.78) * S2
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    base_y = h * 0.86; top = h * 0.2
    pts = [(w * 0.08, base_y), (w * 0.03, h * 0.30), (w * 0.27, h * 0.56), (w * 0.5, top), (w * 0.73, h * 0.56), (w * 0.97, h * 0.30), (w * 0.92, base_y)]
    mask = Image.new('L', (w, h)); ImageDraw.Draw(mask).polygon(pts, fill=255)
    ImageDraw.Draw(mask).rounded_rectangle([w * 0.07, h * 0.74, w * 0.93, h * 0.95], radius=h * 0.05, fill=255)
    grad = Image.fromarray((vgrad(h, w, [(0, GOLD_L), (0.35, C('ffd966')), (0.7, GOLD), (1, GOLD_D)]) * 255).astype(np.uint8))
    im.paste(grad, (0, 0), mask)
    # outline
    edge = mask.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.MaxFilter(9))
    im.paste((150, 95, 10, 255), (0, 0), edge)
    # tips balls
    for (px, py) in [pts[1], pts[3], pts[5]]:
        r = w * 0.045
        d.ellipse([px - r, py - r, px + r, py + r], fill=(255, 236, 170, 255), outline=(170, 110, 10, 255), width=6)
        d.ellipse([px - r * 0.45, py - r * 0.6, px, py - r * 0.1], fill=(255, 255, 255, 230))
    # gems
    d.rounded_rectangle([w * 0.07, h * 0.74, w * 0.93, h * 0.95], radius=h * 0.05, outline=(170, 110, 10, 255), width=8)
    for i, gx in enumerate([0.22, 0.5, 0.78]):
        r = w * (0.06 if i == 1 else 0.045); cx, cy = w * gx, h * 0.845
        d.ellipse([cx - r, cy - r * 0.9, cx + r, cy + r * 0.9], fill=(236, 48, 140, 255), outline=(255, 240, 200, 255), width=8)
        d.ellipse([cx - r * 0.5, cy - r * 0.6, cx - r * 0.05, cy - r * 0.15], fill=(255, 200, 230, 255))
    for gx in [0.36, 0.64]:
        r = w * 0.022; cx, cy = w * gx, h * 0.845
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 255, 255, 255))
    gx, gy = w * 0.5, h * 0.52; r = w * 0.05
    d.polygon([(gx, gy - r * 1.3), (gx + r, gy), (gx, gy + r * 1.3), (gx - r, gy)], fill=(255, 90, 170, 255), outline=(255, 240, 200, 255))
    im = im.resize((width, int(width * 0.78)), Image.LANCZOS)
    spr = pil_rgba(im)
    return glowify(spr, GOLD_L, 18, 0.6)

def glowify(spr, col, sigma, k):
    h, w = spr.shape[:2]; p = int(sigma * 3)
    out = np.zeros((h + 2 * p, w + 2 * p, 4), np.float32)
    a = cv2.GaussianBlur(np.pad(spr[..., 3], p), (0, 0), sigma) * k
    out[..., 3] = a; out[..., :3] = col * a[..., None]
    over_np(out, spr, p, p)
    return out

def icon_pepper(size=420):
    S2 = 3; w = h = size * S2
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    body = Image.new('L', (w, h)); bd = ImageDraw.Draw(body)
    bd.ellipse([w * .14, h * .28, w * .52, h * .92], fill=255)
    bd.ellipse([w * .48, h * .28, w * .86, h * .92], fill=255)
    bd.ellipse([w * .30, h * .24, w * .70, h * .95], fill=255)
    body = body.filter(ImageFilter.GaussianBlur(6))
    body = body.point(lambda v: 255 if v > 128 else 0)
    grad = Image.fromarray((vgrad(h, w, [(0, C('ff5a4f')), (1, C('b3121f'))]) * 255).astype(np.uint8))
    im.paste(grad, (0, 0), body)
    edge = body.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.MaxFilter(9)); im.paste((120, 10, 20, 255), (0, 0), edge)
    d.line([(w * .5, h * .35), (w * .5, h * .9)], fill=(150, 15, 25, 160), width=10)
    d.line([(w * .33, h * .38), (w * .30, h * .85)], fill=(150, 15, 25, 120), width=8)
    d.line([(w * .67, h * .38), (w * .70, h * .85)], fill=(150, 15, 25, 120), width=8)
    d.ellipse([w * .22, h * .36, w * .30, h * .58], fill=(255, 210, 210, 210))
    d.ellipse([w * .30, h * .2, w * .70, h * .36], fill=(46, 160, 67, 255), outline=(20, 90, 30, 255), width=8)
    d.rounded_rectangle([w * .46, h * .05, w * .55, h * .27], radius=12, fill=(60, 170, 80, 255), outline=(20, 90, 30, 255), width=8)
    # cute face
    for ex in (.40, .60):
        d.ellipse([w * ex - 18, h * .55 - 22, w * ex + 18, h * .55 + 22], fill=(40, 10, 20, 255))
        d.ellipse([w * ex - 7, h * .55 - 15, w * ex + 4, h * .55 - 4], fill=(255, 255, 255, 255))
    d.arc([w * .42, h * .58, w * .58, h * .70], 20, 160, fill=(40, 10, 20, 255), width=10)
    for cx in (.33, .67):
        d.ellipse([w * cx - 22, h * .64 - 12, w * cx + 22, h * .64 + 12], fill=(255, 150, 170, 200))
    im = im.resize((size, size), Image.LANCZOS)
    return glowify(pil_rgba(im), WHITE, 14, 0.8)

def icon_carrot(size=420):
    S2 = 3; w = h = size * S2
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    for ang, col in ((-30, (60, 170, 70)), (0, (46, 150, 60)), (30, (70, 185, 80))):
        leaf = Image.new('L', (w, h)); ImageDraw.Draw(leaf).ellipse([w * .44, h * .02, w * .56, h * .32], fill=255)
        leaf = leaf.rotate(ang, center=(w * .5, h * .3))
        im.paste(col + (255,), (0, 0), leaf)
    body = Image.new('L', (w, h)); bd = ImageDraw.Draw(body)
    bd.polygon([(w * .30, h * .30), (w * .70, h * .30), (w * .52, h * .97), (w * .48, h * .97)], fill=255)
    bd.ellipse([w * .30, h * .24, w * .70, h * .40], fill=255)
    grad = Image.fromarray((vgrad(h, w, [(0, C('ffa53d')), (1, C('e8650c'))]) * 255).astype(np.uint8))
    im.paste(grad, (0, 0), body)
    edge = body.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.MaxFilter(9)); im.paste((170, 70, 0, 255), (0, 0), edge)
    for y, x0, x1 in ((.48, .38, .48), (.6, .52, .60), (.72, .43, .50), (.82, .50, .55)):
        d.line([(w * x0, h * y), (w * x1, h * y)], fill=(190, 80, 10, 255), width=9)
    for ex in (.43, .57):
        d.ellipse([w * ex - 16, h * .40 - 20, w * ex + 16, h * .40 + 20], fill=(40, 10, 20, 255))
        d.ellipse([w * ex - 6, h * .40 - 14, w * ex + 4, h * .40 - 4], fill=(255, 255, 255, 255))
    d.arc([w * .43, h * .43, w * .57, h * .53], 20, 160, fill=(40, 10, 20, 255), width=9)
    im = im.resize((size, size), Image.LANCZOS)
    return glowify(pil_rgba(im), WHITE, 14, 0.8)

def icon_chalk(size=420):
    S2 = 3; w = h = size * S2
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    cols = [(255, 120, 180), (120, 190, 255), (255, 225, 110), (150, 220, 140)]
    for i, (ang, col) in enumerate(zip((-35, -12, 12, 35), cols)):
        st = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(st)
        d.rounded_rectangle([w * .43, h * .18, w * .57, h * .86], radius=40, fill=col + (255,), outline=(255, 255, 255, 255), width=10)
        d.rounded_rectangle([w * .455, h * .22, w * .49, h * .80], radius=20, fill=(255, 255, 255, 110))
        im.alpha_composite(st.rotate(ang, center=(w * .5, h * .9), resample=Image.BICUBIC))
    im = im.resize((size, size), Image.LANCZOS)
    return glowify(pil_rgba(im), WHITE, 14, 0.8)

# ---------------------------------------------------------------- photos & cards
def load_photo(name, maxdim=2200):
    p = f'{MEDIA}/{name}.jpg'
    im = ImageOps.exif_transpose(Image.open(p)).convert('RGB')
    im.thumbnail((maxdim, maxdim), Image.LANCZOS)
    im = ImageOps.autocontrast(im, cutoff=0.4, preserve_tone=True) if hasattr(ImageOps, 'autocontrast') else im
    im = ImageEnhance.Color(im).enhance(1.10)
    im = ImageEnhance.Brightness(im).enhance(1.03)
    im = im.filter(ImageFilter.UnsharpMask(radius=2, percent=45, threshold=3))
    return np.asarray(im, np.float32) / 255

@functools.lru_cache(maxsize=6)
def photo(name):
    return load_photo(name)

def make_card(img, box_w, box_h, border=14, radius=34, frame='gold'):
    h, w = img.shape[:2]
    s = min(box_w / w, box_h / h)
    pw, ph = int(w * s), int(h * s)
    ph_img = cv2.resize(img, (pw, ph), interpolation=cv2.INTER_AREA)
    M = 70  # margin for glow/shadow
    cw, ch = pw + 2 * border + 2 * M, ph + 2 * border + 2 * M
    out = np.zeros((ch, cw, 4), np.float32)
    SS = 2
    m = Image.new('L', ((pw + 2 * border) * SS, (ph + 2 * border) * SS))
    ImageDraw.Draw(m).rounded_rectangle([0, 0, m.size[0] - 1, m.size[1] - 1], radius=(radius + border) * SS, fill=255)
    outer = np.asarray(m.resize((pw + 2 * border, ph + 2 * border), Image.LANCZOS), np.float32) / 255
    m2 = Image.new('L', (pw * SS, ph * SS))
    ImageDraw.Draw(m2).rounded_rectangle([0, 0, m2.size[0] - 1, m2.size[1] - 1], radius=radius * SS, fill=255)
    inner = np.asarray(m2.resize((pw, ph), Image.LANCZOS), np.float32) / 255
    # shadow + glow
    oa = np.pad(outer, M)
    sh = np.roll(cv2.GaussianBlur(oa, (0, 0), 22), 22, axis=0) * 0.55
    gl = cv2.GaussianBlur(oa, (0, 0), 30) * 0.55
    out[..., 3] = np.clip(sh + gl, 0, 1)
    out[..., :3] = (C('3d0020') * sh[..., None] + C('ffd6ea') * gl[..., None])
    # gold frame
    fh, fw = outer.shape
    if frame == 'gold':
        yy = np.linspace(0, 1, fh, dtype=np.float32)[:, None]; xx = np.linspace(0, 1, fw, dtype=np.float32)[None, :]
        shine = 0.5 + 0.5 * np.sin((xx * 3 + yy * 2) * 3.14)
        fcol = (GOLD_D[None, None] + (GOLD_L - GOLD_D)[None, None] * shine[..., None])
    else:
        fcol = np.broadcast_to(WHITE, (fh, fw, 3))
    fr = np.zeros((fh, fw, 4), np.float32); fr[..., :3] = fcol * outer[..., None]; fr[..., 3] = outer
    over_np(out, fr, M, M)
    # thin pearl inner line
    m3 = Image.new('L', ((pw + 8) * SS, (ph + 8) * SS))
    ImageDraw.Draw(m3).rounded_rectangle([0, 0, m3.size[0] - 1, m3.size[1] - 1], radius=(radius + 4) * SS, fill=255)
    line = np.asarray(m3.resize((pw + 8, ph + 8), Image.LANCZOS), np.float32) / 255
    ln = np.zeros((ph + 8, pw + 8, 4), np.float32); ln[..., :3] = C('fff0f6') * line[..., None]; ln[..., 3] = line
    over_np(out, ln, M + border - 4, M + border - 4)
    pi = np.zeros((ph, pw, 4), np.float32); pi[..., :3] = ph_img * inner[..., None]; pi[..., 3] = inner
    over_np(out, pi, M + border, M + border)
    return out

def cover(img, w=W, h=H, extra=1.0):
    ih, iw = img.shape[:2]
    s = max(w / iw, h / ih) * extra
    r = cv2.resize(img, (int(iw * s) + 1, int(ih * s) + 1), interpolation=cv2.INTER_AREA)
    y0 = (r.shape[0] - h) // 2; x0 = (r.shape[1] - w) // 2
    return r[y0:y0 + h, x0:x0 + w]

def blur_bg(img):
    small = cover(img, W // 4, H // 4, 1.15)
    b = cv2.GaussianBlur(small, (0, 0), 7)
    b = cv2.resize(b, (W, H), interpolation=cv2.INTER_LINEAR)
    tint = magic_bg()
    return b * 0.45 + tint * 0.40 + C('ff9ccb') * 0.15

def kenburns(img, u, z0=1.0, z1=1.08, dx=0.0, dy=0.0, cx=0.5, cy=0.5):
    """img: float RGB. returns WxH view with zoom/pan. cx,cy focal point (0..1)."""
    ih, iw = img.shape[:2]
    base = max(W / iw, H / ih)
    z = z0 + (z1 - z0) * u
    s = base * z
    # visible window centre in source coords
    vw, vh = W / s, H / s
    sx = cx * iw + dx * (u - 0.5) * iw * 0.1
    sy = cy * ih + dy * (u - 0.5) * ih * 0.1
    sx = min(max(sx, vw / 2), iw - vw / 2); sy = min(max(sy, vh / 2), ih - vh / 2)
    M = np.array([[s, 0, W / 2 - sx * s], [0, s, H / 2 - sy * s]], np.float32)
    return cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR if s > 0.6 else cv2.INTER_AREA, borderMode=cv2.BORDER_REFLECT)

def perspective_place(dst, card, cx, cy, scale=1.0, yaw=0.0, pitch=0.0, roll=0.0, alpha=1.0, f=2400):
    h, w = card.shape[:2]
    pts = np.array([[-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0]], np.float32) * scale
    a, b, c = math.radians(yaw), math.radians(pitch), math.radians(roll)
    Ry = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
    Rx = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
    Rz = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    P = pts @ (Rz @ Rx @ Ry).T
    proj = np.stack([cx + P[:, 0] * f / (f + P[:, 2]), cy + P[:, 1] * f / (f + P[:, 2])], 1).astype(np.float32)
    src = np.array([[0, 0], [w, 0], [w, h], [0, h]], np.float32)
    M = cv2.getPerspectiveTransform(src, proj)
    x0, y0 = max(0, int(proj[:, 0].min()) - 2), max(0, int(proj[:, 1].min()) - 2)
    x1, y1 = min(W, int(proj[:, 0].max()) + 3), min(H, int(proj[:, 1].max()) + 3)
    if x1 <= x0 or y1 <= y0: return
    T = np.array([[1, 0, -x0], [0, 1, -y0], [0, 0, 1]], np.float64)
    warped = cv2.warpPerspective(card, T @ M, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    d = dst[y0:y1, x0:x1]
    a_ = warped[..., 3:4] * alpha
    d *= (1 - a_); d += warped[..., :3] * alpha
