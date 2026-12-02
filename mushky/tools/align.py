"""Align the supplied lyrics (src/lyrics.js) to the Whisper word timestamps (out/transcript.json).
The on-screen text is ALWAYS the supplied lyric text; the transcript only supplies timing.
Writes out/aligned.json: [{line, text, t, e, w:[word start times], score}]"""
import json, re, sys, difflib, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
js = (root / 'src/lyrics.js').read_text(encoding='utf-8')
raw = js.split('`')[1]
lines = [l.strip() for l in raw.strip().split('\n') if l.strip()]
strip = lambda s: re.sub(r'[֑-ׇ]', '', s)
norm = lambda s: re.sub(r'[^א-ת]', '', strip(s)).replace('ך', 'כ').replace('ם', 'מ').replace('ן', 'נ').replace('ף', 'פ').replace('ץ', 'צ')

T = json.load(open(root / 'data/transcript.json', encoding='utf-8'))
tw = [(norm(w['w']), w['s'], w['e']) for seg in T for w in seg['words'] if norm(w['w'])]
# drop niggun syllables
tw = [w for w in tw if w[0] not in ('נאי', 'ניי', 'יבי', 'בים', 'בם', 'אי', 'לאי', 'יאי', 'די', 'נא')]
lw = []
for li, l in enumerate(lines):
    for wi, w in enumerate(strip(l).split()):
        if norm(w): lw.append((norm(w), li, wi))

def sim(a, b):
    return difflib.SequenceMatcher(None, a, b).ratio()

n, m = len(lw), len(tw)
GAP = -0.45
import numpy as np
D = np.zeros((n + 1, m + 1)); P = np.zeros((n + 1, m + 1), dtype=np.int8)
D[:, 0] = np.arange(n + 1) * GAP; D[0, :] = 0  # free leading transcript words (intro)
for i in range(1, n + 1):
    a = lw[i - 1][0]
    for j in range(1, m + 1):
        s = sim(a, tw[j - 1][0]) * 2 - 0.9
        best, p = D[i - 1, j - 1] + s, 0
        if D[i - 1, j] + GAP > best: best, p = D[i - 1, j] + GAP, 1
        if D[i, j - 1] + GAP * 0.6 > best: best, p = D[i, j - 1] + GAP * 0.6, 2
        D[i, j] = best; P[i, j] = p
i, j = n, int(np.argmax(D[n]))
match = {}
while i > 0 and j > 0:
    p = P[i, j]
    if p == 0:
        if sim(lw[i - 1][0], tw[j - 1][0]) > 0.45: match[i - 1] = j - 1
        i, j = i - 1, j - 1
    elif p == 1: i -= 1
    else: j -= 1

out = []
for li, l in enumerate(lines):
    idx = [k for k, x in enumerate(lw) if x[1] == li]
    ws = [tw[match[k]][1] if k in match else None for k in idx]
    we = [tw[match[k]][2] if k in match else None for k in idx]
    got = [x for x in ws if x is not None]
    out.append({'line': li, 'text': l, 't': got[0] if got else None, 'e': max([x for x in we if x is not None], default=None),
                'w': ws, 'score': len(got) / max(1, len(idx))})
# interpolate missing lines
for k, o in enumerate(out):
    if o['t'] is None:
        prev = next((out[q] for q in range(k - 1, -1, -1) if out[q]['e']), None)
        nxt = next((out[q] for q in range(k + 1, len(out)) if out[q]['t']), None)
        a = prev['e'] if prev else 0; b = nxt['t'] if nxt else a + 3
        o['t'], o['e'] = a + 0.1, b - 0.1
for o in out:
    print(f"{o['t']:7.2f}-{o['e']:7.2f} {o['score']:.2f} {strip(o['text'])}")
json.dump(out, open(root / 'data/aligned.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
