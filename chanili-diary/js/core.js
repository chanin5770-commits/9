/* ChaniLi – shared core: dates, phones, IndexedDB, reminder engine.
   Classic script: loaded by the page and by the service worker (importScripts). */
(function (G) {
  'use strict';
  const CL = (G.CL = G.CL || {});
  const TZ = 'Asia/Jerusalem';
  CL.VERSION = '1.1.0';

  /* ---------------- Dates (all records keyed by 'YYYY-MM-DD' in Israel time) ---------------- */
  const pad = (n) => String(n).padStart(2, '0');
  const partsFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short'
  });
  /** Current wall-clock time in Israel (handles DST automatically). */
  CL.nowIL = function (d) {
    const p = {};
    for (const x of partsFmt.formatToParts(d || new Date())) p[x.type] = x.value;
    return {
      date: `${p.year}-${p.month}-${p.day}`,
      hh: +p.hour, mm: +p.minute,
      minutes: (+p.hour) * 60 + (+p.minute),
      dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday)
    };
  };
  CL.todayStr = () => CL.nowIL().date;
  CL.parse = (s) => { const [y, m, d] = s.split('-').map(Number); return { y, m, d }; };
  /** Date-only arithmetic in UTC so DST never shifts a day. */
  CL.toUTC = (s) => { const { y, m, d } = CL.parse(s); return new Date(Date.UTC(y, m - 1, d)); };
  CL.fromUTC = (dt) => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
  CL.addDays = (s, n) => { const dt = CL.toUTC(s); dt.setUTCDate(dt.getUTCDate() + n); return CL.fromUTC(dt); };
  CL.dow = (s) => CL.toUTC(s).getUTCDay();
  CL.diffDays = (a, b) => Math.round((CL.toUTC(a) - CL.toUTC(b)) / 864e5);
  CL.ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  CL.weekStart = (s) => CL.addDays(s, -CL.dow(s)); // Sunday
  CL.daysInGMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  CL.lastDayOfMonth = (s) => { const { y, m } = CL.parse(s); return CL.ymd(y, m, CL.daysInGMonth(y, m)); };
  CL.pad = pad;

  CL.DOW_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  CL.DOW_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
  CL.GMONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  CL.fmtG = (s) => { const { y, m, d } = CL.parse(s); return `${d}.${m}.${y}`; };
  CL.fmtGShort = (s) => { const { m, d } = CL.parse(s); return `${d}.${m}`; };
  CL.fmtGLong = (s) => { const { y, m, d } = CL.parse(s); return `${d} ב${CL.GMONTHS[m - 1]} ${y}`; };

  /* Hebrew calendar via @hebcal/core (global `hebcal`) */
  const HC = () => G.hebcal;
  CL.hdate = (s) => { const { y, m, d } = CL.parse(s); return new (HC().HDate)(new Date(y, m - 1, d, 12)); };
  CL.fromHDate = (hd) => { const g = hd.greg(); return CL.ymd(g.getFullYear(), g.getMonth() + 1, g.getDate()); };
  CL.fmtH = (s) => { try { return CL.hdate(s).renderGematriya(true); } catch (e) { return ''; } };
  CL.fmtHDay = (s) => { try { return CL.hdate(s).renderGematriya(true, true); } catch (e) { return ''; } };
  CL.hMonthName = (hd) => HC().Locale.gettext(hd.getMonthName(), 'he-x-NoNikud');
  CL.hMonthNameNum = (m, y) => HC().Locale.gettext(HC().HDate.getMonthName(m, y), 'he-x-NoNikud');
  CL.gematriya = (n) => HC().gematriya(n);
  CL.hDayNum = (s) => { try { return CL.gematriya(CL.hdate(s).getDate()); } catch (e) { return ''; } };

  const holidayCache = {};
  /** Israeli holidays for a gregorian year: { 'YYYY-MM-DD': [{name, chag}] } */
  CL.holidays = function (gy) {
    if (holidayCache[gy]) return holidayCache[gy];
    const out = {};
    try {
      const { HebrewCalendar, flags } = HC();
      const ev = HebrewCalendar.calendar({ start: new Date(gy, 0, 1), end: new Date(gy, 11, 31), il: true, locale: 'he' });
      const skip = flags.SPECIAL_SHABBAT | flags.SHABBAT_MEVARCHIM | flags.MOLAD | flags.DAF_YOMI | flags.PARSHA_HASHAVUA | flags.OMER_COUNT;
      for (const e of ev) {
        const f = e.getFlags();
        if (f & skip) continue;
        const s = CL.fromHDate(e.getDate());
        (out[s] = out[s] || []).push({ name: e.render('he-x-NoNikud'), chag: !!(f & flags.CHAG) });
      }
    } catch (e) { /* calendar lib missing: no holidays */ }
    return (holidayCache[gy] = out);
  };
  CL.dayHolidays = (s) => CL.holidays(CL.parse(s).y)[s] || [];
  CL.isRestDay = (s) => CL.dow(s) === 6 || CL.dayHolidays(s).some((h) => h.chag);

  /* ---------------- Time helpers ---------------- */
  CL.toMin = (t) => { if (!t) return 0; const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
  CL.minToHM = (n) => `${pad(Math.floor(n / 60) % 24)}:${pad(n % 60)}`;
  CL.duration = (a, b) => Math.max(0, CL.toMin(b) - CL.toMin(a));
  CL.fmtHours = (min) => { const h = min / 60; return (Math.round(h * 100) / 100).toString(); };

  /* ---------------- Israeli phone numbers ---------------- */
  /** Returns '9725XXXXXXXX' style international digits or '' if invalid. */
  CL.normPhone = function (raw) {
    if (!raw) return '';
    let d = String(raw).replace(/[^\d+]/g, '');
    if (d.startsWith('+')) d = d.slice(1);
    if (d.startsWith('00972')) d = d.slice(2);
    if (d.startsWith('972')) d = d.slice(3);
    if (d.startsWith('0')) d = d.slice(1);
    if (!/^\d+$/.test(d)) return '';
    // mobile 5X + 7 digits, landline 2/3/4/8/9 + 7 digits, 7X (VoIP) + 7 digits
    if (!/^(5\d{8}|[2-489]\d{7}|7\d{8})$/.test(d)) return '';
    return '972' + d;
  };
  CL.displayPhone = function (raw) {
    const n = CL.normPhone(raw);
    if (!n) return raw || '';
    const l = '0' + n.slice(3);
    return l.length === 10 ? `${l.slice(0, 3)}-${l.slice(3)}` : `${l.slice(0, 2)}-${l.slice(2)}`;
  };
  CL.waLink = (phone, text) => {
    const n = CL.normPhone(phone);
    return n ? `https://wa.me/${n}${text ? '?text=' + encodeURIComponent(text) : ''}` : '';
  };
  CL.telLink = (phone) => { const n = CL.normPhone(phone); return n ? `tel:+${n}` : ''; };
  CL.fill = (tpl, vars) => String(tpl || '').replace(/\[([^\]]+)\]/g, (m, k) => (vars[k] != null ? vars[k] : m));

  /* ---------------- IndexedDB ---------------- */
  const DB_NAME = 'chanili-diary';
  const DB_VER = 1;
  let dbp = null;
  CL.openDB = function () {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, DB_VER);
      r.onupgradeneeded = () => {
        const db = r.result;
        // Additive migrations only: never delete user data on version bumps.
        if (!db.objectStoreNames.contains('workdays')) {
          const s = db.createObjectStore('workdays', { keyPath: 'id' });
          s.createIndex('date', 'date'); s.createIndex('teacherId', 'teacherId');
        }
        if (!db.objectStoreNames.contains('teachers')) db.createObjectStore('teachers', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('attachments')) {
          const s = db.createObjectStore('attachments', { keyPath: 'id' });
          s.createIndex('workdayId', 'workdayId'); s.createIndex('ownerId', 'ownerId');
        }
        if (!db.objectStoreNames.contains('notifications')) {
          const s = db.createObjectStore('notifications', { keyPath: 'id' });
          s.createIndex('dedupeKey', 'dedupeKey', { unique: true });
        }
        if (!db.objectStoreNames.contains('payments')) db.createObjectStore('payments', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
      };
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => { db.close(); dbp = null; };
        res(db);
      };
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('blocked'));
    });
    return dbp;
  };
  const tx = async (store, mode, fn) => {
    const db = await CL.openDB();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      let out;
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('abort'));
      const st = Array.isArray(store) ? store.map((s) => t.objectStore(s)) : t.objectStore(store);
      const r = fn(st, t);
      if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
      else out = r;
    });
  };
  CL.db = {
    get: (s, k) => tx(s, 'readonly', (st) => st.get(k)),
    all: (s) => tx(s, 'readonly', (st) => st.getAll()),
    put: (s, v) => tx(s, 'readwrite', (st) => st.put(v)),
    del: (s, k) => tx(s, 'readwrite', (st) => st.delete(k)),
    byIndex: (s, idx, v) => tx(s, 'readonly', (st) => st.index(idx).getAll(v)),
    clear: (s) => tx(s, 'readwrite', (st) => st.clear()),
    tx
  };
  CL.uid = () => (G.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

  /* ---------------- Settings ---------------- */
  CL.DEFAULT_SETTINGS = {
    userName: 'חני',
    calendarType: 'hebrew',        // hebrew | gregorian
    calendarView: 'month',         // day | week | month | year
    workStart: '08:00',
    workEnd: '14:00',
    notify: {
      enabled: true,
      fillTime: '14:00',           // remind to fill in a planned day
      missing1: '17:00',
      missing2: '20:00',
      nextDay: '10:00',
      followUp: 'workdays',        // daily | workdays | off  (repeat for still-open reports)
      followUpTime: '10:00',
      weekly: true, weeklyDow: 4, weeklyTime: '20:00',
      monthly: true, monthlyTime: '20:00',
      quietFrom: '22:00', quietTo: '07:00', quiet: true,
      muteShabbat: true,
      hideNames: false
    },
    waReminder: 'היי [שם הגננת] ❤️\nתזכורת קטנה לדווח עליי על יום ההחלפה בגן בתאריך [תאריך].\nאשמח שתשלחי לי גם צילום מסך של הדיווח במערכת.\nתודה רבה!',
    waScreenshot: 'היי [שם הגננת] ❤️\nתוכלי לשלוח לי בבקשה צילום מסך של הדיווח על יום ההחלפה בתאריך [תאריך]?\nתודה רבה!',
    waMulti: 'היי [שם הגננת] ❤️\nתזכורת קטנה לדווח עליי על ימי ההחלפה בתאריכים: [תאריכים].\nאשמח שתשלחי לי גם צילומי מסך של הדיווחים במערכת.\nתודה רבה!',
    salary: { enabled: false, mode: 'hourly', hourly: '', daily: '' }
  };
  const merge = (a, b) => {
    const o = Array.isArray(a) ? a.slice() : { ...a };
    for (const k in b || {}) {
      o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' ? merge(a[k], b[k]) : b[k];
    }
    return o;
  };
  CL.getSettings = async () => {
    const r = await CL.db.get('settings', 'main');
    return merge(CL.DEFAULT_SETTINGS, r ? r.value : {});
  };
  CL.saveSettings = (v) => CL.db.put('settings', { key: 'main', value: v });

  /* ---------------- Domain helpers ---------------- */
  /** worked = counted in hours / missing-report tracking */
  CL.isWorked = (w) => w.workStatus === 'worked';
  CL.isMissing = (w) => CL.isWorked(w) && w.reportStatus !== 'reported';
  /** visual status for calendar dots */
  CL.dayState = (w, today) => {
    if (w.workStatus === 'canceled') return 'canceled';
    if (w.workStatus === 'planned') return w.date < today ? 'unfilled' : 'planned';
    return w.reportStatus === 'reported' ? 'reported' : 'missing';
  };

  /* ---------------- Reminder engine (shared page + service worker) ---------------- */
  const inQuiet = (n, min) => {
    if (!n.quiet) return false;
    const a = CL.toMin(n.quietFrom), b = CL.toMin(n.quietTo);
    return a <= b ? min >= a && min < b : min >= a || min < b;
  };
  const WINDOW = 6 * 60; // fire up to 6h late (e.g. device was asleep), never older
  /** Compute notifications that are due now and not sent yet. */
  CL.computeDue = async function (when, opts) {
    opts = opts || {};
    const s = opts.settings || await CL.getSettings();
    const n = s.notify;
    if (!n.enabled) return [];
    const now = CL.nowIL(when);
    if (inQuiet(n, now.minutes)) return [];
    if (n.muteShabbat && CL.isRestDay(now.date)) return [];
    const days = opts.days || await CL.db.all('workdays');
    const sentList = opts.sent || await CL.db.all('notifications');
    const win = opts.windowMin != null ? opts.windowMin : WINDOW;
    const sent = new Set(sentList.map((x) => x.dedupeKey));
    const out = [];
    const name = (w) => (n.hideNames ? 'הגננת' : w.teacherName || 'הגננת');
    const gan = (w) => (n.hideNames ? '' : w.kindergarten || '');
    // slot due on date `d` at time `t` (HH:MM) -> true when passed but not too long ago
    const due = (d, t) => {
      const ago = CL.diffDays(now.date, d) * 1440 + now.minutes - CL.toMin(t);
      return ago >= 0 && ago <= win;
    };
    const push = (o) => { if (!sent.has(o.dedupeKey)) { sent.add(o.dedupeKey); out.push(o); } };

    for (const w of days) {
      if (w.workStatus === 'planned' && due(w.date, n.fillTime)) {
        push({ type: 'fill', workdayId: w.id, dedupeKey: `fill:${w.id}:${w.date}`,
          title: 'איך היה היום? ♡', body: `אל תשכחי לעדכן את יום העבודה${gan(w) ? ' בגן ' + gan(w) : ''} מ־${CL.fmtGShort(w.date)}.` });
      }
      if (w.snoozeUntil && (w.workStatus === 'planned' || CL.isMissing(w))) {
        const t = (when ? when.getTime() : Date.now()) - w.snoozeUntil;
        if (t >= 0 && t <= win * 60000) {
          push({ type: CL.isMissing(w) ? 'missing' : 'fill', workdayId: w.id, dedupeKey: `snooze:${w.id}:${w.snoozeUntil}`,
            title: CL.isMissing(w) ? `תזכורת: ${name(w)} עדיין לא דיווחה עלייך` : 'תזכורת: לעדכן את יום העבודה',
            body: `יום ההחלפה${gan(w) ? ' בגן ' + gan(w) : ''} בתאריך ${CL.fmtGShort(w.date)}.` });
        }
      }
      if (!CL.isMissing(w)) continue;
      const slots = [[w.date, n.missing1, 'm1'], [w.date, n.missing2, 'm2'], [CL.addDays(w.date, 1), n.nextDay, 'nd']];
      for (const [d, t, k] of slots) {
        if (t && due(d, t)) {
          push({ type: 'missing', workdayId: w.id, dedupeKey: `missing:${w.id}:${k}`,
            title: `${s.userName}, ${name(w)} עדיין לא דיווחה עלייך!`,
            body: `יום ההחלפה שלך${gan(w) ? ' בגן ' + gan(w) : ''} בתאריך ${CL.fmtGShort(w.date)} עדיין מחכה לדיווח.` });
        }
      }
    }
    // Follow-up digest for reports open more than a day
    const older = days.filter((w) => CL.isMissing(w) && CL.diffDays(now.date, w.date) >= 2);
    const followDay = n.followUp === 'daily' || (n.followUp === 'workdays' && now.dow >= 0 && now.dow <= 4);
    if (older.length && followDay && due(now.date, n.followUpTime)) {
      const all = days.filter(CL.isMissing).length;
      push({ type: 'digest', dedupeKey: `digest:${now.date}`, title: 'דיווחים פתוחים ♡',
        body: `יש לך ${all} דיווחים פתוחים. אל תשכחי לבדוק אותם ♡` });
    }
    // Weekly summary
    if (n.weekly && now.dow === +n.weeklyDow && due(now.date, n.weeklyTime)) {
      const ws = CL.weekStart(now.date), we = CL.addDays(ws, 6);
      const wk = days.filter((w) => CL.isWorked(w) && w.date >= ws && w.date <= we);
      push({ type: 'weekly', dedupeKey: `weekly:${ws}`, title: 'סיכום שבועי ♡',
        body: `סיימת שבוע עבודה! עבדת ${wk.length} ימים, ומתוכם ${wk.filter((w) => w.reportStatus === 'reported').length} כבר דווחו.` });
    }
    // Monthly summary on last day of month
    if (n.monthly && now.date === CL.lastDayOfMonth(now.date) && due(now.date, n.monthlyTime)) {
      const ym = now.date.slice(0, 7);
      const mo = days.filter((w) => CL.isWorked(w) && w.date.startsWith(ym));
      const mins = mo.reduce((a, w) => a + (w.minutes || 0), 0);
      push({ type: 'monthly', dedupeKey: `monthly:${ym}`, title: 'סיכום חודשי ♡',
        body: `החודש עבדת ${mo.length} ימים (${CL.fmtHours(mins)} שעות). ${mo.filter((w) => w.reportStatus === 'reported').length} דווחו, ${mo.filter(CL.isMissing).length} עדיין פתוחים.` });
    }
    return out;
  };

  /** Epoch ms of an Israel wall-clock date+time (DST-safe). */
  CL.ilToEpoch = function (date, hhmm) {
    const { y, m, d } = CL.parse(date); const tm = CL.toMin(hhmm);
    let g = Date.UTC(y, m - 1, d, Math.floor(tm / 60), tm % 60);
    for (let i = 0; i < 3; i++) { const n = CL.nowIL(new Date(g)); g -= (CL.diffDays(n.date, date) * 1440 + n.minutes - tm) * 60000; }
    return g;
  };
  /** Exact future moments (epoch ms) at which a reminder will be due – sent to the push server.
      Only times are shared: no names, phones or dates of work. */
  CL.upcomingTimes = async function (days, horizonDays) {
    const settings = await CL.getSettings();
    if (!settings.notify.enabled) return [];
    const wd = await CL.db.all('workdays'); const sent = await CL.db.all('notifications');
    const n = settings.notify; const now = Date.now(); const today = CL.todayStr();
    const slots = [...new Set([n.fillTime, n.missing1, n.missing2, n.nextDay, n.followUpTime, n.weeklyTime, n.monthlyTime].filter(Boolean))];
    const cand = new Set();
    for (let i = 0; i <= (horizonDays || 14); i++) { const d = CL.addDays(today, i); for (const t of slots) cand.add(CL.ilToEpoch(d, t)); }
    for (const w of wd) if (w.snoozeUntil) cand.add(w.snoozeUntil);
    const out = [];
    for (const t of [...cand].sort()) {
      if (t <= now) continue;
      const due = await CL.computeDue(new Date(t + 30000), { settings, days: wd, sent, windowMin: 2 });
      if (due.length) out.push(t + 30000);
    }
    return out.slice(0, 200);
  };

  /** Show due notifications via the service worker registration and log them. */
  CL.fireDue = async function (reg, when) {
    const list = await CL.computeDue(when);
    for (const o of list) {
      const rec = { id: CL.uid(), ...o, createdAt: Date.now(), read: false, delivered: false };
      try { await CL.db.put('notifications', rec); } catch (e) { continue; } // unique dedupeKey: already sent
      try {
        if (reg && G.Notification && Notification.permission === 'granted') {
          const actions = o.type === 'missing'
            ? [{ action: 'whatsapp', title: 'פתיחת וואטסאפ' }, { action: 'reported', title: 'סמני כדווח' }]
            : [{ action: 'open', title: 'פתיחה' }];
          if (o.type === 'missing' || o.type === 'fill') actions.push({ action: 'snooze', title: 'הזכירי לי מאוחר יותר' });
          await reg.showNotification(o.title, {
            body: o.body, tag: o.dedupeKey, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png',
            dir: 'rtl', lang: 'he', data: { id: rec.id, workdayId: o.workdayId || null, type: o.type },
            actions: actions.slice(0, 2), renotify: false
          });
          rec.delivered = true;
          await CL.db.put('notifications', rec);
        }
      } catch (e) { /* stays in the in-app notification center */ }
    }
    return list.length;
  };

  /** Re-arm missing-report reminders for a workday (used by snooze). */
  CL.snooze = async function (workdayId, minutes) {
    const w = await CL.db.get('workdays', workdayId);
    if (!w) return;
    w.snoozeUntil = Date.now() + (minutes || 60) * 60000;
    await CL.db.put('workdays', w);
  };
})(typeof self !== 'undefined' ? self : this);
