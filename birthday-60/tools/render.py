#!/usr/bin/env python3
"""Cinematic 60th-birthday photo clip renderer (beat-synced Ken Burns)."""
import json, sys, math, subprocess, os, functools
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont, ImageFilter

S = os.environ.get("S", "/tmp/claude-0/s/836581576181/scratchpad")
W, H, FPS = 1920, 1080, 30
AUDIO = f"{S}/song3/final.wav"
SONG_DUR = 201.334
OFF = 199.8                 # the song plays twice: second play starts here (after the first one's music ends)
AUDIO_DUR = OFF + SONG_DUR
NFRAMES = int(round(AUDIO_DUR * FPS))
P = json.load(open(f"{S}/prep.json"))
BEATS = np.load(f"{S}/song3/beats.npy")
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
FADE_OUT = (OFF + 198.2, OFF + 200.9)
LAST_IN = OFF + 190.3       # last photo (with the closing words)
CYCLE = ["page", "turbo", "dissolve", "train", "light", "spiral", "page", "blur", "trainr", "dissolve", "turbo", "light", "page", "spiral", "train", "dissolve"]
TDUR = dict(page=1.15, turbo=0.7, train=0.8, trainr=0.8, spiral=1.0, dissolve=0.9, light=1.0, blur=0.9, dip=1.0)

# ---- presentation order (= chronological), all photos; extra uploads placed beside their twins
def presentation_order():
    seq = []
    for n in range(1, 119):
        if n in (35, 67): continue          # 35 is shown at 19's place (same photo), 67 == 50
        if n == 19: seq.append(35); continue
        if n == 70: seq.append(["B", 70, 121]); continue
        if n == 73: seq.append(["B", 73, 122]); seq.append(120); continue
        if n == 84: seq.append(["B", 84, 93]); continue
        if n == 93: continue
        seq.append(n)
        if n == 117: seq.append(119)
    return seq
SECTIONS = [dict(cards=presentation_order())]
BOOK_BEFORE = {17, 34, 51, 68, 86, 103}      # chapter breaks: back into the album, turn a page
def build_timeline():
    flat = []
    for sec in SECTIONS:
        for c in sec["cards"]:
            if isinstance(c, list): flat.append((c[1:], True))
            elif isinstance(c, tuple): flat += [([n], False) for n in c]
            else: flat.append(([c], False))
    seq = []
    for ids, bu in flat:
        if ids[0] in BOOK_BEFORE: seq.append(dict(kind="book", ids=[], burst=False))
        seq.append(dict(ids=ids, burst=bu))
    for k, c in enumerate(seq):
        if c.get("kind") == "book":
            c.update(A=seq[k - 1]["ids"][0], P=seq[k - 2]["ids"][0], B=seq[k + 1]["ids"][0], C=seq[k + 2]["ids"][0])
    t0, t1 = snap(11.6), snap(OFF + 186.4)
    fixed = {"book": 5.0}
    def base(c): return fixed["book"] if c.get("kind") else (4.4 if c["burst"] else None)
    nb = sum(base(c) or 0 for c in seq); nc = sum(1 for c in seq if base(c) is None)
    x = (t1 - t0 - nb) / nc
    bounds = [t0]; ideal = t0
    for k, c in enumerate(seq[:-1]):
        ideal += base(c) or x
        mn = 4.4 if c.get("kind") else 2.2
        b = snap(ideal)
        if b < bounds[-1] + mn: b = float(PULSES[PULSES >= bounds[-1] + mn][0])
        bounds.append(b)
    bounds.append(t1)
    cards = [dict(kind="open", ids=[], burst=False, start=0.0, end=t0)]
    ci = 0
    for k, c in enumerate(seq):
        c = dict(c, start=bounds[k], end=bounds[k + 1], sec=1)
        if not c.get("kind"):
            prev = cards[-1]
            if prev.get("kind"): c["tr_in"] = None
            else: c["tr_in"] = CYCLE[ci % len(CYCLE)]; ci += 1
        cards.append(c)
    cards.append(dict(kind="end", ids=[], burst=False, start=t1, end=AUDIO_DUR))
    for i, c in enumerate(cards):
        if i == 0 or c.get("kind") or c.get("tr_in") is None: c["Tin"] = 0; c.setdefault("tr_in", None); continue
        c["Tin"] = min(TDUR[c["tr_in"]], 0.45 * min(c["end"] - c["start"], cards[i - 1]["end"] - cards[i - 1]["start"]))
    for i, c in enumerate(cards):
        c["vs"] = c["start"] - c["Tin"] / 2
        c["ve"] = c["end"] + (cards[i + 1]["Tin"] / 2 if i + 1 < len(cards) else 0)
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
    """global alignment of every written lyric word (in sung order) to the Hebrew ASR words of the final song"""
    from difflib import SequenceMatcher
    asr = [(w["w"].strip(), w["s"], w["e"]) for s in json.load(open(f"{S}/song3/asr.json")) for w in s["words"] if w["s"] > 6.0]
    lines = [txt.replace(",", "").split() for _, _, txt in LYRICS]
    flat = [(li, wi, w) for li, ws in enumerate(lines) for wi, w in enumerate(ws)]
    n, m = len(flat), len(asr)
    sim = np.array([[SequenceMatcher(None, _norm(fw[2]), _norm(aw[0])).ratio() for aw in asr] for fw in flat])
    D = np.zeros((n + 1, m + 1))
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            best = max(D[i + 1][j], D[i][j + 1])
            if sim[i, j] >= 0.34: best = max(best, sim[i, j] + D[i + 1][j + 1])
            D[i][j] = best
    tm = [None] * n; te = [None] * n; i = j = 0
    while i < n and j < m:
        if sim[i, j] >= 0.34 and abs(D[i][j] - (sim[i, j] + D[i + 1][j + 1])) < 1e-9:
            tm[i], te[i] = asr[j][1], asr[j][2]; i += 1; j += 1
        elif D[i][j] == D[i + 1][j]: i += 1
        else: j += 1
    known = [k for k in range(n) if tm[k] is not None]
    for k in range(n):
        if tm[k] is None:
            p = max([q for q in known if q < k], default=None); nx = min([q for q in known if q > k], default=None)
            if p is None: tm[k] = tm[nx] - 0.4 * (nx - k)
            elif nx is None: tm[k] = tm[p] + 0.5 * (k - p)
            else: tm[k] = tm[p] + (tm[nx] - tm[p]) * (k - p) / (nx - p)
            te[k] = tm[k] + 0.4
    for k in range(1, n):
        tm[k] = max(tm[k], tm[k - 1] + 0.14)
    out, new = [], []
    for li, ws in enumerate(lines):
        ks = [k for k in range(n) if flat[k][0] == li]
        out.append((ws, [tm[k] for k in ks]))
    for li in range(len(lines)):
        a0 = out[li][1][0] - 0.3
        last_end = max(te[k] for k in range(n) if flat[k][0] == li)
        nxt = out[li + 1][1][0] - 0.35 if li + 1 < len(lines) else 1e9
        new.append((a0, min(nxt, last_end + 1.4), LYRICS[li][2]))
    LYRICS[:] = new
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
OPEN_LAND = -1.0                        # zoom lands exactly on the first card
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

FANCY = dict(page=lambda a, b, q: tr_page(a, b, q), turbo=tr_turbo, train=tr_train, trainr=lambda a, b, q: tr_train(a, b, q, -1), spiral=tr_spiral)

# ------------------------------------------------------------------ BOOK OF LIFE (3D album motif)
PW, PH, BM = 1500, 2000, 60            # page size and leather margin (world px)
TBW, TBH = 9000, 6400                  # table size (world px)
SPX, SPY0 = TBW / 2, (TBH - PH) / 2    # spine x, page top y
CAM_D = 6000.0
LEATHER = np.array([13, 18, 26], np.float32) / 255     # BGR walnut-black leather
GOLDC = (87, 141, 176)                                   # antique gold (BGR)

def project(P, cam):
    lx, ly, k, tilt = cam[:4]; D = cam[4] if len(cam) > 4 else CAM_D
    a = math.radians(tilt); sa, ca = math.sin(a), math.cos(a)
    v = np.asarray(P, np.float64) - np.array([lx, ly + D * sa, D * ca])
    z = -v[..., 1] * sa - v[..., 2] * ca
    y = v[..., 1] * ca - v[..., 2] * sa
    f = D * k
    return np.stack([f * v[..., 0] / z + W / 2, f * y / z + H / 2], -1).astype(np.float32)

def mips(img, n=3):
    out = [img]
    for _ in range(n - 1):
        out.append(cv2.resize(out[-1], (out[-1].shape[1] // 2, out[-1].shape[0] // 2), interpolation=cv2.INTER_AREA))
    return out

def warp_quad(dst, src, dq, shade=1.0, alpha=1.0):
    """warp whole src image onto screen quad dq (4x2: tl,tr,br,bl) with antialiased edges"""
    h, w = src.shape[:2]
    x0 = int(max(math.floor(dq[:, 0].min()) - 1, 0)); x1 = int(min(math.ceil(dq[:, 0].max()) + 2, W))
    y0 = int(max(math.floor(dq[:, 1].min()) - 1, 0)); y1 = int(min(math.ceil(dq[:, 1].max()) + 2, H))
    if x1 - x0 < 2 or y1 - y0 < 2: return
    sq = np.float32([[0, 0], [w, 0], [w, h], [0, h]])
    M = cv2.getPerspectiveTransform(sq, (dq - np.float32([x0, y0])).astype(np.float32))
    s = src if src.dtype == np.float32 else src.astype(np.float32) * (1 / 255.0)
    pat = cv2.warpPerspective(s, M, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    m = cv2.warpPerspective(np.ones((h, w), np.float32), M, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR,
                            borderMode=cv2.BORDER_CONSTANT, borderValue=0)[..., None] * alpha
    reg = dst[y0:y1, x0:x1]
    reg[:] = reg * (1 - m) + pat * shade * m

def pick_mip(mp, world_w, cam):
    scr = world_w * cam[3 - 0] if False else world_w * cam[2]
    for lv in mp:
        if lv.shape[1] <= scr * 1.6: return lv
    return mp[-1]

def warp_plane(dst, mp, wx, wy, ww, wh, cam, z=0.0, shade=1.0, alpha=1.0):
    q = project([[wx, wy, z], [wx + ww, wy, z], [wx + ww, wy + wh, z], [wx, wy + wh, z]], cam)
    best = mp[0]
    scr = np.linalg.norm(q[1] - q[0])
    for lv in mp:
        if lv.shape[1] >= scr * 0.9: best = lv
    warp_quad(dst, best, q, shade, alpha)

# ---------- textures
@functools.lru_cache(maxsize=1)
def table_tex():
    h, w = TBH // 4, TBW // 4
    rng = np.random.default_rng(11)
    yy_, xx_ = np.mgrid[0:h, 0:w].astype(np.float32)
    n1 = cv2.resize(rng.standard_normal((h // 50 + 2, w // 250 + 2)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    n2 = cv2.resize(rng.standard_normal((h // 6 + 2, w // 90 + 2)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    streak = cv2.resize(rng.standard_normal((h // 2, w // 40)).astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR)
    g = 0.5 + 0.5 * np.sin(yy_ * 0.11 + n1 * 2.2 + n2 * 0.5)
    v = 0.45 * g ** 1.6 + 0.25 * np.clip(0.5 + 0.18 * streak, 0, 1) + 0.3 * np.clip(0.5 + 0.25 * n1, 0, 1)
    seam = np.exp(-((yy_ % 330) - 2) ** 2 / 3.0) * 0.5
    v = np.clip(v - seam, 0, 1)[..., None]
    dark = np.array([12, 18, 28], np.float32) / 255; light = np.array([36, 62, 92], np.float32) / 255
    col = dark + (light - dark) * v
    r2 = ((xx_ - w / 2) / (w * 0.30)) ** 2 + ((yy_ - h / 2) / (h * 0.36)) ** 2
    col *= (0.35 + 0.85 * np.exp(-r2))[..., None]
    col = cv2.GaussianBlur(col, (0, 0), 1.2)
    return mips((np.clip(col, 0, 1) * 255).astype(np.uint8), 3)

@functools.lru_cache(maxsize=1)
def paper_base():
    rng = np.random.default_rng(5)
    lo = cv2.resize(rng.standard_normal((20, 15)).astype(np.float32), (PW, PH), interpolation=cv2.INTER_CUBIC)
    fi = cv2.GaussianBlur(rng.standard_normal((PH, PW)).astype(np.float32), (0, 0), 0.8)
    base = np.array([203, 226, 236], np.float32) / 255
    p = base * (1 + 0.010 * lo[..., None] + 0.014 * fi[..., None])
    yy_, xx_ = np.mgrid[0:PH, 0:PW].astype(np.float32)
    e = np.minimum(np.minimum(xx_, PW - 1 - xx_), np.minimum(yy_, PH - 1 - yy_))
    p *= (1 - 0.10 * np.exp(-e / 40))[..., None]
    return p.astype(np.float32)

def leather_tex(w, h, seed=2):
    rng = np.random.default_rng(seed)
    fi = cv2.GaussianBlur(rng.standard_normal((h, w)).astype(np.float32), (0, 0), 1.0)
    lo = cv2.resize(rng.standard_normal((12, 9)).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)
    return LEATHER * (1 + 0.10 * fi[..., None] + 0.08 * lo[..., None])

def mount_photo(p, img, cx, cy, mw, mh, border=22):
    """photo with a white border, soft shadow and gold corners onto page p (float BGR)"""
    h, w = img.shape[:2]; s = min(mw / w, mh / h)
    nw, nh = int(w * s), int(h * s)
    ph_ = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    x0, y0 = int(cx - nw / 2), int(cy - nh / 2)
    bx0, by0, bx1, by1 = x0 - border, y0 - border, x0 + nw + border, y0 + nh + border
    sh = np.zeros(p.shape[:2], np.float32)
    cv2.rectangle(sh, (bx0 + 10, by0 + 16), (bx1 + 10, by1 + 16), 1.0, -1)
    sh = cv2.GaussianBlur(sh, (0, 0), 16)[..., None]
    p *= 1 - 0.38 * sh
    p[by0:by1, bx0:bx1] = np.array([238, 245, 248], np.float32) / 255
    p[y0:y0 + nh, x0:x0 + nw] = ph_
    g = np.array(GOLDC, np.float32) / 255; c = 70
    for (X, Y, sx, sy) in ((bx0, by0, 1, 1), (bx1, by0, -1, 1), (bx1, by1, -1, -1), (bx0, by1, 1, -1)):
        pts = np.int32([[X - sx * 8, Y - sy * 8], [X + sx * c, Y - sy * 8], [X - sx * 8, Y + sy * c]])
        cv2.fillConvexPoly(p, pts, g.tolist(), lineType=cv2.LINE_AA)
    return (x0, y0, nw, nh)

PHOTO_RECT = {}
@functools.lru_cache(maxsize=14)
def page_tex(content, side):
    """content: ('photo', n) | ('end',) | ('collage', baked) | ('cover',); side 'L' spine at right edge, 'R' at left"""
    kind = content[0]
    if kind == "cover":
        p = leather_tex(PW, PH)
        cv2.rectangle(p, (46, 46), (PW - 47, PH - 47), (np.array(GOLDC) / 255 * 0.8).tolist(), 3, cv2.LINE_AA)
        logo = cv2.imread(f"{S}/logo/logo.jpg").astype(np.float32) / 255
        L = int(PW * 0.90); lg = cv2.resize(logo, (L, L), interpolation=cv2.INTER_AREA)
        x0, y0 = (PW - L) // 2, int(PH * 0.47 - L / 2)
        reg = p[y0:y0 + L, x0:x0 + L]
        reg[:] = 1 - (1 - reg) * (1 - lg)
        return mips((np.clip(p, 0, 1) * 255).astype(np.uint8), 3)
    p = paper_base().copy()
    xx_ = np.arange(PW, dtype=np.float32)
    dist = (PW - 1 - xx_) if side == "L" else xx_
    p *= (1 - 0.30 * np.exp(-dist / 70) - 0.08 * np.exp(-dist / 260))[None, :, None]
    if kind == "photo":
        img, _ = load_photo(content[1])
        PHOTO_RECT[(content[1], side)] = mount_photo(p, img, PW / 2, PH * 0.47, PW * 0.80, PH * 0.74)
    elif kind == "end":
        g = (np.array(GOLDC) / 255).tolist()
        for m_, th in ((80, 3), (96, 1)):
            cv2.rectangle(p, (m_, m_), (PW - m_, PH - m_), g, th, cv2.LINE_AA)
    elif kind == "collage" and content[1]:
        for pl in POLAROIDS:
            bake_polaroid(p, pl)
    return mips((np.clip(p, 0, 1) * 255).astype(np.uint8), 3)

def photo_rect(n, side):
    page_tex(("photo", n), side)
    if (n, side) not in PHOTO_RECT:      # cache hit in another call path
        page_tex.cache_clear(); page_tex(("photo", n), side)
    return PHOTO_RECT[(n, side)]

@functools.lru_cache(maxsize=6)
def spread_tex(right, left, closed):
    """book base (leather + page block + pages) at world origin (SPX-PW-BM, SPY0-BM)"""
    w = (PW + 2 * BM) if closed else (2 * PW + 2 * BM); h = PH + 2 * BM
    t = leather_tex(w, h, 7)
    cv2.rectangle(t, (0, 0), (w - 1, h - 1), (0.02, 0.03, 0.04), 6)
    lp = page_tex(left, "L")[0].astype(np.float32) / 255
    stack = np.array([180, 205, 216], np.float32) / 255
    for k in range(5, 0, -1):          # page-block edges
        t[BM + k * 5: BM + PH + k * 5, BM - k * 5: BM - k * 5 + PW] = stack * (0.82 + 0.03 * (k % 2))
    if not closed:
        for k in range(5, 0, -1):
            t[BM + k * 5: BM + PH + k * 5, BM + PW + k * 5: BM + 2 * PW + k * 5] = stack * (0.82 + 0.03 * (k % 2))
    t[BM:BM + PH, BM:BM + PW] = lp
    if not closed:
        t[BM:BM + PH, BM + PW:BM + 2 * PW] = page_tex(right, "R")[0].astype(np.float32) / 255
    return mips((np.clip(t, 0, 1) * 255).astype(np.uint8), 3)

# ---------- polaroids for the finale
POLAROIDS = []   # dicts: n, cx, cy (page coords), rot, t (landing time)
@functools.lru_cache(maxsize=8)
def polaroid_img(n):
    img, _ = load_photo(n)
    h, w = img.shape[:2]; s = min(600 / w, 600 / h)
    nw, nh = int(w * s), int(h * s)
    out = np.empty((nh + 26 + 100, nw + 52, 3), np.float32); out[:] = np.array([240, 246, 249], np.float32) / 255
    out[26:26 + nh, 26:26 + nw] = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    return out

def polaroid_corners(pl, z=0.0, scale=1.0):
    im = polaroid_img(pl["n"]); h, w = im.shape[:2]
    a = math.radians(pl["rot"]); ca, sa = math.cos(a), math.sin(a)
    pts = []
    for (dx, dy) in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)):
        dx *= scale; dy *= scale
        pts.append([SPX + pl["cx"] + dx * ca - dy * sa, SPY0 + pl["cy"] + dx * sa + dy * ca, z])
    return np.array(pts)

def bake_polaroid(p, pl):
    im = polaroid_img(pl["n"]); h, w = im.shape[:2]
    M = cv2.getRotationMatrix2D((w / 2, h / 2), -pl["rot"], 1.0)
    M[0, 2] += pl["cx"] - w / 2; M[1, 2] += pl["cy"] - h / 2
    pat = cv2.warpAffine(im, M, (PW, PH), borderMode=cv2.BORDER_REPLICATE)
    m = cv2.warpAffine(np.ones((h, w), np.float32), M, (PW, PH))[..., None]
    sh = cv2.GaussianBlur(cv2.warpAffine(np.ones((h, w), np.float32), M + np.float32([[0, 0, 10], [0, 0, 16]]), (PW, PH)), (0, 0), 14)[..., None]
    p *= 1 - 0.35 * sh
    p[:] = p * (1 - m) + pat * m

# ---------- page flip geometry
def flip_strips(phi, spine_x, y0, y1, L, closing=False, n=30, curl=0.75):
    d = np.linspace(0, L, n + 1)
    bend = curl * math.sin(phi) * (d / L) ** 1.4
    psi = np.clip(phi - bend if closing else phi + bend, 0, math.pi)
    dd = np.diff(d)
    cmid = np.cos((psi[1:] + psi[:-1]) / 2); smid = np.sin((psi[1:] + psi[:-1]) / 2)
    X = spine_x - np.concatenate([[0], np.cumsum(cmid * dd)])
    Z = np.concatenate([[0], np.cumsum(smid * dd)]) + 2.0
    return d, psi, X, Z

def draw_flip(dst, front, back, phi, spine_x, y0, y1, L, cam, closing=False, shadow=True):
    """front: mips of texture visible when lying left (spine at its right edge); back: when lying right"""
    d, psi, X, Z = flip_strips(phi, spine_x, y0, y1, L, closing)
    n = len(d) - 1
    if shadow and 0.02 < phi < math.pi - 0.02:
        sm = np.zeros((H // 4, W // 4), np.float32)
        for i in range(n):
            zz = (Z[i] + Z[i + 1]) / 2
            off = np.array([zz * 0.35, zz * 0.12, 0])
            q = project([[X[i], y0, 0], [X[i + 1], y0, 0], [X[i + 1], y1, 0], [X[i], y1, 0]] + off, cam) / 4
            cv2.fillConvexPoly(sm, q.astype(np.int32), float(0.55 * max(0.0, 1 - zz / (L * 0.9))), lineType=cv2.LINE_AA)
        sm = cv2.GaussianBlur(sm, (0, 0), 10)
        dst *= 1 - cv2.resize(sm, (W, H), interpolation=cv2.INTER_LINEAR)[..., None] * min(1.0, math.sin(phi) * 2.2)
    ref = project([[spine_x, y0, 0], [spine_x - 10, y0, 0], [spine_x - 10, y1, 0], [spine_x, y1, 0]], cam)
    def area(q): return 0.5 * float(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1]))
    sref = np.sign(area(ref))
    order = np.argsort((Z[1:] + Z[:-1]) / 2)
    q0 = project([[X[0], y0, Z[0]], [X[0] - L, y0, Z[0]]], cam)
    scr = max(float(np.linalg.norm(q0[1] - q0[0])), 1.0)
    def lv(mp):
        best = mp[0]
        for m_ in mp:
            if m_.shape[1] >= scr * 0.9: best = m_
        return best
    ft, bt = lv(front), lv(back)
    for i in order:
        e0, e1 = max(i - 0.04, 0), min(i + 1.04, n)
        def at(e):
            j = int(min(e, n - 1)); fr = e - j
            return X[j] + (X[j + 1] - X[j]) * fr, Z[j] + (Z[j + 1] - Z[j]) * fr, d[j] + (d[j + 1] - d[j]) * fr
        xa, za, da = at(e0); xb, zb, db = at(e1)
        q = project([[xa, y0, za], [xb, y0, zb], [xb, y1, zb], [xa, y1, za]], cam)
        pm = (psi[i] + psi[i + 1]) / 2
        shade = 0.60 + 0.40 * abs(math.cos(pm)) ** 0.7
        if np.sign(area(q)) == sref:      # front face visible
            t_ = ft; s_ = t_.shape[1] / L
            c0, c1 = int((L - db) * s_), int(math.ceil((L - da) * s_))
            if c1 - c0 < 1: continue
            qf = np.float32([q[1], q[0], q[3], q[2]])   # texture runs away from the spine leftwards
            warp_quad(dst, np.ascontiguousarray(t_[:, c0:c1]), qf, shade)
        else:
            t_ = bt; s_ = t_.shape[1] / L
            c0, c1 = int(da * s_), int(math.ceil(db * s_))
            if c1 - c0 < 1: continue
            warp_quad(dst, np.ascontiguousarray(t_[:, c0:c1]), q, shade)

def book_shadow(f, cam, closed):
    sm = np.zeros((H // 4, W // 4), np.float32)
    x0 = SPX - PW - BM; w = (PW + 2 * BM) if closed else (2 * PW + 2 * BM)
    q = project([[x0 + 40, SPY0 - BM + 60, 0], [x0 + w + 40, SPY0 - BM + 60, 0], [x0 + w + 40, SPY0 + PH + BM + 70, 0], [x0 + 40, SPY0 + PH + BM + 70, 0]], cam) / 4
    cv2.fillConvexPoly(sm, q.astype(np.int32), 0.75, lineType=cv2.LINE_AA)
    sm = cv2.GaussianBlur(sm, (0, 0), 9)
    f *= 1 - cv2.resize(sm, (W, H))[..., None]

def book_scene(cam, right, left, closed=False, flip=None, polaroids=(), t=0.0):
    f = np.zeros((H, W, 3), np.float32)
    warp_plane(f, table_tex(), 0, 0, TBW, TBH, cam)
    book_shadow(f, cam, closed)
    warp_plane(f, spread_tex(right, left, closed), SPX - PW - BM, SPY0 - BM,
               (PW + 2 * BM) if closed else (2 * PW + 2 * BM), PH + 2 * BM, cam)
    if flip is not None:
        fr, bk, phi, closing = flip
        draw_flip(f, page_tex(fr, "L"), page_tex(bk, "R"), phi, SPX, SPY0, SPY0 + PH, PW, cam, closing)
    for pl in polaroids:
        p = smooth((t - pl["t"]) / 0.65)
        if p <= 0: continue
        z = 520 * (1 - p) ** 2
        sm = np.zeros((H // 4, W // 4), np.float32)
        q = project(polaroid_corners(pl, 0) + np.array([14 + z * 0.3, 20 + z * 0.15, 0]), cam) / 4
        cv2.fillConvexPoly(sm, q.astype(np.int32), 0.45 * p, lineType=cv2.LINE_AA)
        f *= 1 - cv2.GaussianBlur(cv2.resize(sm, (W, H)), (0, 0), 6 + z * 0.03)[..., None]
        warp_quad(f, polaroid_img(pl["n"]), project(polaroid_corners(pl, z), cam), 1.0, min(1.0, p * 2.5))
    return f

# ---------- cameras
def wide_cam(drift=0.0, cx=SPX):
    return (cx, SPY0 + PH / 2 + 40, 0.43 * (1 + drift), 16.0)

def photo_cam(n, side):
    x, y, w, h = photo_rect(n, side)
    px = SPX - PW + x if side == "L" else SPX + x
    py = SPY0 + y
    k = min(W / w, H / h) * 1.0
    return (px + w / 2, py + h / 2, k, 0.0)

def cam_lerp(a, b, u):
    """zoom-aware camera interpolation (log zoom, centre follows the visible width)"""
    ka, kb = a[2], b[2]
    k = math.exp(math.log(ka) + (math.log(kb) - math.log(ka)) * u)
    v = (1 / k - 1 / ka) / (1 / kb - 1 / ka) if abs(1 / kb - 1 / ka) > 1e-9 else u
    return (a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, k, a[3] + (b[3] - a[3]) * v)

# ---------- full-screen page turn transition between two cards
@functools.lru_cache(maxsize=1)
def paper_back_full():
    p = cv2.resize(paper_base(), (W, H), interpolation=cv2.INTER_AREA)
    return [p * 0.97]

def tr_page(fa, fb, q):
    """turn the current photo over like a page of a Hebrew book (left edge lifts and turns to the right);
    the camera eases back a little so the turning page and its shadow read in depth"""
    phi = math.pi * (q * q * (3 - 2 * q))
    sw = math.sin(math.pi * q)
    cam = (W / 2 + W * 0.22 * sw, H / 2, 1.0 - 0.24 * sw, 0.0, 4800.0)
    f = np.empty_like(fb); f[:] = BG_DARK
    warp_quad(f, fb, project([[0, 0, 0], [W, 0, 0], [W, H, 0], [0, H, 0]], cam))
    sm = np.zeros((H // 4, W // 4), np.float32)          # soft shadow of the page block around the photo
    draw_flip(f, [fa], paper_back_full(), phi, W, 0, H, W, cam)
    return f

# ---------- the special scenes
def special_frame(ci, t):
    c = CARDS[ci]; kind = c["kind"]; t0, t1 = c["start"], c["end"]; D = t1 - t0
    if kind == "open":
        first = CARDS[ci + 1]["ids"][0]
        closed_cam = (SPX - PW / 2, SPY0 + PH / 2, 0.49, 0.0)
        a_open, b_open = 5.0, 7.6
        if t < a_open:
            cam = (closed_cam[0], closed_cam[1], 0.49 * (1 + 0.025 * smooth(t / a_open)), 0.0)
        elif t < 8.3:
            u = smooth((t - a_open) / (8.3 - a_open))
            cam = cam_lerp((closed_cam[0], closed_cam[1], 0.49 * 1.025, 0.0), wide_cam(), u)
        else:
            u = smooth((t - 8.3) / max(D - 8.3, 0.5))
            cam = cam_lerp(wide_cam(), photo_cam(first, "L"), u)
        if t < a_open:
            f = book_scene(cam, None, ("photo", first), closed=True, flip=(("cover",), ("end",), 0.0, False))
        elif t < b_open:
            phi = math.pi * smooth((t - a_open) / (b_open - a_open))
            f = book_scene(cam, None, ("photo", first), closed=True, flip=(("cover",), ("end",), phi, False))
        else:
            f = book_scene(cam, ("end",), ("photo", first))
        f *= smooth(t / 1.3)
        x = smooth((t - (t1 - 0.45)) / 0.45)
        if x > 0: f = f * (1 - x) + render_card(ci + 1, t) * x
        return f
    if kind == "book":
        P, A, B, C = c["P"], c["A"], c["B"], c["C"]
        u = (t - t0) / D
        a1, a2, a3, a4 = 0.25, 0.31, 0.66, 0.72
        if u < a1:   cam = cam_lerp(photo_cam(A, "L"), wide_cam(), smooth(u / a1))
        elif u < a4: cam = wide_cam(0.02 * smooth((u - a1) / (a4 - a1)))
        else:        cam = cam_lerp(wide_cam(0.02), photo_cam(B, "R"), smooth((u - a4) / (1 - a4)))
        if u < a2:
            f = book_scene(cam, ("photo", P), ("photo", A))
        elif u < a3:
            phi = math.pi * smooth((u - a2) / (a3 - a2))
            f = book_scene(cam, ("photo", P), ("photo", C), flip=(("photo", A), ("photo", B), phi, False))
        else:
            f = book_scene(cam, ("photo", B), ("photo", C))
        x = 1 - smooth((t - t0) / 0.45)
        if x > 0: f = f * (1 - x) + render_card(ci - 1, t) * x
        y = smooth((t - (t1 - 0.45)) / 0.45)
        if y > 0: f = f * (1 - y) + render_card(ci + 1, t) * y
        return f
    if kind == "end":
        last = CARDS[ci - 1]["ids"][0]
        tc0, tc1 = t0 + 8.0, t0 + 10.4
        if t < t0 + 1.4:
            cam = cam_lerp(photo_cam(last, "L"), wide_cam(), smooth((t - t0) / 1.4))
        elif t < tc0:
            cam = wide_cam(0.03 * smooth((t - t0 - 1.4) / (tc0 - t0 - 1.4)))
        else:
            u = smooth((t - tc0) / (t1 - tc0))
            cam = cam_lerp(wide_cam(0.03), (SPX - PW / 2, SPY0 + PH / 2, 0.34, 9.0), u)
        if t < tc0:
            f = book_scene(cam, ("collage", False), ("photo", last), polaroids=POLAROIDS, t=t)
        elif t < tc1:
            phi = math.pi * (1 - smooth((t - tc0) / (tc1 - tc0)))
            f = book_scene(cam, None, ("photo", last), closed=True, flip=(("cover",), ("collage", True), phi, True))
        else:
            f = book_scene(cam, None, ("photo", last), closed=True, flip=(("cover",), ("end",), 0.0, False))
        x = 1 - smooth((t - t0) / 0.45)
        if x > 0: f = f * (1 - x) + render_card(ci - 1, t) * x
        return f
    raise ValueError(kind)

# polaroids that gather on the last page (recent family photos), landing on the beat
E0 = [c for c in CARDS if c.get("kind") == "end"][0]["start"]
_pl = [(3, 400, 420, -6), (31, 1090, 460, 5), (58, 760, 1010, -2), (87, 420, 1560, 4), (108, 1090, 1540, -5)]
for i, (n, cx, cy, r) in enumerate(_pl):
    POLAROIDS.append(dict(n=n, cx=cx, cy=cy, rot=r, t=snap(E0 + 1.8 + i * 0.75) - 0.3))
END_TEXT_IN = E0 + 5.4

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
        sp = [k for k in vis if CARDS[k].get("kind")]
        if sp:
            f = special_frame(sp[0], t)
        elif len(vis) == 1:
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
