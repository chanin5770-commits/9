#!/usr/bin/env python3
"""Render the vertical 9:16 ad for יהושע משכנתאות from the storyboard panels.

Usage:
  python3 tools/render.py                 # full video -> dist/yehoshua-lifnei-shechotmim.mp4
  python3 tools/render.py --stills 3,20   # single frames to dist/stills for checking

Everything (text, layout, music) is drawn here, so the Hebrew stays sharp and the
phone number is exact. Edit SCENES below to change wording or timing.
"""
import math, os, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = lambda *p: os.path.join(ROOT, 'assets', *p)
DIST = os.path.join(ROOT, 'dist')
W, H, FPS = 1080, 1920, 30
XF = 0.6  # crossfade seconds

NAVY = (11, 37, 66)
NAVY_D = (6, 22, 42)
GREEN = (126, 217, 87)
GREEN_D = (59, 176, 42)
WHITE = (255, 255, 255)
INK = (14, 40, 70)
PHONE = '054-595-9962'

_fonts = {}
def F(size, w=700):
    k = (size, w)
    if k not in _fonts:
        _fonts[k] = ImageFont.truetype(A('fonts', f'Heebo-{w}.ttf'), size)
    return _fonts[k]

# ---------------------------------------------------------------- scenes
# kind: story | question | message | end
SCENES = [
    dict(p=1, d=6.0, kind='story', top='רוכשים דירה?',
         say='נראה לי שמצאנו את הדירה שלנו!', who=None),
    dict(p=3, d=6.0, kind='story', top='לפני שחותמים על העסקה…',
         say='רגע… כמה אנחנו באמת יכולים לקחת על עצמנו?', who=None),
    dict(p=4, d=5.5, kind='question', n=1, q='כמה הון עצמי באמת נדרש?'),
    dict(p=5, d=6.0, kind='story', top=None,
         say='בואו נתחיל ממה שיש לכם ומעלות העסקה כולה.', who='יהושע'),
    dict(p=6, d=5.5, kind='question', n=2, q='מה ההחזר החודשי שמתאים למשפחה?'),
    dict(p=7, d=6.0, kind='story', top='מתכננים לפי החיים שלכם',
         say='נבדוק מה יהיה לכם נוח לשלם גם אחרי שנכנסים לבית.', who='יהושע'),
    dict(p=8, d=5.5, kind='story', top=None,
         say='וחוץ ממחיר הדירה… מה עוד צריך לחשב?', who=None),
    dict(p=9, d=5.5, kind='question', n=3, q='אילו הוצאות נוספות צריך להביא בחשבון?'),
    dict(p=10, d=6.5, kind='story', chips=['הון עצמי', 'החזר חודשי', 'הוצאות נוספות'],
         say='כשבודקים את הכול מראש, אפשר לקבל החלטות מתוך הבנה וביטחון.', who='יהושע'),
    dict(p=2, d=4.5, kind='story', top='המפתח לבית מתחיל בתכנון', say=None),
    dict(p=11, d=5.0, kind='story', top='המפתח לבית מתחיל בתכנון',
         say='הדרך לבית מתחילה בתכנון נכון.', who=None),
    dict(p=12, d=5.0, kind='message',
         lines=['מתכננים לקנות דירה?', 'בואו נעשה סדר יחד,', 'עוד לפני שמתחייבים.']),
    dict(p=None, d=7.5, kind='end'),
]
t = 0.0
for s in SCENES:
    s['t0'] = t
    t += s['d'] - XF
SCENES[-1]['t1'] = TOTAL = SCENES[-1]['t0'] + SCENES[-1]['d']
for i, s in enumerate(SCENES):
    s['t1'] = s['t0'] + s['d']

# ---------------------------------------------------------------- helpers
def ease(x):
    x = max(0.0, min(1.0, x))
    return 1 - (1 - x) ** 3

def text_w(txt, font):
    return font.getlength(txt, direction='rtl')

def wrap(txt, font, maxw):
    words, lines, cur = txt.split(' '), [], ''
    for w_ in words:
        cand = (cur + ' ' + w_).strip()
        if text_w(cand, font) <= maxw or not cur:
            cur = cand
        else:
            lines.append(cur); cur = w_
    lines.append(cur)
    if len(lines) == 2:  # balance two lines instead of leaving one word alone
        best = None
        for k in range(1, len(words)):
            a, b = ' '.join(words[:k]), ' '.join(words[k:])
            m = max(text_w(a, font), text_w(b, font))
            if m <= maxw and (best is None or m < best[0]):
                best = (m, [a, b])
        if best: lines = best[1]
    return lines

def rtl(d, xy, txt, font, fill, anchor='ma', **kw):
    d.text(xy, txt, font=font, fill=fill, anchor=anchor, direction='rtl', **kw)

def rounded(size, r, fill):
    im = Image.new('RGBA', size, (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), r, fill=fill)
    return im

def mask_round(size, r):
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), r, fill=255)
    return m

def shadow(size, r, blur=28, alpha=150):
    pad = blur * 3
    im = Image.new('RGBA', (size[0] + 2 * pad, size[1] + 2 * pad), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle((pad, pad + 14, pad + size[0], pad + size[1] + 14), r, fill=(0, 8, 20, alpha))
    return im.filter(ImageFilter.GaussianBlur(blur)), pad

def with_alpha(im, a):
    if a >= 1: return im
    im = im.copy()
    im.putalpha(im.getchannel('A').point(lambda v: int(v * a)))
    return im

def gradient(w, h, c0, c1):
    y = np.linspace(0, 1, h)[:, None, None]
    arr = (np.array(c0) * (1 - y) + np.array(c1) * y).repeat(w, 1)
    return Image.fromarray(arr.astype(np.uint8), 'RGB')

# ---------------------------------------------------------------- assets
def load_panel(n):
    im = Image.open(A('panels', f'p{n:02d}.png')).convert('RGB')
    big = im.resize((im.width * 4, im.height * 4), Image.LANCZOS)
    return big.filter(ImageFilter.UnsharpMask(radius=3, percent=60, threshold=2))

PANELS = {s['p']: load_panel(s['p']) for s in SCENES if s['p']}
LOGO = Image.open(A('logo-crop.png')).convert('RGB')
PHOTO = Image.open(A('yehoshua-photo.png')).convert('RGB')
BASE = gradient(W, H, NAVY, NAVY_D)

CARD_W = 880
CARD_X = (W - CARD_W) // 2
CARD_Y = 440
CARD_R = 40

def bg_for(panel):
    small = panel.resize((W // 8, H // 8), Image.BILINEAR) if panel is not None else None
    bg = BASE.copy()
    if small is not None:
        blur = small.filter(ImageFilter.GaussianBlur(6)).resize((W, H), Image.BILINEAR)
        bg = Image.blend(bg, blur, 0.28)
    # soft green swoosh bottom-left like the brand art
    sw = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(sw).ellipse((-700, H - 330, W + 300, H + 900), fill=GREEN_D + (70,))
    ImageDraw.Draw(sw).ellipse((-500, H - 230, W + 600, H + 1000), fill=NAVY_D + (255,))
    bg = bg.convert('RGBA'); bg.alpha_composite(sw)
    return bg

BGS = {}
for s in SCENES:
    BGS[id(s)] = bg_for(PANELS.get(s['p']))

# small brand mark on every story scene
LOGO_SMALL = LOGO.resize((int(LOGO.width * 0.95), int(LOGO.height * 0.95)), Image.LANCZOS).convert('RGBA')
LOGO_SMALL.putalpha(mask_round(LOGO_SMALL.size, 14))

# ---------------------------------------------------------------- layers
def draw_card(frame, panel, lt, dur, y=CARD_Y, w=CARD_W, zoom_dir=1):
    h = int(w * panel.height / panel.width)
    # slow Ken Burns zoom
    z = 1.0 + 0.07 * (lt / dur if zoom_dir > 0 else 1 - lt / dur)
    cw, ch = panel.width / z, panel.height / z
    cx = panel.width / 2 + (panel.width - cw) * 0.15 * math.sin(lt / dur * math.pi / 2)
    cy = panel.height / 2
    crop = panel.crop((int(cx - cw / 2), int(cy - ch / 2), int(cx + cw / 2), int(cy + ch / 2)))
    crop = crop.resize((w, h), Image.BILINEAR)
    sh, pad = shadow((w, h), CARD_R)
    x = (W - w) // 2
    frame.alpha_composite(sh, (x - pad, y - pad))
    frame.paste(crop, (x, y), mask_round((w, h), CARD_R))
    # green accent bar under the card (from the poster)
    ImageDraw.Draw(frame).rounded_rectangle((x + 60, y + h + 14, x + w - 60, y + h + 22), 4, fill=GREEN)
    return y + h

def text_layer(frame, build, a, dy):
    """build(draw) draws onto a transparent layer; fade+rise it in."""
    if a <= 0: return
    lay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    build(ImageDraw.Draw(lay), lay)
    lay = with_alpha(lay, a)
    frame.alpha_composite(lay, (0, int(dy)))

def caption_box(d, lay, txt, who, y):
    f = F(50, 700)
    lines = wrap(txt, f, 860)
    lh = 68
    bh = len(lines) * lh + 56
    box = rounded((960, bh), 30, (255, 255, 255, 240))
    lay.alpha_composite(box, (60, y))
    if who:
        tag_f = F(34, 800)
        tw = int(text_w(who, tag_f)) + 48
        tag = rounded((tw, 54), 27, GREEN + (255,))
        lay.alpha_composite(tag, (W - 60 - 30 - tw, y - 30))
        rtl(d, (W - 60 - 30 - tw / 2, y - 3), who, tag_f, INK, anchor='mm')
    for i, ln in enumerate(lines):
        rtl(d, (W // 2, y + 30 + i * lh), ln, f, INK)

def top_title(d, txt, y=275):
    f = F(84, 900) if text_w(txt, F(84, 900)) < 960 else F(66, 900)
    rtl(d, (W // 2, y), txt, f, WHITE, anchor='mm')

def question_bar(d, lay, n, q, y):
    f = F(52, 800)
    lines = wrap(q, f, 700)
    bh = max(150, len(lines) * 70 + 60)
    lay.alpha_composite(rounded((960, bh), 32, (248, 250, 252, 255)), (60, y))
    nb = rounded((150, bh), 32, GREEN + (255,))
    lay.alpha_composite(nb, (W - 60 - 150, y))
    ImageDraw.Draw(lay).rectangle((W - 60 - 150, y, W - 60 - 120, y + bh), fill=GREEN)
    rtl(d, (W - 60 - 75, y + bh / 2), str(n), F(96, 900), WHITE, anchor='mm')
    for i, ln in enumerate(lines):
        rtl(d, (W - 60 - 150 - 36, y + bh / 2 + (i - (len(lines) - 1) / 2) * 70), ln, f, INK, anchor='rm')

def progress(d, n, y=360):
    for i in range(3):
        x = W // 2 + (1 - i) * 56
        on = (i + 1) <= n
        d.rounded_rectangle((x - 22, y - 7, x + 22, y + 7), 7, fill=GREEN if on else (255, 255, 255, 90))

# ---------------------------------------------------------------- scene renderers
def render_scene(s, lt):
    fr = BGS[id(s)].copy()
    kind = s['kind']
    if kind in ('story', 'question'):
        fr.alpha_composite(LOGO_SMALL, (W - LOGO_SMALL.width - 60, 70))
        bottom = draw_card(fr, PANELS[s['p']], lt, s['d'], y=CARD_Y if kind == 'story' else 420,
                           w=CARD_W if kind == 'story' else 820)
        a1, a2 = ease((lt - 0.25) / 0.6), ease((lt - 0.7) / 0.6)
        if kind == 'story':
            if s.get('top'):
                text_layer(fr, lambda d, l: top_title(d, s['top']), a1, (1 - a1) * 30)
            if s.get('chips'):
                def chips(d, l):
                    f = F(44, 800)
                    ws = [int(text_w(c, f)) + 56 for c in s['chips']]
                    gap = 22
                    x = W // 2 + (sum(ws) + gap * 2) // 2
                    for i, (c, w_) in enumerate(zip(s['chips'], ws)):
                        ai = ease((lt - 0.25 - i * 0.35) / 0.4)
                        if ai <= 0: continue
                        l.alpha_composite(rounded((w_, 84), 42, GREEN + (int(255 * ai),)), (x - w_, 233))
                        rtl(d, (x - w_ / 2, 275), c, f, INK + (int(255 * ai),), anchor='mm')
                        x -= w_ + gap
                text_layer(fr, chips, 1, 0)
            if s.get('say'):
                text_layer(fr, lambda d, l: caption_box(d, l, s['say'], s.get('who'), bottom + 60), a2, (1 - a2) * 40)
        else:
            text_layer(fr, lambda d, l: (rtl(d, (W // 2, 285), '3 שאלות שחייבים לבדוק', F(58, 800), GREEN, anchor='mm'),
                                         progress(d, s['n'])), a1, 0)
            text_layer(fr, lambda d, l: question_bar(d, l, s['n'], s['q'], bottom + 60), a2, (1 - a2) * 40)
    elif kind == 'message':
        # brand panel (house mark) as a big soft card, the line arrives word by word
        p = PANELS[s['p']]
        p = p.crop((0, int(p.height * 0.02), p.width, int(p.height * 0.50)))  # just the house mark
        z = 1 + 0.06 * lt / s['d']
        side = int(W * 0.9 * z)
        hm = p.resize((side, int(side * p.height / p.width)), Image.LANCZOS).convert('RGBA')
        yy = np.minimum(np.arange(hm.height), hm.height - 1 - np.arange(hm.height)) / (hm.height * 0.22)
        xx = np.minimum(np.arange(hm.width), hm.width - 1 - np.arange(hm.width)) / (hm.width * 0.18)
        fade = Image.fromarray((255 * np.clip(np.minimum(yy[:, None], xx[None, :]), 0, 1)).astype(np.uint8), 'L')
        hm.putalpha(fade)
        hm = with_alpha(hm, ease(lt / 0.8))
        fr.alpha_composite(hm, ((W - side) // 2, 420 - int(hm.height * (z - 1) / 2)))
        for i, ln in enumerate(s['lines']):
            ai = ease((lt - 0.4 - i * 0.7) / 0.6)
            f = F(84, 900) if i == 0 else F(70, 700)
            col = GREEN if i == 0 else WHITE
            text_layer(fr, lambda d, l, ln=ln, f=f, col=col, i=i: rtl(d, (W // 2, 1300 + i * 105), ln, f, col, anchor='mm'),
                       ai, (1 - ai) * 30)
    elif kind == 'end':
        render_end(fr, lt)
    return fr

def render_end(fr, lt):
    a = lambda d0: ease((lt - d0) / 0.6)
    # logo
    lg = LOGO.resize((LOGO.width * 2, LOGO.height * 2), Image.LANCZOS).convert('RGBA')
    lg.putalpha(mask_round(lg.size, 24))
    text_layer(fr, lambda d, l: l.alpha_composite(lg, ((W - lg.width) // 2, 150)), a(0.1), (1 - a(0.1)) * 20)
    # photo in a rounded card with green accent
    ph = PHOTO.resize((int(PHOTO.width * 1.45), int(PHOTO.height * 1.45)), Image.LANCZOS).convert('RGBA')
    ph.putalpha(mask_round(ph.size, 34))
    def photo(d, l):
        x, y = (W - ph.width) // 2, 470
        sh, pad = shadow(ph.size, 34)
        l.alpha_composite(sh, (x - pad, y - pad))
        l.alpha_composite(ph, (x, y))
        d.rounded_rectangle((x + 40, y + ph.height + 12, x + ph.width - 40, y + ph.height + 20), 4, fill=GREEN)
    text_layer(fr, photo, a(0.35), (1 - a(0.35)) * 30)
    def name(d, l):
        rtl(d, (W // 2, 1150), 'יהושע דקל פנר', F(78, 900), WHITE, anchor='mm')
        rtl(d, (W // 2, 1235), 'יועץ משכנתאות', F(54, 500), GREEN, anchor='mm')
    text_layer(fr, name, a(0.7), (1 - a(0.7)) * 25)
    def cta(d, l):
        btn = Image.new('RGBA', (960, 300), (0, 0, 0, 0))
        g = gradient(960, 300, (138, 228, 96), GREEN_D).convert('RGBA')
        btn.paste(g, (0, 0), mask_round((960, 300), 48))
        l.alpha_composite(btn, (60, 1330))
        rtl(d, (W // 2, 1405), 'לתיאום שיחת היכרות', F(58, 800), WHITE, anchor='mm')
        d.text((W // 2, 1530), PHONE, font=F(120, 900), fill=WHITE, anchor='mm')
    text_layer(fr, cta, a(1.1), (1 - a(1.1)) * 30)
    # gentle pulse on the button after it lands
    if lt > 2.2:
        pulse = 0.5 + 0.5 * math.sin((lt - 2.2) * 2 * math.pi / 1.6)
        d = ImageDraw.Draw(fr)
        d.rounded_rectangle((56 - 6 * pulse, 1326 - 6 * pulse, 1024 + 6 * pulse, 1634 + 6 * pulse), 52,
                            outline=GREEN + (int(140 * (1 - pulse)),), width=4)

def frame_at(t):
    active = [s for s in SCENES if s['t0'] <= t < s['t1']]
    if not active:
        active = [SCENES[-1]]
    out = None
    for s in active:
        lt = t - s['t0']
        im = render_scene(s, lt)
        if out is None:
            out = im
        else:
            out = Image.blend(out, im, ease((t - s['t0']) / XF))
    # fade from / to black at the very ends
    if t < 0.4:
        out = Image.blend(Image.new('RGBA', (W, H), (0, 0, 0, 255)), out, t / 0.4)
    if t > TOTAL - 0.6:
        out = Image.blend(out, Image.new('RGBA', (W, H), (0, 0, 0, 255)), (t - (TOTAL - 0.6)) / 0.6)
    return out.convert('RGB')

# ---------------------------------------------------------------- music
SR = 44100
def midi(n): return 440 * 2 ** ((n - 69) / 12)

def env(n, a, r):
    e = np.ones(n)
    ai, ri = int(a * SR), int(r * SR)
    e[:ai] = np.linspace(0, 1, ai)
    e[-ri:] *= np.linspace(1, 0, ri)
    return e

def pad(freqs, dur):
    n = int(dur * SR); t = np.arange(n) / SR; y = np.zeros(n)
    for f in freqs:
        for det in (-0.12, 0.12):
            ff = f * 2 ** (det / 12)
            y += np.sin(2 * np.pi * ff * t) + 0.35 * np.sin(4 * np.pi * ff * t) + 0.12 * np.sin(6 * np.pi * ff * t)
    trem = 0.85 + 0.15 * np.sin(2 * np.pi * 0.25 * t)
    return y * trem * env(n, 1.2, 1.5) / (len(freqs) * 2)

def pluck(f, dur=1.4):
    n = int(dur * SR); t = np.arange(n) / SR
    y = (np.sin(2 * np.pi * f * t) + 0.5 * np.sin(4 * np.pi * f * t) * np.exp(-t * 6) + 0.2 * np.sin(6 * np.pi * f * t) * np.exp(-t * 9))
    return y * np.exp(-t * 3.2) * env(n, 0.004, 0.05)

def add(buf, sig, at, g=1.0):
    i = int(at * SR)
    j = min(len(buf), i + len(sig))
    if j > i: buf[i:j] += sig[: j - i] * g

def whoosh(dur=1.0, seed=0):
    rng = np.random.default_rng(seed)
    n = int(dur * SR); x = rng.standard_normal(n)
    # one-pole low-pass with rising cutoff
    y = np.zeros(n); a = np.linspace(0.02, 0.25, n); prev = 0.0
    for i in range(n):
        prev += a[i] * (x[i] - prev); y[i] = prev
    e = np.sin(np.linspace(0, np.pi, n)) ** 2
    return y * e

def music():
    buf = np.zeros(int((TOTAL + 1) * SR))
    bpm = 72; beat = 60 / bpm; bar = beat * 4
    # curiosity (A minor colour) -> planning (F/G) -> confidence (C major)
    prog = [('Am', [57, 60, 64]), ('F', [53, 57, 60]), ('C', [48, 55, 64]), ('G', [55, 59, 62])] * 2 + \
           [('F', [53, 57, 60]), ('G', [55, 59, 62]), ('Em', [52, 55, 59]), ('Am', [57, 60, 64])] + \
           [('F', [53, 57, 60]), ('G', [55, 59, 62]), ('C', [48, 55, 60]), ('C', [48, 52, 55]),
            ('F', [53, 57, 60]), ('G', [55, 59, 62]), ('C', [48, 52, 55]), ('C', [48, 52, 55]), ('C', [48, 52, 55])]
    t = 0.0; k = 0
    while t < TOTAL:
        name, ch = prog[k % len(prog)]
        add(buf, pad([midi(n) for n in ch] + [midi(ch[0] - 12)], bar + 1.4), t, 0.22)
        # arpeggio: sparse in the "problem" section, fuller once the plan appears
        density = 2 if t < 14 else 4 if t < 40 else 8
        step = bar / density
        tones = ch + [ch[1] + 12]
        for i in range(density):
            add(buf, pluck(midi(tones[i % len(tones)] + 12)), t + i * step, 0.11 if t < 40 else 0.09)
        t += bar; k += 1
    # transitions
    for i, s in enumerate(SCENES[1:], 1):
        add(buf, whoosh(0.9, i), s['t0'] - 0.55, 0.05)
    # end chime when the phone lands
    t_end = SCENES[-1]['t0'] + 1.1
    for j, n in enumerate([72, 76, 79, 84]):
        add(buf, pluck(midi(n), 3.0), t_end + j * 0.09, 0.16)
    n = len(buf)
    buf[: int(0.5 * SR)] *= np.linspace(0, 1, int(0.5 * SR))
    fo = int(2.0 * SR); e = int(TOTAL * SR)
    buf[e - fo: e] *= np.linspace(1, 0, fo); buf[e:] = 0
    # simple stereo widening: delayed copy on the right
    d = int(0.012 * SR)
    L, R = buf, np.concatenate([np.zeros(d), buf[:-d]])
    st = np.stack([L, R], 1)
    st = np.tanh(st * 1.3) / np.tanh(1.3)
    st *= 0.8 / max(1e-9, np.abs(st).max())
    return st[: int(TOTAL * SR)]

def write_wav(path, st):
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((st * 32767).astype('<i2').tobytes())

# ---------------------------------------------------------------- main
def main():
    os.makedirs(DIST, exist_ok=True)
    if '--stills' in sys.argv:
        ts = [float(x) for x in sys.argv[sys.argv.index('--stills') + 1].split(',')]
        os.makedirs(os.path.join(DIST, 'stills'), exist_ok=True)
        for t in ts:
            frame_at(t).save(os.path.join(DIST, 'stills', f'still-{t:05.1f}.png'))
        return
    wav = os.path.join(DIST, 'yehoshua-music.wav')
    write_wav(wav, music())
    out = os.path.join(DIST, 'yehoshua-lifnei-shechotmim.mp4')
    n = int(TOTAL * FPS)
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
                           '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', wav,
                           '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p',
                           '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out],
                          stdin=subprocess.PIPE)
    for i in range(n):
        ff.stdin.write(frame_at(i / FPS).tobytes())
        if i % 150 == 0: print(f'{i}/{n}', flush=True)
    ff.stdin.close(); ff.wait()
    print('done', out, f'{TOTAL:.1f}s')

if __name__ == '__main__':
    main()
