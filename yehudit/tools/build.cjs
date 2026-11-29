#!/usr/bin/env node
// בונה את כל התוצרים הטקסטואליים מתוך src/film-data.cjs:
//   docs/01-script.md            תסריט מלא (סצנות, פעולה, דיאלוג)
//   docs/03-shot-list.md         רשימת שוטים עם זמנים
//   docs/04-shot-prompts.md      פרומפט ליצירה ולהנפשה לכל שוט
//   docs/05-recording-script.md  תסריט הקלטה לפי דובר, עם זמנים
//   dist/yehudit.srt             כתוביות
//   dist/yehudit.ass             כתוביות מעוצבות לצריבה (+ תוויות אנימטיק)
//   dist/manifest.json           רשימת שוטים מתוזמנת לרינדור האנימטיק
// ובודק: אורך כולל, קצב קריאה (תווים לשנייה), אורך שורה, ומספר שוטים.
const fs = require('fs');
const path = require('path');
const { SPEAKERS, CHAR, STYLE, NEGATIVE, SCENES } = require('../src/film-data.cjs');

const ROOT = path.join(__dirname, '..');
const out = (p, s) => { fs.mkdirSync(path.dirname(path.join(ROOT, p)), { recursive: true }); fs.writeFileSync(path.join(ROOT, p), s); };

const MAX_LINE = 42;      // תווים לשורת כתובית (התקן המקובל לכתוביות בעברית)
const MAX_CPS = 15;       // תווים לשנייה — מעל זה קשה לקרוא
const LEAD = 0.35;        // השהיה לפני השורה הראשונה בשוט
const GAP = 0.25;         // רווח בין כתוביות

const tc = (s, sep = ',') => {
  const ms = Math.round(s * 1000);
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60, r = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}${sep}${String(r).padStart(3, '0')}`;
};
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const assT = (s) => { const cs = Math.round(s * 100); return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, '0')}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`; };

// פיצול שורה ארוכה לשתי שורות מאוזנות, בגבול מילה, עדיפות אחרי פסיק/מקף
function wrap(text) {
  if (text.length <= MAX_LINE) return [text];
  const words = text.split(' ');
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    if (a.length > MAX_LINE || b.length > MAX_LINE) continue;
    let score = Math.abs(a.length - b.length);
    if (/[.!?]$/.test(a)) score -= 30;          // עדיפות עליונה: סוף משפט
    else if (/[,:;]$/.test(a)) score -= 18;     // אחר כך פסיק או נקודתיים
    if (b.startsWith('—')) score -= 18;         // מקף עובר לסוף השורה הראשונה (ראו למטה)
    const lines = b.startsWith('— ') ? [a + ' —', b.slice(2)] : [a, b];
    if (!best || score < best.score) best = { score, lines };
  }
  if (!best) throw new Error(`שורה ארוכה מדי לשתי שורות כתובית: ${text}`);
  return best.lines;
}

// ---- תזמון ----
const warnings = [];
const shots = [];
const cues = [];
let t = 0, shotNo = 0;
for (const sc of SCENES) {
  sc.start = t;
  for (const s of sc.shots) {
    shotNo++;
    const shot = { ...s, no: shotNo, scene: sc.n, sceneTitle: sc.title, start: t, end: t + s.d, cues: [] };
    const totalChars = s.L.reduce((a, [, x]) => a + x.length, 0);
    const avail = s.d - LEAD - 0.3 - GAP * Math.max(0, s.L.length - 1);
    let ct = t + LEAD;
    for (const [who, text] of s.L) {
      const dur = avail * (text.length / totalChars);
      const cps = text.length / dur;
      const wps = text.split(/\s+/).length / dur;
      if (wps > 2.6) warnings.push(`שוט ${shotNo}: ${wps.toFixed(2)} מילים לשנייה — צפוף מדי לקריינות רגועה — "${text}"`);
      if (cps > MAX_CPS) warnings.push(`שוט ${shotNo}: קצב קריאה ${cps.toFixed(1)} תווים/שנייה — "${text}"`);
      const cue = { who, text, lines: wrap(text), start: ct, end: ct + dur, shot: shotNo };
      cues.push(cue); shot.cues.push(cue);
      ct += dur + GAP;
    }
    shots.push(shot);
    t += s.d;
  }
  sc.end = t;
}
const TOTAL = t;
// אם קיימת הקלטה מותאמת (tools/align_vo.py), הכתוביות של יהודית עוברות לזמנים האמיתיים של הקול
const VO_FILE = path.join(ROOT, 'src', 'vo-timing.json');
if (fs.existsSync(VO_FILE)) {
  const vo = JSON.parse(fs.readFileSync(VO_FILE, 'utf8'));
  for (const v of vo) {
    const c = cues[v.cue - 1];
    if (!c || c.text.replace(/\u00a0/g, ' ') !== v.text.replace(/\u00a0/g, ' ').replace(/[\u0591-\u05C7]/g, '') && !['Y', 'VO', 'YD'].includes(c.who)) continue;
    c.start = v.at; c.end = Math.max(v.end + 0.25, v.at + 1.0);
  }
  for (let i = 0; i + 1 < cues.length; i++) if (cues[i].end > cues[i + 1].start - 0.05) cues[i].end = cues[i + 1].start - 0.05;
}
if (TOTAL < 300 || TOTAL > 360) warnings.push(`אורך כולל ${TOTAL} שניות — מחוץ לטווח 5–6 דקות`);
if (shots.length < 45 || shots.length > 60) warnings.push(`מספר שוטים ${shots.length} — מחוץ לטווח 45–60`);

// ---- SRT ----
out('dist/yehudit.srt', cues.map((c, i) => `${i + 1}\n${tc(c.start)} --> ${tc(c.end)}\n${c.lines.join('\n')}\n`).join('\n'));

// ---- ASS ----
// RLM (U+200F) בתחילת כל שורה מבטיח כיוון RTL גם כשהשורה מתחילה בסימן פיסוק
const RLM = '‏';
const assLines = (c) => c.lines.map((l) => RLM + l).join('\\N');
const style = (who) => (who === 'VO' ? 'VO' : who === 'Y' || who === 'YD' ? 'Main' : 'Other');
function buildAss({ labels }) {
  const head = `[Script Info]
Title: יהודית — כוחה של אישה אחת
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Main,Heebo Medium,54,&H00FFFFFF,&H00FFFFFF,&H00141414,&H96000000,0,0,0,0,100,100,0,0,1,2.2,2.5,2,120,120,58,177
Style: VO,Heebo Medium,54,&H00F0F4F8,&H00FFFFFF,&H00141414,&H96000000,0,1,0,0,100,100,0,0,1,2.2,2.5,2,120,120,58,177
Style: Other,Heebo Medium,54,&H00A8DCF4,&H00FFFFFF,&H00141414,&H96000000,0,0,0,0,100,100,0,0,1,2.2,2.5,2,120,120,58,177
Style: Label,Heebo Regular,30,&H00C8D7E0,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,9,60,60,40,177
Style: LabelNo,Heebo Bold,30,&H0060B8E0,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,60,60,40,177
Style: Title,Frank Ruhl Libre Black,150,&H0070C8EC,&H00FFFFFF,&H00102030,&H00000000,0,0,0,0,100,100,0,0,1,2,6,5,0,0,0,177
Style: Sub,Frank Ruhl Libre Medium,62,&H00F0F0F0,&H00FFFFFF,&H00102030,&H00000000,0,0,0,0,100,100,0,0,1,1.5,4,5,0,0,0,177
Style: Values,Heebo Medium,46,&H0070C8EC,&H00FFFFFF,&H00102030,&H00000000,0,0,0,0,100,100,0,0,1,1,3,5,0,0,0,177

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const ev = [];
  for (const c of cues) ev.push(`Dialogue: 1,${assT(c.start)},${assT(c.end)},${style(c.who)},${c.who},0,0,0,,{\\fad(120,120)}${assLines(c)}`);
  const title = shots[shots.length - 1];
  const a = title.start;
  ev.push(`Dialogue: 2,${assT(a + 0.3)},${assT(title.end - 0.2)},Title,,0,0,0,,{\\pos(960,430)\\fad(900,700)}${RLM}יהודית`);
  ev.push(`Dialogue: 2,${assT(a + 1.0)},${assT(title.end - 0.2)},Sub,,0,0,0,,{\\pos(960,575)\\fad(900,700)}${RLM}כוחה של אישה אחת`);
  ev.push(`Dialogue: 2,${assT(a + 1.8)},${assT(title.end - 0.2)},Values,,0,0,0,,{\\pos(960,690)\\fad(900,700)}${RLM}אמונה • אומץ • מסירות נפש`);
  if (labels) for (const s of shots) {
    if (s.t === 'כותרת') continue;
    ev.push(`Dialogue: 0,${assT(s.start)},${assT(s.end)},LabelNo,,0,0,0,,ANIMATIC  ·  SHOT ${String(s.no).padStart(2, '0')}  ·  ${mmss(s.start)}`);
    ev.push(`Dialogue: 0,${assT(s.start)},${assT(s.end)},Label,,0,0,0,,${RLM}סצנה ${s.scene}: ${s.sceneTitle} · ${s.t} · ${s.cam.split(',')[0]}`);
  }
  return head + ev.join('\n') + '\n';
}
out('dist/yehudit.ass', buildAss({ labels: false }));
out('dist/work/animatic.ass', buildAss({ labels: true }));

// ---- manifest ----
out('dist/manifest.json', JSON.stringify({ total: TOTAL, scenes: SCENES.map(({ n, title, start, end, music }) => ({ n, title, start, end, music })),
  shots: shots.map(({ no, scene, start, end, d, p, kb, t, src }) => ({ no, scene, start, end, d, p, kb, t, src })),
  cues: cues.map(({ who, start, end }) => ({ who, start, end })) }, null, 1));

// ---- תסריט ----
const sp = (w) => SPEAKERS[w];
let md = `# יהודית — כוחה של אישה אחת\n## תסריט מלא\n\nאורך: ${mmss(TOTAL)} · ${SCENES.length} סצנות · ${shots.length} שוטים · עברית, 16:9\n\n> הסרט מסופר בגוף ראשון. יהודית מדברת אל הצופות מתוך "חדר הנר" (ההווה של הסיפור, אחרי שהכול כבר קרה), ומשם הסרט נכנס לזיכרונות שלה ויוצא מהם.\n> **הדגשה מוסכמת:** «עדות» היא יהודית מול המצלמה. «קריינות» היא קולה מעל הפלאשבקים. «בתוך הסצנה» הוא דיאלוג חי.\n\n`;
for (const sc of SCENES) {
  md += `---\n\n### סצנה ${sc.n} · ${sc.title}  \`${mmss(sc.start)}–${mmss(sc.end)}\`\n\n*אווירה:* ${sc.look}  \n*מוזיקה:* ${sc.music}\n\n`;
  for (const s of shots.filter((x) => x.scene === sc.n)) {
    md += `**${s.no}.** ${s.v}\n\n`;
    for (const c of s.cues) md += `> **${sp(c.who)}:** ${c.text}\n\n`;
  }
}
out('docs/01-script.md', md);

// ---- רשימת שוטים ----
let sl = `# רשימת שוטים\n\n${shots.length} שוטים · ${mmss(TOTAL)}. הזמנים מדויקים ותואמים לקובץ הכתוביות ולאנימטיק.\n\nסוגי שוטים: **עדות** (יהודית למצלמה, נדרש ליפ-סינק) · **פלאשבק** · **סצנה** (דיאלוג, נדרש ליפ-סינק) · **כותרת**\n\n`;
for (const sc of SCENES) {
  sl += `## סצנה ${sc.n} · ${sc.title}\n\n| # | זמן | משך | סוג | תמונה | מצלמה | סאונד | דיבור |\n|---|---|---|---|---|---|---|---|\n`;
  for (const s of shots.filter((x) => x.scene === sc.n)) {
    sl += `| ${s.no} | ${mmss(s.start)}–${mmss(s.end)} | ${s.d} ש׳ | ${s.t} | ${s.v} | ${s.cam} | ${s.sfx} | ${s.cues.map((c) => `**${sp(c.who)}:** ${c.text}`).join('<br>') || '—'} |\n`;
  }
  sl += '\n';
}
out('docs/03-shot-list.md', sl);

// ---- פרומפטים ----
let pr = `# פרומפטים לכל שוט\n\nהפרומפטים באנגלית, כי כך מחוללי התמונות והווידאו מדייקים יותר. הטקסט שעל המסך מתווסף רק בעריכה, אף פעם לא בתוך התמונה.\n\n## איך עובדים\n\n1. **קודם כול יוצרים את גיליונות הדמויות** (ראו \`02-characters.md\`), ובוחרים תמונת רפרנס אחת קבועה לכל דמות.\n2. **פריים ראשון:** מריצים את פרומפט התמונה עם תמונת הרפרנס של הדמות (Character Reference / Omni-Reference / Ingredients). יחס 16:9, לפחות 1920×1080.\n3. **הנפשה:** מכניסים את הפריים לכלי image-to-video (Kling, Veo, Runway וכו') עם פרומפט התנועה, ובמשך השוט שבטבלה.\n4. **ליפ-סינק:** בשוטים מסוג «עדות» ו«סצנה» מסנכרנים את הקלטת הקול לשפתיים (למשל בכלי ליפ-סינק ייעודי) רק אחרי שהקריינות הסופית מוקלטת.\n5. **פרומפט שלילי לכל השוטים:**\n\n\`\`\`\n${NEGATIVE}\n\`\`\`\n\n## עוגני הדמויות\n\nהעוגנים כבר משולבים בכל פרומפט. הם כאן לנוחות:\n\n${Object.entries(CHAR).map(([k, v]) => `- **${k}:** \`${v}\``).join('\n')}\n\nסגנון קבוע: \`${STYLE}\`\n\n`;
for (const s of shots) {
  pr += `---\n\n### שוט ${s.no} · סצנה ${s.scene} (${s.sceneTitle}) · ${mmss(s.start)} · ${s.d} ש׳ · ${s.t}\n\n${s.v}\n\n**תמונה:**\n\`\`\`\n${s.img}\n\`\`\`\n**תנועה (${s.d}s):**\n\`\`\`\n${s.mot}, ${s.d} seconds, natural realistic motion, consistent face and costume\n\`\`\`\n\n`;
}
out('docs/04-shot-prompts.md', pr);

// ---- תסריט הקלטה ----
const byWho = {};
for (const c of cues) (byWho[c.who] ||= []).push(c);
let rec = `# תסריט הקלטה\n\nכל משפט עם הזמן שלו בסרט ועם החלון שעומד לרשותו. מקליטים כל משפט כקובץ נפרד, בשמות כמו \`VO_014.wav\` (לפי מספר השורה).\n\n## הוראות הגייה\n\n| כתיב | ניקוד והגייה | הערה |\n|---|---|---|\n| יהודית | יְהוּדִית | |\n| בתול | בֵּתוּל | שם העיר, כמו בסטוריבורד. **לאמת מול המקור** (בתרגומים נפוצים: בֵּית פּוּלְיָא / בְּתוּלְיָה) |\n| הולופרנס | הוֹלוֹפֶרְנֶס | בסטוריבורד נכתב "הולופרנש". בעברית מקובל "הולופרנס". **לאמת מול המקור** |\n| עוזיהו | עֻזִּיָּהוּ | |\n| מנשה | מְנַשֶּׁה | |\n| יעל, אשת חבר הקיני | יָעֵל, אֵשֶׁת חֶבֶר הַקֵּינִי | |\n| ה׳ | "השם" | בכל מקום מלבד התפילה. בתפילה בסצנה 13 להחליט עם רב/משפיעה: "השם" או "אדושם" |\n| אלוקי ישראל | אֱלוֹקֵי יִשְׂרָאֵל | בכתיב חב"ד, ב-ק׳ |\n| נסו על נפשם | נָסוּ | |\n| שפחתי | שִׁפְחָתִי | |\n\n## הנחיות לקול של יהודית\n\n- אישה בוגרת, בערך בת 40. עברית ישראלית טבעית, קול חם ועמוק ונוכח. מספרת חוויה אישית, לא מקריאה מאמר.\n- **עדות (למצלמה):** אינטימית, קרובה למיקרופון, חיוכים קטנים נשמעים.\n- **קריינות:** קצת יותר רכה, עם זיכרון. בסצנות המצור יש עייפות. בלילה השלישי יש מתח מאופק.\n- **סצנה 13 (תפילה):** לחישה רועדת, כמעט שבירה.\n- **סצנה 16 (המסר):** חום, ביטחון, הזמנה. ההפסקה אחרי "גם אני הייתי אישה אחת." מכוונת.\n- אותה שחקנית או אותו קול לאורך כל הסרט.\n\n`;
let n = 0;
const order = Object.keys(byWho).sort((a, b) => (a === 'Y' || a === 'VO' || a === 'YD' ? -1 : 1) - (b === 'Y' || b === 'VO' || b === 'YD' ? -1 : 1));
rec += `## כל השורות לפי סדר הסרט\n\n| # | שוט | זמן | חלון | דובר | טקסט |\n|---|---|---|---|---|---|\n`;
for (const c of cues) rec += `| ${String(++n).padStart(3, '0')} | ${c.shot} | ${mmss(c.start)} | ${(c.end - c.start).toFixed(1)} ש׳ | ${sp(c.who)} | ${c.text} |\n`;
rec += `\n## לפי דובר\n\n`;
for (const w of order) rec += `### ${sp(w)} (${byWho[w].length})\n\n${byWho[w].map((c) => `- \`${mmss(c.start)}\` ${c.text}`).join('\n')}\n\n`;
out('docs/05-recording-script.md', rec);

// ---- קריינות: טקסט מדויק לקריאה ----
const NOTES = require('../src/narration-notes.cjs');
const missing = cues.filter((c) => !NOTES[c.text]).map((c) => c.text);
if (missing.length) { console.error('שורות בלי הנחיית קריינות ב-src/narration-notes.cjs:\n  ' + missing.join('\n  ')); process.exit(1); }
const unused = Object.keys(NOTES).filter((k) => !cues.some((c) => c.text === k));
if (unused.length) warnings.push('הנחיות קריינות שאינן תואמות אף שורה: ' + unused.join(' / '));
const plain = (r) => r.replace(/\s*\|\|\s*/g, '... ').replace(/\s*\|\s*/g, ' ').replace(/\.\.\.\s*$/, '').trim();
const clean = (x) => x.replace(/ /g, ' ');
let nar = `# טקסט הקריינות המדויק\n\nכל מה שנאמר בסרט, לפי הסדר. כל שורה מופיעה עם הרגע שבו היא מתחילה בסרטון ועם הזמן המרבי שעומד לרשותה, כך שהקריינות תתאים בדיוק לאנימטיק ולכתוביות.\n\n**סימנים:** \`|\` הפסקה קצרה (נשימה) · \`||\` הפסקה ארוכה (שנייה בערך) · הניקוד מופיע רק במילים שאפשר לטעות בהגייתן · את "ה׳" הוגים "השם".\n\n**קצב:** רגוע, בערך 2–2.5 מילים לשנייה. מותר לסיים לפני סוף החלון, לא אחריו. אם משפט יוצא ארוך יותר, מאריכים את השוט ב-\`src/film-data.cjs\` ומריצים את הבנייה מחדש.\n\n**איך מקליטים:** מקליטים כל שורה כקובץ נפרד, בשם לפי המספר (\`001.wav\`, \`002.wav\` וכו'). אפשר להקליט מול האנימטיק: הכתובית מופיעה בדיוק ברגע שבו השורה צריכה להתחיל.\n\n**דוברים:** יהודית (רוב הטקסט) · עוזיהו (גבר מבוגר) · הולופרנס (גבר, קר) · שומר · איש מן הקהל. הקולות הגבריים קצרים מאוד: ${cues.filter((c) => !['Y', 'VO', 'YD'].includes(c.who)).length} שורות בסך הכול.\n\n`;
let curScene = 0;
cues.forEach((c, i) => {
  const sh = shots.find((x) => x.no === c.shot);
  if (sh.scene !== curScene) { curScene = sh.scene; const sc = SCENES.find((x) => x.n === curScene); nar += `\n---\n\n## סצנה ${sc.n} · ${sc.title}\n\n`; }
  const n = NOTES[c.text], win = (c.end - c.start).toFixed(1), w = c.text.split(/\s+/).length;
  nar += `**${String(i + 1).padStart(3, '0')}** · \`${mmss(c.start)}\` · עד ${win} ש׳ · **${sp(c.who)}** · שוט ${c.shot}\n\n> ${clean(n.read)}\n\n*${n.dir}*\n\n`;
});
out('docs/07-narration.md', nar);
// גרסת טקסט רציף: נוסח נקי לקריאה או ל-TTS, עם זמנים
out('dist/narration.txt', cues.map((c, i) => `${String(i + 1).padStart(3, '0')}\t${mmss(c.start)}\t${(c.end - c.start).toFixed(1)}s\t${SPEAKERS[c.who]}\t${plain(clean(NOTES[c.text].read))}`).join('\n') + '\n');
// רק יהודית, טקסט רציף בלי ניקוד — לקריאה חופשית
out('dist/narration-yehudit-plain.txt', SCENES.map((sc) => `[סצנה ${sc.n} · ${sc.title}]\n` + cues.filter((c) => shots.find((x) => x.no === c.shot).scene === sc.n).map((c) => (['Y', 'VO', 'YD'].includes(c.who) ? '' : `(${SPEAKERS[c.who]}) `) + clean(c.text)).join('\n')).join('\n\n') + '\n');

// ---- דוח ----
const words = cues.reduce((a, c) => a + c.text.split(/\s+/).length, 0);
console.log(`אורך: ${TOTAL} ש׳ (${mmss(TOTAL)}) | סצנות: ${SCENES.length} | שוטים: ${shots.length} | כתוביות: ${cues.length} | מילים: ${words}`);
for (const sc of SCENES) console.log(`  ${String(sc.n).padStart(2)} ${mmss(sc.start)}–${mmss(sc.end)} ${sc.title}`);
if (warnings.length) { console.log('\nאזהרות:'); warnings.forEach((w) => console.log('  ! ' + w)); process.exitCode = 1; } else console.log('\nאין אזהרות.');
