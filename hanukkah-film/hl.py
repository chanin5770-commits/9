#!/usr/bin/env python3
"""3-minute highlights film. Reuses grade/audio helpers from build.py.
python3 hl.py plan | chapters [ids] | final"""
import json, math, os, subprocess, sys
import numpy as np
sys.path.insert(0, "/home/user/work")
import build as B

WK = B.WK; RAW = B.RAW; STAB = B.STAB; FPS = 30; SR = 48000; SPF = SR // FPS
HL = WK + "/hl"; os.makedirs(HL, exist_ok=True)
OUT = "/home/user/9/dist/מסיבת חנוכה – גן עטרת חיה.mp4"
TOTAL = 180 * FPS

A, C, D, E, F, G, H = (B.R("20261127_085233"), B.R("20261127_085800"), B.R("20261127_090016"),
    B.R("20261127_090209"), B.R("20261127_090710"), B.R("20261127_091233"), B.R("20261127_092413"))
I = B.S("20261127_092942"); W1, W2 = B.S("VID-20261128-WA0001"), B.S("VID-20261128-WA0002")
W3 = STAB + "/VID-20261128-WA0003.mp4"; W3RAW = B.R("VID-20261128-WA0003")
IRAW = B.R("20261127_092942")

# ---- shot helpers. Lengths are in beats (or seconds when chapter has bpm None)
# sync: picture from the chapter's own audio source at the same moment (lip/dance sync)
# wa:   second camera at the same moment (main_t = wa_t + k)
# free: any source / time / speed (slow motion or montage) - not sync-dependent
def sync(n, z=(1.0, 1.04), p=(0.5, 0.5, 0.5, 0.5)): return dict(t="sync", n=n, z=z, p=p)
def wa(n, src, k, z=(1.0, 1.03), p=(0.5, 0.5, 0.5, 0.5)): return dict(t="wa", n=n, src=src, k=k, z=z, p=p)
def free(n, src, at, sp=1.0, z=(1.0, 1.06), p=(0.5, 0.5, 0.5, 0.5), kind="main"):
    return dict(t="free", n=n, src=src, at=at, sp=sp, z=z, p=p, kind=kind)
def photo(n, name, mode="in"): return dict(t="photo", n=n, name=name, mode=mode)

CH = [
    dict(id="open", audio=(W3RAW, 2.0), bpm=125, vsrc=W3, vkind="wa", fadein=1.2, shots=[
        free(4, A, 45.3, 0.25, z=(1.0, 1.08)),
        free(4, C, 11.5, 0.25, z=(1.05, 1.0)),
        sync(4, z=(1.0, 1.05)),
        free(4, F, 40.0, 0.5, z=(1.0, 1.07)),
        free(4, I, 70.0, 0.25, z=(1.04, 1.0)),
        free(4, D, 44.0, 0.5, z=(1.0, 1.06)),
        free(6, H, 205.0, 1.0, z=(1.0, 1.10), p=(0.5, 0.6, 0.5, 0.55))]),
    dict(id="A", audio=(A, 4.0), bpm=107, shots=[
        sync(8, z=(1.0, 1.08)),
        sync(4, z=(1.55, 1.6), p=(0.42, 0.45, 0.46, 0.45)),
        sync(4, z=(1.45, 1.5), p=(0.72, 0.5, 0.68, 0.5)),
        free(4, A, 46.6, 0.25, z=(1.0, 1.06)),
        sync(8, z=(1.08, 1.0)),
        sync(4, z=(1.45, 1.5), p=(0.58, 0.45, 0.54, 0.45)),
        sync(8, z=(1.0, 1.06))]),
    dict(id="C", audio=(C, 4.0), bpm=131, shots=[
        sync(8, z=(1.0, 1.06)),
        sync(4, z=(1.4, 1.45), p=(0.6, 0.6, 0.55, 0.6)),
        free(4, D, 46.0, 0.5, z=(1.0, 1.06)),
        sync(8, z=(1.05, 1.0)),
        sync(4, z=(1.4, 1.45), p=(0.45, 0.6, 0.5, 0.6)),
        free(4, C, 30.0, 0.25, z=(1.0, 1.07)),
        sync(12, z=(1.0, 1.08))]),
    dict(id="E", audio=(E, 10.0), bpm=None, shots=[
        sync(3.0, z=(1.0, 1.05)),
        wa(4.0, W1, 0.40, z=(1.0, 1.04)),
        sync(2.5, z=(1.45, 1.5), p=(0.55, 0.55, 0.6, 0.55)),
        wa(3.0, W1, 0.44, z=(1.03, 1.0))]),
    dict(id="F", audio=(F, 30.0), bpm=125, shots=[
        sync(8, z=(1.0, 1.06)),
        sync(4, z=(1.4, 1.45), p=(0.5, 0.55, 0.55, 0.55)),
        free(4, F, 36.0, 0.5, z=(1.0, 1.06)),
        sync(8, z=(1.06, 1.0)),
        sync(4, z=(1.4, 1.45), p=(0.4, 0.55, 0.45, 0.55)),
        sync(12, z=(1.0, 1.07))]),
    dict(id="W3", audio=(W3RAW, 20.0), bpm=125, vsrc=W3, vkind="wa", shots=[
        sync(8, z=(1.0, 1.05)), sync(8, z=(1.05, 1.0))]),
    dict(id="G1", audio=(G, 26.0), bpm=123, shots=[
        sync(8, z=(1.0, 1.06)),
        sync(4, z=(1.4, 1.45), p=(0.5, 0.55, 0.55, 0.55)),
        wa(8, W2, 28.177, z=(1.0, 1.04)),
        sync(4, z=(1.4, 1.45), p=(0.6, 0.55, 0.55, 0.55)),
        wa(8, W2, 28.177, z=(1.04, 1.0))]),
    dict(id="G2", audio=(G, 138.0), bpm=120, shots=[
        sync(8, z=(1.0, 1.08)),
        sync(8, z=(1.45, 1.5), p=(0.5, 0.7, 0.45, 0.7))]),
    dict(id="H1", audio=(H, 112.0), bpm=123, shots=[
        sync(8, z=(1.0, 1.05)),
        sync(4, z=(1.4, 1.45), p=(0.45, 0.5, 0.5, 0.5)),
        sync(8, z=(1.05, 1.0)),
        sync(8, z=(1.35, 1.4), p=(0.3, 0.5, 0.35, 0.5))]),
    dict(id="H2", audio=(H, 194.0), bpm=123, shots=[
        sync(12, z=(1.0, 1.1)),
        sync(8, z=(1.5, 1.55), p=(0.5, 0.8, 0.5, 0.78)),
        sync(8, z=(1.4, 1.45), p=(0.3, 0.45, 0.35, 0.45)),
        sync(12, z=(1.0, 1.12), p=(0.5, 0.55, 0.5, 0.55))]),
    dict(id="I", audio=(IRAW, 72.0), bpm=150, vsrc=I, shots=[
        sync(16, z=(1.0, 1.05)), sync(16, z=(1.05, 1.0)), sync(16, z=(1.0, 1.04))]),
    dict(id="end", audio=None, bpm=150, continues="I", fadeout=3.5, shots=[
        free(8, I, 94.0, 0.25, z=(1.0, 1.06)),
        free(8, F, 41.5, 0.5, z=(1.0, 1.05)),
        free(8, D, 69.0, 0.5, z=(1.0, 1.06)),
        photo(0, "092721", "in")]),   # n=0 -> fills to exactly 3:00
]
# chapter transitions: (xfade transition, seconds)
TR = [("fade", 1.0), ("smoothleft", 0.6), ("circleopen", 0.8), ("dissolve", 1.0), ("zoomin", 0.7),
      ("smoothright", 0.6), ("radial", 0.8), ("hblur", 0.6), ("fadeblack", 0.8), ("fade", 1.0), ("fade", 1.2)]

# ---------------------------------------------------------------- beat grid
_on = {}
def onset_env(src):
    if src in _on: return _on[src]
    x = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-ac", "1", "-ar", "11025", "-f", "f32le", "-"],
                       capture_output=True).stdout
    x = np.frombuffer(x, np.float32); hop = 110; w = np.hanning(512)
    S = np.array([np.log1p(10 * np.abs(np.fft.rfft(x[i:i + 512] * w))) for i in range(0, len(x) - 512, hop)])
    d = np.maximum(np.diff(S, axis=0), 0).sum(1); d = np.maximum(d - np.convolve(d, np.ones(50) / 50, "same"), 0)
    _on[src] = (d, 11025 / hop); return _on[src]

def beat_grid(src, t0, bpm, span=30):
    d, r = onset_env(src); best = (-1, None, None)
    for b in np.linspace(bpm * 0.97, bpm * 1.03, 25):
        per = 60 / b
        for ph in np.linspace(0, per, 40, endpoint=False):
            ts = t0 + ph + per * np.arange(int(span / per))
            idx = (ts * r).astype(int); idx = idx[idx < len(d)]
            s = d[idx].sum() + 0.5 * d[np.clip(idx + 1, 0, len(d) - 1)].sum()
            if s > best[0]: best = (s, per, t0 + ph)
    return best[1], best[2]  # period, first beat time >= t0

# ---------------------------------------------------------------- plan
def plan():
    chs = []
    for c in CH:
        if c.get("continues"):
            prev = next(x for x in chs if x["id"] == c["continues"]); per = prev["per"]
        elif c["bpm"]:
            per, b0 = beat_grid(c["audio"][0], c["audio"][1], c["bpm"])
        else:
            per, b0 = 1.0, c["audio"][1]
        if not c.get("continues"): a_in = b0
        shots = []; t = 0.0
        for s in c["shots"]:
            if s["n"] == 0: shots.append(dict(s, f0=None)); continue
            t1 = t + s["n"] * per
            shots.append(dict(s, f0=int(round(t * FPS)), f1=int(round(t1 * FPS)))); t = t1
        chs.append(dict(c, per=per, a_in=None if c.get("continues") else a_in, shots=shots,
                        frames=shots[-1]["f1"] if shots[-1]["f0"] is not None else int(round(t * FPS))))
    # the end card fills the remaining time so the film is exactly 3:00
    trf = [int(round(s * FPS)) for _, s in TR]
    used = sum(c["frames"] for c in chs) - sum(trf)
    last = chs[-1]; extra = TOTAL - used
    assert extra > 2 * FPS, f"no room for end card ({extra} frames)"
    ph = last["shots"][-1]; ph["f0"] = last["frames"]; ph["f1"] = last["frames"] + extra; last["frames"] += extra
    starts, acc = [], 0
    for k, c in enumerate(chs):
        if k: acc -= trf[k - 1]
        starts.append(acc); acc += c["frames"]
    assert acc == TOTAL, acc
    for k, c in enumerate(chs):  # continuing audio picks up exactly where the previous chapter's audio is
        if c.get("continues"):
            p = chs[k - 1]
            c["a_in"] = p["a_in"] + (p["frames"] - trf[k - 1]) / FPS
            c["audio"] = p["audio"]
        c["start"] = starts[k]
    return chs, trf

def zexpr(z, p, d):
    z0, z1 = z; px0, py0, px1, py1 = p
    Z = f"({z0}+({z1}-{z0})*min(t/{d:.3f},1))"
    PX = f"({px0}+({px1}-{px0})*min(t/{d:.3f},1))"; PY = f"({py0}+({py1}-{py0})*min(t/{d:.3f},1))"
    return (f"scale=w='2*trunc(1920*{Z}/2)':h=-2:eval=frame:flags=bicubic,"
            f"crop=1920:1080:x='(in_w-1920)*{PX}':y='(in_h-1080)*{PY}'")

def render_chapter(c):
    vout = f"{HL}/{c['id']}.mp4"; aout = f"{HL}/{c['id']}.wav"; N = c["frames"]
    args, fl = [], []
    for i, s in enumerate(c["shots"]):
        n = s["f1"] - s["f0"]; d = n / FPS
        if s["t"] == "photo":
            pth = f"{HL}/photo_{s['name']}.mp4"
            B.render_photo(s["name"], n + 10, s["mode"], pth)
            args += ["-i", pth]; fl.append(f"[{i}:v]trim=end_frame={n},setpts=PTS-STARTPTS,format=yuv420p,setsar=1[p{i}]")
            continue
        if s["t"] == "sync":
            src = c.get("vsrc", c["audio"][0]); st = c["a_in"] + s["f0"] / FPS; sp = 1.0; kind = c.get("vkind", "main")
        elif s["t"] == "wa":
            src = s["src"]; st = c["a_in"] + s["f0"] / FPS - s["k"]; sp = 1.0; kind = "wa"
        else:
            src, st, sp, kind = s["src"], s["at"], s["sp"], s["kind"]
        args += ["-ss", f"{st:.3f}", "-t", f"{d * sp + 1.0:.3f}", "-i", src]
        f = f"[{i}:v]setpts=(PTS-STARTPTS)/{sp},fps={FPS}"
        f += "," + (B.WAPRE if kind == "wa" else "scale=1920:1080:flags=lanczos")
        f += "," + zexpr(s["z"], s["p"], d)
        f += f",tpad=stop_mode=clone:stop_duration=2,trim=end_frame={n},setpts=PTS-STARTPTS,format=yuv420p,setsar=1[p{i}]"
        fl.append(f)
    k = len(c["shots"])
    fl.append("".join(f"[p{i}]" for i in range(k)) + f"concat=n={k}:v=1:a=0[c]")
    post = B.GRADE
    if c.get("fadein"): post += f",fade=t=in:st=0:d={c['fadein']}"
    if c.get("fadeout"): post += f",fade=t=out:st={N / FPS - c['fadeout']:.3f}:d={c['fadeout']}"
    fl.append(f"[c]{post}[v]")
    B.run(["ffmpeg", "-v", "error", "-y"] + args + ["-filter_complex", ";".join(fl), "-map", "[v]",
           "-frames:v", str(N)] + B.ENC + [vout])
    B.render_audio(c["audio"][0], c["a_in"], N, aout, fade_in=c.get("fadein", 0) * 1.3,
                   fade_out=c.get("fadeout", 0) + 0.5 if c.get("fadeout") else 0)

def final():
    chs, trf = plan()
    # audio mix
    out = np.zeros((TOTAL * SPF, 2), np.float32)
    for k, c in enumerate(chs):
        raw = open(f"{HL}/{c['id']}.wav", "rb").read(); di = raw.find(b"data")
        x = np.frombuffer(raw[di + 8:], np.float32).reshape(-1, 2).copy()
        if c.get("continues"):
            g = chs[k - 1]["gain"]  # same take continuing: same gain, seamless
        else:
            L = B.lufs(f"{HL}/{c['id']}.wav"); g = 10 ** (max(-12, min(10, -16.0 - L)) / 20)
        c["gain"] = g; x *= g; n = len(x)
        if k: m = trf[k - 1] * SPF; x[:m] *= np.sin(np.linspace(0, math.pi / 2, m))[:, None]
        if k < len(chs) - 1: m = trf[k] * SPF; x[n - m:] *= np.cos(np.linspace(0, math.pi / 2, m))[:, None]
        o = c["start"] * SPF; out[o:o + n] += x
        print(f"{c['id']}: start {c['start'] / FPS:.2f}s len {c['frames'] / FPS:.2f}s gain {20 * math.log10(g):+.1f} dB")
    ap = f"{HL}/mix.f32"; out.tofile(ap)
    # FX schedule
    T = lambda f: f / FPS; sch = []
    o = chs[0]; sch.append(dict(t0=0, t1=T(o["frames"]) + 0.5, sp=0.9, edge=0, fade=1.0))
    for s in o["shots"][1:]:
        sch.append(dict(t0=T(s["f0"]) - 0.35, t1=T(s["f0"]) + 0.55, leak=0.6, fade=0.35))
    for k in range(len(chs) - 1):
        tc = T(chs[k + 1]["start"]) + TR[k][1] / 2
        sch.append(dict(t0=tc - 0.7, t1=tc + 0.7, leak=0.7, sp=0.4, edge=1, fade=0.6))
    for c in chs[1:-1]:
        for s in c["shots"]:
            if s["t"] == "free":
                sch.append(dict(t0=T(c["start"] + s["f0"]), t1=T(c["start"] + s["f1"]), leak=0.3, sp=0.45, edge=1, fade=0.5))
    h2 = next(c for c in chs if c["id"] == "H2")
    sch.append(dict(t0=T(h2["start"]) + 4, t1=T(h2["start"] + h2["frames"]), sp=0.6, leak=0.2, edge=1, fade=2.5))
    e = chs[-1]; sch.append(dict(t0=T(e["start"]), t1=180, sp=0.75, leak=0.25, edge=0, fade=1.5))
    json.dump(sch, open(f"{HL}/fx.json", "w"))
    fxp = f"{HL}/fx.mp4"
    g = subprocess.Popen([sys.executable, WK + "/fx.py", f"{HL}/fx.json", str(TOTAL)], stdout=subprocess.PIPE)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "960x540", "-r", "30",
                    "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "8", "-pix_fmt", "yuv444p", fxp],
                   stdin=g.stdout, check=True); g.wait()
    args = sum((["-i", f"{HL}/{c['id']}.mp4"] for c in chs), [])
    nf = len(chs); args += ["-i", fxp, "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", ap]
    fl, prev, acc = [], "0:v", chs[0]["frames"]
    for k in range(1, nf):
        off = (acc - trf[k - 1]) / FPS
        fl.append(f"[{prev}][{k}:v]xfade=transition={TR[k-1][0]}:duration={trf[k-1]/FPS:.4f}:offset={off:.4f}[x{k}]")
        prev = f"x{k}"; acc = acc - trf[k - 1] + chs[k]["frames"]
    fl.append(f"[{prev}]format=gbrp[base]")
    fl.append(f"[{nf}:v]scale=1920:1080:flags=bicubic,format=gbrp[fx]")
    fl.append("[base][fx]blend=all_mode=screen,format=yuv420p[v]")
    fl.append(f"[{nf + 1}:a]acompressor=threshold=-20dB:ratio=2:attack=15:release=300:makeup=1.4,"
              f"alimiter=limit=0.84:level=false,afade=t=out:st=178.6:d=1.4[a]")
    B.run(["ffmpeg", "-v", "error", "-stats", "-y"] + args + ["-filter_complex", ";".join(fl),
           "-map", "[v]", "-map", "[a]", "-frames:v", str(TOTAL), "-t", "180",
           "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-maxrate", "16M", "-bufsize", "24M",
           "-profile:v", "high", "-level", "4.1", "-pix_fmt", "yuv420p", "-r", "30", "-g", "60",
           "-c:a", "aac", "-b:a", "256k", "-ar", str(SR), "-movflags", "+faststart",
           "-metadata", "title=מסיבת חנוכה – גן עטרת חיה", OUT])

if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "plan":
        chs, trf = plan()
        for c in chs:
            print(f"{c['id']:5s} start {c['start']/FPS:7.2f}  len {c['frames']/FPS:6.2f}  beat {c['per']:.3f}s  a_in {c['a_in']:.2f}")
    elif cmd == "chapters":
        chs, _ = plan(); ids = sys.argv[2:]
        for c in chs:
            if not ids or c["id"] in ids: render_chapter(c)
    elif cmd == "final":
        final()
