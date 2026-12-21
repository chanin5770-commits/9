import json, numpy as np, torch, torchaudio, librosa
from torchaudio.pipelines import MMS_FA as bundle
ROM = dict(חיים="khayim", ארוכים="arukim", של="shel", שלום="shalom", טובה="tova", ברכה="bracha", פרנסה="parnasa",
  חילוץ="khilutz", עצמות="atzamot", אבינו="avinu", היקר="hayakar", יקר="yakar", לנו="lanu", מכל="mikol", אוצר="otzar",
  רגע="rega", מיוחד="meyukhad", ומרגש="umeragesh", לחגוג="lakhgog", איתך="itkha", שנה="shana", תמיד="tamid", עם="im",
  חיוך="khiyukh", ושמחה="vesimkha", דאגה="deaga", לכל="lekhol", המשפחה="hamishpakha", שלא="shelo", ייחסר="yekhsar",
  דבר="davar", אין="ein", כמוך="kamokha", אבא="aba", שלנו="shelanu", בכל="bekhol", העולם="haolam", מחזק="mekhazek",
  מעודד="meoded", ותומך="vetomekh", צעד="tzaad", איתנו="itanu", הולך="holekh", זכות="zkhut", עצומה="atzuma",
  להיות="lihyot", ילדך="yaldekha", שתרווה="shetirve", רק="rak", נחת="nakhat", מכולנו="mikulanu", האוהבים="haohavim",
  הילדים="hayeladim", והנכדים="vehanekhadim", סבא="saba", מאחלים="meakhalim", לך="lekha", המון="hamon", בריאות="briut",
  חיבוק="khibuk", אהבה="ahava", שכל="shekol", משאלותיך="mishaalotekha", יתקיימו="yitkaymu", לטובה="letova")
ROM["60"] = "shishim"; ROM["ח־יים"] = "khayim"
dev = "cpu"
model = bundle.get_model(with_star=False).to(dev); tok = bundle.get_tokenizer(); aligner = bundle.get_aligner()
y, sr = librosa.load("kara/vocals.wav", sr=16000)
T = json.load(open("kara/timing2.json"))
ASH = dict(שלום="sholem", טובה="toyve", ברכה="brokhe", פרנסה="parnose", עצמות="atzomos", חיים="khayim")
res = []
def run(seg, words):
    with torch.inference_mode():
        em, _ = model(seg)
    sp = aligner(em[0], tok(words))
    return em, sp, float(np.mean([s.score for w in sp for s in w]))
for li, L in enumerate(T):
    ws = L["words"]
    a = ws[0]["s"] - 1.2
    if li > 0: a = max(a, T[li - 1]["words"][-1]["s"] + 0.2)
    b = (T[li + 1]["words"][0]["s"] + 0.25) if li + 1 < len(T) else ws[-1]["e"] + 1.5
    b = max(b, ws[-1]["s"] + 0.8)
    seg = torch.tensor(y[int(a * 16000):int(b * 16000)])[None]
    words = [ROM[w["w"].replace(",", "")] for w in ws]
    em, spans, sc = run(seg, words)
    alt = [ASH.get(w["w"].replace(",", ""), ROM[w["w"].replace(",", "")]) for w in ws]
    if alt != words:
        em2, sp2, sc2 = run(seg, alt)
        if sc2 > sc: em, spans, sc = em2, sp2, sc2
    ratio = seg.shape[1] / em.shape[1] / 16000
    out = []
    for w, sp in zip(ws, spans):
        chars = [(a + s.start * ratio, a + s.end * ratio) for s in sp]
        out.append(dict(w=w["w"], k=w["k"], s=round(chars[0][0], 3), e=round(chars[-1][1], 3), chars=[[round(c0, 3), round(c1, 3)] for c0, c1 in chars], score=round(float(np.mean([s.score for s in sp])), 3)))
    res.append(dict(text=L["text"], words=out))
    print(" ".join(f"{o['k']}:{o['w']}[{o['s']:.2f}-{o['e']:.2f}|{o['score']:.2f}]" for o in out), flush=True)
json.dump(res, open("kara/fa.json", "w"), ensure_ascii=False)
