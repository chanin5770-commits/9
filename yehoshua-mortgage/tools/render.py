#!/usr/bin/env python3
"""Render the vertical 9:16 ad for יהושע משכנתאות from the storyboard panels.

Usage:
  python3 tools/render.py                 # full video -> dist/yehoshua-lifnei-shechotmim.mp4
  python3 tools/render.py --stills 3,20   # single frames to dist/stills for checking
  python3 tools/render.py --audio       # soundtrack + SRT only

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

# ---------------------------------------------------------------- narration timeline
# The narration (assets/narration.wav) is cut into its six spoken blocks; the long
# silences between them are tightened to GAP seconds. Everything below is written in
# the recording's own seconds (see assets/narration-transcript.json) and mapped with T().
BLOCKS = [(0.0, 13.4), (15.9, 28.8), (33.0, 52.7), (62.5, 77.8), (82.3, 93.5), (98.2, 108.7)]
GAP = 1.3
_tgt, _t = [], 0.0
for i, (a, b) in enumerate(BLOCKS):
    if i: _t += GAP
    _tgt.append(_t); _t += b - a

def T(src_t):
    """recording time -> video time"""
    k = max(i for i, (a, b) in enumerate(BLOCKS) if a <= src_t or i == 0)
    return src_t - BLOCKS[k][0] + _tgt[k]

LEAD = 0.9  # a new block's picture arrives this long before the voice

# subtitles: (recording time, text). The question lines are not subtitled because the
# question bar already shows them, nor the end lines that the end card spells out.
SUBS_SRC = [
    (1.52, 'לפני שחותמים, רוכשים דירה?'),
    (3.98, 'זה הרגע שחיכיתם לו.'),
    (5.74, 'אבל לפני שחותמים על העסקה,'),
    (7.54, 'כדאי לעצור לרגע ולעשות סדר,'),
    (9.60, 'כי יש שלוש שאלות שכל משפחה צריכה לשאול את עצמה.'),
    (19.18, 'זו נקודת הפתיחה לכל תכנון,'),
    (21.24, 'ואיתה מתחילים לראות מה באמת אפשרי עבורכם,'),
    (24.08, 'בלי הפתעות בהמשך הדרך.'),
    (25.66, 'בואו נבדוק את זה ביחד, בצורה פשוטה וברורה.'),
    (36.44, 'לא רק מה אפשר לקחת,'),
    (38.00, 'אלא מה יהיה לכם נוח לשלם,'),
    (39.78, 'גם אחרי שנכנסים לבית.'),
    (41.44, 'כל משפחה שונה, עם הכנסות,'),
    (43.56, 'הוצאות ותוכניות משלה,'),
    (45.10, 'ולכן אין תשובה אחת שמתאימה לכולם.'),
    (49.78, 'ובודקים את התמונה כולה,'),
    (51.32, 'לא רק את רגע החתימה.'),
    (65.96, 'כי מחיר הדירה הוא רק חלק מהתמונה.'),
    (71.58, 'כשבודקים את הכול מראש,'),
    (72.96, 'אפשר לקבל החלטות מתוך הבנה וביטחון,'),
    (75.60, 'ולהמשיך לשלב הבא רגועים יותר.'),
    (85.28, 'כשיודעים מה לבדוק ובאיזה סדר,'),
    (87.46, 'כל צעד נעשה פשוט וברור יותר.'),
    (90.00, 'וכשיש תמונה מסודרת,'),
    (91.46, 'אפשר ללכת לחתום בראש שקט.'),
]
# when each subtitle's phrase ends in the recording (from the transcript)
SUB_END_SRC = {1.52: 3.80, 3.98: 5.54, 5.74: 7.44, 7.54: 9.56, 9.60: 13.20, 19.18: 21.08,
               21.24: 24.00, 24.08: 25.38, 25.66: 28.60, 36.44: 37.90, 38.00: 39.78,
               39.78: 41.20, 41.44: 43.46, 43.56: 44.94, 45.10: 47.40, 49.78: 51.18,
               51.32: 52.50, 65.96: 68.06, 71.58: 72.94, 72.96: 75.50, 75.60: 77.56,
               85.28: 87.34, 87.46: 89.68, 90.00: 91.44, 91.46: 93.32}
SUBS = []
for i, (s0, txt) in enumerate(SUBS_SRC):
    a = T(s0) - 0.08
    b = T(SUB_END_SRC[s0]) + 0.45
    if i + 1 < len(SUBS_SRC):
        b = min(b, T(SUBS_SRC[i + 1][0]) - 0.1)
    SUBS.append((a, b, txt))

# kind: story | overview | question | statement | message | end
SCENES = [
    dict(p=1, kind='story', top='רוכשים דירה?'),
    dict(p=3, kind='story', top='לפני שחותמים על העסקה…', at=5.62),
    dict(p=None, kind='overview', at=9.50),
    dict(p=4, kind='question', n=1, q='כמה הון עצמי באמת נדרש?', at=T(16.06) - LEAD, abs=True),
    dict(p=5, kind='story', at=21.15),
    dict(p=6, kind='question', n=2, q='מה ההחזר החודשי שמתאים למשפחה?', at=T(33.20) - LEAD, abs=True),
    dict(p=7, kind='story', at=36.35),
    dict(p=7, kind='story', at=41.35, zoom=1.45, focus=0.78),
    dict(p=7, kind='statement', title='מתכננים לפי החיים שלכם', at=47.70),
    dict(p=9, kind='question', n=3, q='אילו הוצאות נוספות צריך להביא בחשבון?', at=T(62.70) - LEAD, abs=True),
    dict(p=8, kind='story', at=65.88),
    dict(p=10, kind='story', chips=['הון עצמי', 'החזר חודשי', 'הוצאות נוספות'],
         chip_at=[68.38, 69.34, 70.28], at=68.25),
    dict(p=2, kind='story', top='המפתח לבית מתחיל בתכנון נכון', at=T(82.50) - LEAD, abs=True),
    dict(p=11, kind='story', top='המפתח לבית מתחיל בתכנון נכון', at=87.40),
    dict(p=12, kind='message', lines=['מתכננים לקנות דירה?', 'בואו נעשה סדר יחד,', 'עוד לפני שמתחייבים.'],
         line_at=[98.40, 99.84, 101.48], at=T(98.40) - LEAD, abs=True),
    dict(p=None, kind='end', at=102.85,
         cue=dict(logo=103.00, name=104.36, title=105.98, cta=107.08)),
]
XF = 0.5  # crossfade seconds
TOTAL = T(108.5) + 4.5
for s in SCENES:
    at = s.get('at', 0.0)
    s['cut'] = at if s.get('abs') or s is SCENES[0] else T(at)
    if 'chip_at' in s: s['chip_at'] = [T(x) for x in s['chip_at']]
    if 'line_at' in s: s['line_at'] = [T(x) for x in s['line_at']]
    if 'cue' in s: s['cue'] = {k: T(v) for k, v in s['cue'].items()}
for i, s in enumerate(SCENES):
    s['t0'] = max(0.0, s['cut'] - XF / 2)
    s['t1'] = SCENES[i + 1]['cut'] + XF / 2 if i + 1 < len(SCENES) else TOTAL
    s['d'] = s['t1'] - s['t0']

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
def draw_card(frame, panel, lt, dur, y=CARD_Y, w=CARD_W, zoom=1.0, focus=0.5):
    h = int(w * panel.height / panel.width)
    z = zoom * (1.0 + 0.07 * lt / dur)  # slow Ken Burns push-in
    cw, ch = panel.width / z, panel.height / z
    cx = cw / 2 + (panel.width - cw) * focus
    cx += (panel.width - cw) * 0.12 * (lt / dur - 0.5) * (1 if focus <= 0.5 else -1)
    cx = min(max(cx, cw / 2), panel.width - cw / 2)
    cy = panel.height / 2
    crop = panel.crop((int(cx - cw / 2), int(cy - ch / 2), int(cx + cw / 2), int(cy + ch / 2)))
    crop = crop.resize((w, h), Image.BILINEAR)
    sh, pad = shadow((w, h), CARD_R)
    x = (W - w) // 2
    frame.alpha_composite(sh, (x - pad, y - pad))
    frame.paste(crop, (x, y), mask_round((w, h), CARD_R))
    ImageDraw.Draw(frame).rounded_rectangle((x + 60, y + h + 14, x + w - 60, y + h + 22), 4, fill=GREEN)
    return y + h

def text_layer(frame, build, a, dy):
    """build(draw, layer) draws onto a transparent layer; fade+rise it in."""
    if a <= 0: return
    lay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    build(ImageDraw.Draw(lay), lay)
    lay = with_alpha(lay, a)
    frame.alpha_composite(lay, (0, int(dy)))

def caption_box(d, lay, txt, y):
    f = F(52, 700)
    lines = wrap(txt, f, 860)
    lh = 70
    bh = len(lines) * lh + 52
    lay.alpha_composite(rounded((960, bh), 30, (255, 255, 255, 240)), (60, y))
    for i, ln in enumerate(lines):
        rtl(d, (W // 2, y + 28 + i * lh), ln, f, INK)

def subtitle(fr, t, y):
    for a, b, txt in SUBS:
        if a <= t < b:
            al = min(ease((t - a) / 0.18), ease((b - t) / 0.18))
            text_layer(fr, lambda d, l: caption_box(d, l, txt, y), al, (1 - ease((t - a) / 0.18)) * 18)
            return

def top_title(d, txt, y=275):
    f = F(84, 900) if text_w(txt, F(84, 900)) < 960 else F(66, 900)
    rtl(d, (W // 2, y), txt, f, WHITE, anchor='mm')

def question_bar(d, lay, n, q, y):
    f = F(52, 800)
    lines = wrap(q, f, 700)
    bh = max(150, len(lines) * 70 + 60)
    lay.alpha_composite(rounded((960, bh), 32, (248, 250, 252, 255)), (60, y))
    lay.alpha_composite(rounded((150, bh), 32, GREEN + (255,)), (W - 60 - 150, y))
    ImageDraw.Draw(lay).rectangle((W - 60 - 150, y, W - 60 - 120, y + bh), fill=GREEN)
    rtl(d, (W - 60 - 75, y + bh / 2), str(n), F(96, 900), WHITE, anchor='mm')
    for i, ln in enumerate(lines):
        rtl(d, (W - 60 - 150 - 36, y + bh / 2 + (i - (len(lines) - 1) / 2) * 70), ln, f, INK, anchor='rm')
    return y + bh

def progress(d, n, y=360):
    for i in range(3):
        x = W // 2 + (1 - i) * 56
        d.rounded_rectangle((x - 22, y - 7, x + 22, y + 7), 7, fill=GREEN if i + 1 <= n else (255, 255, 255, 90))

# ---------------------------------------------------------------- scene renderers
def render_scene(s, lt):
    t = s['t0'] + lt
    fr = BGS[id(s)].copy()
    kind = s['kind']
    a1, a2 = ease((lt - 0.25) / 0.6), ease((lt - 0.6) / 0.6)
    if kind == 'story':
        fr.alpha_composite(LOGO_SMALL, (W - LOGO_SMALL.width - 60, 70))
        bottom = draw_card(fr, PANELS[s['p']], lt, s['d'], zoom=s.get('zoom', 1.0), focus=s.get('focus', 0.5))
        if s.get('top'):
            text_layer(fr, lambda d, l: top_title(d, s['top']), a1, (1 - a1) * 30)
        if s.get('chips'):
            def chips(d, l):
                f = F(44, 800)
                ws = [int(text_w(c, f)) + 56 for c in s['chips']]
                gap = 22
                x = W // 2 + (sum(ws) + gap * 2) // 2
                for c, w_, ca in zip(s['chips'], ws, s['chip_at']):
                    ai = ease((t - ca + 0.1) / 0.3)
                    if ai > 0:
                        dy = int((1 - ai) * 24)
                        l.alpha_composite(rounded((w_, 84), 42, GREEN + (int(255 * ai),)), (x - w_, 233 + dy))
                        rtl(d, (x - w_ / 2, 275 + dy), c, f, INK + (int(255 * ai),), anchor='mm')
                    x -= w_ + gap
            text_layer(fr, chips, 1, 0)
        subtitle(fr, t, bottom + 60)
    elif kind == 'question':
        fr.alpha_composite(LOGO_SMALL, (W - LOGO_SMALL.width - 60, 70))
        bottom = draw_card(fr, PANELS[s['p']], lt, s['d'], y=420, w=700)
        text_layer(fr, lambda d, l: (rtl(d, (W // 2, 285), '3 שאלות שחייבים לבדוק', F(58, 800), GREEN, anchor='mm'),
                                     progress(d, s['n'])), a1, 0)
        text_layer(fr, lambda d, l: question_bar(d, l, s['n'], s['q'], bottom + 60), a2, (1 - a2) * 40)
        subtitle(fr, t, bottom + 60 + 150 + 40)
    elif kind == 'overview':
        fr.alpha_composite(LOGO_SMALL, (W - LOGO_SMALL.width - 60, 70))
        text_layer(fr, lambda d, l: (rtl(d, (W // 2, 520), '3 שאלות', F(150, 900), GREEN, anchor='mm'),
                                     rtl(d, (W // 2, 660), 'שכל משפחה צריכה לשאול', F(70, 800), WHITE, anchor='mm'),
                                     rtl(d, (W // 2, 750), 'לפני המשכנתא', F(70, 800), WHITE, anchor='mm')), a1, (1 - a1) * 30)
        for i in range(3):
            ai = ease((lt - 0.9 - i * 0.45) / 0.4)
            def num(d, l, i=i, ai=ai):
                x = W // 2 + (1 - i) * 240
                r = int(88 * (0.6 + 0.4 * ai))
                d.ellipse((x - r, 1010 - r, x + r, 1010 + r), fill=GREEN)
                rtl(d, (x, 1010), str(i + 1), F(110, 900), WHITE, anchor='mm')
            text_layer(fr, num, ai, 0)
        subtitle(fr, t, 1240)
    elif kind == 'statement':
        fr.alpha_composite(LOGO_SMALL, (W - LOGO_SMALL.width - 60, 70))
        bottom = draw_card(fr, PANELS[s['p']], lt, s['d'], y=560, w=760, zoom=1.15, focus=0.3)
        text_layer(fr, lambda d, l: (rtl(d, (W // 2, 330), 'מתכננים לפי', F(100, 900), WHITE, anchor='mm'),
                                     rtl(d, (W // 2, 450), 'החיים שלכם', F(100, 900), GREEN, anchor='mm')),
                   ease((lt - 0.15) / 0.5), (1 - ease((lt - 0.15) / 0.5)) * 30)
        subtitle(fr, t, bottom + 60)
    elif kind == 'message':
        p = PANELS[s['p']]
        p = p.crop((0, int(p.height * 0.02), p.width, int(p.height * 0.50)))  # just the house mark
        z = 1 + 0.06 * lt / s['d']
        side = int(W * 0.9 * z)
        hm = p.resize((side, int(side * p.height / p.width)), Image.LANCZOS).convert('RGBA')
        yy = np.minimum(np.arange(hm.height), hm.height - 1 - np.arange(hm.height)) / (hm.height * 0.22)
        xx = np.minimum(np.arange(hm.width), hm.width - 1 - np.arange(hm.width)) / (hm.width * 0.18)
        hm.putalpha(Image.fromarray((255 * np.clip(np.minimum(yy[:, None], xx[None, :]), 0, 1)).astype(np.uint8), 'L'))
        hm = with_alpha(hm, ease(lt / 0.8))
        fr.alpha_composite(hm, ((W - side) // 2, 420 - int(hm.height * (z - 1) / 2)))
        for i, (ln, la) in enumerate(zip(s['lines'], s['line_at'])):
            ai = ease((t - la + 0.15) / 0.5)
            f = F(84, 900) if i == 0 else F(70, 700)
            col = GREEN if i == 0 else WHITE
            text_layer(fr, lambda d, l, ln=ln, f=f, col=col, i=i: rtl(d, (W // 2, 1300 + i * 105), ln, f, col, anchor='mm'),
                       ai, (1 - ai) * 30)
    elif kind == 'end':
        render_end(fr, t, s['cue'])
    return fr

def render_end(fr, t, cue):
    a = lambda c: ease((t - c + 0.15) / 0.55)
    lg = LOGO.resize((LOGO.width * 2, LOGO.height * 2), Image.LANCZOS).convert('RGBA')
    lg.putalpha(mask_round(lg.size, 24))
    text_layer(fr, lambda d, l: l.alpha_composite(lg, ((W - lg.width) // 2, 150)), a(cue['logo']), (1 - a(cue['logo'])) * 20)
    ph = PHOTO.resize((int(PHOTO.width * 1.45), int(PHOTO.height * 1.45)), Image.LANCZOS).convert('RGBA')
    ph.putalpha(mask_round(ph.size, 34))
    def photo(d, l):
        x, y = (W - ph.width) // 2, 470
        sh, pad = shadow(ph.size, 34)
        l.alpha_composite(sh, (x - pad, y - pad))
        l.alpha_composite(ph, (x, y))
        d.rounded_rectangle((x + 40, y + ph.height + 12, x + ph.width - 40, y + ph.height + 20), 4, fill=GREEN)
    pa = a(cue['logo'] + 0.5)
    text_layer(fr, photo, pa, (1 - pa) * 30)
    text_layer(fr, lambda d, l: rtl(d, (W // 2, 1150), 'יהושע דקל פנר', F(78, 900), WHITE, anchor='mm'),
               a(cue['name']), (1 - a(cue['name'])) * 25)
    text_layer(fr, lambda d, l: rtl(d, (W // 2, 1235), 'יועץ משכנתאות', F(54, 500), GREEN, anchor='mm'),
               a(cue['title']), (1 - a(cue['title'])) * 25)
    def cta(d, l):
        btn = Image.new('RGBA', (960, 300), (0, 0, 0, 0))
        g = gradient(960, 300, (138, 228, 96), GREEN_D).convert('RGBA')
        btn.paste(g, (0, 0), mask_round((960, 300), 48))
        l.alpha_composite(btn, (60, 1330))
        rtl(d, (W // 2, 1405), 'לתיאום שיחת היכרות', F(58, 800), WHITE, anchor='mm')
        d.text((W // 2, 1530), PHONE, font=F(120, 900), fill=WHITE, anchor='mm')
    text_layer(fr, cta, a(cue['cta']), (1 - a(cue['cta'])) * 30)
    lt = t - cue['cta'] - 1.0
    if lt > 0:
        pulse = 0.5 + 0.5 * math.sin(lt * 2 * math.pi / 1.6)
        ImageDraw.Draw(fr).rounded_rectangle((56 - 6 * pulse, 1326 - 6 * pulse, 1024 + 6 * pulse, 1634 + 6 * pulse), 52,
                                             outline=GREEN + (int(140 * (1 - pulse)),), width=4)

def frame_at(t):
    active = [s for s in SCENES if s['t0'] <= t < s['t1']] or [SCENES[-1]]
    out = None
    for s in active:
        im = render_scene(s, t - s['t0'])
        out = im if out is None else Image.blend(out, im, ease((t - s['t0']) / XF))
    if t < 0.4:
        out = Image.blend(Image.new('RGBA', (W, H), (0, 0, 0, 255)), out, t / 0.4)
    if t > TOTAL - 0.6:
        out = Image.blend(out, Image.new('RGBA', (W, H), (0, 0, 0, 255)), (t - (TOTAL - 0.6)) / 0.6)
    return out.convert('RGB')

# ---------------------------------------------------------------- audio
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
    y = np.zeros(n); a = np.linspace(0.02, 0.25, n); prev = 0.0
    for i in range(n):
        prev += a[i] * (x[i] - prev); y[i] = prev
    return y * np.sin(np.linspace(0, np.pi, n)) ** 2

def music():
    buf = np.zeros(int((TOTAL + 2) * SR))
    beat = 60 / 72; bar = beat * 4
    AM, F_, C, G, EM = [57, 60, 64], [53, 57, 60], [48, 55, 64], [55, 59, 62], [52, 55, 59]
    calm = [F_, G, C, C]
    prog = [AM, F_, C, G] * 3 + [F_, G, EM, AM] + calm * 6
    t_q3, t_key = T(62.5), T(82.3)
    t = 0.0; k = 0
    while t < TOTAL:
        ch = prog[k % len(prog)]
        add(buf, pad([midi(n) for n in ch] + [midi(ch[0] - 12)], bar + 1.4), t, 0.22)
        density = 2 if t < T(15.9) else 4 if t < t_key else 8
        step = bar / density
        tones = ch + [ch[1] + 12]
        for i in range(density):
            add(buf, pluck(midi(tones[i % len(tones)] + 12)), t + i * step, 0.10)
        t += bar; k += 1
    for i, s in enumerate(SCENES[1:], 1):
        add(buf, whoosh(0.9, i), s['cut'] - 0.6, 0.05)
    t_end = SCENES[-1]['cue']['cta']
    for j, n in enumerate([72, 76, 79, 84]):
        add(buf, pluck(midi(n), 3.0), t_end + j * 0.09, 0.16)
    return buf

def narration():
    """the six spoken blocks of assets/narration.wav, placed on the tightened timeline"""
    with wave.open(A('narration.wav')) as w:
        sr, ch = w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(np.float64) / 32768
    assert sr == SR
    x = x.reshape(-1, ch)
    out = np.zeros((int((TOTAL + 2) * SR), 2))
    for (a, b), t0 in zip(BLOCKS, _tgt):
        seg = x[int(a * SR): int(b * SR)]
        if ch == 1: seg = np.repeat(seg, 2, 1)
        i = int(t0 * SR)
        out[i: i + len(seg)] += seg[:, :2]
    return out

def mix():
    vo = narration()
    m = music()
    n = int(TOTAL * SR)
    vo, m = vo[:n], m[:n]
    # voice level: speech RMS around -18 dBFS
    lvl = np.abs(vo).mean(1)
    speech = lvl > 10 ** (-40 / 20)
    rms = np.sqrt((vo[speech] ** 2).mean())
    vo *= 10 ** (-18 / 20) / rms
    # duck the music under the voice (smoothed envelope, 0.25s)
    k = int(0.25 * SR)
    act = np.convolve(speech.astype(float), np.ones(k) / k, 'same')
    act = np.clip(act * 3, 0, 1)
    duck = 10 ** ((-14 * act) / 20)
    m = m * 0.55 * duck
    d = int(0.012 * SR)
    mst = np.stack([m, np.concatenate([np.zeros(d), m[:-d]])], 1)
    out = vo + mst
    out[: int(0.4 * SR)] *= np.linspace(0, 1, int(0.4 * SR))[:, None]
    fo = int(2.5 * SR)
    out[-fo:] *= np.linspace(1, 0, fo)[:, None]
    peak = np.abs(out).max()
    if peak > 0.95: out *= 0.95 / peak
    return out

def write_wav(path, st):
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(st, -1, 1) * 32767).astype('<i2').tobytes())

def write_srt(path):
    def ts(x):
        ms = int(round(x * 1000)); h, ms = divmod(ms, 3600000); m_, ms = divmod(ms, 60000); s_, ms = divmod(ms, 1000)
        return f'{h:02d}:{m_:02d}:{s_:02d},{ms:03d}'
    rows = [(T(16.06), T(19.02), 'הראשונה, כמה הון עצמי באמת נדרש?'),
            (T(33.20), T(36.28), 'השנייה, מה ההחזר החודשי שמתאים למשפחה?'),
            (T(47.84), T(49.64), 'מתכננים לפי החיים שלכם,'),
            (T(62.70), T(65.82), 'והשלישית, אילו הוצאות נוספות צריך להביא בחשבון,'),
            (T(68.38), T(71.40), 'הון עצמי, החזר חודשי והוצאות נוספות.'),
            (T(82.50), T(85.12), 'המפתח לבית מתחיל בתכנון נכון.'),
            (T(98.40), T(99.74), 'מתכננים לקנות דירה?'),
            (T(99.84), T(102.76), 'בואו נעשה סדר יחד עוד לפני שמתחייבים.'),
            (T(103.00), T(105.82), 'יהושע משכנתאות. יהושע דקל פנר,'),
            (T(105.98), T(108.50), 'יועץ משכנתאות. לתיאום שיחת היכרות.')]
    rows = sorted([(a, b, txt) for a, b, txt in SUBS] + rows)
    with open(path, 'w', encoding='utf-8') as f:
        for i, (a, b, txt) in enumerate(rows, 1):
            f.write(f'{i}\n{ts(a)} --> {ts(b)}\n{txt}\n\n')

# ---------------------------------------------------------------- main
def main():
    os.makedirs(DIST, exist_ok=True)
    if '--stills' in sys.argv:
        ts = [float(x) for x in sys.argv[sys.argv.index('--stills') + 1].split(',')]
        os.makedirs(os.path.join(DIST, 'stills'), exist_ok=True)
        for t in ts:
            frame_at(t).save(os.path.join(DIST, 'stills', f'still-{t:05.1f}.png'))
        return
    wav = os.path.join(DIST, 'yehoshua-soundtrack.wav')
    write_wav(wav, mix())
    write_srt(os.path.join(DIST, 'yehoshua-lifnei-shechotmim.srt'))
    if '--audio' in sys.argv: return
    out = os.path.join(DIST, 'yehoshua-lifnei-shechotmim.mp4')
    n = int(TOTAL * FPS)
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24',
                           '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', wav,
                           '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p',
                           '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out],
                          stdin=subprocess.PIPE)
    for i in range(n):
        ff.stdin.write(frame_at(i / FPS).tobytes())
        if i % 300 == 0: print(f'{i}/{n}', flush=True)
    ff.stdin.close(); ff.wait()
    print('done', out, f'{TOTAL:.1f}s')

if __name__ == '__main__':
    main()
