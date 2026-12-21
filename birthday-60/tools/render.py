#!/usr/bin/env python3
"""Cinematic 60th-birthday photo clip renderer (beat-synced Ken Burns)."""
import json, sys, math, subprocess, os, functools
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter

S = os.environ.get("S", "/tmp/claude-0/s/836581576181/scratchpad")
W, H, FPS = 1920, 1080, 30
AUDIO = f"{S}/song.mp3"
SONG_DUR = 202.59
OFF = 200.6                 # the song plays twice: second play starts here (after the first one's music ends)
AUDIO_DUR = OFF + SONG_DUR
NFRAMES = int(round(AUDIO_DUR * FPS))
P = json.load(open(f"{S}/prep.json"))
BEATS = np.load(f"{S}/beats.npy")
BEATS = np.concatenate([BEATS[BEATS < OFF - 0.2], BEATS + OFF])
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
       cards=[77,(83,86),98,["B",70,121],72,(65,85),79,["B",84,93],["B",73,122],120,(117,119),82,75]),
  dict(t0=170.0, t1=190.3, T=0.75, tr=["dissolve","light","dissolve"],
       cards=[76,69,91,89,97,(88,96),71,68,(80,81),92,78,74]),
  dict(t0=190.3, t1=AUDIO_DUR, T=1.8, tr=["light"], cards=[99]),
]
SECTION_ENTRY = ["light","light","light","dip","dissolve","light","blur","light","light"]
HERO = {115,53,3,8,13,14,21,32,87,54,27,24,77,70,72,79,91,74,78,92,99}
TITLE_END = 6.8      # title visible ~0.6 .. 6.8
FIRST_IN = 10.0       # opening zoom lands on the first photo
END_TEXT_IN = OFF + 192.2
FADE_OUT = (OFF + 199.3, OFF + 201.9)
LAST_IN = OFF + 190.3       # last photo (with the closing words)
CYCLE = ["turbo", "dissolve", "train", "spiral", "light", "train", "blur", "turbo", "spiral", "dissolve", "trainr", "light"]
TDUR = dict(turbo=0.7, train=0.8, trainr=0.8, spiral=1.0, dissolve=0.9, light=1.0, blur=0.9, dip=1.0)

def build_timeline():
    """every photo on its own card (~3.3-3.5 s), near-identical pairs melt inside one card"""
    items = []
    for si, sec in enumerate(SECTIONS):
        for c in sec["cards"]:
            if isinstance(c, list): items.append((c[1:], True))
            elif isinstance(c, tuple): items += [([n], False) for n in c]
            else: items.append(([c], False))
    first, mid, last = items[0], items[1:-1], items[-1]
    t0 = snap(13.2); t1 = LAST_IN
    w = [1.45 if bu else 1.0 for _, bu in mid]
    tot = sum(w); acc = 0; bounds = [t0]
    for k in range(len(mid) - 1):
        acc += w[k]
        b = snap(t0 + (t1 - t0) * acc / tot)
        if b < bounds[-1] + 2.6: b = float(PULSES[PULSES >= bounds[-1] + 2.6][0])
        bounds.append(b)
    bounds.append(t1)
    cards = [dict(ids=first[0], burst=False, start=0.0, end=t0, tr_in="light", sec=0)]
    for k, (ids, bu) in enumerate(mid):
        cards.append(dict(ids=ids, burst=bu, start=bounds[k], end=bounds[k + 1], tr_in=CYCLE[k % len(CYCLE)], sec=1))
    cards.append(dict(ids=last[0], burst=False, start=t1, end=AUDIO_DUR, tr_in="light", sec=2))
    cards[-1]["Tin"] = 1.8
    for i, c in enumerate(cards):
        if i == 0: c["Tin"] = 0; continue
        T = c.get("Tin", TDUR[c["tr_in"]])
        c["Tin"] = min(T, 0.45 * min(c["end"] - c["start"], cards[i - 1]["end"] - cards[i - 1]["start"]))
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
    if len(ids) == 2 and not c.get("burst"):   # diptych: two photos side by side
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
    c = CARDS[ci]
    if c.get("burst"):   # two near-identical shots: one card that melts from the first into the second
        q = smooth((t - (c["vs"] + 0.42 * (c["ve"] - c["vs"]))) / 1.0)
        fa = render_one(ci, t, blur, None) if q < 1 else 0
        fb = render_one(ci, t, blur, c["ids"][1]) if q > 0 else 0
        return fa * (1 - q) + fb * q
    return render_one(ci, t, blur, None)

def render_one(ci, t, blur, alt):
    c = CARDS[ci]; d = prep_card(ci)
    if alt is not None:
        d = dict(d, img=load_photo(alt)[0])
        if "bg" in d: d["bg"] = d["bg"]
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
    if t < 9: return 1.2
    if t > OFF + 189: return 1.6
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
    fh = ImageFont.truetype(f"{S}/fonts/frank.woff2", 200); fh.set_variation_by_axes([560])
    fl = ImageFont.truetype(f"{S}/fonts/frank-latin.woff2", 380); fl.set_variation_by_axes([420])
    fe = ImageFont.truetype(f"{S}/fonts/frank.woff2", 92); fe.set_variation_by_axes([400])
    return fh, fl, fe
TITLE = END = None
def layers():
    global TITLE, END
    if TITLE is None:
        fh, fl, fe = fonts()
        TITLE = text_layer([("60", fl, 410, False), ("לאבא", fh, 700, True)])
        END = text_layer([("אוהבים אותך עד אין סוף", fe, 930, True)])
    return TITLE, END

def comp_text(f, layer, alpha):
    col, al, gal = layer
    f[:] = f * (1 - gal * alpha * 0.6)  # soft dark halo under glow for legibility
    f[:] = 1 - (1 - f) * (1 - col * gal * alpha * 0.9)
    f[:] = f * (1 - al * alpha) + col * al * alpha

def smooth(u): u = min(max(u, 0), 1); return u * u * (3 - 2 * u)

BOTTOM = np.clip((yy - H * 0.62) / (H * 0.38), 0, 1)[..., None] ** 1.3


# ---------------------------------------------------------------- lyrics (synced to vocals)
LYRICS = [
 (8.40,13.70,"חיים ארוכים, חיים של שלום"),(13.75,18.60,"חיים של טובה, חיים של ברכה"),
 (18.62,21.15,"חיים של פרנסה, ח־יים"),(21.20,26.80,"חיים של חילוץ עצמות"),
 (27.70,32.15,"חיים ארוכים, חיים של שלום"),(32.20,36.85,"חיים של טובה, חיים של ברכה"),
 (36.90,39.70,"חיים של פרנסה, ח־יים"),(39.75,44.60,"חיים של חילוץ עצמות"),
 (47.10,50.50,"אבינו היקר"),(50.60,53.90,"יקר לנו מכל אוצר"),(53.95,58.20,"רגע מיוחד ומרגש"),
 (58.25,62.90,"לחגוג איתך 60 שנה"),(62.95,67.45,"תמיד עם חיוך ושמחה"),(67.50,71.70,"דאגה לכל המשפחה"),
 (71.75,76.20,"שלא ייחסר לנו דבר"),(76.25,85.00,"אין כמוך אבא בכל העולם"),
 (90.90,95.10,"חיים ארוכים, חיים של שלום"),(95.15,100.20,"חיים של טובה, חיים של ברכה"),
 (100.25,103.00,"חיים של פרנסה, ח־יים"),(103.05,107.50,"חיים של חילוץ עצמות"),
 (109.50,113.50,"אבינו היקר"),(113.55,116.70,"יקר לנו מכל אוצר"),(116.75,121.20,"רגע מיוחד ומרגש"),
 (121.25,126.80,"לחגוג איתך 60 שנה"),(126.85,131.40,"מחזק מעודד ותומך"),(131.45,134.80,"בכל צעד איתנו נלך"),
 (134.85,139.40,"זכות עצומה להיות ילדך"),(139.45,142.40,"שתרווה רק נחת"),(142.45,146.00,"מכולנו האוהבים"),
 (146.05,151.00,"הילדים והנכדים"),
 (167.70,171.80,"סבא שלנו"),(171.85,175.40,"מאחלים לך נחת המון"),(175.45,177.70,"בריאות ושמחה"),
 (177.75,179.20,"חיבוק של אהבה"),(179.25,189.00,"שכל משאלותיך יתקיימו לטובה"),
]
LYR_Y = 958
LYR_SIZE = 104

def _norm(w):
    import re
    return re.sub(r"[^\u05d0-\u05ea0-9]", "", w)

def word_times():
    """per-line word start times: written words aligned to Hebrew ASR word timestamps"""
    from difflib import SequenceMatcher
    asr = [(w["w"].strip(), w["s"]) for s in json.load(open(f"{S}/asr_turbo.json")) for w in s["words"]]
    out = []
    for a0, a1, txt in LYRICS:
        ws = [w for w in txt.replace(",", "").split()]
        cand = [(w, s) for w, s in asr if a0 - 0.3 <= s < a1 - 0.15]
        n, m = len(ws), len(cand)
        sim = [[SequenceMatcher(None, _norm(ws[i]), _norm(cand[j][0])).ratio() for j in range(m)] for i in range(n)]
        D = [[0.0] * (m + 1) for _ in range(n + 1)]
        for i in range(n - 1, -1, -1):
            for j in range(m - 1, -1, -1):
                best = max(D[i + 1][j], D[i][j + 1])
                if sim[i][j] >= 0.34: best = max(best, sim[i][j] + D[i + 1][j + 1])
                D[i][j] = best
        tm = [None] * n; i = j = 0
        while i < n and j < m:
            if sim[i][j] >= 0.34 and abs(D[i][j] - (sim[i][j] + D[i + 1][j + 1])) < 1e-9:
                tm[i] = max(cand[j][1], a0 - 0.1); i += 1; j += 1
            elif D[i][j] == D[i + 1][j]: i += 1
            else: j += 1
        # fill unmatched words by interpolation
        known = [(-1, a0)] + [(k, t) for k, t in enumerate(tm) if t is not None] + [(n, a1 - 0.45)]
        for (k0, t0), (k1, t1) in zip(known, known[1:]):
            for k in range(k0 + 1, k1):
                tm[k] = t0 + (t1 - t0) * (k - k0) / (k1 - k0) if k0 >= 0 else t0 + (t1 - t0) * (k - k0 - 1) / (k1 - k0)
        for k in range(1, n):
            tm[k] = max(tm[k], tm[k - 1] + 0.14)
        for (ws_, j), v in WORD_FIX.items():
            if ws_ == round(a0, 2): tm[j] = v
        out.append((ws, tm))
    return out

# manual corrections where the recogniser merged/misheard words (line start, word index) -> time
WORD_FIX = {(131.45, 0): 131.62, (131.45, 1): 132.10, (139.45, 0): 139.58, (177.75, 0): 177.82,
            (177.75, 1): 178.15, (177.75, 2): 178.50, (179.25, 1): 180.66, (21.20, 0): 21.30}

WORDS = word_times()
LYRICS = LYRICS + [(a0 + OFF, a1 + OFF, x) for a0, a1, x in LYRICS]
WORDS = WORDS + [(ws, [x + OFF for x in tm]) for ws, tm in WORDS]

def word_img(txt, size, fill, stroke):
    digit = txt.isdigit()
    f = ImageFont.truetype(f"{S}/fonts/{'frank-latin' if digit else 'frank'}.woff2", size)
    f.set_variation_by_axes([720])
    kw = {} if digit else dict(direction="rtl")
    bb = f.getbbox(txt, stroke_width=stroke, **kw); pad = 26
    wdt, hgt = bb[2] - bb[0] + 2 * pad, int(size * 1.7) + 2 * pad
    im = Image.new("RGBA", (wdt, hgt), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((pad - bb[0], pad + int(size * 0.32)), txt, font=f, fill=fill,
                            stroke_width=stroke, stroke_fill=(40, 22, 8, 200), **kw)
    return im, bb[2] - bb[0]

LINE_CACHE = {}
def line_words(k):
    """list of word sprites for line k: (cream BGR, gold BGR, alpha, shadow, glow, cx, cy)"""
    if k not in LINE_CACHE:
        ws, _ = WORDS[k]
        items = []
        for w in ws:
            imc, wid = word_img(w, LYR_SIZE, (252, 243, 226, 255), 3)
            img, _ = word_img(w, LYR_SIZE, (255, 212, 128, 255), 3)
            a = np.asarray(imc).astype(np.float32) / 255; g = np.asarray(img).astype(np.float32) / 255
            al = a[..., 3]
            sh = cv2.GaussianBlur(al, (0, 0), 7)
            gl = cv2.GaussianBlur(al, (0, 0), 14)
            items.append(dict(c=a[..., :3][..., ::-1].copy(), g=g[..., :3][..., ::-1].copy(), a=al, sh=sh, gl=gl, wid=wid))
        space = LYR_SIZE * 0.34
        tot = sum(it["wid"] for it in items) + space * (len(items) - 1)
        x = W / 2 + tot / 2                      # right edge; RTL: first word rightmost
        for it in items:
            it["cx"] = x - it["wid"] / 2; x -= it["wid"] + space
        LINE_CACHE[k] = items
    return LINE_CACHE[k]

def blit_word(f, it, al, hl, scale, dy):
    c = it["c"] * (1 - hl) + it["g"] * hl if hl > 0.01 else it["c"]
    planes = [c, it["a"][..., None], it["sh"][..., None], it["gl"][..., None]]
    if abs(scale - 1) > 0.004:
        planes = [cv2.resize(p, None, fx=scale, fy=scale, interpolation=cv2.INTER_LINEAR) for p in planes]
        planes = [p if p.ndim == 3 else p[..., None] for p in planes]
    c, a, sh, gl = planes
    h, w = a.shape[:2]
    x0 = int(round(it["cx"] - w / 2)); y0 = int(round(LYR_Y + dy - h / 2))
    xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + w), min(H, y0 + h)
    if xa >= xb or ya >= yb: return
    sl = (slice(ya - y0, yb - y0), slice(xa - x0, xb - x0))
    reg = f[ya:yb, xa:xb]
    reg *= 1 - np.minimum(sh[sl] * 1.25, 1) * 0.78 * al                   # soft dark shadow
    if hl > 0.01:
        reg[:] = 1 - (1 - reg) * (1 - gl[sl] * GOLD * 0.55 * hl * al)     # golden glow on the sung word
    reg[:] = reg * (1 - a[sl] * al) + c[sl] * a[sl] * al

def comp_lyrics(f, t):
    for k, (a0, a1, _) in enumerate(LYRICS):
        if not (a0 - 0.4 <= t <= a1 + 0.05): continue
        out = 1 - smooth((t - (a1 - 0.3)) / 0.3)
        if out <= 0: continue
        ws, tm = WORDS[k]
        items = line_words(k)
        for j, it in enumerate(items):
            ts = tm[j] - 0.07
            if t < ts: break
            p = smooth((t - ts) / 0.30)
            nxt = tm[j + 1] if j + 1 < len(tm) else a1 - 0.3
            hl = smooth((t - ts) / 0.15) * (1 - smooth((t - max(nxt, ts + 0.35)) / 0.45))
            scale = 1 + 0.32 * (1 - p) ** 2
            blit_word(f, it, p * out, hl, scale, 16 * (1 - p))

LYR_BAND = (np.clip((yy - H * 0.76) / (H * 0.24), 0, 1) ** 1.2)[..., None]
def lyric_band_alpha(t):
    best = 0.0
    for a0, a1, _ in LYRICS:
        best = max(best, smooth((t - (a0 - 0.8)) / 0.8) * (1 - smooth((t - (a1 + 0.1)) / 0.8)))
    return best

# ------------------------------------------------------------------ opening: photo wall + zoom into the first photo
OPEN_LAND = 10.0                        # zoom lands exactly on the first card
WALL_IN = 6.2                          # photo wall starts (under the logo zoom)
TW, TH, GAP, COLS, ROWS = 480, 270, 14, 12, 10
FOCUS = 115
def wall_order():
    ids = []
    for c in CARDS:
        for n in c["ids"]:
            if n not in ids: ids.append(n)
    ids.remove(FOCUS)
    slot = 4 * COLS + 6
    return ids[:slot] + [FOCUS] + ids[slot:]

def tile_rect(idx):
    r, c = divmod(idx, COLS)
    return c * (TW + GAP), r * (TH + GAP)
WALL_W, WALL_H = COLS * (TW + GAP) - GAP, ROWS * (TH + GAP) - GAP

def tile_crop(n, tw, th):
    img, faces = load_photo(n)
    h, w = img.shape[:2]; A = tw / th
    ww, wh = (h * A, h) if w / h > A else (w, w / A)
    sb = safe_box(img, faces)
    if sb is None or ((sb[2] - sb[0]) <= ww * 1.02 and (sb[3] - sb[1]) <= wh * 1.02):
        cx, cy = ((sb[0] + sb[2]) / 2, (sb[1] + sb[3]) / 2) if sb else (w / 2, h / 2)
        x = min(max(cx - ww / 2, 0), w - ww); y = min(max(cy - wh / 2, 0), h - wh)
        return cv2.resize(img[int(y):int(y + wh), int(x):int(x + ww)], (tw, th), interpolation=cv2.INTER_AREA)
    # whole photo on a blurred copy of itself (no faces cut)
    bgk = cv2.resize(img[int((h - wh) / 2):int((h + wh) / 2), int((w - ww) / 2):int((w + ww) / 2)], (tw // 8, th // 8), interpolation=cv2.INTER_AREA)
    bg = (cv2.resize(cv2.GaussianBlur(bgk, (0, 0), 2), (tw, th)).astype(np.float32) * 0.45).astype(np.uint8)
    s = min(tw / w, th / h); nw, nh = int(w * s), int(h * s)
    bg[(th - nh) // 2:(th - nh) // 2 + nh, (tw - nw) // 2:(tw - nw) // 2 + nw] = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_AREA)
    return bg

def build_wall():
    """precompute the photo wall at 2x tile resolution + mip levels (mode 'wall')"""
    sc = 2
    big = np.empty((WALL_H * sc, WALL_W * sc, 3), np.uint8); big[:] = (14, 20, 26)
    for idx, n in enumerate(wall_order()):
        x, y = tile_rect(idx)
        if n == FOCUS: continue
        big[y * sc:(y + TH) * sc, x * sc:(x + TW) * sc] = tile_crop(n, TW * sc, TH * sc)
        load_photo.cache_clear()
    np.save(f"{S}/wall0.npy", big)
    np.save(f"{S}/wall1.npy", cv2.resize(big, (WALL_W, WALL_H), interpolation=cv2.INTER_AREA))
    np.save(f"{S}/wall2.npy", cv2.resize(big, (WALL_W // 2, WALL_H // 2), interpolation=cv2.INTER_AREA))
    np.save(f"{S}/wall3.npy", cv2.resize(big, (WALL_W // 4, WALL_H // 4), interpolation=cv2.INTER_AREA))

WALL = {}
FOCUS_IMG = None
def wall_view(t):
    global FOCUS_IMG
    if not WALL:
        for k, sc in ((0, 2), (1, 1), (2, 0.5), (3, 0.25)):
            WALL[sc] = np.load(f"{S}/wall{k}.npy", mmap_mode="r")
    if FOCUS_IMG is None:
        FOCUS_IMG = (np.clip(render_card(0, OPEN_LAND), 0, 1) * 255 + 0.5).astype(np.uint8)
    fx, fy = tile_rect(wall_order().index(FOCUS))
    p = np.array([fx + TW / 2, fy + TH / 2]); c0 = np.array([WALL_W / 2, WALL_H / 2])
    w0, we = 4300.0, float(TW)
    # slow drift-in under the title, then an accelerating glide into the first photo
    s = min(max((t - WALL_IN) / (OPEN_LAND - WALL_IN), 0), 1); m0 = 0.25
    u = (s * s * (3 - 2 * s)) ** 1.8
    vw = w0 * (we / w0) ** u
    cen = p + (c0 - p) * (vw - we) / (w0 - we)
    vh = vw * H / W
    vx, vy = cen[0] - vw / 2, cen[1] - vh / 2
    k = W / vw                                   # screen px per wall unit
    sc = 2 if k > 1.2 else 1 if k > 0.6 else 0.5 if k > 0.3 else 0.25
    src = WALL[sc]
    # crop the needed region then warp (keeps memory traffic small)
    x0 = max(int(vx * sc) - 2, 0); y0 = max(int(vy * sc) - 2, 0)
    x1 = min(int((vx + vw) * sc) + 3, src.shape[1]); y1 = min(int((vy + vh) * sc) + 3, src.shape[0])
    reg = np.ascontiguousarray(src[y0:y1, x0:x1])
    kk = k / sc
    M = np.float32([[kk, 0, -(vx * sc - x0) * kk], [0, kk, -(vy * sc - y0) * kk]])
    f = cv2.warpAffine(reg, M, (W, H), flags=cv2.INTER_LINEAR if kk > 0.7 else cv2.INTER_AREA,
                       borderMode=cv2.BORDER_CONSTANT, borderValue=(14, 20, 26))
    # the first photo is drawn at full resolution so the landing is crisp and seamless
    fs = TW * k / W
    M2 = np.float32([[fs, 0, (fx - vx) * k], [0, fs, (fy - vy) * k]])
    src2 = FOCUS_IMG
    if fs < 0.5:
        r = max(fs / 0.7, 0.1); src2 = cv2.resize(FOCUS_IMG, None, fx=r, fy=r, interpolation=cv2.INTER_AREA)
        M2[0, 0] = M2[1, 1] = fs / r
    cv2.warpAffine(src2, M2, (W, H), dst=f, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_TRANSPARENT)
    return f.astype(np.float32) * (1 / 255.0)

LOGO = None
def logo_view(t):
    """the family logo, shown whole and unchanged, then a glide into the photo-filled '60'"""
    global LOGO
    if LOGO is None:
        LOGO = cv2.imread(f"{S}/logo/logo.jpg").astype(np.float32) / 255
    lh, lw = LOGO.shape[:2]
    base = 960 / lh                         # whole logo, with a margin all round, never cropped
    z = base * (0.97 + 0.03 * smooth(t / 6.5))
    fx, fy = lw * 0.5, lh * 0.475           # centre of the "60"
    M = np.float32([[z, 0, W / 2 - fx * z], [0, z, H / 2 - fy * z]])
    return cv2.warpAffine(LOGO, M, (W, H), flags=cv2.INTER_CUBIC if z > 1 else cv2.INTER_AREA,
                          borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0))

def title_scale(t):
    return 1.0 + 0.06 * smooth(t / 5.0) + 0.55 * smooth((t - 4.4) / 2.2) ** 2

def comp_title(f, t, a):
    col, al, gal = layers()[0]
    s = title_scale(t)
    if abs(s - 1) > 0.003:
        M = np.float32([[s, 0, W / 2 * (1 - s)], [0, s, H * 0.5 * (1 - s)]])
        wp = lambda x: cv2.warpAffine(x, M, (W, H), flags=cv2.INTER_LINEAR)
        col = wp(col); al = wp(al)[..., None]; gal = wp(gal)[..., None]
    comp_text(f, (col, al, gal), a)

# ------------------------------------------------------------------ dynamic transitions
BG_DARK = np.array([0.05, 0.065, 0.08], np.float32)
def affine(img, s, ang, cx, cy):
    M = cv2.getRotationMatrix2D((W / 2, H / 2), ang, s)
    M[0, 2] += cx - W / 2; M[1, 2] += cy - H / 2
    out = cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0))
    m = cv2.warpAffine(np.ones((H // 4, W // 4), np.float32), np.float32([[M[0, 0], M[0, 1], M[0, 2] / 4], [M[1, 0], M[1, 1], M[1, 2] / 4]]),
                       (W // 4, H // 4), flags=cv2.INTER_LINEAR)
    return out, cv2.resize(m, (W, H), interpolation=cv2.INTER_LINEAR)[..., None]

def zoom_blur(img, s, spread, n=6):
    acc = np.zeros_like(img)
    sm = cv2.resize(img, (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    for k in range(n):
        z = s * (1 + spread * k / (n - 1))
        M = np.float32([[z, 0, W / 4 * (1 - z)], [0, z, H / 4 * (1 - z)]])
        acc_k = cv2.warpAffine(sm, M, (W // 2, H // 2), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        acc[:H // 2, :W // 2] += acc_k
    out = cv2.resize(acc[:H // 2, :W // 2] / n, (W, H), interpolation=cv2.INTER_LINEAR)
    sharp_w = max(0.0, 1 - spread * 6)
    if sharp_w > 0:
        M = np.float32([[s, 0, W / 2 * (1 - s)], [0, s, H / 2 * (1 - s)]])
        out = out * (1 - sharp_w) + cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT) * sharp_w
    return out

def tr_turbo(fa, fb, q):
    """turbo: rush forward through the photo with a radial zoom blur and a golden flash"""
    e = q * q * (3 - 2 * q); sp = math.sin(math.pi * q)
    if q < 0.5:
        f = zoom_blur(fa, 1 + 1.4 * (q / 0.5) ** 2, 0.35 * sp)
    else:
        f = zoom_blur(fb, 1 + 0.8 * ((1 - q) / 0.5) ** 2, 0.35 * sp)
    fl = smooth(1 - abs(q - 0.5) / 0.18) * 0.55
    return 1 - (1 - f) * (1 - fl * GOLD)

def tr_train(fa, fb, q, sign=1):
    """train: the photos ride past like carriages, with a gap and a speed blur"""
    e = q * q * (3 - 2 * q)
    gap = 90
    sc = 1 - 0.14 * math.sin(math.pi * q)
    speed = 6 * q * (1 - q)                   # derivative of smoothstep
    off = sign * e * (W * sc + gap)
    f = np.empty_like(fa); f[:] = BG_DARK
    for img, x in ((fa, off), (fb, off - sign * (W * sc + gap))):
        k = int(speed * 34) * 2 + 1
        src = cv2.blur(img, (k, 1)) if k > 2 else img
        M = np.float32([[sc, 0, W / 2 * (1 - sc) + x], [0, sc, H / 2 * (1 - sc)]])
        cv2.warpAffine(src, M, (W, H), dst=f, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_TRANSPARENT)
    return f

def tr_spiral(fa, fb, q):
    """spiral: the old photo whirls away, the new one turns in"""
    e = q * q * (3 - 2 * q)
    back, _ = affine(fb, 1.38 - 0.38 * e, -12 * (1 - e), W / 2, H / 2)
    th = 2.4 * e
    a, m = affine(fa, max(1 - 0.92 * e ** 1.2, 0.02), 220 * e ** 1.3, W / 2 + 260 * e * math.cos(th), H / 2 - 180 * e * math.sin(th))
    al = m * (1 - smooth((q - 0.7) / 0.3))
    back = back * (1 - 0.35 * math.sin(math.pi * q) * al.mean())
    return back * (1 - al) + a * al

FANCY = dict(turbo=tr_turbo, train=tr_train, trainr=lambda a, b, q: tr_train(a, b, q, -1), spiral=tr_spiral)

# ------------------------------------------------------------------ frame
def frame(i):
    t = i / FPS
    vis = [k for k, c in enumerate(CARDS) if c["vs"] <= t < c["ve"]]
    f = np.zeros((H, W, 3), np.float32)
    if t < OPEN_LAND:
        la = 1 - smooth((t - 6.2) / 1.3)
        if la > 0:
            f = logo_view(t) * smooth(t / 1.2)
        if la < 1:
            f = f * la + wall_view(t) * (1 - la)
    elif vis:
        if len(vis) == 1:
            k = vis[0]; c = CARDS[k]
            f = render_card(k, t)
        else:
            a_, b_ = vis[0], vis[-1]; cb = CARDS[b_]
            q = np.clip((t - cb["vs"]) / max(cb["Tin"], 1e-3), 0, 1); s = smooth(q)
            tr = cb["tr_in"]
            if tr == "blur":
                fa = render_card(a_, t, blur=10 * s); fb = render_card(b_, t, blur=10 * (1 - s))
            else:
                fa = render_card(a_, t); fb = render_card(b_, t)
            if tr in FANCY:
                f = FANCY[tr](fa, fb, q)
            else:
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
    lb = lyric_band_alpha(t)
    if lb > 0:
        f *= 1 - 0.5 * LYR_BAND * lb
        comp_lyrics(f, t)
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
    elif mode == "wall":
        build_wall()
    elif mode == "words":
        for (a0, a1, txt), (ws, tm) in zip(LYRICS, WORDS):
            print(f"{a0:6.2f}-{a1:6.2f}", "  ".join(f"{w}@{x:.2f}" for w, x in zip(ws, tm)))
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
        with Pool(4, maxtasksperchild=400) as pool:      # bounded backlog: render in batches
            B = 96
            for s0 in range(a0, a1, B):
                for b in pool.map(frame_bytes, range(s0, min(s0 + B, a1)), chunksize=4):
                    p.stdin.write(b)
                if (s0 - a0) % 960 == 0: print("frame", s0, flush=True)
        p.stdin.close(); p.wait()
