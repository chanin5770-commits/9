#!/usr/bin/env python3
"""מתאים הקלטת קריינות רציפה לשורות של יהודית ומציב כל שורה בזמן שלה בסרט.

קלט:  assets/vo/narration-full.wav            ההקלטה הרציפה
      assets/vo/transcript-words.json         תמלול עם זמן לכל מילה (Whisper, ivrit-ai)
      dist/manifest.json, dist/narration.txt  מתוך node tools/build.cjs
פלט:  src/vo-timing.json   לכל שורה: איפה היא בהקלטה ומתי היא נכנסת בסרט
      (build.cjs מעדכן לפיו את זמני הכתוביות, ו-render_animatic.py מציב לפיו את הקול)
"""
import json, os, re, difflib
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda *p: os.path.join(ROOT, *p)
HEAD, TAIL, MIN_GAP = 0.06, 0.18, 0.30   # שוליים סביב כל שורה, ורווח מינימלי בין שורות בסרט

def norm(w):
    w = re.sub(r'[֑-ׇ]', '', w).replace('ה׳', 'השם')
    w = re.sub(r'[^א-ת]', '', w)
    return w[:1] + re.sub(r'[וי]', '', w[1:])   # בלי ו׳ וי׳ אחרי האות הראשונה: כתיב מלא וחסר נחשבים זהים

words = json.load(open(J('assets', 'vo', 'transcript-words.json')))
tw = [(a, b, norm(w)) for a, b, w in words if norm(w)]
man = json.load(open(J('dist', 'manifest.json')))
rows = [l.split('\t') for l in open(J('dist', 'narration.txt'), encoding='utf-8').read().strip().split('\n')]
cues = [dict(i=int(r[0]), text=r[4], **man['cues'][int(r[0]) - 1]) for r in rows]
mine = [c for c in cues if c['who'] in ('Y', 'VO', 'YD')]

# רצף המילים המתוכנן, כל מילה עם מספר השורה שלה
plan = [(k, norm(w)) for k, c in enumerate(mine) for w in c['text'].replace('ה׳', 'השם').split() if norm(w)]
sm = difflib.SequenceMatcher(None, [p[1] for p in plan], [t[2] for t in tw], autojunk=False)
hit = {}
for blk in sm.get_matching_blocks():
    for d in range(blk.size): hit[blk.a + d] = blk.b + d
# כל שורה: מהמילה המותאמת הראשונה עד האחרונה, עם השלמה מהמילים שליד כשחסרה התאמה בקצוות
span = []
for k in range(len(mine)):
    idx = [hit[i] for i, (kk, _) in enumerate(plan) if kk == k and i in hit]
    span.append((min(idx), max(idx)) if idx else None)
for k, s in enumerate(span):
    if s is None: raise SystemExit(f'שורה לא נמצאה בהקלטה: {mine[k]["text"]}')
# הרחבת קצוות: מילים בהקלטה שלא שויכו לאף שורה מצטרפות לשורה שלפניהן
for k in range(len(span) - 1):
    a, b = span[k]; na = span[k + 1][0]
    if na - b > 1: span[k] = (a, na - 1)

out, last_end, matched = [], -1.0, 0
for k, c in enumerate(mine):
    a, b = span[k]
    prev_end = tw[span[k - 1][1]][1] if k else 0.0
    next_start = tw[span[k + 1][0]][0] if k + 1 < len(span) else 1e9
    sa = max(0.0, tw[a][0] - HEAD, (prev_end + tw[a][0]) / 2)      # לא לחתוך לתוך השורה הקודמת
    sb = min(tw[b][1] + TAIL, (tw[b][1] + next_start) / 2)          # ולא לתוך הבאה
    at = max(c['start'], last_end + MIN_GAP)
    dur = sb - sa
    out.append(dict(cue=c['i'], text=c['text'], src=[round(sa, 3), round(sb, 3)], at=round(at, 3), end=round(at + dur, 3),
                    planned=round(c['start'], 3), shift=round(at - c['start'], 2)))
    last_end = at + dur
json.dump(out, open(J('src', 'vo-timing.json'), 'w'), ensure_ascii=False, indent=1)
print(f'{len(out)} שורות. התאמת מילים: {len(hit)}/{len(plan)}')
for o in out:
    flag = f'  ⟵ מוזזת {o["shift"]:+.1f}ש׳' if o['shift'] > 0.05 else ''
    print(f"{o['cue']:3d}  בהקלטה {o['src'][0]:6.2f}-{o['src'][1]:6.2f}  בסרט {o['at']:6.2f}-{o['end']:6.2f}{flag}  {o['text'][:40]}")
