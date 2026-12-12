/* ChaniLi – exports (CSV, Excel .xlsx, PDF via print), backup & restore. */
(function () {
  'use strict';
  const X = (window.EXP = {});
  const WS = { planned: 'מתוכנן', worked: 'עבדתי בפועל', canceled: 'בוטל' };
  const RS = { reported: 'דווחה', missing: 'טרם דווחה' };
  const PS = { unchecked: 'טרם נבדק בתלוש', paid: 'שולם', unpaid: 'לא שולם', inquiry: 'נדרש בירור' };
  X.labels = { WS, RS, PS };

  X.rows = (days, attCount) => {
    const head = ['תאריך לועזי', 'תאריך עברי', 'יום', 'גן', 'גננת', 'טלפון', 'כתובת', 'התחלה', 'סיום', 'שעות', 'סטטוס עבודה', 'סטטוס דיווח', 'אישור מצולם', 'סטטוס תשלום', 'הערות'];
    const rows = days.slice().sort((a, b) => a.date.localeCompare(b.date)).map((w) => [
      CL.fmtG(w.date), CL.fmtH(w.date), CL.DOW_HE[CL.dow(w.date)], w.kindergarten || '', w.teacherName || '', CL.displayPhone(w.phone),
      w.address || '', w.start, w.end, w.workStatus === 'worked' ? +CL.fmtHours(w.minutes || 0) : 0, WS[w.workStatus] || '',
      w.workStatus === 'worked' ? RS[w.reportStatus === 'reported' ? 'reported' : 'missing'] : '', (attCount[w.id] || 0) ? 'כן' : 'לא',
      PS[w.payStatus || 'unchecked'], w.notes || ''
    ]);
    return [head, ...rows];
  };

  X.csv = (rows) => {
    const q = (v) => { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    return new Blob(['﻿' + rows.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  };

  /* ---- Minimal XLSX writer (stored ZIP, no compression) ---- */
  const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const zip = (files) => {
    const enc = new TextEncoder(); const parts = []; const cent = []; let off = 0;
    for (const [name, text] of files) {
      const nb = enc.encode(name), db = enc.encode(text), crc = crc32(db);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint32(14, crc, true); h.setUint32(18, db.length, true); h.setUint32(22, db.length, true); h.setUint16(26, nb.length, true);
      parts.push(new Uint8Array(h.buffer), nb, db);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint32(16, crc, true); c.setUint32(20, db.length, true); c.setUint32(24, db.length, true); c.setUint16(28, nb.length, true); c.setUint32(42, off, true);
      cent.push(new Uint8Array(c.buffer), nb);
      off += 30 + nb.length + db.length;
    }
    const csize = cent.reduce((a, b) => a + b.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...cent, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  };
  const xesc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const col = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  X.xlsx = (sheets) => {
    const sheetXml = (rows) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${rows[0].map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${i === rows[0].length - 1 ? 40 : 16}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
      const ref = col(ci) + (ri + 1); const st = ri === 0 ? ' s="1"' : '';
      return typeof v === 'number' ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
    }).join('')}</row>`).join('')}</sheetData></worksheet>`;
    const files = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xesc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FF7A3358"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF0F6"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows)])
    ];
    return zip(files);
  };

  /* ---- PDF: a branded RTL report rendered into #print-root, then the system print dialog ("Save as PDF") ---- */
  X.printReport = async ({ title, sub, days, attByDay, includeImages, stats }) => {
    const E = UI.esc;
    let root = document.getElementById('print-root');
    if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.appendChild(root); }
    const rows = days.slice().sort((a, b) => a.date.localeCompare(b.date));
    const urls = [];
    const imgHtml = (w) => {
      const atts = (attByDay[w.id] || []);
      if (!includeImages || !atts.length) return '';
      return `<tr><td colspan="8"><div class="imgs">${atts.map((a) => { const u = URL.createObjectURL(a.blob); urls.push(u); return `<figure><img src="${u}" alt=""></figure>`; }).join('')}</div></td></tr>`;
    };
    root.innerHTML = `<div class="rep"><div class="rep-head"><div><div>ב״ה</div><h1>${E(title)}</h1><div>${E(sub)}</div></div><div style="text-align:left"><b style="color:#D96C9F;font-size:18px">ChaniLi</b><br>כל יום עבודה נחשב ♡</div></div>
      ${stats ? `<p>ימי עבודה: <b>${stats.days}</b> · שעות: <b>${stats.hours}</b> · דווחו: <b class="ok">${stats.reported}</b> · טרם דווחו: <b class="bad">${stats.missing}</b> · אחוז השלמה: <b>${stats.pct}%</b></p>` : ''}
      <table><thead><tr><th>תאריך</th><th>תאריך עברי</th><th>גן</th><th>גננת</th><th>שעות</th><th>סטטוס</th><th>דיווח</th><th>אישור</th></tr></thead><tbody>
      ${rows.map((w) => `<tr><td>${CL.fmtG(w.date)}<br>${CL.DOW_HE[CL.dow(w.date)]}</td><td>${E(CL.fmtH(w.date))}</td><td>${E(w.kindergarten)}</td><td>${E(w.teacherName)}<br>${E(CL.displayPhone(w.phone))}</td><td>${w.start}–${w.end}<br>${w.workStatus === 'worked' ? CL.fmtHours(w.minutes) + ' ש׳' : ''}</td><td>${WS[w.workStatus]}</td><td>${w.workStatus !== 'worked' ? '' : w.reportStatus === 'reported' ? '<span class="ok">דווחה</span>' : '<span class="bad">טרם דווחה</span>'}</td><td>${(attByDay[w.id] || []).length ? 'מצורף' : '—'}</td></tr>${imgHtml(w)}`).join('')}
      </tbody></table>${rows.length ? '' : '<p>אין רשומות בתקופה שנבחרה.</p>'}
      <div class="foot">הופק ב־${CL.fmtG(CL.todayStr())} · ChaniLi – יומן ההחלפות שלי · הסטטוסים מעודכנים ידנית ואינם אימות מול משרד החינוך</div></div>`;
    await Promise.all(Array.from(root.querySelectorAll('img')).map((i) => i.decode().catch(() => {})));
    window.print();
    setTimeout(() => { urls.forEach(URL.revokeObjectURL); }, 60000);
  };

  /* ---- Backup & restore ---- */
  const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
  const unb64 = async (d) => (await fetch(d)).blob();
  X.backup = async () => {
    const [workdays, teachers, attachments, notifications, payments, settings] = await Promise.all(['workdays', 'teachers', 'attachments', 'notifications', 'payments', 'settings'].map((s) => CL.db.all(s)));
    const atts = [];
    for (const a of attachments) atts.push({ ...a, blob: await b64(a.blob), thumb: a.thumb ? await b64(a.thumb) : null });
    const data = { app: 'ChaniLi', format: 1, version: CL.VERSION, createdAt: new Date().toISOString(), workdays, teachers, attachments: atts, notifications, payments, settings };
    return new Blob([JSON.stringify(data)], { type: 'application/json' });
  };
  X.readBackup = async (file) => {
    const txt = await file.text();
    let d;
    try { d = JSON.parse(txt); } catch (e) { throw new Error('הקובץ אינו קובץ גיבוי תקין.'); }
    if (!d || d.app !== 'ChaniLi' || !Array.isArray(d.workdays) || !Array.isArray(d.teachers)) throw new Error('הקובץ אינו גיבוי של ChaniLi.');
    for (const w of d.workdays) if (!w.id || !/^\d{4}-\d{2}-\d{2}$/.test(w.date || '')) throw new Error('נמצאה רשומה פגומה בקובץ הגיבוי.');
    return d;
  };
  /** mode: 'merge' (keep existing, add missing, skip duplicates) | 'replace' */
  X.restore = async (d, mode) => {
    const stores = ['workdays', 'teachers', 'attachments', 'notifications', 'payments', 'settings'];
    if (mode === 'replace') for (const s of stores) await CL.db.clear(s);
    const existing = mode === 'merge' ? await CL.db.all('workdays') : [];
    const sig = new Set(existing.map((w) => `${w.date}|${CL.normPhone(w.phone)}|${(w.kindergarten || '').trim()}`));
    const ids = new Set(existing.map((w) => w.id));
    const keptDays = new Set();
    let added = 0, skipped = 0;
    for (const w of d.workdays) {
      const k = `${w.date}|${CL.normPhone(w.phone)}|${(w.kindergarten || '').trim()}`;
      if (mode === 'merge' && (ids.has(w.id) || sig.has(k))) { skipped++; continue; }
      await CL.db.put('workdays', w); keptDays.add(w.id); added++;
    }
    const tPhones = new Set((mode === 'merge' ? await CL.db.all('teachers') : []).map((t) => t.phone));
    for (const t of d.teachers) { if (mode === 'merge' && t.phone && tPhones.has(t.phone)) continue; await CL.db.put('teachers', t); }
    for (const a of d.attachments || []) {
      if (a.workdayId && !keptDays.has(a.workdayId)) continue;
      await CL.db.put('attachments', { ...a, blob: await unb64(a.blob), thumb: a.thumb ? await unb64(a.thumb) : null });
    }
    for (const p of d.payments || []) if (mode === 'replace' || !(await CL.db.get('payments', p.id))) await CL.db.put('payments', p);
    if (mode === 'replace') {
      for (const s of d.settings || []) await CL.db.put('settings', s);
      for (const n of d.notifications || []) await CL.db.put('notifications', n).catch(() => {});
    }
    return { added, skipped };
  };
})();
