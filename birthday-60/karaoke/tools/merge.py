import json, numpy as np
A = json.load(open("kara/timing2.json")); F = json.load(open("kara/fa.json"))
aw = {w["k"]: w for l in A for w in l["words"]}
fw = {w["k"]: w for l in F for w in l["words"]}
good = [fw[k]["s"] - aw[k]["s"] for k in fw if fw[k]["score"] >= 0.3]
off = float(np.median(good)); print("asr->fa offset", off, len(good))
out = []; prev = -1
for li, L in enumerate(F):
    ms = np.mean([w["score"] for w in L["words"]])
    words = []
    for w in L["words"]:
        k = w["k"]; asr = aw[k]["s"] + off
        ok = ms >= 0.1 and w["score"] >= 0.1 and abs(w["s"] - asr) <= 0.6 and w["s"] >= prev + 0.12
        s = w["s"] if ok else max(asr, prev + 0.15)
        words.append(dict(k=k, w=w["w"], s=round(s, 3), e=w["e"] if ok else None, chars=w["chars"] if ok else None, src="fa" if ok else "asr"))
        prev = s
    out.append(dict(text=L["text"], words=words))
flat = [w for L in out for w in L["words"]]
for i, w in enumerate(flat):
    nxt = flat[i + 1]["s"] if i + 1 < len(flat) else w["s"] + 3
    if w["e"] is None: w["e"] = min(w["s"] + 0.6, nxt)
    w["e"] = round(min(w["e"], nxt), 3)
    if w["e"] - w["s"] < 0.15: w["e"] = round(min(w["s"] + 0.15, nxt), 3)
json.dump(out, open("kara/final_timing.json", "w"), ensure_ascii=False)
for L in out: print(" ".join(f"{w['k']}:{w['w']}[{w['s']:.2f}-{w['e']:.2f}{'' if w['src']=='fa' else '*'}]" for w in L["words"]))
