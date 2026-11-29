#!/usr/bin/env python3
"""רינדור אנימטיק (גרסת תזמון) לסרט "יהודית".

האנימטיק משתמש בפאנלים של הסטוריבורד כממלאי מקום לכל שוט, עם תנועת קן-ברנס,
כתוביות צרובות, תוויות שוט ופסקול מקורי מסונתז. מטרתו לנעול קצב, תזמון וכתוביות
לפני שמפיקים את השוטים האמיתיים. כל שוט שנוצר בכלי AI מחליף את הפאנל שלו באותו זמן בדיוק.

שימוש:  python3 tools/render_animatic.py          (מריץ קודם את  node tools/build.cjs)
פלט:    dist/yehudit-animatic.mp4, dist/yehudit-score.flac
"""
import json, os, subprocess, sys
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist'); WORK = os.path.join(DIST, 'work')
FPS = 25; W, H = 1920, 1080; PIC_H = 698; PIC_Y = (H - PIC_H) // 2
SR = 44100

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: sys.exit(f"נכשל: {' '.join(cmd)}\n{r.stderr[-2000:]}")

# ---------------- פאנלים ----------------
COLS = [(1167, 1517), (782, 1138), (397, 752), (17, 369)]   # מימין לשמאל
ROWS = [(125, 253), (357, 486), (606, 719), (832, 941)]

def panels():
    src = Image.open(os.path.join(ROOT, 'assets', 'storyboard.png')).convert('RGB')
    os.makedirs(os.path.join(WORK, 'panels'), exist_ok=True)
    out = {}
    for i in range(16):
        r, c = divmod(i, 4)
        im = src.crop((COLS[c][0], ROWS[r][0], COLS[c][1], ROWS[r][1]))
        # מילוי מסגרת 1920:698 (חיתוך מרכזי) ואז הגדלה גדולה פי 2 למניעת רעידות בזום
        tw, th = im.size; ar = W / PIC_H
        if tw / th > ar: nw = int(th * ar); im = im.crop(((tw - nw) // 2, 0, (tw - nw) // 2 + nw, th))
        else: nh = int(tw / ar); im = im.crop((0, (th - nh) // 2, tw, (th - nh) // 2 + nh))
        im = im.resize((W * 2, PIC_H * 2), Image.LANCZOS).filter(ImageFilter.GaussianBlur(1.2))
        im = im.filter(ImageFilter.UnsharpMask(radius=4, percent=60, threshold=2))
        p = os.path.join(WORK, 'panels', f'p{i + 1:02d}.png'); im.save(p); out[i + 1] = p
    # רקע לכרטיס הסיום: הלהבה מפאנל 13, מטושטשת ומוחשכת
    t = Image.open(out[13]).filter(ImageFilter.GaussianBlur(40)); t = ImageEnhance.Brightness(t).enhance(0.45)
    out[0] = os.path.join(WORK, 'panels', 'title.png'); t.save(out[0])
    return out

KB = {  # (z0, z1, x0, x1, y0, y1) — x,y במונחי מיקום יחסי 0..1 של מרכז החיתוך
    'push': (1.0, 1.12, .5, .5, .5, .5), 'push-eyes': (1.06, 1.28, .5, .5, .4, .38),
    'pull': (1.16, 1.0, .5, .5, .5, .5), 'pan-r': (1.18, 1.18, .38, .62, .5, .5),
    'pan-l': (1.18, 1.18, .62, .38, .5, .5), 'zoom-far': (1.22, 1.04, .5, .5, .45, .5),
    'push-low': (1.0, 1.14, .5, .5, .6, .68), 'drone': (1.0, 1.22, .5, .5, .55, .45),
    'in-dark': (1.0, 1.1, .5, .5, .5, .5), 'title': (1.0, 1.05, .5, .5, .5, .5), 'black': (1, 1, .5, .5, .5, .5),
}

def shot_clip(s, pan, idx):
    out = os.path.join(WORK, 'clips', f's{s["no"]:02d}.mp4'); os.makedirs(os.path.dirname(out), exist_ok=True)
    n = int(round(s['d'] * FPS))
    if s.get('src'):
        # קטע וידאו אמיתי: חיתוך, מתיחה לאורך השוט (עם אינטרפולציית תנועה כשמאטים), מסך מלא, בלי הקול המקורי
        f, a, b = s['src']; seg = b - a; slow = s['d'] / seg
        vf = f"trim={a}:{b},setpts=(PTS-STARTPTS)*{slow:.4f},scale={W}:{H}:flags=lanczos,setsar=1"
        vf += f",minterpolate=fps={FPS}:mi_mode=mci:mc_mode=aobmc:vsbmc=1" if slow > 1.15 else f",fps={FPS}"
        vf += ',format=yuv420p,tpad=stop_mode=clone:stop_duration=1'
        run(['ffmpeg', '-y', '-i', os.path.join(ROOT, f), '-vf', vf, '-an', '-frames:v', str(n),
             '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', out])
        return out
    if s['kb'] == 'black':
        # שחור, ובשנייה האחרונה הנר (פאנל 13) מופיע ונעלם
        vf = (f"color=black:s={W}x{H}:r={FPS}:d={s['d']}[bg];[0:v]scale={W}:{PIC_H},format=yuv420p,"
              f"fade=in:st={s['d'] - 2.2}:d=0.6,fade=out:st={s['d'] - 0.9}:d=0.8[p];[bg][p]overlay=0:{PIC_Y}:shortest=1")
        run(['ffmpeg', '-y', '-loop', '1', '-t', str(s['d']), '-i', pan[13], '-filter_complex', vf, '-frames:v', str(n),
             '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', str(FPS), out])
        return out
    z0, z1, x0, x1, y0, y1 = KB[s['kb']]
    e = f"(on/{max(n - 1, 1)})"; ease = f"(0.5-0.5*cos(PI*{e}))"
    z = f"({z0}+({z1}-{z0})*{ease})"
    x = f"(iw*({x0}+({x1}-{x0})*{ease})-iw/zoom/2)"; y = f"(ih*({y0}+({y1}-{y0})*{ease})-ih/zoom/2)"
    x = f"max(0,min(iw-iw/zoom,{x}))"; y = f"max(0,min(ih-ih/zoom,{y}))"
    fades = ''
    if s['kb'] == 'in-dark': fades = ',fade=in:st=0:d=2.0'
    if s['kb'] == 'title': fades = f",fade=in:st=0:d=0.8,fade=out:st={s['d'] - 1.2}:d=1.2"
    if s['no'] == idx['last_story']: fades += f",fade=out:st={s['d'] - 0.6}:d=0.6"
    vf = (f"zoompan=z='{z}':x='{x}':y='{y}':d={n}:s={W}x{PIC_H}:fps={FPS},"
          f"pad={W}:{H}:0:{PIC_Y}:black,format=yuv420p{fades}")
    run(['ffmpeg', '-y', '-loop', '1', '-framerate', str(FPS), '-i', pan[s['p']], '-vf', vf, '-frames:v', str(n),
         '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', out])
    return out

# ---------------- פסקול ----------------
D4 = 293.66
def f(semi, octave=0): return D4 * 2 ** ((semi + 12 * octave) / 12)
BPM = 70; BEAT = 60 / BPM

def env(n, a, r):
    e = np.ones(n); a = min(int(a * SR), n // 2); r = min(int(r * SR), n // 2)
    if a: e[:a] = np.linspace(0, 1, a)
    if r: e[-r:] *= np.linspace(1, 0, r)
    return e

def osc(freq, dur, harm=6, detune=0.0, bright=1.0):
    t = np.arange(int(dur * SR)) / SR; y = np.zeros_like(t)
    for k in range(1, harm + 1):
        y += (bright ** (k - 1)) / k * np.sin(2 * np.pi * freq * (1 + detune) * k * t)
    return y

def pad(chord, dur, vol=0.12):
    y = sum(osc(fr, dur, 5, d, 0.6) for fr in chord for d in (-0.003, 0.003))
    return vol * y / len(chord) * env(len(y), 1.6, 1.6)

def flute(freq, dur, vol=0.22):
    t = np.arange(int(dur * SR)) / SR
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.2 * t) * np.clip((t - 0.25) * 3, 0, 1)
    ph = 2 * np.pi * freq * np.cumsum(vib) / SR
    y = np.sin(ph) + 0.18 * np.sin(2 * ph) + 0.05 * np.sin(3 * ph)
    breath = np.random.default_rng(int(freq)).normal(0, 1, len(t)); breath = np.convolve(breath, np.ones(8) / 8, 'same') * 0.04
    return vol * (y + breath) * env(len(t), 0.09, min(0.25, dur / 3))

def pluck(freq, dur, vol=0.25, decay=0.996):
    N = max(2, int(SR / freq)); total = int(dur * SR)
    rng = np.random.default_rng(int(freq * 10)); blk = rng.uniform(-1, 1, N); out = []
    while sum(len(b) for b in out) < total:
        out.append(blk); blk = decay * 0.5 * (blk + np.roll(blk, 1))
    y = np.concatenate(out)[:total]
    return vol * y * env(total, 0.002, 0.05)

def cello(freq, dur, vol=0.16):
    y = osc(freq, dur, 8, 0, 0.75); n = len(y)
    return vol * y * env(n, 0.04, dur * 0.5)

def drum(vol=0.5, low=True):
    n = int(0.5 * SR); t = np.arange(n) / SR
    fr = (55 if low else 90) + 60 * np.exp(-t * 25)
    y = np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 7)
    noise = np.random.default_rng(3).normal(0, 1, n) * np.exp(-t * 40) * 0.25
    return vol * (y + noise)

def wind(dur, vol=0.05, seed=1):
    n = int(dur * SR); x = np.random.default_rng(seed).normal(0, 1, n)
    for _ in range(3): x = np.convolve(x, np.ones(60) / 60, 'same')
    lfo = 0.6 + 0.4 * np.sin(2 * np.pi * np.arange(n) / SR / 5.3)
    return vol * x / (np.abs(x).max() + 1e-9) * lfo

def add(buf, y, at):
    i = int(at * SR); j = min(len(buf), i + len(y))
    if i < len(buf): buf[i:j] += y[:j - i]

CHORDS = {'D': [f(0, -1), f(4, -1), f(7, -1)], 'Cm': [f(-2, -1), f(1, -1), f(5, -1)],
          'Gm': [f(5, -1), f(8, -1), f(0)], 'Eb': [f(1, -1), f(5, -1), f(8, -1)]}
MOTIF = [(7, 1), (8, .5), (7, .5), (5, 1), (4, 1), (5, .5), (7, 1.5), (4, 1), (1, 1), (0, 2)]  # פריגיש (אהבה רבה) על רה

def motif(buf, at, until, vol=0.2, octave=0):
    t = at
    while t < until - 3:
        for semi, b in MOTIF:
            if t + b * BEAT > until: return
            add(buf, flute(f(semi, octave), b * BEAT * 0.98, vol), t); t += b * BEAT
        t += 2 * BEAT

def progression(buf, at, until, prog, vol=0.1, bars=2):
    t = 0
    while at + t < until:
        ch = prog[int(t / (4 * BEAT * bars)) % len(prog)]
        d = min(4 * BEAT * bars + 1.6, until - at - t + 1.6)
        add(buf, pad(CHORDS[ch], d, vol), at + t); t += 4 * BEAT * bars

def ostinato(buf, at, until, notes, inst, step=.5, vol=.18):
    t = at; i = 0
    while t < until:
        add(buf, inst(notes[i % len(notes)], step * BEAT * 1.6, vol), t); t += step * BEAT; i += 1

def drums(buf, at, until, pattern, vol=.45, crescendo=False):
    t = at; i = 0
    while t < until:
        g = (0.3 + 0.7 * (t - at) / max(until - at, 1)) if crescendo else 1
        if pattern[i % len(pattern)]: add(buf, drum(vol * g * pattern[i % len(pattern)]), t)
        t += BEAT / 2; i += 1

def score(man):
    total = man['total'] + 1.0
    buf = np.zeros(int(total * SR))
    sc = {s['n']: (s['start'], s['end']) for s in man['scenes']}
    black = next(s for s in man['shots'] if s['kb'] == 'black')
    lowD = [f(0, -2), f(0, -2), f(1, -2), f(0, -2)]
    for n, (a, b) in sc.items():
        seg = np.zeros(int((b - a + 3) * SR)); B = b - a
        if n == 1:
            add(seg, pad([f(0, -2), f(7, -2)], B + 1, .16), 0); add(seg, flute(f(7), 3.5, .14), 5); add(seg, flute(f(8), 1.6, .14), 9); add(seg, flute(f(7), 4, .14), 10.6)
        elif n == 2:
            progression(seg, 0, B, ['D', 'Cm'], .08); ostinato(seg, 0, B, [f(0), f(7), f(4), f(7)], pluck, .5, .16); motif(seg, 1.5, B, .17); add(seg, wind(B, .03), 0)
        elif n == 3:
            add(seg, pad([f(0, -2), f(1, -2)], B + 1, .1), 0); ostinato(seg, 0, B, lowD, cello, .5, .2); drums(seg, 0, B, [1, 0, .5, 0, 1, .4, .6, 0]); add(seg, wind(B, .04, 2), 0)
        elif n == 4:
            add(seg, pad([f(0, -2), f(7, -2)], B + 1, .09), 0)
            for k, semi in enumerate([7, 5, 4, 1, 0]): add(seg, flute(f(semi, 1), 2.8, .07), 1.5 + k * 3.3)
            add(seg, wind(B, .05, 3), 0)
        elif n == 5:
            ostinato(seg, 0, B, lowD, cello, .5, .18); drums(seg, 0, B, [1, 0, 0, 0, .6, 0, 0, 0], .4, True); add(seg, pad(CHORDS['Cm'], B + 1, .07), 0)
        elif n == 6:
            progression(seg, 0, B, ['Gm', 'D', 'Cm', 'D'], .1, 1); motif(seg, 4, B, .2)
        elif n == 7:
            progression(seg, 0, B, ['D', 'Gm'], .07); ostinato(seg, 0, B, [f(0), f(4), f(7), f(0, 1), f(7), f(4)], pluck, .5, .13); motif(seg, 5, B, .12, 1)
        elif n == 8:
            add(seg, pad([f(0, -2), f(7, -2), f(0, -1)], B + 1, .13), 0); add(seg, flute(f(4), 4, .1), 9); add(seg, flute(f(5), 3, .1), 13.5); add(seg, flute(f(7), 5, .12), 17)
        elif n == 9:
            drums(seg, 0, B, [.7, 0, .35, 0], .35); progression(seg, 0, B, ['D', 'Cm'], .07); motif(seg, 2, B, .18)
        elif n == 10:
            add(seg, pad([f(0, -2), f(1, -2), f(7, -2)], B + 1, .1), 0); drums(seg, 0, B, [.8, 0, 0, .4, 0, 0, .6, 0], .4); ostinato(seg, 0, B, [f(0, -1), f(1, -1)], cello, 2, .1)
        elif n == 11:
            progression(seg, 0, B, ['Eb', 'D'], .1); motif(seg, 3, B, .15)
        elif n == 12:
            drums(seg, 0, B, [.7, 0, 0, 0, 0, 0, 0, 0], .4); ostinato(seg, 0, B, [f(0, -1), f(1, -1), f(0, -1), f(-1, -1)], cello, 1, .14); add(seg, pad([f(0, -2), f(1, -2)], B + 1, .08), 0)
        elif n == 13:
            cut = black['start'] - a
            rise = pad([f(0, -1), f(4, -1), f(7, -1), f(1)], cut + 0.2, .2) * np.linspace(.2, 1.4, int((cut + .2) * SR))
            rise[-int(0.05 * SR):] *= np.linspace(1, 0, int(0.05 * SR)); add(seg, rise, 0)
            drums(seg, 0, cut - 0.3, [1, 0, .5, 0, 1, 0, .5, .5], .45, True)
            add(seg, flute(f(0, 1), 2.5, .08), cut + 3.2)   # אחרי השתיקה
        elif n == 14:
            drums(seg, 0, B, [.8, .4, .6, .4], .4); progression(seg, 0, B, ['Cm', 'D'], .08, 1)
        elif n == 15:
            progression(seg, 0, B, ['D', 'Gm', 'Cm', 'D'], .12, 1); ostinato(seg, 0, B, [f(0), f(7), f(4), f(7)], pluck, .5, .15)
            motif(seg, 0.5, B, .24); drums(seg, 0, B, [1, 0, .5, .5, .8, 0, .5, 0], .4)
        elif n == 16:
            progression(seg, 0, B, ['D', 'Gm', 'Cm', 'D'], .09, 2); ostinato(seg, 0, B - 6, [f(0), f(4), f(7), f(4)], pluck, 1, .1); motif(seg, 8, B - 6, .14)
            add(seg, flute(f(0, 1), 4.5, .16), B - 5.5)
        # חיבור הסצנות: דעיכה קצרה בסוף כל קטע
        fade = np.ones(len(seg)); k = int((B) * SR); tail = len(seg) - k
        fade[k:] = np.linspace(1, 0, tail); seg *= fade
        if n == 13:  # שתיקה מוחלטת בתחילת שוט השחור
            s0 = int((black['start'] - a) * SR); seg[s0:s0 + int(3.0 * SR)] = 0
        add(buf, seg, a)
    # הדהוד פשוט (פיזור הדים) לעומק קולנועי
    rev = np.zeros_like(buf)
    for dly, g in ((0.031, .35), (0.047, .3), (0.073, .25), (0.11, .2), (0.17, .14), (0.23, .1)):
        d = int(dly * SR); rev[d:] += g * buf[:-d]
    mix = buf + 0.5 * rev
    end = int(man['total'] * SR); mix[end - int(2.5 * SR):end] *= np.linspace(1, 0, int(2.5 * SR)); mix[end:] = 0
    mix = mix[:end]
    mix = np.tanh(mix * 1.2) / np.tanh(1.2)
    mix *= 0.89 / np.abs(mix).max()
    st = np.stack([mix, np.roll(mix, int(0.012 * SR)) * 0.97], 1)   # רוחב סטריאו קל
    import wave
    p = os.path.join(WORK, 'score.wav')
    with wave.open(p, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((st * 32767).astype('<i2').tobytes())
    flac = os.path.join(DIST, 'yehudit-score.flac')
    run(['ffmpeg', '-y', '-i', p, '-c:a', 'flac', flac]); os.remove(p)
    return flac

def mix_vo(man, score_path, vo):
    """מציב כל שורה מההקלטה בזמן שלה בסרט ומנמיך את המוזיקה מתחת לדיבור."""
    import wave
    rd = lambda p: np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'],
                                                capture_output=True).stdout, '<i2').astype(np.float32) / 32768
    mus = rd(score_path); rec = rd(os.path.join(ROOT, 'assets', 'vo', 'narration-full.wav'))
    total = int(man['total'] * SR); mus = np.pad(mus, (0, max(0, total - len(mus))))[:total]
    voice = np.zeros(total, np.float32); speech = np.zeros(total, np.float32)
    for v in vo:
        a, b = (int(x * SR) for x in v['src']); seg = rec[a:b].copy()
        f = min(int(0.02 * SR), len(seg) // 4)                     # מניעת קליקים בקצוות
        seg[:f] *= np.linspace(0, 1, f); seg[-f:] *= np.linspace(1, 0, f)
        i = int(v['at'] * SR); j = min(total, i + len(seg))
        voice[i:j] += seg[:j - i]; speech[i:j] = 1
    # מעטפת הנמכה: ‎-11dB תחת דיבור, כניסה 0.25 ש׳ לפני ויציאה איטית אחרי
    k = int(0.35 * SR); env = np.convolve(speech, np.ones(k) / k, 'same'); env = np.clip(env * 3, 0, 1)
    env = np.roll(env, -int(0.1 * SR))
    gain = 1 - env * (1 - 10 ** (-11 / 20))
    vpk = np.abs(voice).max() or 1
    mix = mus * gain * 0.85 + voice * (0.89 / vpk)
    mix *= 0.95 / max(1e-9, np.abs(mix).max())
    st = np.stack([mix, mix], 1)
    tmp = os.path.join(WORK, 'mix.wav')
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((st * 32767).astype('<i2').tobytes())
    out = os.path.join(DIST, 'yehudit-mix.flac'); run(['ffmpeg', '-y', '-i', tmp, '-c:a', 'flac', out]); os.remove(tmp)
    return out

def main():
    run(['node', os.path.join(ROOT, 'tools', 'build.cjs')])
    man = json.load(open(os.path.join(DIST, 'manifest.json')))
    print('פסקול...'); wav = score(man)
    vo_json = os.path.join(ROOT, 'src', 'vo-timing.json')
    if os.path.exists(vo_json):
        print('קריינות...'); wav = mix_vo(man, wav, json.load(open(vo_json)))
    print('פאנלים...'); pan = panels()
    idx = {'last_story': [s for s in man['shots'] if s['kb'] != 'title'][-1]['no']}
    clips = []
    only = {int(x) for x in os.environ.get('ONLY', '').split(',') if x}   # ONLY=17,34 — רינדור מחדש של שוטים מסוימים בלבד
    for s in man['shots']:
        out = os.path.join(WORK, 'clips', f's{s["no"]:02d}.mp4')
        if only and s['no'] not in only and os.path.exists(out): clips.append(out); continue
        print(f"  שוט {s['no']:02d}", end='\r', flush=True); clips.append(shot_clip(s, pan, idx))
    lst = os.path.join(WORK, 'clips.txt'); open(lst, 'w').write(''.join(f"file '{c}'\n" for c in clips))
    base = os.path.join(WORK, 'base.mp4'); run(['ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', base])
    fonts = os.path.join(ROOT, 'assets', 'fonts')
    out = os.path.join(DIST, 'yehudit-animatic.mp4')
    print('\nצריבת כתוביות ומיקס...')
    run(['ffmpeg', '-y', '-i', base, '-i', wav, '-vf', f"ass={os.path.join(WORK, 'animatic.ass')}:fontsdir={fonts}",
         '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k',
         '-shortest', '-movflags', '+faststart', out])
    print('נוצר:', out)

if __name__ == '__main__':
    main()
