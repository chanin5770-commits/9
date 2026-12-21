import json, numpy as np
T = json.load(open("kara/final_timing.json"))
A = {w["k"]: w for l in json.load(open("kara/timing2.json")) for w in l["words"]}
W = {w["k"]: w for L in T for w in L["words"]}
OFF = 0.137
groups = [[list(range(0, 18)), list(range(18, 36)), list(range(66, 84))], [list(range(36, 49)), list(range(84, 97))]]
for g in groups:
    base = g[0]
    offs = [0.0]
    for other in g[1:]:
        d = [W[o]["s"] - W[b]["s"] for b, o in zip(base, other) if W[b]["src"] == "fa" and W[o]["src"] == "fa"]
        offs.append(float(np.median(d)))
    print("section offsets", offs)
    for j in range(len(base)):
        fa = [W[blk[j]]["s"] - off for blk, off in zip(g, offs) if W[blk[j]]["src"] == "fa"]
        asr = [A[blk[j]]["s"] + OFF - off for blk, off in zip(g, offs)]
        rel = float(np.median(fa)) if fa else float(np.median(asr))
        dur = [W[blk[j]]["e"] - W[blk[j]]["s"] for blk in g if W[blk[j]]["src"] == "fa"]
        for blk, off in zip(g, offs):
            w = W[blk[j]]; new = rel + off
            if w["src"] == "fa" and abs(new - w["s"]) <= 0.35: continue
            if abs(new - w["s"]) > 0.08: print(f"  {blk[j]}:{w['w']} {w['s']:.2f} -> {new:.2f}")
            if w["src"] != "fa" or abs(new - w["s"]) > 0.08:
                w["chars"] = None
            w["s"] = round(new, 3)
            if dur: w["e"] = round(new + float(np.median(dur)), 3)
flat = [w for L in T for w in L["words"]]
for i, w in enumerate(flat):
    if i: w["s"] = max(w["s"], flat[i - 1]["s"] + 0.12)
for i, w in enumerate(flat):
    nxt = flat[i + 1]["s"] if i + 1 < len(flat) else w["s"] + 3
    w["e"] = round(min(max(w["e"], w["s"] + 0.15), nxt), 3)
json.dump(T, open("kara/final_timing.json", "w"), ensure_ascii=False)
