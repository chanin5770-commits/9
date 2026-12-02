"""Burned-in captions of the supplied clip WA0051 (source times, read from the frames) and their boxes.
Each box is measured on one frame inside a y-window. Output: data/wa_captions.json"""
import subprocess, json, pathlib
import numpy as np
root = pathlib.Path(__file__).resolve().parent.parent
SRC = root / 'footage/wa0051.mp4'
# (t0, t1, y-window in 720x1280 source px, corrected text lines)
CAPS = [
    (1.6, 10.0, (100, 260), ['יש חברות שהשם שולח', 'כמתנה לחיים...']),
    (29.9, 38.7, (100, 260), ['רחוקה מהעין,', 'קרובה אל הלב']),
    (43.0, 48.7, (100, 260), ['אילו רק היינו', 'גרות קרוב...']),
    (63.4, 66.7, (90, 230), ['רגע, את לא מבינה', 'מה קרה...']),
    (67.4, 70.3, (90, 230), ['יש לך דקה?']),
    (71.4, 74.4, (90, 230), ['חייבת לספר לך!']),
    (76.0, 86.6, (90, 230), ['ומי היה מאמין שהחברות שלנו', 'תהפוך למתנה גם לבנות שלנו...']),
    (91.6, 101.6, (90, 230), ['קשר מיוחד', 'שעובר מדור לדור']),
    (105.0, 117.3, (100, 260), ['שם, במונטנגרו,', 'את מאירה עולם שלם']),
    (130.8, 137.6, (100, 260), ['משלוח מיוחד', 'למונטנגרו!']),
    (161.8, 169.6, (320, 440), ['מזל טוב, מושקי!']),
    (183.4, 186.2, (400, 520), ['בריאות איתנה.']),
    (187.2, 190.2, (400, 520), ['שמחה אמיתית.']),
    (190.8, 193.8, (400, 520), ['נחת מהילדים.']),
    (194.6, 197.6, (400, 520), ['שפע והצלחה.']),
    (198.2, 201.2, (400, 520), ['הצלחה בשליחות.']),
    (201.8, 204.8, (400, 520), ['ניסים גלויים.']),
    (205.2, 208.4, (400, 540), ['הגשמת כל משאלות', 'הלב לטובה.']),
    (209.4, 219.6, (150, 440), ['אם הייתי יכולה לבחור', 'לנו מתנה אחת השנה,', 'הייתי בוחרת שנגור', 'קצת יותר קרוב...']),
    (232.0, 239.6, (140, 290), ['איזה מזל שהלב', 'לא צריך כרטיס טיסה']),
    (242.0, 251.6, (140, 420), ['לעוד שנים של חברות,', 'צחוקים, שמחות,', 'הרבה רגעים משותפים', 'וקצת פחות געגועים']),
    (254.6, 273.2, (560, 720), ['מזל טוב, מושקי שלי!', 'מחני, עד מונטנגרו']),
]
def frame(t):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-ss', str(t), '-i', str(SRC), '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(1280, 720, 3).astype(np.int16)
out = []
for t0, t1, (ya, yb), lines in CAPS:
    f = frame((t0 + t1) / 2)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    gold = (r > 160) & (g > 100) & (b < 150) & (r - b > 70)
    lum = f.mean(2); dark = np.zeros_like(gold)
    for dy, dx in [(-3, 0), (3, 0), (0, -3), (0, 3)]: dark |= np.roll(np.roll(lum, dy, 0), dx, 1) < 95
    m = gold & dark; m[:ya] = False; m[yb:] = False
    ys, xs = np.nonzero(m)
    if len(xs) > 30:
        box = [int(np.percentile(xs, 1)), int(np.percentile(ys, 1)), int(np.percentile(xs, 99)), int(np.percentile(ys, 99))]
    else:
        box = [60, ya, 660, yb]
    out.append({'t0': t0, 't1': t1, 'box': box, 'lines': lines, 'n': int(len(xs))})
    print(t0, box, len(xs), lines[0])
json.dump(out, open(root / 'data/wa_captions.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
