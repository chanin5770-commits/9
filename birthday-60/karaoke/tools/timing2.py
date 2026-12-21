import json, re, numpy as np, librosa
from difflib import SequenceMatcher
CH = ["חיים ארוכים, חיים של שלום", "חיים של טובה, חיים של ברכה", "חיים של פרנסה, ח־יים", "של חילוץ עצמות"]
AV = ["אבינו היקר", "יקר לנו מכל אוצר", "רגע מיוחד ומרגש", "לחגוג איתך", "60 שנה"]
LINES = CH + CH + AV + ["תמיד עם חיוך ושמחה", "דאגה לכל המשפחה", "שלא ייחסר לנו דבר", "אין כמוך אבא שלנו בכל העולם"] + CH + AV + \
        ["מחזק מעודד ותומך", "בכל צעד איתנו הולך", "זכות עצומה להיות ילדך", "שתרווה רק נחת", "מכולנו האוהבים", "הילדים והנכדים",
         "סבא שלנו", "מאחלים לך נחת המון", "בריאות ושמחה", "חיבוק של אהבה", "שכל משאלותיך יתקיימו לטובה"]
def norm(w):
    w = re.sub(r"[^\u05d0-\u05ea0-9]", "", w)
    return "שישים" if w == "60" else w
asr = [(w["w"].strip(), w["s"], w["e"]) for s in json.load(open("kara/asr_voc.json")) for w in s["words"] if 6.0 < w["s"] < 187.0]
asr0 = [(w["w"].strip(), w["s"], w["e"]) for s in json.load(open("song3/asr.json")) for w in s["words"] if 166 < w["s"] < 171]
asr = sorted(asr + asr0, key=lambda x: x[1])     # the mix transcript caught "סבא שלנו"
flat = [(li, w) for li, l in enumerate(LINES) for w in l.replace(",", "").split()]
n, m = len(flat), len(asr)
sim = np.array([[SequenceMatcher(None, norm(f[1]), norm(a[0])).ratio() for a in asr] for f in flat])
D = np.zeros((n + 1, m + 1))
for i in range(n - 1, -1, -1):
    for j in range(m - 1, -1, -1):
        b = max(D[i + 1][j], D[i][j + 1])
        if sim[i, j] >= 0.34: b = max(b, sim[i, j] + D[i + 1][j + 1])
        D[i][j] = b
ts = [None] * n; te = [None] * n; i = j = 0
while i < n and j < m:
    if sim[i, j] >= 0.34 and abs(D[i][j] - (sim[i, j] + D[i + 1][j + 1])) < 1e-9:
        ts[i], te[i] = asr[j][1], asr[j][2]; i += 1; j += 1
    elif D[i][j] == D[i + 1][j]: i += 1
    else: j += 1
print("unmatched:", [(k, flat[k][1], LINES[flat[k][0]]) for k in range(n) if ts[k] is None])
FIX = json.load(open("kara/fix.json")) if __import__("os").path.exists("kara/fix.json") else {}
for k, v in FIX.items():
    ts[int(k)] = v[0]; te[int(k)] = v[1]
known = [k for k in range(n) if ts[k] is not None]
for k in range(n):
    if ts[k] is None:
        p = max(q for q in known if q < k); nx = min(q for q in known if q > k)
        ts[k] = ts[p] + (ts[nx] - ts[p]) * (k - p) / (nx - p); te[k] = ts[k] + 0.35
# refine on the separated vocals: onsets for starts, energy for ends
y, sr = librosa.load("kara/vocals.wav", sr=22050)
hop = 128; fps = sr / hop
rms = librosa.feature.rms(y=y, frame_length=1024, hop_length=hop)[0]
on = librosa.onset.onset_detect(y=y, sr=sr, hop_length=hop, backtrack=True, units="time", delta=0.05)
for k in range(n):
    c = on[np.abs(on - ts[k]) <= 0.15]
    if len(c): ts[k] = float(c[np.argmin(np.abs(c - ts[k]))])
for k in range(1, n):
    ts[k] = max(ts[k], ts[k - 1] + 0.10)
for k in range(n):
    nxt = ts[k + 1] if k + 1 < n else ts[k] + 3
    same = k + 1 < n and flat[k + 1][0] == flat[k][0]
    if same and nxt - ts[k] < 1.6:
        te[k] = nxt; continue
    a = int((ts[k] + 0.25) * fps); b = int(min(max(te[k], ts[k] + 0.5) + 0.8, nxt - 0.05) * fps)
    pk = rms[int(ts[k] * fps):int((ts[k] + 0.5) * fps)].max()
    seg = rms[a:b]
    below = np.where(seg < 0.10 * pk)[0] if len(seg) else []
    e = (a + below[0]) / fps if len(below) else max(b, a) / fps
    te[k] = float(min(max(e, ts[k] + 0.45), nxt))
out = []
for li, l in enumerate(LINES):
    ks = [k for k in range(n) if flat[k][0] == li]
    out.append(dict(text=l, words=[dict(k=k, w=flat[k][1], s=round(ts[k], 3), e=round(te[k], 3)) for k in ks]))
json.dump(out, open("kara/timing2.json", "w"), ensure_ascii=False)
for o in out:
    print(" ".join(f"{w['k']}:{w['w']}[{w['s']:.2f}-{w['e']:.2f}]" for w in o["words"]))
