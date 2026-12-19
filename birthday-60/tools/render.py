#!/usr/bin/env python3
"""Cinematic 60th-birthday photo clip renderer (beat-synced Ken Burns)."""
import json, sys, math, subprocess, os, functools
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter

S = os.environ.get("S", "/tmp/claude-0/s/836581576181/scratchpad")
W, H, FPS = 1920, 1080, 30
AUDIO = f"{S}/song.mp3"
AUDIO_DUR = 202.59
NFRAMES = int(round(AUDIO_DUR * FPS))
P = json.load(open(f"{S}/prep.json"))
BEATS = np.load(f"{S}/beats.npy")
PULSES = BEATS[1::2]  # stronger half-time pulse (~81 BPM)

def snap(t):
    return float(PULSES[np.argmin(np.abs(PULSES - t))])

# ---- manual trims of photographed prints (l, t, r, b fractions) ----
TRIM = {1:(.09,.08,.19,.09), 6:(.07,.11,.21,.03), 9:(.13,.07,.10,.05), 10:(.11,.04,.10,.02),
        11:(.11,.11,.19,.01), 12:(.08,.06,.07,.03), 13:(0,0,.10,0), 15:(0,0,.08,0), 16:(0,0,.08,0),
        18:(0,.02,0,.04), 20:(0,0,.03,0), 30:(.05,0,.09,.02), 33:(0,0,.10,0), 36:(0,0,.07,0),
        52:(.02,0,.09,0), 59:(0,0,.05,0), 14:(0,0,.02,0)}

# ---- story: sections, cards (tuple = diptych) ----
SECTIONS = [
  dict(t0=0.0,   t1=10.4,  T=2.0, tr=["light"], cards=[115]),
  dict(t0=10.4,  t1=44.6,  T=1.0, tr=["dissolve","blur","dissolve","dissolve","light"],
       cards=[53,104,3,1,2,6,4,5,8,7,9,10,12,11,13,16,15]),
  dict(t0=44.6,  t1=85.2,  T=0.65, tr=["dissolve","dissolve","light","dissolve","blur"],
       cards=[14,17,105,21,35,32,20,28,33,23,22,57,31,30,58,59,56,51,87,106,108,107,113,55,36]),
  dict(t0=85.2,  t1=94.1,  T=1.4, tr=["blur"], cards=[54,27,24]),
  dict(t0=94.1,  t1=100.0, T=0.9, tr=["dissolve"], cards=[26,29,25]),
  dict(t0=100.0, t1=145.0, T=0.6, tr=["dissolve","dissolve","light","dissolve"],
       cards=[111,18,116,52,102,114,103,109,(110,112),34,(37,48),(42,100),44,47,49,63,45,46,
              (38,41),(61,64),39,(40,43),62,(95,60),(66,118),50,101,94,90]),
  dict(t0=145.0, t1=170.0, T=1.1, tr=["dissolve","blur","dissolve"],
       cards=[77,(83,86),98,70,72,(65,85),79,(84,93),(73,117),76,69,82,75]),
  dict(t0=170.0, t1=190.3, T=0.75, tr=["dissolve","light","dissolve"],
       cards=[91,89,97,(88,96),71,68,(80,81),92,78,74]),
  dict(t0=190.3, t1=AUDIO_DUR, T=1.8, tr=["light"], cards=[99]),
]
SECTION_ENTRY = ["light","light","light","dip","dissolve","light","blur","light","light"]
HERO = {115,53,3,8,13,14,21,32,87,54,27,24,77,70,72,79,91,74,78,92,99}
TITLE_END = 6.8      # title visible ~0.6 .. 6.8
FIRST_IN = 5.6       # first photo starts fading in
END_TEXT_IN = 192.2
FADE_OUT = (199.3, 201.9)

def build_timeline():
    cards = []
    for si, sec in enumerate(SECTIONS):
        items = sec["cards"]
        w = [ (1.4 if isinstance(c, tuple) else (1.6 if c in HERO else 1.0)) for c in items ]
        t0, t1 = sec["t0"], sec["t1"]
        tot = sum(w); acc = 0; bounds = [t0]
        for k in range(len(items) - 1):
            acc += w[k]
            b = snap(t0 + (t1 - t0) * acc / tot)
            b = b if b >= bounds[-1] + 1.3 else float(PULSES[PULSES >= bounds[-1] + 1.3][0])
            bounds.append(b)
        bounds.append(t1)
        for k, c in enumerate(items):
            tr = SECTION_ENTRY[si] if k == 0 else sec["tr"][(k - 1) % len(sec["tr"])]
            cards.append(dict(ids=list(c) if isinstance(c, tuple) else [c], start=bounds[k],
                              end=bounds[k + 1], T=sec["T"], tr_in=tr, sec=si))
    # transition lengths at each boundary
    for i, c in enumerate(cards):
        if i == 0:
            c["Tin"] = 0; continue
        prev = cards[i - 1]
        T = max(c["T"], prev["T"]) if c["sec"] != prev["sec"] else c["T"]
        T = min(T, 0.6 * min(c["end"] - c["start"], prev["end"] - prev["start"]))
        c["Tin"] = T
    for i, c in enumerate(cards):
        c["vs"] = c["start"] - c["Tin"] / 2
        c["ve"] = c["end"] + (cards[i + 1]["Tin"] / 2 if i + 1 < len(cards) else 0)
    cards[0]["vs"] = FIRST_IN
    return cards

CARDS = build_timeline()

# ------------------------------------------------------------------ image prep
def grade(rgb):
    a = rgb.astype(np.float32) / 255.0
    lum = a @ np.array([0.299, 0.587, 0.114], np.float32)
    lo, hi = np.percentile(lum, 0.6), np.percentile(lum, 99.6)
    st = np.clip((a - lo) / max(hi - lo, 0.2), 0, 1)
    a = 0.55 * st + 0.45 * a                                  # gentle auto-levels
    mean = a.reshape(-1, 3).mean(0); g = mean.mean()
    a = a * (1 + 0.22 * (g / np.maximum(mean, 1e-3) - 1))     # partial grey-world
    a = a * np.array([1.035, 1.0, 0.945], np.float32)          # warm
    l = (a @ np.array([0.299, 0.587, 0.114], np.float32))[..., None]
    a = l + (a - l) * 1.06                                     # touch of saturation
    a = np.clip(a, 0, 1)
    a = a + 0.06 * (a - a * a) * 2 * (a - 0.5) * -1            # very soft S-curve
    a = np.clip(a, 0, 1)
    bl = cv2.GaussianBlur(a, (0, 0), 1.4)
    a = np.clip(a + 0.35 * (a - bl), 0, 1)                    # mild sharpening
    return (a * 255 + 0.5).astype(np.uint8)

@functools.lru_cache(maxsize=24)
def load_photo(n):
    im = np.asarray(Image.open(f"{S}/oriented/{n:03d}.jpg").convert("RGB"))
    faces = [f[:4] for f in P[str(n)]["faces"] if f[4] > 0.7]
    if n in TRIM:
        l, t, r, b = TRIM[n]; h, w = im.shape[:2]
        x0, y0, x1, y1 = int(w * l), int(h * t), int(w * (1 - r)), int(h * (1 - b))
        im = im[y0:y1, x0:x1]
        faces = [[f[0] - x0, f[1] - y0, f[2], f[3]] for f in faces]
    im = grade(im)
    return cv2.cvtColor(im, cv2.COLOR_RGB2BGR), faces

def safe_box(img, faces):
    h, w = img.shape[:2]
    if not faces:
        return None
    xs0 = [f[0] - 0.7 * f[2] for f in faces]; ys0 = [f[1] - 1.0 * f[3] for f in faces]
    xs1 = [f[0] + 1.7 * f[2] for f in faces]; ys1 = [f[1] + 2.3 * f[3] for f in faces]
    return [max(0, min(xs0)), max(0, min(ys0)), min(w, max(xs1)), min(h, max(ys1))]

def blurred_bg(img):
    h, w = img.shape[:2]
    s = max(W / w, H / h) * 1.08
    small = cv2.resize(img, (int(w * s / 6) + 2, int(h * s / 6) + 2), interpolation=cv2.INTER_AREA)
    small = cv2.GaussianBlur(small, (0, 0), 7)
    big = cv2.resize(small, (int(w * s), int(h * s)), interpolation=cv2.INTER_CUBIC)
    y0 = (big.shape[0] - H) // 2; x0 = (big.shape[1] - W) // 2
    bg = big[y0:y0 + H, x0:x0 + W].astype(np.float32) * 0.42
    return np.clip(bg, 0, 255).astype(np.uint8)

def shadow_mask(rects):
    m = np.zeros((H // 4, W // 4), np.float32)
    for (x0, y0, x1, y1) in rects:
        cv2.rectangle(m, (int(x0 / 4) + 2, int(y0 / 4) + 4), (int(x1 / 4) + 2, int(y1 / 4) + 4), 1.0, -1)
    m = cv2.GaussianBlur(m, (0, 0), 7)
    return cv2.resize(m, (W, H), interpolation=cv2.INTER_LINEAR)[..., None]

def lerp(a, b, u): return a + (b - a) * u

def ease(u):  # mostly linear, softened ends
    return 0.75 * u + 0.25 * (u * u * (3 - 2 * u))

MOTIONS = ["in", "pan", "out", "panr"]

@functools.lru_cache(maxsize=8)
def prep_card(ci):
    c = CARDS[ci]
    ids = c["ids"]
    motion = "in" if (len(ids) == 1 and ids[0] in HERO) else MOTIONS[ci % 4]
    if len(ids) == 2:                          # diptych: two photos side by side
        parts = []
        boxw, boxh = 900, 990
        for k, n in enumerate(ids):
            img, _ = load_photo(n)
            h, w = img.shape[:2]
            s = min(boxw / w, boxh / h)
            cx = W * (0.74 if k == 0 else 0.26)  # first photo on the right (RTL reading)
            parts.append((img, s, cx))
        bg = blurred_bg(parts[0][0])
        rects = [(cx - img.shape[1] * s / 2, H / 2 - img.shape[0] * s / 2,
                  cx + img.shape[1] * s / 2, H / 2 + img.shape[0] * s / 2) for img, s, cx in parts]
        return dict(kind="dip", parts=parts, bg=bg, shadow=shadow_mask(rects), motion=motion)
    n = ids[0]
    img, faces = load_photo(n)
    h, w = img.shape[:2]
    A = W / H
    ww, wh = (h * A, h) if w / h > A else (w, w / A)
    crop_frac = 1 - ww * wh / (w * h)
    sb = safe_box(img, faces)
    if sb is None:
        cover = crop_frac <= 0.14
        sb = [w / 2 - ww * 0.42, h / 2 - wh * 0.42, w / 2 + ww * 0.42, h / 2 + wh * 0.42] if cover else None
    else:
        cover = crop_frac <= 0.30 and (sb[2] - sb[0]) <= ww * 0.98 and (sb[3] - sb[1]) <= wh * 0.98
    if cover:
        sw, sh = sb[2] - sb[0], sb[3] - sb[1]
        zlim = min(ww / max(sw, 1), wh / max(sh, 1))
        zmax = min(1.16 if n in HERO else 1.11, zlim)
        scx, scy = (sb[0] + sb[2]) / 2, (sb[1] + sb[3]) / 2
        def place(z, cx, cy):
            rw, rh = ww / z, wh / z
            lo_x, hi_x = max(0, sb[2] - rw), min(w - rw, sb[0])
            lo_y, hi_y = max(0, sb[3] - rh), min(h - rh, sb[1])
            x = min(max(cx - rw / 2, lo_x), hi_x) if lo_x <= hi_x else (w - rw) / 2
            y = min(max(cy - rh / 2, lo_y), hi_y) if lo_y <= hi_y else (h - rh) / 2
            x = min(max(x, 0), w - rw); y = min(max(y, 0), h - rh)
            return (x, y, rw, rh)
        if motion in ("pan", "panr") and zmax >= 1.04:
            z = min(zmax, 1.07)
            rw = ww / z
            lo_x, hi_x = max(0, sb[2] - rw), min(w - rw, sb[0])
            travel = min(hi_x - lo_x, w * 0.07)
            if travel < w * 0.025:
                motion = "in"
            else:
                mid = min(max(scx - rw / 2, lo_x + travel / 2), hi_x - travel / 2)
                a = place(z, mid + rw / 2 - travel / 2, scy); b = place(z, mid + rw / 2 + travel / 2, scy)
                r0, r1 = (a, b) if motion == "pan" else (b, a)
        if motion in ("pan", "panr") and zmax < 1.04:
            motion = "in"
        if motion in ("in", "out"):
            zs = max(1.0, min(zmax, 1.13))
            a = place(1.0, scx, scy); b = place(zs, scx, scy * 0.98)
            r0, r1 = (a, b) if motion == "in" else (b, a)
        return dict(kind="cover", img=img, r0=r0, r1=r1)
    # contain on blurred background
    s = min(W * 0.94 / w, H * 0.93 / h)
    bg = blurred_bg(img)
    rect = (W / 2 - w * s / 2, H / 2 - h * s / 2, W / 2 + w * s / 2, H / 2 + h * s / 2)
    if motion in ("pan", "panr"):
        motion = "in" if ci % 2 else "out"
    return dict(kind="contain", img=img, s=s, bg=bg, shadow=shadow_mask([rect]), motion=motion)

def warp_into(dst, img, x0, y0, rw, rh):
    """map source rect (x0,y0,rw,rh) onto full frame"""
    sx, sy = W / rw, H / rh
    M = np.float32([[sx, 0, -x0 * sx], [0, sy, -y0 * sy]])
    flag = cv2.INTER_AREA if sx < 0.6 else cv2.INTER_CUBIC
    if sx < 0.6:
        return cv2.resize(img[int(y0):int(y0 + rh), int(x0):int(x0 + rw)], (W, H), interpolation=cv2.INTER_AREA)
    return cv2.warpAffine(img, M, (W, H), flags=flag, borderMode=cv2.BORDER_REFLECT)

def place_scaled(dst, img, s, cx, cy):
    h, w = img.shape[:2]
    if s < 0.55:  # pre-shrink for quality
        k = s / 0.8
        img = cv2.resize(img, (int(w * k), int(h * k)), interpolation=cv2.INTER_AREA)
        s = s / k; h, w = img.shape[:2]
    M = np.float32([[s, 0, cx - w * s / 2], [0, s, cy - h * s / 2]])
    cv2.warpAffine(img, M, (W, H), dst=dst, flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_TRANSPARENT)

def render_card(ci, t, blur=0.0):
    c = CARDS[ci]; d = prep_card(ci)
    u = ease(np.clip((t - c["vs"]) / max(c["ve"] - c["vs"], 1e-3), 0, 1))
    if d["kind"] == "cover":
        r = [lerp(a, b, u) for a, b in zip(d["r0"], d["r1"])]
        f = warp_into(None, d["img"], *r)
    else:
        zin = d["motion"] == "in"
        z = lerp(1.0, 1.06, u) if zin else lerp(1.06, 1.0, u)
        bz = lerp(1.06, 1.0, u) if zin else lerp(1.0, 1.06, u)
        M = np.float32([[bz, 0, W / 2 * (1 - bz)], [0, bz, H / 2 * (1 - bz)]])
        f = cv2.warpAffine(d["bg"], M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        f = (f.astype(np.float32) * (1 - 0.55 * d["shadow"])).astype(np.uint8)
        if d["kind"] == "contain":
            place_scaled(f, d["img"], d["s"] * z, W / 2, H / 2)
        else:
            for k, (img, s, cx) in enumerate(d["parts"]):
                dx = lerp(-10, 10, u) * (1 if k == 0 else -1)
                place_scaled(f, img, s * z, cx + dx, H / 2)
    f = f.astype(np.float32) * (1 / 255.0)
    if blur > 0.05:
        sm = cv2.resize(f, (W // 2, H // 2), interpolation=cv2.INTER_AREA)
        sm = cv2.GaussianBlur(sm, (0, 0), blur)
        f = cv2.resize(sm, (W, H), interpolation=cv2.INTER_LINEAR)
    return f

# ------------------------------------------------------------------ overlays
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
rr = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2) / math.sqrt(2)
VIGNETTE = (1 - 0.30 * np.clip(rr, 0, 1) ** 2.2)[..., None].astype(np.float32)
GOLD = np.array([0.55, 0.80, 1.0], np.float32)  # BGR warm gold
LEAK = None
def leak_blob():
    global LEAK
    if LEAK is None:
        g = np.exp(-(((xx - W / 2) / 620) ** 2 + ((yy - H / 2) / 520) ** 2))
        LEAK = g.astype(np.float32)
    return LEAK

rng = np.random.default_rng(7)
NP = 46
PART = dict(x=rng.uniform(0, W, NP), y=rng.uniform(0, H, NP), r=rng.uniform(5, 26, NP),
            vy=rng.uniform(-26, -8, NP), vx=rng.uniform(-6, 6, NP), ph=rng.uniform(0, 6.28, NP),
            a=rng.uniform(0.05, 0.16, NP))
SPRITES = {}
def sprite(r):
    r = int(r)
    if r not in SPRITES:
        k = 2 * r * 2 + 1
        y, x = np.mgrid[0:k, 0:k] - k // 2
        d = np.sqrt(x * x + y * y) / r
        s = np.clip(1.15 - d, 0, 1) ** 1.6 * 0.85 + 0.15 * np.exp(-(d ** 2) * 1.5)
        s[d > 2] = 0
        SPRITES[r] = s.astype(np.float32)
    return SPRITES[r]

def particle_level(t):
    if t < 9: return 1.7
    if t > 189: return 1.6
    if 85 < t < 100: return 1.1
    return 0.65

def add_particles(f, t, lvl):
    for i in range(NP):
        x = (PART["x"][i] + PART["vx"][i] * t + 18 * math.sin(t * 0.3 + PART["ph"][i])) % (W + 120) - 60
        y = (PART["y"][i] + PART["vy"][i] * t) % (H + 120) - 60
        tw = 0.65 + 0.35 * math.sin(t * 0.9 + PART["ph"][i] * 3)
        a = PART["a"][i] * lvl * tw
        sp = sprite(PART["r"][i]); k = sp.shape[0]; x0 = int(x) - k // 2; y0 = int(y) - k // 2
        xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + k), min(H, y0 + k)
        if xa >= xb or ya >= yb: continue
        s = sp[ya - y0:yb - y0, xa - x0:xb - x0][..., None] * a * GOLD
        reg = f[ya:yb, xa:xb]
        f[ya:yb, xa:xb] = 1 - (1 - reg) * (1 - s)

def text_layer(lines, bottom_shade=False):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for (txt, font, y, rtl) in lines:
        for im in (img, glow):
            d = ImageDraw.Draw(im)
            kw = dict(direction="rtl") if rtl else {}
            d.text((W / 2, y), txt, font=font, fill=(244, 214, 158, 255), anchor="mm", **kw)
    glow = glow.filter(ImageFilter.GaussianBlur(14))
    g = np.asarray(glow).astype(np.float32) / 255; a = np.asarray(img).astype(np.float32) / 255
    col = a[..., :3][..., ::-1]; al = a[..., 3:4]; gal = g[..., 3:4] * 0.55
    return col, al, gal

def fonts():
    fh = ImageFont.truetype(f"{S}/fonts/frank.woff2", 150); fh.set_variation_by_axes([400])
    fl = ImageFont.truetype(f"{S}/fonts/frank-latin.woff2", 250); fl.set_variation_by_axes([350])
    fe = ImageFont.truetype(f"{S}/fonts/frank.woff2", 92); fe.set_variation_by_axes([400])
    return fh, fl, fe
TITLE = END = None
def layers():
    global TITLE, END
    if TITLE is None:
        fh, fl, fe = fonts()
        TITLE = text_layer([("60", fl, 430, False), ("לאבא", fh, 640, True)])
        END = text_layer([("אוהבים אותך עד אין סוף", fe, 930, True)])
    return TITLE, END

def comp_text(f, layer, alpha):
    col, al, gal = layer
    f[:] = f * (1 - gal * alpha * 0.6)  # soft dark halo under glow for legibility
    f[:] = 1 - (1 - f) * (1 - col * gal * alpha * 0.9)
    f[:] = f * (1 - al * alpha) + col * al * alpha

def smooth(u): u = min(max(u, 0), 1); return u * u * (3 - 2 * u)

BOTTOM = np.clip((yy - H * 0.62) / (H * 0.38), 0, 1)[..., None] ** 1.3

# ------------------------------------------------------------------ frame
def frame(i):
    t = i / FPS
    vis = [k for k, c in enumerate(CARDS) if c["vs"] <= t < c["ve"]]
    f = np.zeros((H, W, 3), np.float32)
    if vis:
        if len(vis) == 1:
            k = vis[0]; c = CARDS[k]
            f = render_card(k, t)
            if k == 0:
                f *= smooth((t - FIRST_IN) / 2.4)
        else:
            a_, b_ = vis[0], vis[-1]; cb = CARDS[b_]
            q = np.clip((t - cb["vs"]) / max(cb["Tin"], 1e-3), 0, 1); s = smooth(q)
            tr = cb["tr_in"]
            if tr == "blur":
                fa = render_card(a_, t, blur=10 * s); fb = render_card(b_, t, blur=10 * (1 - s))
            else:
                fa = render_card(a_, t); fb = render_card(b_, t)
            if a_ == 0:
                fa *= smooth((t - FIRST_IN) / 2.4)
            f = fa * (1 - s) + fb * s
            if tr == "dip":
                f *= 1 - 0.55 * math.sin(math.pi * q)
            if tr == "light":
                L = math.sin(math.pi * q) ** 1.5 * 0.42
                shift = int(lerp(-W * 0.35, W * 0.35, q))
                blob = np.roll(leak_blob(), shift, axis=1)[..., None]
                f = 1 - (1 - f) * (1 - blob * L * GOLD)
    f *= VIGNETTE
    add_particles(f, t, particle_level(t))
    title, end = layers()
    if t < TITLE_END + 0.1:
        a = smooth((t - 0.6) / 1.8) * (1 - smooth((t - (TITLE_END - 1.6)) / 1.6))
        if a > 0:
            comp_text(f, title, a)
    if t >= END_TEXT_IN:
        a = smooth((t - END_TEXT_IN) / 2.2)
        f *= 1 - 0.45 * BOTTOM * a
        comp_text(f, end, a)
    if t >= FADE_OUT[0]:
        f *= 1 - smooth((t - FADE_OUT[0]) / (FADE_OUT[1] - FADE_OUT[0]))
    return (np.clip(f, 0, 1) * 255 + 0.5).astype(np.uint8)

def frame_bytes(i):
    return frame(i).tobytes()

if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "plan":
        used = [n for c in CARDS for n in c["ids"]]
        print("cards", len(CARDS), "photos", len(used), "unique", len(set(used)))
        missing = sorted(set(range(1, 119)) - set(used)); print("not used:", missing)
        for c in CARDS:
            print(f'{c["start"]:7.2f}-{c["end"]:7.2f} ({c["end"]-c["start"]:4.2f}s) {c["ids"]} {c["tr_in"]} T={c["Tin"]:.2f}')
    elif mode == "stills":
        for t in map(float, sys.argv[2].split(",")):
            cv2.imwrite(f"{S}/stills/t{t:07.2f}.jpg", frame(int(t * FPS)), [cv2.IMWRITE_JPEG_QUALITY, 88])
    elif mode == "video":
        out = sys.argv[2]; a0 = int(sys.argv[3]) if len(sys.argv) > 3 else 0
        a1 = int(sys.argv[4]) if len(sys.argv) > 4 else NFRAMES
        from multiprocessing import Pool
        cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}",
               "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "16",
               "-pix_fmt", "yuv420p", "-profile:v", "high", "-level", "4.2", "-x264-params", "keyint=60",
               out]
        p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        with Pool(4) as pool:
            for k, b in enumerate(pool.imap(frame_bytes, range(a0, a1), chunksize=6)):
                p.stdin.write(b)
                if k % 300 == 0: print("frame", a0 + k, flush=True)
        p.stdin.close(); p.wait()
