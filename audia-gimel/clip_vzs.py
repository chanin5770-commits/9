# ליבי רחל (ו) + בתיה (ז) – מלכות האותיות : timeline + frame renderer
import sys, os, math, json, functools, subprocess
import numpy as np, cv2
from gfx import *

BEATS = np.array(json.load(open(S + '/beats.json'))['beats'])
def B(t):
    return float(BEATS[np.argmin(np.abs(BEATS - t))])
def beat_pulse(t, k=7.0):
    i = np.searchsorted(BEATS, t) - 1
    if i < 0: return 0.0
    return math.exp(-(t - BEATS[i]) * k)
def bar_pulse(t, k=5.0, phase_ref=30.023):
    bar = 4 * 0.39474
    ph = ((t - phase_ref) % bar)
    return math.exp(-ph * k)

DUR = 213.95
V = H > W
def vv(h, v): return v if V else h

# ---------------------------------------------------------------- shots (story cut: every shot <= 3s)
SH = []
def shot(kind, src, t0, t1, tr='flash', td=0.45, **kw):
    SH.append(dict(kind=kind, src=src, t0=t0, t1=t1, tr=tr, td=td, **kw))

T = dict(g=B(30.02), queen=B(36.18), girim=B(61.86), gamba=B(86.89), gezer=B(100.12), exp=B(112.97),
         abc=B(137.81), together=B(148.14), ch3=B(152.16), reel=B(176.94), final=B(189.61))
BEAT = 0.39474
# focal point + zoom for full-bleed punch-ins (cx, cy, z0, z1)
FOC = {'0105': (.5, .42, 1.0, 1.16), '0106': (.47, .36, 1.0, 1.16), '0101': (.5, .5, 1.0, 1.14), '0102': (.48, .42, 1.0, 1.15),
       '0103': (.5, .5, 1.0, 1.14), '0104': (.45, .4, 1.0, 1.14), '0107': (.45, .42, 1.0, 1.2), '0110': (.48, .4, 1.0, 1.18),
       '0111': (.45, .42, 1.0, 1.2), '0112': (.45, .45, 1.0, 1.15), '0113': (.45, .42, 1.0, 1.2), '0114': (.42, .42, 1.0, 1.15),
       '0115': (.45, .45, 1.0, 1.14), '0116': (.5, .5, 1.0, 1.1), '0117': (.5, .5, 1.0, 1.1), '0119': (.48, .42, 1.0, 1.2),
       '0121': (.47, .42, 1.0, 1.25)}
TRS = ['flash', 'whip', 'zoom', 'wipe', 'iris']
_k = [0]
def seq(t0, t1, specs):
    n = len(specs); ts = [t0] + [B(t0 + (t1 - t0) * (i + 1) / n) for i in range(n - 1)] + [t1]
    for i, sp in enumerate(specs):
        kind, src = sp[0], sp[1]; kw = dict(sp[2]) if len(sp) > 2 else {}
        assert ts[i + 1] - ts[i] <= 3.05, (kind, src, ts[i + 1] - ts[i])
        tr = kw.pop('tr', TRS[_k[0] % len(TRS)]); _k[0] += 1
        if kind == 'card': kw.setdefault('yaw0', 7 if _k[0] % 2 else -7); kw.setdefault('bounce', True)
        shot(kind, src, ts[i], ts[i + 1], tr=tr, **kw)

def item(n, cap): return [('card', n, dict(cap=cap)), ('fv', n, dict(cap=cap))]

# 1 intro
shot('intro', None, 0.0, T['queen'], tr=None)
# 2 Libi Rachel
seq(T['queen'], T['girim'], [
    ('title', 'qL', dict(big='{ו}׳', line='ליבי רחל\nמלכת האות {ו}׳', tr='flash')),
    ('card', '0105', dict(cap='ליבי רחל – המלכה שלנו!')), ('fv', '0105', dict(cap='ליבי רחל – המלכה שלנו!')),
    ('card', '0101', dict(cap='ליבי רחל מכינה כתר מלכותי')), ('fv', '0101', dict(cap='ליבי רחל מכינה כתר מלכותי')),
    ('card', '0103', dict(cap='מדביקה מדבקות של אותיות')), ('fv', '0103', dict(cap='מדביקה מדבקות של אותיות')),
    ('card', '0109', dict(cap='מצביעה על האותיות')),
    ('trio', ('0101', '0105', '0103'), dict(cap='איזו מלכה מתוקה!'))])
seq(T['girim'], T['gamba'], [('title', 'vItems', dict(big='{ו}׳', line='ליבי רחל הביאה\nדברים באות {ו}׳!', tr='flash'))]
    + item('0111', '{ו}׳ – {ו}רד') + item('0113', '{ו}׳ – {ו}ניל') + item('0119', '{ו}׳ – {ו}זלין')
    + item('0107', '{ו}׳ – {ו}פל {ו}רוד') + item('0110', '{ו}׳ – {ו}רוד') + item('0112', '{ו}׳ – {ו}סט'))
seq(T['gamba'], T['gezer'], [
    ('card', '0120', dict(cap='רכבת של האות {ו}׳!')),
    ('card', '0116', dict(cap='יוצרות את האות {ו}׳ בגוף!')), ('fv', '0116', dict(cap='יוצרות את האות {ו}׳ בגוף!')),
    ('trio', ('0107', '0111', '0113'), dict(cap='כמה כיף ללמוד את האות {ו}׳!')),
    ('trio', ('0119', '0110', '0112'), dict(cap='כמה כיף ללמוד את האות {ו}׳!'))])
# 3 Batya
seq(T['gezer'], T['exp'], [
    ('title', 'hNow', dict(big='{ז}׳', line='ועכשיו – האות {ז}׳!', tr='flash')),
    ('title', 'qB', dict(big='{ז}׳', line='בתיה\nמלכת האות {ז}׳')),
    ('card', '0106', dict(cap='בתיה – המלכה שלנו!')), ('fv', '0106', dict(cap='בתיה – המלכה שלנו!')),
    ('card', '0102', dict(cap='בתיה מכינה כתר מלכותי'))])
seq(T['exp'], T['abc'], [('fv', '0102', dict(cap='בתיה מכינה כתר מלכותי')),
    ('title', 'hItems', dict(big='{ז}׳', line='בתיה הביאה\nדברים באות {ז}׳!', tr='flash'))]
    + item('0121', '{ז}׳ – {ז}כוכית מגדלת') + item('0114', '{ז}׳ – {ז}ר') + item('0115', '{ז}׳ – {ז}וג גרביים')
    + item('0104', 'בתיה צבעה את האות {ז}׳') + [('card', '0108', dict(cap='מצביעה על האותיות'))])
# 4 alphabet
seq(T['abc'], T['together'], [
    ('card', '0117', dict(cap='יוצרות את האות {ז}׳ בגוף!', small=True)), ('fv', '0117', dict(cap='יוצרות את האות {ז}׳ בגוף!')),
    ('duo', ('0109', '0108'), dict(cap='חגיגה של האותיות {ו}׳ ו{ז}׳!', low=True)),
    ('trio', ('0114', '0106', '0115'), dict(cap='חגיגה של האותיות {ו}׳ ו{ז}׳!', low=True))])
seq(T['together'], T['ch3'], [('title', 'together', dict(big='{ו}׳  {ז}׳', line='כולנו יחד עכשיו!', tr='flash')),
    ('duo', ('0105', '0106'), dict(cap='כולנו יחד עכשיו!'))])
seq(T['ch3'], T['reel'], [
    ('card', '0118', dict(cap='רכבת של האות {ז}׳!', tr='flash')),
    ('duo', ('0101', '0102'), dict(cap='הכנו כתרים מלכותיים!')),
    ('duo', ('0103', '0104'), dict(cap='כמה כיף ללמוד ולגלות!')),
    ('duo', ('0116', '0117'), dict(cap='יוצרות אותיות בגוף!')),
    ('duo', ('0111', '0121'), dict(cap='{ו}רד ו{ז}כוכית מגדלת')),
    ('duo', ('0113', '0114'), dict(cap='{ו}ניל ו{ז}ר')),
    ('duo', ('0119', '0115'), dict(cap='{ו}זלין ו{ז}וג גרביים')),
    ('duo', ('0107', '0110'), dict(cap='{ו}פל {ו}רוד ו{ו}רוד')),
    ('duo', ('0120', '0118'), dict(cap='אילו מלכות מתוקות!')),
    ('trio', ('0112', '0105', '0106'), dict(cap='חגיגה של {ו}׳ ו{ז}׳!'))])
# 5 collage + finale
shot('collage', None, T['reel'], T['final'], tr='flash', td=0.5)
seq(T['final'], DUR + 1, [
    ('fv', '0105', dict(cap='ליבי רחל – מלכת האות {ו}׳', tr='flash')), ('fv', '0106', dict(cap='בתיה – מלכת האות {ז}׳')),
    ('final', None, dict(tr='flash')), ('duo', ('0105', '0106'), dict(cap='כל הכבוד למלכות שלנו!')),
    ('final', None, dict(tr='zoom')), ('trio', ('0101', '0105', '0103'), dict(cap='ליבי רחל – מלכת האות {ו}׳')),
    ('final', None, dict(tr='iris')), ('trio', ('0102', '0106', '0114'), dict(cap='בתיה – מלכת האות {ז}׳')),
    ('final', None, dict(tr='flash'))])
F0 = [sh for sh in SH if sh['kind'] == 'final'][0]['t0']


CAPS = []
for sh in SH:
    c = sh.get('cap')
    if not c: continue
    if CAPS and CAPS[-1][2] == c and abs(CAPS[-1][1] - sh['t1']) > 0 and CAPS[-1][3] == SH.index(sh) - 1:
        CAPS[-1] = (CAPS[-1][0], sh['t1'], c, SH.index(sh))
    else:
        CAPS.append((sh['t0'], sh['t1'], c, SH.index(sh)))

# ---------------------------------------------------------------- text events
@functools.lru_cache(None)
def TS(text, size, style='gold', plaque=False, path=F_TITLE, hl=True):
    if '\n' in text:
        parts = [text_sprite(l, size=size, path=path, style=style, plaque=False, hl=hl) for l in text.split('\n')]
        gap = -int(size * 0.25)
        w = max(p.shape[1] for p in parts); h = sum(p.shape[0] for p in parts) + gap * (len(parts) - 1)
        out = np.zeros((h, w, 4), np.float32); y = 0
        for p in parts:
            x = (w - p.shape[1]) // 2
            seg = out[y:y + p.shape[0], x:x + p.shape[1]]; a = p[..., 3:4]
            seg[...] = seg * (1 - a) + p
            y += p.shape[0] + gap
        return fit(add_plaque(out, padx=60, pady=20) if plaque else out)
    return fit(text_sprite(text, size=size, path=path, style=style, plaque=plaque, hl=hl))

def fit(spr, maxw=None):
    maxw = maxw or W - 70
    if spr.shape[1] > maxw:
        k = maxw / spr.shape[1]
        spr = cv2.resize(spr, (int(spr.shape[1] * k), int(spr.shape[0] * k)), interpolation=cv2.INTER_AREA)
    return spr

TXT = []
def txt(t0, t1, text, size, cx, cy, style='gold', anim='pop', plaque=False, path=F_TITLE, shim=False, hl=True, out='fade'):
    TXT.append(dict(t0=t0, t1=t1, key=(text, size, style, plaque, path, hl), cx=cx, cy=cy, anim=anim, shim=shim, out=out))


CAP_Y = vv(968, 1610)
for a, b, cap, _ in CAPS:
    txt(a + 0.2, b - 0.3, cap, vv(92, 80), W / 2, CAP_Y, 'white', 'pop', plaque=True, path=F_ALT)
LABELS = [(B(64.62), T['gezer'] - 0.1, 'ליבי רחל – מלכת האות {ו}׳'), (B(115.4), T['abc'] - 0.1, 'בתיה – מלכת האות {ז}׳')]

# ---------------------------------------------------------------- global FX events
GY = vv(560, 1000)
BURSTS = [Burst(T['g'], W / 2, GY, n=110, speed=1300, life=1.8, seed=11, size=(24, 90), ring=True),
          Burst(T['queen'] + 0.05, W / 2, H / 2, n=70, speed=1100, life=1.4, seed=12),
          Burst(B(37.0), W / 2, vv(800, 1440), n=50, speed=700, life=1.3, seed=13), Burst(B(102.9), W / 2, vv(800, 1440), n=50, speed=700, life=1.3, seed=33), Burst(B(31.6), W / 2, GY, n=80, speed=1100, life=1.6, seed=34, ring=True), Burst(T['exp'], W / 2, vv(520, 1000), n=70, speed=1000, life=1.5, seed=35), Burst(T['together'], W / 2, vv(520, 1000), n=70, speed=1000, life=1.5, seed=36),
          Burst(T['girim'], W / 2, vv(520, 1000), n=70, speed=1000, life=1.5, seed=14),
          Burst(T['gamba'], W / 2, vv(520, 1000), n=70, speed=1000, life=1.5, seed=15),
          Burst(T['gezer'], W / 2, vv(520, 1000), n=70, speed=1000, life=1.5, seed=16),
          Burst(T['ch3'], W / 2, H / 2, n=80, speed=1200, life=1.6, seed=17),
          Burst(T['reel'], W / 2, H / 2, n=80, speed=1200, life=1.6, seed=18), Burst(T['reel'] + 9.2, W / 2, H / 2, n=90, speed=1200, life=1.6, seed=28),
          Burst(B(139.0), 0, 0, n=1, speed=1, life=0.01, seed=19)]
for tb in [B(139.0), B(153.0), B(171.7), B(108.0), B(87.3)]:
    BURSTS.append(Burst(tb, W / 2, CAP_Y, n=40, speed=650, life=1.2, seed=int(tb * 10)))
CONF = [Confetti(T['final'] - 0.1, n=320, seed=21, life=9), Confetti(B(195.95), n=220, seed=25, life=8), Confetti(B(204.08), n=260, seed=22, life=6, burst_from=(W / 2, H + 30)),
        Confetti(T['g'], n=120, seed=23, life=5, burst_from=(W / 2, H + 30)), Confetti(T['reel'], n=200, seed=24, life=6)]

# ---------------------------------------------------------------- cached assets
@functools.lru_cache(maxsize=32)
def card_for(name, small=False, final=False):
    img = photo(name)
    ih, iw = img.shape[:2]
    if V:
        if final: return make_card(img, 680, 800, border=18)
        if small: return make_card(img, 860, 900)
        if iw > ih: return make_card(img, 960, 900)
        return make_card(img, 900, 1150)
    if final: return make_card(img, 640, 780, border=18)
    if small: return make_card(img, 1150, 780)
    if iw > ih: return make_card(img, 1250, 860)
    return make_card(img, 1200, 880)

@functools.lru_cache(maxsize=8)
def bg_for(name):
    return blur_bg(photo(name))

@functools.lru_cache(maxsize=4)
def full_src(name):
    img = photo(name)
    ih, iw = img.shape[:2]
    s = 2200 / max(ih * W / H, iw)  # keep moderate resolution
    return cv2.resize(img, (int(iw * s * 1.0), int(ih * s * 1.0)), interpolation=cv2.INTER_AREA) if s < 1 else img

@functools.lru_cache(None)
def crown():
    return crown_sprite(380)

@functools.lru_cache(None)
def icon(k):
    return {'girim': icon_chalk, 'gamba': icon_pepper, 'gezer': icon_carrot}[k](360)

@functools.lru_cache(None)
def letters_spr():
    out = []
    for ch in 'אבגדהוזחטיכלמנסעפצקרשת':
        f, s, _ = text_masks(ch, F_TITLE, 120, 2, hl_chars='')
        ys, xs = np.where(f > 0.01); f = f[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        out.append(np.pad(f, 6))
    return out

ABC = 'אבגדהוזחטיכלמנסעפצקרשת'

@functools.lru_cache(maxsize=30)
def letter_sprite(ch, size, hl):
    return text_sprite('{' + ch + '}' if hl else ch, size=size, style='gold', hl=True, glow=size // 5)

# ---------------------------------------------------------------- gates (intro)
@functools.lru_cache(None)
def gate_assets():
    # wall with arch cut-out
    SS = 2
    wall = Image.new('RGBA', (W * SS, H * SS), (0, 0, 0, 0))
    g = (vgrad(H * SS, W * SS, [(0, C('f7b6d2')), (0.5, C('e78bb5')), (1, C('b44a80'))]) * 255).astype(np.uint8)
    wall = Image.fromarray(np.dstack([g, np.full(g.shape[:2], 255, np.uint8)]), 'RGBA')
    d = ImageDraw.Draw(wall)
    # brick pattern
    for row in range(0, H * SS, 90 * SS):
        d.line([(0, row), (W * SS, row)], fill=(255, 225, 238, 90), width=3 * SS)
        off = (row // (90 * SS)) % 2 * 120 * SS
        for x in range(-off, W * SS, 240 * SS):
            d.line([(x, row), (x, row + 90 * SS)], fill=(255, 225, 238, 70), width=3 * SS)
    hole = Image.new('L', (W * SS, H * SS), 0); hd = ImageDraw.Draw(hole)
    ax0, ax1, ay = vv(300, 90), vv(1620, 990), vv(470, 520)
    hd.rectangle([ax0 * SS, ay * SS, ax1 * SS, H * SS], fill=255)
    hd.ellipse([ax0 * SS, 60 * SS, ax1 * SS, (ay * 2 - 60) * SS], fill=255)
    # gold trims
    for k, (wid, col) in enumerate([(26, (184, 134, 11, 255)), (16, (255, 222, 120, 255)), (5, (255, 248, 220, 255))]):
        e = 18 + k * 0
        d.arc([(ax0 - e) * SS, (60 - e) * SS, (ax1 + e) * SS, (ay * 2 - 60 + e) * SS], 180, 360, fill=col, width=wid * SS)
        d.line([((ax0 - e) * SS, ay * SS), ((ax0 - e) * SS, H * SS)], fill=col, width=wid * SS)
        d.line([((ax1 + e) * SS, ay * SS), ((ax1 + e) * SS, H * SS)], fill=col, width=wid * SS)
    wall.putalpha(Image.fromarray(255 - np.asarray(hole)))
    wall = wall.resize((W, H), Image.LANCZOS)
    wall_p = pil_rgba(wall)
    cr = crown(); h, w = cr.shape[:2]
    cr2 = cv2.resize(cr, (int(w * 0.62), int(h * 0.62)), interpolation=cv2.INTER_AREA)
    over_np(wall_p, cr2[max(0, cr2.shape[0] - 160):], W // 2 - cr2.shape[1] // 2, 0) if False else None
    # door sprite
    dw, dh = (ax1 - ax0) // 2, H - 60
    door = Image.new('RGBA', (dw * SS, dh * SS)); dd = ImageDraw.Draw(door)
    gg = (vgrad(dh * SS, dw * SS, [(0, C('fff3f8')), (0.5, C('fbd3e4')), (1, C('f0a8c8'))]) * 255).astype(np.uint8)
    door = Image.fromarray(np.dstack([gg, np.full(gg.shape[:2], 255, np.uint8)]), 'RGBA'); dd = ImageDraw.Draw(door)
    def R(x0, y0, x1, y1, **k): dd.rounded_rectangle([x0 * SS, y0 * SS, x1 * SS, y1 * SS], **k)
    R(40, 460, dw - 40, 700, radius=30 * SS, outline=(212, 160, 30, 255), width=10 * SS)
    R(40, 740, dw - 40, dh - 50, radius=30 * SS, outline=(212, 160, 30, 255), width=10 * SS)
    R(60, 480, dw - 60, 680, radius=22 * SS, outline=(255, 236, 170, 255), width=4 * SS)
    R(60, 760, dw - 60, dh - 70, radius=22 * SS, outline=(255, 236, 170, 255), width=4 * SS)
    for cx, cy in [(dw / 2, 580), (dw / 2, 880)]:
        r = 46; dd.ellipse([(cx - r) * SS, (cy - r) * SS, (cx + r) * SS, (cy + r) * SS], fill=(255, 205, 225, 255), outline=(212, 160, 30, 255), width=8 * SS)
        r = 16; dd.ellipse([(cx - r) * SS, (cy - r) * SS, (cx + r) * SS, (cy + r) * SS], fill=(236, 48, 140, 255))
    dd.line([(dw * SS - 3 * SS, 0), (dw * SS - 3 * SS, dh * SS)], fill=(184, 134, 11, 255), width=6 * SS)
    door = door.resize((dw, dh), Image.LANCZOS)
    dl = pil_rgba(door)
    # handle on inner edge
    for y0 in (640,):
        cv2.circle(dl, (dw - 60, y0), 22, (0.96, 0.78, 0.3, 1.0), -1, lineType=cv2.LINE_AA)
        cv2.circle(dl, (dw - 66, y0 - 6), 7, (1, 1, 0.9, 1.0), -1, lineType=cv2.LINE_AA)
    # crowns on upper door section
    c3 = cv2.resize(cr, (int(w * 0.55), int(h * 0.55)), interpolation=cv2.INTER_AREA)
    dlc = dl.copy(); over_np(dlc, c3, dw // 2 - c3.shape[1] // 2, 250)
    dr = dlc[:, ::-1].copy()
    return wall_p, dlc, dr, (ax0, ax1, 60)

def gate_layer(t):
    wall, dl, dr, (ax0, ax1, top) = gate_assets()
    layer = np.zeros((H, W, 4), np.float32)
    th = math.radians(100 * ease((t - 4.6) / 4.4))
    dw, dh = dl.shape[1], dl.shape[0]
    f = 1500.0
    for side in (0, 1):
        spr = dl if side == 0 else dr
        z = dw * math.sin(th); k = f / (f + z)
        cy = top + dh / 2
        if side == 0:
            hx = ax0; fx = ax0 + dw * math.cos(th) * k
            quad = [[hx, top], [fx, cy + (top - cy) * k], [fx, cy + (top + dh - cy) * k], [hx, top + dh]]
        else:
            hx = ax1; fx = ax1 - dw * math.cos(th) * k
            quad = [[fx, cy + (top - cy) * k], [hx, top], [hx, top + dh], [fx, cy + (top + dh - cy) * k]]
        if abs(quad[1][0] - quad[0][0]) < 2: continue
        src = np.array([[0, 0], [dw, 0], [dw, dh], [0, dh]], np.float32)
        M = cv2.getPerspectiveTransform(src, np.array(quad, np.float32))
        wsp = cv2.warpPerspective(spr, M, (W, H), flags=cv2.INTER_LINEAR)
        shade = 1 - 0.45 * math.sin(th)
        wsp[..., :3] *= shade
        a = wsp[..., 3:4]; layer *= (1 - a); layer += wsp
    a = wall[..., 3:4]; layer *= (1 - a); layer += wall
    return layer

def float_letters(img, t, alpha=0.18):
    sp = letters_spr(); r = np.random.default_rng(5)
    n = 24
    xs = r.uniform(0, W, n); vy = r.uniform(-50, -20, n); ph = r.uniform(0, 6.28, n); sc = r.uniform(0.5, 1.2, n); ids = r.integers(0, 22, n)
    y0 = r.uniform(0, H, n)
    for i in range(n):
        s = sp[ids[i]]
        if sc[i] != 1: s = cv2.resize(s, (int(s.shape[1] * sc[i]), int(s.shape[0] * sc[i])))
        x = xs[i] + 30 * math.sin(t * 0.5 + ph[i]); y = (y0[i] + vy[i] * t) % (H + 200) - 100
        add(img, s, x, y, WHITE, alpha * (0.6 + 0.4 * math.sin(t + ph[i])))

# ---------------------------------------------------------------- shot renderers
def shot_u(sh, t):
    a = sh['t0'] - sh['td'] / 2; b = sh['t1'] + 0.5 / 2
    return float(np.clip((t - a) / max(0.1, b - a), 0, 1))

def r_card(sh, t):
    n = sh['src']; u = shot_u(sh, t)
    img = bg_for(n).copy()
    s = 1.0 + 0.05 * u
    if abs(s - 1) > 1e-3:
        M = cv2.getRotationMatrix2D((W / 2, H / 2), 0, s); img = cv2.warpAffine(img, M, (W, H), borderMode=cv2.BORDER_REFLECT)
    ambient(img, t, dust=0.5, bokeh=1.0)
    card = card_for(n, small=sh.get('small', False))
    y0 = sh.get('yaw0', 7)
    yaw = y0 * (1 - 2 * ease(u)) * 0.9
    sc = 0.96 + 0.06 * ease(u)
    if sh.get('bounce'): sc += 0.025 * beat_pulse(t, 9)
    if sh.get('reel'): sc += 0.02 * beat_pulse(t, 8)
    cy = vv(H / 2 + 8, 900) - 14 * (u - 0.5)
    if sh.get('small'): cy = vv(H / 2 + 75, 1060)
    perspective_place(img, card, W / 2, cy, scale=sc, yaw=yaw, pitch=2.5 * math.sin(u * 3.1), roll=0.6 * (1 - 2 * u) * np.sign(y0))
    return img

def r_full(sh, t, src=None):
    if V: return r_card(sh, t)
    n = sh['src']; u = shot_u(sh, t)
    img = full_src(n)
    kb = sh.get('kb')
    if kb: out = kenburns(img, ease(u), **kb)
    elif sh.get('z', True): out = kenburns(img, u, 1.0, 1.09, dx=0.6)
    else: out = kenburns(img, u, 1.09, 1.0, dx=-0.6)
    out = pink_vignette(out, 0.45)
    ambient(out, t, dust=0.45, bokeh=0.4)
    return out

def r_full43(sh, t):
    # 4:3 landscape: shown full-bleed but keep heads -> focal toward top third
    if V: return r_card(sh, t)
    n = sh['src']; u = shot_u(sh, t)
    img = full_src(n)
    z0, z1 = (1.0, 1.06) if sh.get('z', True) else (1.06, 1.0)
    out = kenburns(img, u, z0, z1, dx=0.4, cy=0.42)
    out = pink_vignette(out, 0.45)
    ambient(out, t, dust=0.45, bokeh=0.4)
    return out

_vcache = {}
def vframe(name, idx, size=None):
    d = f'{S}/vframes/{name}'
    nfr = len(os.listdir(d)) if name not in _vcache else _vcache[name]
    _vcache[name] = nfr
    idx = int(min(max(idx, 0), nfr - 1)) + 1
    im = cv2.imread(f'{d}/{idx:05d}.jpg')[..., ::-1].astype(np.float32) / 255
    im = cv2.resize(im, size or (W, H), interpolation=cv2.INTER_CUBIC)
    bl = cv2.GaussianBlur(im, (0, 0), 1.6)
    im = np.clip(im * 1.45 - bl * 0.45, 0, 1)
    return im

def r_video(sh, t):
    n = sh['src']; u = shot_u(sh, t)
    fps_src = 60 if sh.get('slow') else 30
    idx = (t - sh['t0'] + sh.get('off', 0)) * fps_src * sh.get('rate', 1.0)
    if sh.get('slow'): idx = (t - sh['t0']) * 30  # 60fps interpolated frames played at 30 => 0.5x
    if V:
        fr = vframe(n, idx, (1000, 562))
        img = blur_bg(fr)
        ambient(img, t, dust=0.5, bokeh=1.0)
        card = make_card(fr, 1000, 562)
        perspective_place(img, card, W / 2, 900, scale=0.98 + 0.04 * u, yaw=3 * (1 - 2 * u))
        return img
    out = vframe(n, idx)
    s = 1.02 + 0.04 * u
    M = cv2.getRotationMatrix2D((W / 2, H / 2), 0, s); out = cv2.warpAffine(out, M, (W, H), borderMode=cv2.BORDER_REFLECT)
    out = pink_vignette(out, 0.4)
    ambient(out, t, dust=0.4, bokeh=0.3)
    return out

def chalk_strokes(seed=3, n=16):
    r = np.random.default_rng(seed)
    cols = [C('ff8cc6'), C('8fd3ff'), C('ffe27a'), C('a6e3a1'), C('c9a7ff'), C('ffb07a')]
    strokes = []
    for i in range(n):
        x, y = r.uniform(-100, W + 100), r.uniform(-50, H + 50)
        a = r.uniform(0, 6.28); pts = []
        for k in range(40):
            a += r.uniform(-0.25, 0.25); x += math.cos(a) * 28; y += math.sin(a) * 28; pts.append((x, y))
        strokes.append((np.array(pts, np.float32), cols[i % len(cols)], int(r.uniform(16, 30)), r.uniform(0, 0.5)))
    return strokes
CHALK = chalk_strokes()
@functools.lru_cache(None)
def chalk_tex():
    r = np.random.default_rng(9)
    n = r.uniform(0.35, 1.0, (H // 2, W // 2)).astype(np.float32)
    n = cv2.resize(n, (W, H), interpolation=cv2.INTER_NEAREST)
    return n

def r_title(sh, t):
    lt = t - sh['t0']
    img = magic_bg().copy()
    img += rays(t, W / 2, vv(400, 760), 8)[..., None] * C('fff0f8') * 0.45
    float_letters(img, t, 0.12)
    ambient(img, t, dust=0.8, bokeh=0.8)
    big = TS(sh['big'], 330, 'gold')
    bp = ease_back(lt / 0.6, 2.0)
    by = vv(380, 760)
    big2 = shimmer(big, ((lt - 0.8) / 1.4) % 1.0) if lt > 0.8 else big
    over_c(img, big2, W / 2, by, scale=(0.2 + 0.8 * bp) * (1 + 0.03 * beat_pulse(t, 6)), alpha=min(1, lt / 0.2))
    cr = crown(); cp = ease_out((lt - 0.25) / 0.7)
    over_c(img, cr, W / 2, -200 + (by - 265 + 200) * cp, scale=0.62, alpha=min(1, max(0, (lt - 0.25) / 0.25)), rot=4 * math.sin(lt * 2.4))
    spr = TS(sh['line'], 120, 'white')
    tp = ease_back((lt - 0.35) / 0.55)
    over_c(img, spr, W / 2, vv(790, 1230), scale=0.5 + 0.5 * tp, alpha=min(1, max(0, (lt - 0.35) / 0.2)))
    return img

def r_intro(sh, t):
    img = magic_bg().copy()
    glow_k = ease((t - 5.0) / 4.0)
    img += rays(t, W / 2, H / 2, 7)[..., None] * C('fff4fa') * (0.25 + 0.5 * glow_k)
    float_letters(img, t, 0.16)
    ambient(img, t, dust=1.0, bokeh=1.0)
    # big G reveal
    tg = T['g']
    if t >= 26.0:
        # converging sparkles
        n = 46
        for i in range(n):
            a = i * 2.39996 + t * 0.6
            uu = (t - 26.0 - (i % 7) * 0.12) / (tg - 26.0 - 0.3)
            if 0 < uu < 1:
                rr = 950 * (1 - ease_in(uu) ** 0.8)
                add(img, scaled(sparkle_spr, 50 + 20 * (i % 3)), W / 2 + math.cos(a) * rr * vv(1, 0.6), GY + math.sin(a) * rr * vv(0.6, 1), SPK_COLS[i % 3], 0.9)
        if t < tg:
            k = ease((t - 28.0) / (tg - 28.0))
            add(img, scaled(dot_spr, 200 + 500 * k), W / 2, GY, C('fff0f8'), 0.8 * k)
    if t >= tg:
        lt = t - tg
        img += rays(t * 1.5, W / 2, GY, 12)[..., None] * C('ffd6ea') * (0.55 + 0.15 * bar_pulse(t))
        add(img, scaled(dot_spr, 1100), W / 2, GY, C('ff9ccb'), 0.55)
        for li, (key, t0, cx, cy) in enumerate([('{ו}׳', tg, vv(W / 2 + 360, W / 2), vv(GY + 40, 700)), ('{ז}׳', B(31.6), vv(W / 2 - 360, W / 2), vv(GY + 40, 1380))]):
            if t < t0: continue
            l2 = t - t0
            g = TS(key, vv(440, 400), 'gold')
            p = ease_back(l2 / 0.7, 2.2)
            sc = (0.2 + 0.8 * p) * (1 + 0.035 * beat_pulse(t, 6))
            gg = shimmer(g, ((l2 - 1.0) / 1.6) % 1.0) if l2 > 1.0 else g
            over_c(img, gg, cx, cy, scale=sc, alpha=min(1, l2 / 0.15))
            cr = crown(); cp = ease_out((l2 - 0.4) / 0.9)
            cyc = cy - vv(330, 320)
            over_c(img, cr, cx, -220 + (cyc + 220) * cp, scale=0.7, alpha=min(1, max(0, (l2 - 0.4) / 0.3)), rot=4 * math.sin(l2 * 2.2 + li))
    # text sequence
    def show(text_key, t0, t1, cx, cy, anim='pop'):
        if t < t0 - 0.01 or t > t1 + 0.6: return
        spr = TS(*text_key)
        lt = t - t0; a = min(1, lt / 0.25) * (1 - ease((t - t1) / 0.5))
        if anim == 'rtl':
            spr = reveal_rtl(spr, ease(lt / 1.6)); sc = 1
        else:
            sc = 0.5 + 0.5 * ease_back(lt / 0.5)
        over_c(img, spr, cx, cy - 30 * ease((t - t1) / 0.5), scale=sc, alpha=a)
    show(('למדנו את האותיות', 130, 'white', False, F_TITLE, True), B(10.27), B(18.3), W / 2, vv(330, 640))
    for li, (ch, tl) in enumerate(zip(['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳'], [12.25, 13.45, 14.6, 15.8, 17.0])):
        show((ch, vv(250, 230), 'gold', False, F_TITLE, False), B(tl), B(18.3), vv(1600 - li * 320, [800, 300, 800, 300, 550][li]), vv(660, [900, 900, 1200, 1200, 1500][li]))
    show(('ועכשיו הגיעה תורן', 130, 'white', False, F_TITLE, True), B(18.9), B(28.6), W / 2, vv(400, 800), 'rtl')
    show(('של האותיות...', 150, 'white', False, F_TITLE, True), B(21.0), B(28.6), W / 2, vv(600, 1000), 'rtl')
    # gates on top
    if t < 11.2:
        layer = gate_layer(t)
        if t > 9.0:
            k = ease_in((t - 9.0) / 2.0); s = 1 + 2.6 * k
            M = cv2.getRotationMatrix2D((W / 2, H * 0.62), 0, s)
            layer = cv2.warpAffine(layer, M, (W, H), flags=cv2.INTER_LINEAR)
            layer *= (1 - ease((t - 10.2) / 1.0))
        if t > 4.6:  # light spilling through the gap
            gap = ease((t - 4.6) / 4.4)
            add(img, scaled(dot_spr, 300 + 1400 * gap), W / 2, H * 0.6, WHITE, 0.5 * gap)
        a = layer[..., 3:4]; img = img * (1 - a) + layer[..., :3]
        if t < 4.6:
            # sparkles sweeping over closed gates
            add(img, scaled(sparkle_spr, 120), vv(300, 90) + (t / 4.6) * vv(1320, 900), 300 + 40 * math.sin(t * 2), WHITE, 0.9)
    # fade in from black only first 1.2s
    if t < 1.2: img = img * ease(t / 1.2) + C('fff0f6') * (1 - ease(t / 1.2))
    return img

def ornate_frame(card):
    h, w = card.shape[:2]
    out = card.copy()
    # pearl beads around the card
    M = 70
    x0, y0, x1, y1 = M - 22, M - 22, w - M + 22, h - M + 22
    per = 2 * ((x1 - x0) + (y1 - y0)); n = int(per / 34)
    for i in range(n):
        d = i * per / n
        if d < x1 - x0: x, y = x0 + d, y0
        elif d < (x1 - x0) + (y1 - y0): x, y = x1, y0 + d - (x1 - x0)
        elif d < 2 * (x1 - x0) + (y1 - y0): x, y = x1 - (d - (x1 - x0) - (y1 - y0)), y1
        else: x, y = x0, y1 - (d - 2 * (x1 - x0) - (y1 - y0))
        col = (1.0, 0.86, 0.93, 1.0) if i % 2 else (0.98, 0.8, 0.35, 1.0)
        cv2.circle(out, (int(x), int(y)), 10, col, -1, lineType=cv2.LINE_AA)
        cv2.circle(out, (int(x) - 3, int(y) - 3), 3, (1, 1, 1, 1), -1, lineType=cv2.LINE_AA)
    return out

@functools.lru_cache(None)
def final_card(n):
    return ornate_frame(make_card(photo(n), 480, 660, border=16))

def r_final(sh, t):
    lt = t - F0
    img = magic_bg().copy()
    img += rays(t, W / 2, vv(430, 640), 5)[..., None] * C('fff0f8') * 0.45
    float_letters(img, t, 0.12)
    ambient(img, t, dust=1.0, bokeh=1.0)
    p = ease_out(lt / 1.2)
    cy = vv(440, 640)
    for k, (n, cx, d) in enumerate([('0105', vv(W / 2 + 510, W / 2 + 255), 1), ('0106', vv(W / 2 - 510, W / 2 - 255), -1)]):
        sc = vv(0.95, 0.82)
        perspective_place(img, final_card(n), cx, cy + 30 * (1 - p), scale=sc * (0.85 + 0.15 * p) + 0.01 * math.sin(lt * 1.3 + k),
                          yaw=-d * 12 * (1 - p) + 2.5 * math.sin(lt * 0.6 + k), pitch=1.5 * math.sin(lt * 0.5))
        cr = crown(); cp = ease_back((lt - 0.6 - 0.3 * k) / 0.8)
        over_c(img, cr, cx, cy - vv(390, 300) + 6 * math.sin(lt * 2 + k), scale=vv(0.5, 0.42) * max(0.01, cp),
               alpha=min(1, max(0, (lt - 0.6 - 0.3 * k) / 0.2)), rot=3 * math.sin(lt * 1.7 + k))
    def show(key, t0, cx, cy, shim=False):
        if t < t0: return
        l = t - t0; spr = TS(*key)
        if shim: spr = shimmer(spr, ((l - 1.0) / 2.4) % 1.0) if l > 1.0 else spr
        over_c(img, spr, cx, cy, scale=(0.4 + 0.6 * ease_back(l / 0.6)) * (1 + 0.012 * beat_pulse(t)), alpha=min(1, l / 0.2))
    xa, xm = vv(W / 2 + 510, W / 2 + 255), vv(W / 2 - 510, W / 2 - 255)
    show(('ליבי רחל', vv(130, 92), 'gold', False, F_TITLE, True), F0 + 1.6, xa, vv(860, 1080), True)
    show(('מלכת האות {ו}׳', vv(72, 60), 'white', False, F_TITLE, True), F0 + 2.4, xa, vv(965, 1175))
    show(('בתיה', vv(130, 110), 'gold', False, F_TITLE, True), F0 + 3.2, xm, vv(860, 1080), True)
    show(('מלכת האות {ז}׳', vv(72, 60), 'white', False, F_TITLE, True), F0 + 4.0, xm, vv(965, 1175))
    if not V:
        over_c(img, crown(), W / 2, 250 + 8 * math.sin(lt * 2), scale=0.8 * max(0.01, ease_back((lt - 1.2) / 0.8)), alpha=min(1, max(0, (lt - 1.2) / 0.2)))
    show(('כל הכבוד', vv(92, 110), 'gold', False, F_TITLE, True), F0 + 6.3, W / 2, vv(500, 1420), True)
    show(('למלכות שלנו!', vv(92, 110), 'gold', False, F_TITLE, True), F0 + 7.1, W / 2, vv(640, 1560), True)
    return img

COLLAGE = ['%04d' % i for i in range(101, 121)]
@functools.lru_cache(maxsize=40)
def polaroid(n):
    return make_card(photo(n), 300, 250, border=10, radius=14, frame='white')

def r_collage(sh, t):
    lt = t - sh['t0']; dur = sh['t1'] - sh['t0']
    img = magic_bg().copy()
    img += rays(t, W / 2, H / 2, 5)[..., None] * C('fff0f8') * 0.3
    ambient(img, t, dust=0.8, bokeh=1.0)
    r = np.random.default_rng(42)
    order = r.permutation(len(COLLAGE)); rots = r.uniform(-9, 9, len(COLLAGE)); jit = r.uniform(-18, 18, (len(COLLAGE), 2))
    cam = 1.0 + 0.06 * lt / dur
    for slot, idx in enumerate(order):
        n = COLLAGE[idx]
        if V:
            col, row = slot % 4, slot // 4
            x = 160 + col * 255 + (row % 2) * 25 - 12 + jit[slot, 0]; y = 300 + row * 215 + jit[slot, 1]
        else:
            col, row = slot % 7, slot // 7
            x = 210 + col * 250 + (row % 2) * 40 + jit[slot, 0]; y = 165 + row * 250 + jit[slot, 1]
        x = W / 2 + (x - W / 2) * cam; y = H / 2 + (y - H / 2) * cam
        t_in = 0.2 + slot * 0.39474 * 0.75  # land on half-beats... spread over ~8.5s
        u = (lt - t_in) / 0.55
        if u < 0: continue
        e = ease_back(u, 1.4)
        fx, fy = (W / 2 + (x - W / 2) * 3.2, -400) if slot % 2 else (W + 400, H / 2 + (y - H / 2) * 3)
        px, py = fx + (x - fx) * e, fy + (y - fy) * e
        over_c(img, polaroid(n), px, py, scale=0.62 * cam * (1.4 - 0.4 * min(1, e)), rot=rots[slot] + 40 * (1 - min(1, e)), alpha=min(1, u * 3))
    cr = crown(); cp = ease_back((lt - 9.2) / 0.8)
    if lt > 9.2:
        add(img, scaled(dot_spr, 900), W / 2, H / 2, C('fff0f8'), 0.55 * min(1, (lt - 9.2) / 0.6))
        over_c(img, cr, W / 2, H / 2, scale=1.1 * max(0.01, cp), alpha=min(1, (lt - 9.2) / 0.2), rot=3 * math.sin(lt * 2))
    return img

@functools.lru_cache(maxsize=48)
def mini_card(n, bw, bh):
    return make_card(photo(n), bw, bh, border=12, radius=26)

def gold_frame(img, t):
    m = 26; k = 0.55 + 0.25 * beat_pulse(t, 5)
    ov = np.zeros_like(img)
    cv2.rectangle(ov, (m, m), (W - m, H - m), (1.0, 0.85, 0.45), 5, cv2.LINE_AA)
    ov = cv2.GaussianBlur(ov, (0, 0), 3) * 1.6 + ov
    img += ov * k
    rr = np.random.default_rng(int(t * 30) // 4)
    for i in range(10):  # twinkles running along the frame
        q = (t * 0.12 + i / 10) % 1.0; per = 2 * (W + H) - 8 * m; d = q * per
        if d < W - 2 * m: x, y = m + d, m
        elif d < W - 2 * m + H - 2 * m: x, y = W - m, m + d - (W - 2 * m)
        elif d < 2 * (W - 2 * m) + H - 2 * m: x, y = W - m - (d - (W - 2 * m) - (H - 2 * m)), H - m
        else: x, y = m, H - m - (d - 2 * (W - 2 * m) - (H - 2 * m))
        add(img, scaled(sparkle_spr, 46 + 20 * (i % 3)), x, y, SPK_COLS[i % 3], 0.9)

def r_fv(sh, t):
    n = sh['src']; u = shot_u(sh, t)
    img = full_src(n); ih, iw = img.shape[:2]
    if iw > ih and V:
        return r_card(sh, t)
    cx, cy, z0, z1 = FOC.get(n, (.5, .5, 1.0, 1.12))
    z = z0 + (z1 - z0) * ease(u) + 0.015 * beat_pulse(t, 8)
    out = kenburns(img, 1.0, z, z, cx=cx, cy=cy)
    out = pink_vignette(out, 0.35)
    ambient(out, t, dust=1.0, bokeh=0.5)
    gold_frame(out, t)
    return out

def _bg(t):
    img = magic_bg().copy()
    img += rays(t, W / 2, H / 2, 6)[..., None] * C('fff0f8') * 0.4
    float_letters(img, t, 0.12)
    ambient(img, t, dust=1.0, bokeh=1.0)
    return img

def r_duo(sh, t):
    lt = t - sh['t0']; a, b = sh['src']; img = _bg(t)
    pa, pb = photo(a), photo(b)
    port = pa.shape[0] > pa.shape[1] and pb.shape[0] > pb.shape[1]
    low = 90 if sh.get('low') else 0
    if port:
        ca, cb = mini_card(a, 500, 880), mini_card(b, 500, 880)
        pos = [(W / 2 + 262, 880 + low, 1), (W / 2 - 262, 880 + low, -1)]
    else:
        ca, cb = mini_card(a, 980, 620), mini_card(b, 980, 620)
        pos = [(W / 2, 600 + low, 1), (W / 2, 1180 + low, -1)]
    for k, (c, (x, y, d)) in enumerate(zip([ca, cb], pos)):
        e = ease_back((lt - 0.12 * k) / 0.55, 1.6)
        if lt - 0.12 * k < 0: continue
        fx = x + d * W * 0.9 * (1 - min(1, e))
        sc = (1 + 0.02 * beat_pulse(t, 8)) * (1 + 0.04 * lt / 3)
        over_c(img, c, fx, y, scale=sc, rot=d * (3 * math.sin(lt * 1.5 + k) + 14 * (1 - min(1, e))))
    return img

def r_trio(sh, t):
    lt = t - sh['t0']; img = _bg(t)
    low = 90 if sh.get('low') else 0
    L = [(sh['src'][0], W / 2 + 300, 930 + low, 8, 0.74), (sh['src'][2], W / 2 - 300, 930 + low, -8, 0.74), (sh['src'][1], W / 2, 860 + low, 0, 1.0)]
    for k, (n, x, y, r, s) in enumerate(L):
        if lt - 0.15 * k < 0: continue
        e = ease_back((lt - 0.15 * k) / 0.5, 1.8)
        c = mini_card(n, 560, 980) if photo(n).shape[0] > photo(n).shape[1] else mini_card(n, 760, 560)
        over_c(img, c, x, y + 260 * (1 - min(1, e)), scale=s * max(0.05, e) * (1 + 0.02 * beat_pulse(t, 8)),
               rot=r + 2.5 * math.sin(lt * 1.6 + k), alpha=min(1, (lt - 0.15 * k) / 0.15))
    return img

RENDER = dict(fv=r_fv, duo=r_duo, trio=r_trio, collage=r_collage, card=r_card, full=r_full, full43=r_full43, video=r_video, title=r_title, intro=r_intro, final=r_final)

# ---------------------------------------------------------------- transitions
def transition(kind, A, Bf, p, t):
    pe = ease(p)
    if kind == 'flash':
        out = A * (1 - pe) + Bf * pe
        bell = math.exp(-((p - 0.5) / 0.22) ** 2)
        return out * (1 - 0.5 * bell) + (C('fff2f8') * 1.0) * 0.75 * bell
    if kind == 'zoom':
        s1 = 1 + 0.35 * pe; s2 = 0.82 + 0.18 * pe
        Ma = cv2.getRotationMatrix2D((W / 2, H / 2), 0, s1); Mb = cv2.getRotationMatrix2D((W / 2, H / 2), 0, s2)
        a = cv2.warpAffine(A, Ma, (W, H), borderMode=cv2.BORDER_REFLECT)
        b = cv2.warpAffine(Bf, Mb, (W, H), borderMode=cv2.BORDER_REFLECT)
        bell = math.exp(-((p - 0.5) / 0.25) ** 2)
        return (a * (1 - pe) + b * pe) * (1 - 0.25 * bell) + C('ffe6f2') * 0.3 * bell
    if kind == 'whip':
        off = pe * W
        Ma = np.float32([[1, 0, -off], [0, 1, 0]]); Mb = np.float32([[1, 0, W - off], [0, 1, 0]])
        a = cv2.warpAffine(A, Ma, (W, H), borderMode=cv2.BORDER_REFLECT)
        b = cv2.warpAffine(Bf, Mb, (W, H), borderMode=cv2.BORDER_REFLECT)
        m = (XX < (W - off)).astype(np.float32)[..., None]
        out = a * m + b * (1 - m)
        k = int(4 + 110 * math.sin(math.pi * p))
        out = cv2.blur(out, (k, 1))
        return out
    if kind == 'wipe':
        d = (XX * 0.8 + YY * 0.6) / (W * 0.8 + H * 0.6)
        e = pe * 1.3 - 0.15
        m = np.clip((e - d) / 0.06, 0, 1)[..., None]
        out = A * (1 - m) + Bf * m
        edge = np.exp(-((d - e) / 0.012) ** 2)[..., None]
        return out + edge * C('ffe9a8') * 0.9
    if kind == 'iris':
        r = np.sqrt((XX - W / 2) ** 2 + (YY - H / 2) ** 2) / 1102
        e = pe * 1.05
        m = np.clip((e - r) / 0.02, 0, 1)[..., None]
        out = A * (1 - m) + Bf * m
        ring = np.exp(-((r - e) / 0.012) ** 2)[..., None]
        return out + ring * GOLD_L * 1.1
    return A * (1 - pe) + Bf * pe

def base_frame(t):
    # find active shot
    i = 0
    for k, sh in enumerate(SH):
        if sh['t0'] <= t: i = k
    sh = SH[i]
    if i > 0 and sh['tr'] and t < sh['t0'] + sh['td'] / 2:
        prev = SH[i - 1]; p = (t - (sh['t0'] - sh['td'] / 2)) / sh['td']
        return transition(sh['tr'], RENDER[prev['kind']](prev, t), RENDER[sh['kind']](sh, t), p, t)
    if i + 1 < len(SH):
        nx = SH[i + 1]
        if nx['tr'] and t >= nx['t0'] - nx['td'] / 2:
            p = (t - (nx['t0'] - nx['td'] / 2)) / nx['td']
            return transition(nx['tr'], RENDER[sh['kind']](sh, t), RENDER[nx['kind']](nx, t), p, t)
    return RENDER[sh['kind']](sh, t)

def overlays(img, t):
    # scene labels
    for t0, t1, lab in LABELS:
        if t0 - 0.2 <= t <= t1:
            a = min(1, (t - t0 + 0.2) / 0.4) * (1 - ease((t - (t1 - 0.3)) / 0.3))
            spr_l = TS(lab, 56, 'gold', True, F_TITLE, True); over_c(img, spr_l, vv(W - 40 - spr_l.shape[1] / 2, W / 2), vv(92, 215), alpha=a)
    for e in TXT:
        if e['t0'] <= t <= e['t1'] + 0.45:
            spr = TS(*e['key']); lt = t - e['t0']
            a = min(1, lt / 0.25) * (1 - ease((t - e['t1']) / 0.45))
            sc = 1.0
            if e['anim'] == 'pop': sc = 0.55 + 0.45 * ease_back(lt / 0.5)
            elif e['anim'] == 'rtl': spr = reveal_rtl(spr, ease(lt / 1.3))
            if e['shim'] and lt > 0.8: spr = shimmer(spr, ((lt - 0.8) / 2.0) % 1.0)
            over_c(img, spr, e['cx'], e['cy'], scale=sc, alpha=a)
    # alphabet parade
    if T['abc'] - 0.2 <= t <= T['together'] + 0.3:
        fade = 1 - ease((t - T['together']) / 0.3)
        for i, ch in enumerate(ABC):
            ti = 138.0 + i * 0.5 if i < 10 else 143.0 + (i - 10) * 0.417
            if t < ti: continue
            lt = t - ti
            if V:
                row, j = i // 8, i % 8
                x = W - 90 - j * 128 - (64 if row == 2 else 0); y = 250 + row * 112
            else:
                row = 0 if i < 11 else 1
                j = i if i < 11 else i - 11
                x = W - 150 - j * 160 - (80 if row else 0); y = 95 + row * 120
            hl = ch in 'וז'
            size = vv(100, 92)
            spr = letter_sprite(ch, size, hl)
            sc = 0.3 + 0.7 * ease_back(lt / 0.4)
            if hl:
                big = math.exp(-max(0, lt - 0.3) * 1.2)
                sc *= 1 + 1.4 * big * ease(lt / 0.3)
                y += vv(260, 330) * big * ease(lt / 0.3); x += (W / 2 + (vv(170, 150) if ch == 'ו' else -vv(170, 150)) - x) * big * ease(lt / 0.3)
            over_c(img, spr, x, y, scale=sc, alpha=min(1, lt / 0.15) * fade)
    for b in BURSTS: b.draw(img, t)
    for c in CONF: c.draw(img, t)
    # end: fade to pearl light
    if t > DUR - 1.3:
        k = ease((t - (DUR - 1.3)) / 1.3)
        img[:] = img * (1 - k) + C('fff0f6') * k
    return img

BURSTS.append(Burst(B(140.0), W / 2, vv(95 + 260, 250 + 330), n=60, speed=900, life=1.4, seed=31))

def frame(t):
    img = base_frame(t)
    img = overlays(img, t)
    return np.clip(img, 0, 1)

# ---------------------------------------------------------------- main
if __name__ == '__main__':
    mode = sys.argv[1]
    if mode == 'still':
        out = sys.argv[2]
        for ts in sys.argv[3:]:
            t = float(ts)
            im = (frame(t) * 255).astype(np.uint8)
            cv2.imwrite(f'{out}/f_{t:07.2f}.jpg', im[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 88])
    elif mode == 'chunk':
        f0, f1, path = int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
        p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS),
                              '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-pix_fmt', 'yuv420p',
                              '-x264-params', 'keyint=60', path], stdin=subprocess.PIPE)
        import time; st = time.time()
        for fi in range(f0, f1):
            im = (frame(fi / FPS) * 255 + 0.5).astype(np.uint8)
            p.stdin.write(im.tobytes())
            if (fi - f0) % 150 == 0:
                print(f'[{f0}] {fi - f0}/{f1 - f0} {time.time() - st:.0f}s', flush=True)
        p.stdin.close(); p.wait()
    elif mode == 'shots':
        for sh in SH: print(f"{sh['t0']:7.2f}-{sh['t1']:7.2f} {sh['kind']:7s} {sh['src']} {sh['tr']}")
