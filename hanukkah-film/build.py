#!/usr/bin/env python3
"""Edit + render: Hanukkah party film. Source files are only read, never modified.

python3 build.py segs [ids...]   render segment intermediates (video + processed audio)
python3 build.py final           assemble transitions, FX track, audio mix -> final MP4
"""
import json, math, os, subprocess, sys
import numpy as np

RAW = "/home/user/raw"; WK = "/home/user/work"; STAB = WK + "/stab"; SEG = WK + "/seg"
OUT = "/home/user/9/dist/מסיבת חנוכה - גן עטרת חיה.mp4"
FPS = 30; SR = 48000; SPF = SR // FPS
os.makedirs(SEG, exist_ok=True)

GRADE = ("hqdn3d=1.5:1.5:4:4,eq=gamma=1.07:contrast=1.06:saturation=1.07,"
         "colorbalance=rs=0.03:bs=-0.04:rm=0.04:gm=0.01:bm=-0.04:rh=0.03:bh=-0.04,"
         "unsharp=5:5:0.45:5:5:0,vignette=angle=0.45:mode=forward")
WAPRE = "scale=1932:1080:flags=lanczos,crop=1920:1080,hqdn3d=3:3:6:6,unsharp=5:5:0.7:5:5:0"
AUDIO = "highpass=f=70,afftdn=nr=8:nf=-34:tn=1"

def R(n): return f"{RAW}/{n}.mp4"
def S(n): return f"{STAB}/{n}.mp4"
def fr(t): return int(round(t * FPS))

# piece: (src, start, out_seconds, speed, kind)  kind: main | wa | photo
def P(src, start, out, speed=1.0, kind="main"): return (src, start, out, speed, kind)

def clip_pieces(src, a, b, slow=(), cams=()):
    """Main camera a..b with slow-motion inserts [(t, out_len, speed)] and
    second-camera cutaways [(t0, t1, wa_src, offset)] where main_t = wa_t + offset.
    Audio always stays the continuous main-camera track."""
    ev = sorted([(t, t + L, "slow", (L, s)) for t, L, s in slow] +
                [(t0, t1, "cam", (w, k)) for t0, t1, w, k in cams])
    pieces, t = [], a
    for t0, t1, typ, arg in ev:
        if t0 > t: pieces.append(P(src, t, t0 - t))
        if typ == "slow":
            L, s = arg; pieces.append(P(src, t0, L, s))
        else:
            w, k = arg; pieces.append(P(w, t0 - k, t1 - t0, 1.0, "wa"))
        t = t1
    pieces.append(P(src, t, b - t))
    return pieces

PH = lambda n: f"{SEG}/photo_{n}.mp4"
A, B_, C, D, E, F, G, H, I = (R("20261127_085233"), R("20261127_085617"), R("20261127_085800"),
    R("20261127_090016"), R("20261127_090209"), R("20261127_090710"), R("20261127_091233"),
    R("20261127_092413"), S("20261127_092942"))
W1, W2, W3 = S("VID-20261128-WA0001"), S("VID-20261128-WA0002"), S("VID-20261128-WA0003")

PHOTOS = ["085615", "085752", "085948", "085950", "090854", "092605", "092658", "092701",
          "092703", "092706", "092711", "092721", "092747", "093008", "093108", "093110"]
KB = ["in", "right", "out", "left"]

# ---------------------------------------------------------------- segments
SEGS = [
    dict(id="open", kind="montage", xf=0.6,
         shots=[P(A, 45.3, 3.6, 0.25), P(C, 11.5, 3.2, 0.25), P(F, 40.0, 3.2, 0.5),
                P(I, 70.0, 3.2, 0.25), P(H, 205.0, 4.0)],
         audio=(R("20261127_090016"), 1.0)),
    dict(id="A", src=A, a=0.0, b=81.6, zoom=True,
         pieces=clip_pieces(A, 0.0, 81.6, slow=[(46.2, 3.0, 0.25)])),
    dict(id="B", src=B_, a=0.0, b=4.5,
         pieces=[P(B_, 0.0, 2.0), P(PH("085615"), 0.0, 2.5, 1.0, "photo")]),
    dict(id="C", src=C, a=0.0, b=42.2, pieces=clip_pieces(C, 0.0, 42.2, slow=[(30.0, 3.0, 0.25)])),
    dict(id="D", src=D, a=0.2, b=73.5, pieces=clip_pieces(D, 0.2, 73.5, slow=[(44.0, 2.4, 0.5)])),
    dict(id="E", src=E, a=0.0, b=124.0, zoom=True,
         pieces=clip_pieces(E, 0.0, 124.0, cams=[(5.0, 10.5, W1, 0.41), (17.0, 22.0, W1, 0.40),
                                                 (25.5, 29.0, W1, 0.44)])),
    dict(id="F", src=F, a=0.0, b=103.0, pieces=clip_pieces(F, 0.0, 103.0, slow=[(36.0, 2.4, 0.5)])),
    dict(id="W3", src=R("VID-20261128-WA0003"), a=0.0, b=41.2, pieces=[P(W3, 0.0, 41.2, 1.0, "wa")]),
    dict(id="G", src=G, a=0.0, b=161.7,
         pieces=clip_pieces(G, 0.0, 161.7, cams=[(33.0, 38.0, W2, 28.177), (39.3, 45.0, W2, 28.177),
                                                 (51.0, 57.0, W2, 28.177)])),
    dict(id="H", src=H, a=0.0, b=216.3, zoom=True, pieces=[P(H, 0.0, 216.3)]),
    dict(id="I", src=R("20261127_092942"), a=0.0, b=111.4, pieces=[P(I, 0.0, 111.4)]),
    dict(id="close", kind="photos", xf=0.7, each=2.4, last=5.0, audio=(H, 150.0)),
]
# transition length (s) between SEGS[k] and SEGS[k+1]
XF = [1.2, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.5]

def seg_len(s):
    if s.get("kind") == "montage":
        return sum(fr(p[2]) for p in s["shots"]) - fr(s["xf"]) * (len(s["shots"]) - 1)
    if s.get("kind") == "photos":
        n = len(PHOTOS)
        return fr(s["each"]) * (n - 1) + fr(s["last"]) - fr(s["xf"]) * (n - 1)
    return sum(fr(p[2]) for p in s["pieces"])

def run(cmd):
    print("+", " ".join(cmd)[:400], flush=True)
    subprocess.run(cmd, check=True)

def piece_filter(i, p, push=False):
    src, st, out, sp, kind = p
    n = fr(out)
    f = f"[{i}:v]setpts=(PTS-STARTPTS)/{sp},fps={FPS}"
    if kind == "wa": f += "," + WAPRE
    elif kind == "main": f += ",scale=1920:1080:flags=lanczos"
    if push:
        f += f",scale=w='2*trunc(1920*(1+0.06*t/{out})/2)':h=-2:eval=frame:flags=bicubic,crop=1920:1080"
    f += f",tpad=stop_mode=clone:stop_duration=2,trim=end_frame={n},setpts=PTS-STARTPTS,format=yuv420p,setsar=1[p{i}]"
    return f

def piece_input(p):
    src, st, out, sp, kind = p
    return ["-ss", f"{st:.3f}", "-t", f"{out * sp + 1.0:.3f}", "-i", src]

def render_photo(name, frames, mode, path):
    kb = subprocess.Popen([sys.executable, WK + "/kb.py", f"{RAW}/20261127_{name}.jpg", str(frames), mode],
                          stdout=subprocess.PIPE)
    p2 = subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s",
                         "1920x1080", "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "faster",
                         "-crf", "14", "-pix_fmt", "yuv420p", path], stdin=kb.stdout, check=True)
    kb.wait()

ENC = ["-c:v", "libx264", "-preset", "faster", "-crf", "14", "-pix_fmt", "yuv420p", "-r", str(FPS)]

def render_audio(src, start, n_frames, path, fade_in=0.0, fade_out=0.0):
    ns = n_frames * SPF; dur = n_frames / FPS
    af = AUDIO
    if fade_in: af += f",afade=t=in:st=0:d={fade_in}"
    if fade_out: af += f",afade=t=out:st={dur - fade_out:.3f}:d={fade_out}"
    af += f",aresample={SR},apad,atrim=end_sample={ns}"
    run(["ffmpeg", "-v", "error", "-y", "-ss", f"{start:.3f}", "-t", f"{dur + 1:.3f}", "-i", src,
         "-vn", "-af", af, "-ac", "2", "-c:a", "pcm_f32le", path])

def render_seg(s):
    sid = s["id"]; N = seg_len(s); vout = f"{SEG}/{sid}.mp4"; aout = f"{SEG}/{sid}.wav"
    if s.get("kind") == "montage":
        shots = s["shots"]; xf = fr(s["xf"])
        args = sum((piece_input(p) for p in shots), [])
        fl = [piece_filter(i, p, push=(i == len(shots) - 1)) for i, p in enumerate(shots)]
        prev, acc = "p0", fr(shots[0][2])
        for i in range(1, len(shots)):
            off = (acc - xf) / FPS
            fl.append(f"[{prev}][p{i}]xfade=transition=fade:duration={s['xf']}:offset={off:.4f}[x{i}]")
            prev, acc = f"x{i}", acc - xf + fr(shots[i][2])
        fl.append(f"[{prev}]{GRADE},fade=t=in:st=0:d=1.6[v]")
        run(["ffmpeg", "-v", "error", "-y"] + args + ["-filter_complex", ";".join(fl), "-map", "[v]",
             "-frames:v", str(N)] + ENC + [vout])
        render_audio(s["audio"][0], s["audio"][1], N, aout, fade_in=3.0)
        return
    if s.get("kind") == "photos":
        each, last, xf = fr(s["each"]), fr(s["last"]), fr(s["xf"])
        paths = []
        for j, nm in enumerate(PHOTOS):
            pth = f"{SEG}/close_{nm}.mp4"
            render_photo(nm, last if j == len(PHOTOS) - 1 else each, KB[j % 4], pth)
            paths.append(pth)
        args = sum((["-i", p] for p in paths), [])
        fl, prev, acc = [], "0:v", each
        for j in range(1, len(paths)):
            off = (acc - xf) / FPS
            fl.append(f"[{prev}][{j}:v]xfade=transition=fade:duration={s['xf']}:offset={off:.4f}[x{j}]")
            prev = f"x{j}"; acc = acc - xf + (last if j == len(paths) - 1 else each)
        fl.append(f"[{prev}]{GRADE.split(',', 1)[1]},fade=t=out:st={(N / FPS) - 3.0:.3f}:d=3.0[v]")
        run(["ffmpeg", "-v", "error", "-y"] + args + ["-filter_complex", ";".join(fl), "-map", "[v]",
             "-frames:v", str(N)] + ENC + [vout])
        render_audio(s["audio"][0], s["audio"][1], N, aout, fade_in=1.5, fade_out=4.5)
        return
    # regular clip segment
    for p in s["pieces"]:
        if p[4] == "photo" and not os.path.exists(p[0]):
            render_photo(os.path.basename(p[0])[6:-4], fr(p[2]), "in", p[0])
    args = sum((piece_input(p) for p in s["pieces"]), [])
    fl = [piece_filter(i, p) for i, p in enumerate(s["pieces"])]
    k = len(s["pieces"])
    cat = "".join(f"[p{i}]" for i in range(k)) + f"concat=n={k}:v=1:a=0[c]" if k > 1 else "[p0]null[c]"
    fl.append(cat)
    post = ""
    if s.get("zoom"):
        # very slow breathing push-in/out (1.00 -> 1.035), sub-pixel smooth
        post = "scale=w='2*trunc(1920*(1+0.0175*(1-cos(2*PI*t/48)))/2)':h=-2:eval=frame:flags=bicubic,crop=1920:1080,"
    fl.append(f"[c]{post}{GRADE}[v]")
    run(["ffmpeg", "-v", "error", "-y"] + args + ["-filter_complex", ";".join(fl), "-map", "[v]",
         "-frames:v", str(N)] + ENC + [vout])
    render_audio(s["src"], s["a"], N, aout)

# ---------------------------------------------------------------- final
def timeline():
    starts, acc = [], 0
    for k, s in enumerate(SEGS):
        if k: acc -= fr(XF[k - 1])
        starts.append(acc); acc += seg_len(s)
    return starts, acc

def lufs(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
    line = [l for l in r.splitlines() if l.strip().startswith("I:")][-1]
    return float(line.split()[1])

def mix_audio(starts, total):
    out = np.zeros((total * SPF, 2), np.float32)
    for k, s in enumerate(SEGS):
        p = f"{SEG}/{s['id']}.wav"
        raw = open(p, "rb").read()
        di = raw.find(b"data"); x = np.frombuffer(raw[di + 8:], dtype=np.float32).reshape(-1, 2).copy()
        L = lufs(p); target = -16.0 if s["id"] not in ("open", "close") else -18.0
        g = 10 ** (max(-12, min(10, target - L)) / 20); x *= g
        n = len(x)
        if k > 0:  # equal-power fade-in over the incoming transition
            m = fr(XF[k - 1]) * SPF; w = np.sin(np.linspace(0, math.pi / 2, m))[:, None]; x[:m] *= w
        if k < len(SEGS) - 1:
            m = fr(XF[k]) * SPF; w = np.cos(np.linspace(0, math.pi / 2, m))[:, None]; x[n - m:] *= w
        o = starts[k] * SPF; out[o:o + n] += x
        print(f"audio {s['id']}: {L:.1f} LUFS -> gain {20 * math.log10(g):+.1f} dB", flush=True)
    path = f"{WK}/mix.f32"; out.tofile(path); return path

def fx_schedule(starts, total):
    T = lambda f: f / FPS
    sch = []
    o = SEGS[0]; L0 = T(seg_len(o))
    sch.append(dict(t0=0, t1=L0 + 0.6, sp=0.85, leak=0.0, edge=0, fade=1.5))
    acc = 0  # leak flashes on the opening's own shot changes
    for p in o["shots"][:-1]:
        acc += p[2] - o["xf"]; sch.append(dict(t0=acc - 0.5, t1=acc + 1.1, leak=0.55, fade=0.6))
    for k in range(len(SEGS) - 1):  # golden light dissolve on every transition
        tc = T(starts[k + 1]) + XF[k] / 2
        sch.append(dict(t0=tc - 1.0, t1=tc + 1.0, leak=0.75, sp=0.35, edge=1, fade=0.9))
    def seg_t(sid): k = [s["id"] for s in SEGS].index(sid); return T(starts[k]), k
    a0, _ = seg_t("A"); sch.append(dict(t0=a0, t1=a0 + 7, sp=0.45, edge=1, fade=1.5))
    # WOW: slow-motion inserts get a soft glow
    for s in SEGS:
        if "pieces" not in s: continue
        t, k = seg_t(s["id"]); acc = t
        for p in s["pieces"]:
            if p[3] != 1.0:
                sch.append(dict(t0=acc, t1=acc + p[2], leak=0.3, sp=0.4, edge=1, fade=0.7))
            acc += fr(p[2]) / FPS
    h0, kh = seg_t("H"); hl = T(seg_len(SEGS[kh]))
    sch.append(dict(t0=h0 + hl - 26, t1=h0 + hl, sp=0.5, leak=0.2, edge=1, fade=3))  # candles lit finale
    c0, kc = seg_t("close")
    sch.append(dict(t0=c0, t1=T(total), sp=0.7, leak=0.25, edge=0, fade=2.0))
    return sch

def final():
    starts, total = timeline()
    print("total", total / FPS, "s", flush=True)
    apath = mix_audio(starts, total)
    sch = fx_schedule(starts, total)
    json.dump(sch, open(f"{WK}/fx.json", "w"), indent=1)
    fxp = f"{WK}/fx.mp4"
    if not os.path.exists(fxp) or "--fx" in sys.argv:
        g = subprocess.Popen([sys.executable, WK + "/fx.py", f"{WK}/fx.json", str(total)], stdout=subprocess.PIPE)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "960x540",
                        "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "8",
                        "-pix_fmt", "yuv444p", fxp], stdin=g.stdout, check=True)
        g.wait()
    args = sum((["-i", f"{SEG}/{s['id']}.mp4"] for s in SEGS), [])
    nfx = len(SEGS); args += ["-i", fxp, "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", apath]
    fl, prev, acc = [], "0:v", seg_len(SEGS[0])
    for k in range(1, len(SEGS)):
        off = (acc - fr(XF[k - 1])) / FPS
        fl.append(f"[{prev}][{k}:v]xfade=transition=fade:duration={fr(XF[k-1])/FPS:.4f}:offset={off:.4f}[x{k}]")
        prev = f"x{k}"; acc = acc - fr(XF[k - 1]) + seg_len(SEGS[k])
    fl.append(f"[{prev}]format=gbrp[base]")
    fl.append(f"[{nfx}:v]scale=1920:1080:flags=bicubic,format=gbrp[fx]")
    fl.append("[base][fx]blend=all_mode=screen,format=yuv420p,fade=t=out:st=%.3f:d=1.0[v]" % (total / FPS - 1.0))
    fl.append(f"[{nfx + 1}:a]acompressor=threshold=-20dB:ratio=2.2:attack=15:release=300:makeup=1.5,"
              f"alimiter=limit=0.89:level=false,afade=t=out:st={total / FPS - 1.0:.3f}:d=1.0[a]")
    run(["ffmpeg", "-v", "error", "-stats", "-y"] + args + ["-filter_complex", ";".join(fl),
         "-map", "[v]", "-map", "[a]", "-frames:v", str(total),
         "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-profile:v", "high", "-level", "4.1",
         "-pix_fmt", "yuv420p", "-r", str(FPS), "-g", "60", "-bf", "2",
         "-c:a", "aac", "-b:a", "256k", "-ar", str(SR), "-movflags", "+faststart",
         "-metadata", "title=מסיבת חנוכה - גן עטרת חיה", OUT])

if __name__ == "__main__":
    if sys.argv[1] == "segs":
        ids = sys.argv[2:]
        for s in SEGS:
            if not ids or s["id"] in ids: render_seg(s)
    elif sys.argv[1] == "final":
        final()
    elif sys.argv[1] == "info":
        st, tot = timeline()
        for s, t in zip(SEGS, st): print(s["id"], t / FPS, seg_len(s) / FPS)
        print("total", tot / FPS)
