/* ChaniLi – יומן ההחלפות שלי: screens, routing and logic. */
(function () {
  'use strict';
  const { esc: E, icon: I, $, $$, toast, modal, confirm: ask } = UI;
  const { WS, RS, PS } = EXP.labels;
  const view = $('#view');

  /* ---------------- State (single source for every screen) ---------------- */
  const S = { settings: null, days: [], teachers: [], atts: [], notes: [], payments: [], reg: null, installEvt: null,
    cal: { anchor: CL.todayStr() }, sum: { period: 'month', anchor: CL.todayStr(), from: '', to: '' }, missGroup: false,
    gal: {}, search: { q: '', f: {} }, ncat: 'all', draft: null };
  const T = () => CL.todayStr();
  async function load() {
    const [settings, days, teachers, atts, notes, payments] = await Promise.all([
      CL.getSettings(), CL.db.all('workdays'), CL.db.all('teachers'), CL.db.all('attachments'), CL.db.all('notifications'), CL.db.all('payments')]);
    Object.assign(S, { settings, days, teachers, atts, notes, payments });
    if (!S.cal.type) { S.cal.type = settings.calendarType; S.cal.view = settings.calendarView; }
    if (!S.sum.cal) S.sum.cal = settings.calendarType;
    badges();
  }
  const attsOf = (id) => S.atts.filter((a) => a.workdayId === id);
  const attCount = () => { const m = {}; for (const a of S.atts) if (a.workdayId) m[a.workdayId] = (m[a.workdayId] || 0) + 1; return m; };
  const dayById = (id) => S.days.find((w) => w.id === id);
  const daysOn = (d) => S.days.filter((w) => w.date === d);
  const missing = () => S.days.filter(CL.isMissing).sort((a, b) => a.date.localeCompare(b.date));
  const thumbUrls = new Map();
  const thumbUrl = (a) => { if (!thumbUrls.has(a.id)) thumbUrls.set(a.id, URL.createObjectURL(a.thumb || a.blob)); return thumbUrls.get(a.id); };
  const fullUrl = (a) => URL.createObjectURL(a.blob);

  function badges() {
    const m = S.days.filter(CL.isMissing).length;
    const mc = $('#missing-count'); mc.hidden = !m; mc.textContent = m;
    const u = S.notes.filter((n) => !n.read && !n.hidden).length;
    const bc = $('#bell-count'); bc.hidden = !u; bc.textContent = u > 99 ? '99+' : u;
    if (navigator.setAppBadge) (m ? navigator.setAppBadge(m) : navigator.clearAppBadge()).catch(() => {});
  }

  /* ---------------- Shared fragments ---------------- */
  const dateLine = (d) => `${CL.DOW_HE[CL.dow(d)]} · ${E(CL.fmtH(d))} · ${CL.fmtG(d)}`;
  const statusBadge = (w) => {
    const st = CL.dayState(w, T());
    return { reported: '<span class="badge b-ok">דווחה ✓</span>', missing: '<span class="badge b-bad">טרם דווחה</span>',
      planned: '<span class="badge b-warn">מתוכנן</span>', unfilled: '<span class="badge b-bad">לעדכן סטטוס</span>', canceled: '<span class="badge b-gray">בוטל</span>' }[st];
  };
  const waText = (w) => CL.fill(w.reportStatus === 'reported' ? S.settings.waScreenshot : S.settings.waReminder, { 'שם הגננת': w.teacherName || '', 'תאריך': CL.fmtG(w.date) });
  const contactBtns = (w) => {
    const wa = CL.waLink(w.phone, waText(w));
    return wa ? `<a class="round wa" href="${E(wa)}" target="_blank" rel="noopener" aria-label="וואטסאפ ל${E(w.teacherName)}">${I('wa')}</a><a class="round call" href="${E(CL.telLink(w.phone))}" aria-label="חיוג ל${E(w.teacherName)}">${I('phone')}</a>`
      : `<button type="button" class="round pink" data-act="nophone" data-id="${w.id}" aria-label="אין מספר טלפון">${I('phone')}</button>`;
  };
  const dayItem = (w, extra) => `<div class="item"><div class="who" data-act="open" data-id="${w.id}" role="button" tabindex="0">
      <b>${E(w.teacherName || 'ללא שם גננת')}${w.kindergarten ? ' · ' + E(w.kindergarten) : ''}</b>
      <small>${dateLine(w.date)}</small><div class="row" style="gap:6px;margin-top:4px">${statusBadge(w)}${CL.isWorked(w) && w.reportStatus === 'reported' && !attsOf(w.id).length ? '<span class="badge b-lilac">אישור מצולם חסר</span>' : ''}${extra || ''}</div></div>${contactBtns(w)}</div>`;
  const empty = (big, txt, btn) => `<div class="empty"><div class="big">${big}</div><p>${txt}</p>${btn || ''}</div>`;

  /* ---------------- Router ---------------- */
  const routes = {};
  let current = '';
  async function route() {
    const h = decodeURIComponent(location.hash.slice(1)) || 'home';
    const [name, ...rest] = h.split('-');
    const arg = rest.join('-');
    const fn = routes[name] || routes.home;
    if (current !== h) { window.scrollTo(0, 0); }
    current = h;
    $$('#tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === name || (name === 'day' && a.dataset.tab === 'calendar')));
    $('#fab').hidden = name === 'new' || name === 'day';
    try {
      await load(); // every screen reads the same, fresh data (also picks up changes made by background reminders)
      view.innerHTML = await fn(arg);
    } catch (e) {
      console.error(e);
      view.innerHTML = empty('♡', 'משהו השתבש בהצגת המסך. נסי לרענן.');
    }
    UI.paintIcons(view);
    if (afterRender) { const f = afterRender; afterRender = null; f(); }
  }
  let afterRender = null;
  const go = (h) => { if (location.hash === '#' + h) route(); else location.hash = h; };
  window.addEventListener('hashchange', route);
  const refresh = async () => { await load(); await route(); syncPush(); };

  /* ================= HOME ================= */
  routes.home = async () => {
    const now = CL.nowIL(); const today = now.date; const n = S.settings.userName || 'חני';
    const greet = now.hh < 12 && now.hh >= 4 ? 'בוקר טוב' : now.hh < 17 && now.hh >= 4 ? 'צהריים טובים' : 'ערב טוב';
    const ym = today.slice(0, 7);
    const month = S.days.filter((w) => CL.isWorked(w) && w.date.startsWith(ym));
    const ws = CL.weekStart(today), we = CL.addDays(ws, 6);
    const week = S.days.filter((w) => CL.isWorked(w) && w.date >= ws && w.date <= we);
    const mins = month.reduce((a, w) => a + (w.minutes || 0), 0);
    const rep = month.filter((w) => w.reportStatus === 'reported').length;
    const miss = missing();
    const pct = month.length ? Math.round((rep / month.length) * 100) : 0;
    const upcoming = S.days.filter((w) => w.workStatus === 'planned').sort((a, b) => a.date.localeCompare(b.date));
    const recent = S.days.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 4);
    const hol = CL.dayHolidays(today).map((h) => h.name).join(' · ');
    const perm = window.Notification ? Notification.permission : 'unsupported';
    return `
    <div class="hello">${greet}, ${E(n)} ♡</div>
    <div class="dates">${CL.DOW_HE[now.dow]}, ${E(CL.fmtH(today))} · ${CL.fmtGLong(today)}${hol ? ` · <span style="color:#6a4f93">${E(hol)}</span>` : ''}</div>
    <div class="stats">
      <a class="stat pink" href="#summary"><b>${month.length}</b><span>ימי עבודה החודש</span></a>
      <a class="stat lilac" href="#summary"><b>${CL.fmtHours(mins)}</b><span>שעות החודש</span></a>
      <a class="stat sky" href="#calendar"><b>${week.length}</b><span>ימי עבודה השבוע</span></a>
      <a class="stat green" href="#search"><b>${rep}</b><span>דווחו החודש</span></a>
      <a class="stat red" href="#missing"><b>${miss.length}</b><span>דיווחים חסרים</span></a>
      <a class="stat" href="#summary"><b>${pct}%</b><span>השלמת דיווחים</span></a>
    </div>
    <div class="card"><div class="row"><b class="grow">השלמת הדיווחים החודש</b><span class="muted">${rep} מתוך ${month.length}</span></div>
      <div class="spacer"></div><div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${month.length ? pct : 0}%"></i></div></div>
    <div class="card waiting"><h2>${I('alert')} עדיין מחכות לדיווח <a class="more" href="#missing">לכל הרשימה</a></h2>
      ${miss.length ? miss.slice(0, 6).map((w) => dayItem(w)).join('') + (miss.length > 6 ? `<p class="muted">ועוד ${miss.length - 6}…</p>` : '')
        : S.days.some(CL.isWorked) ? empty('♡', 'איזה כיף! כל ימי העבודה שלך דווחו בהצלחה ♡') : empty('♡', 'עוד לא נרשמו ימי עבודה. הוסיפי את היום הראשון שלך!')}
    </div>
    <div class="quick"><button type="button" class="btn primary" data-act="new">${I('plus')}הוספת יום עבודה</button><a class="btn" href="#calendar">${I('calendar')}מעבר ליומן</a></div>
    <div class="sec-links"><a href="#teachers">${I('users')}מאגר הגננות</a><a href="#gallery">${I('gallery')}גלריית אישורים</a>
      ${S.settings.salary.enabled ? `<a href="#salary">${I('coin')}מעקב השכר שלי</a>` : ''}<a href="#notifications">${I('bell')}מרכז התראות</a></div>
    <div class="card"><h2>${I('calendar')} השבוע הנוכחי</h2>
      <p>עבדת <b>${week.length}</b> ימים (${CL.fmtHours(week.reduce((a, w) => a + (w.minutes || 0), 0))} שעות), מתוכם <b style="color:var(--ok)">${week.filter((w) => w.reportStatus === 'reported').length}</b> דווחו ו־<b style="color:var(--bad)">${week.filter(CL.isMissing).length}</b> עדיין פתוחים.</p>
      <p class="muted">${CL.fmtGShort(ws)}–${CL.fmtGShort(we)} · ${E(CL.fmtHDay(ws))} – ${E(CL.fmtHDay(we))}</p></div>
    <div class="card"><h2>${I('clock')} תזכורות פעילות</h2>
      ${perm !== 'granted' ? `<div class="note warn">התראות בטלפון עדיין לא הופעלו. <a href="#settings" data-act="goto-notify">להפעלה</a></div>` : ''}
      ${upcoming.length ? upcoming.slice(0, 5).map((w) => dayItem(w)).join('') : '<p class="muted">אין ימי עבודה מתוכננים. אפשר להוסיף יום עתידי מהיומן.</p>'}
      ${miss.length && S.settings.notify.enabled ? `<p class="muted">תזכורות על ${miss.length} דיווחים פתוחים פעילות לפי השעות שבהגדרות.</p>` : ''}</div>
    <div class="card"><h2>${I('refresh')} עודכנו לאחרונה</h2>${recent.length ? recent.map((w) => dayItem(w)).join('') : '<p class="muted">עדיין אין רשומות.</p>'}</div>
    ${S.installEvt ? `<button type="button" class="btn block" data-act="install">${I('install')}התקנת האפליקציה במסך הבית</button>` : ''}`;
  };

  /* ================= CALENDAR ================= */
  const C = S.cal;
  const isHeb = () => C.type === 'hebrew';
  function calTitle() {
    const a = C.anchor; const hd = CL.hdate(a); const { y, m } = CL.parse(a);
    if (C.view === 'day') return [`${CL.DOW_HE[CL.dow(a)]}, ${isHeb() ? CL.fmtH(a) : CL.fmtGLong(a)}`, isHeb() ? CL.fmtGLong(a) : CL.fmtH(a)];
    if (C.view === 'week') { const s = CL.weekStart(a), e = CL.addDays(s, 6); return isHeb() ? [`${CL.fmtHDay(s)} – ${CL.fmtHDay(e)}`, `${CL.fmtGShort(s)}–${CL.fmtG(e)}`] : [`${CL.fmtGShort(s)} – ${CL.fmtG(e)}`, `${CL.fmtHDay(s)} – ${CL.fmtH(e)}`]; }
    if (C.view === 'year') return isHeb() ? [`שנת ${CL.gematriya(hd.getFullYear())}`, `${new (hebcal.HDate)(1, 7, hd.getFullYear()).greg().getFullYear()}–${new (hebcal.HDate)(1, 7, hd.getFullYear() + 1).greg().getFullYear()}`] : [`שנת ${y}`, `${CL.gematriya(CL.hdate(CL.ymd(y, 1, 1)).getFullYear())}–${CL.gematriya(CL.hdate(CL.ymd(y, 12, 31)).getFullYear())}`];
    const [f, l] = monthRange();
    if (isHeb()) return [`${CL.hMonthName(hd)} ${CL.gematriya(hd.getFullYear())}`, gRangeName(f, l)];
    const h1 = CL.hdate(f), h2 = CL.hdate(l);
    return [`${CL.GMONTHS[m - 1]} ${y}`, `${CL.hMonthName(h1)}${h1.getMonth() !== h2.getMonth() ? ' – ' + CL.hMonthName(h2) : ''} ${CL.gematriya(h2.getFullYear())}`];
  }
  const gRangeName = (f, l) => { const a = CL.parse(f), b = CL.parse(l); return a.m === b.m ? `${CL.GMONTHS[a.m - 1]} ${a.y}` : `${CL.GMONTHS[a.m - 1]}${a.y !== b.y ? ' ' + a.y : ''} – ${CL.GMONTHS[b.m - 1]} ${b.y}`; };
  /** first & last gregorian date of the anchor's month (hebrew or gregorian) */
  function monthRange(anchor, heb) {
    const a = anchor || C.anchor; const h = heb == null ? isHeb() : heb;
    if (h) { const hd = CL.hdate(a); const f = new (hebcal.HDate)(1, hd.getMonth(), hd.getFullYear()); return [CL.fromHDate(f), CL.addDays(CL.fromHDate(f), f.daysInMonth() - 1)]; }
    const { y, m } = CL.parse(a); return [CL.ymd(y, m, 1), CL.ymd(y, m, CL.daysInGMonth(y, m))];
  }
  function yearMonths(anchor, heb) {
    const a = anchor || C.anchor;
    if (heb == null ? isHeb() : heb) {
      const hy = CL.hdate(a).getFullYear(); const n = hebcal.HDate.monthsInYear(hy); const out = [];
      for (let i = 0; i < n; i++) { const mm = ((i + 6) % n) + 1; out.push(CL.fromHDate(new (hebcal.HDate)(1, mm, hy))); } // Tishrei first
      return out;
    }
    const { y } = CL.parse(a); return Array.from({ length: 12 }, (_, i) => CL.ymd(y, i + 1, 1));
  }
  function shift(dir) {
    const a = C.anchor;
    if (C.view === 'day') C.anchor = CL.addDays(a, dir);
    else if (C.view === 'week') C.anchor = CL.addDays(a, 7 * dir);
    else if (C.view === 'month') {
      if (isHeb()) C.anchor = CL.fromHDate(new (hebcal.HDate)(1, CL.hdate(a).getMonth(), CL.hdate(a).getFullYear()).add(dir, 'M'));
      else { const { y, m } = CL.parse(a); const t = new Date(Date.UTC(y, m - 1 + dir, 1)); C.anchor = CL.fromUTC(t); }
    } else {
      if (isHeb()) { const hd = CL.hdate(a); C.anchor = CL.fromHDate(new (hebcal.HDate)(1, 7, hd.getFullYear() + dir)); }
      else C.anchor = CL.ymd(CL.parse(a).y + dir, 1, 1);
    }
  }
  const cellState = (d) => { const ws = daysOn(d); if (!ws.length) return ''; const order = ['missing', 'unfilled', 'planned', 'reported', 'canceled']; const st = ws.map((w) => CL.dayState(w, T())); return order.find((o) => st.includes(o)); };
  function monthGrid() {
    const [f, l] = monthRange(); const today = T();
    const start = CL.weekStart(f); const end = CL.addDays(CL.weekStart(l), 6);
    let html = CL.DOW_SHORT.map((d) => `<div class="dh">${d}</div>`).join('');
    for (let d = start; d <= end; d = CL.addDays(d, 1)) {
      const st = cellState(d); const out = d < f || d > l; const hol = CL.dayHolidays(d);
      const ws = daysOn(d); const cam = ws.some((w) => attsOf(w.id).length);
      const main = isHeb() ? CL.hDayNum(d) : CL.parse(d).d; const sub = isHeb() ? CL.parse(d).d + '.' + CL.parse(d).m : CL.hDayNum(d);
      const label = `${CL.DOW_HE[CL.dow(d)]} ${CL.fmtG(d)}${ws.length ? ', ' + ws.map((w) => (w.teacherName || '') + ' ' + statusText(w)).join(', ') : ''}${hol.length ? ', ' + hol.map((h) => h.name).join(', ') : ''}`;
      html += `<button type="button" class="dcell ${st ? 's-' + st : ''} ${out ? 'out' : ''} ${d === today ? 'today' : ''} ${CL.isRestDay(d) ? 'shab' : ''}" data-act="cell" data-d="${d}" aria-label="${E(label)}">
        ${main}<span class="sub">${sub}</span>${hol.length ? `<span class="hol">${E(hol[0].name)}</span>` : ''}${st ? '<i class="dot"></i>' : ''}${cam ? I('clip', 'cam') : ''}</button>`;
    }
    return `<div class="month">${html}</div>`;
  }
  const statusText = (w) => ({ reported: 'דווחה', missing: 'טרם דווחה', planned: 'מתוכנן', unfilled: 'לעדכון', canceled: 'בוטל' }[CL.dayState(w, T())]);
  function weekList() {
    const s = CL.weekStart(C.anchor); const today = T(); let out = '';
    for (let i = 0; i < 7; i++) {
      const d = CL.addDays(s, i); const ws = daysOn(d); const hol = CL.dayHolidays(d);
      out += `<div class="wday ${d === today ? 'today' : ''}" data-act="cell" data-d="${d}" role="button" tabindex="0">
        <div class="dnum"><small>${CL.DOW_HE[i]}</small><b>${isHeb() ? CL.hDayNum(d) : CL.parse(d).d}</b><small>${isHeb() ? CL.fmtGShort(d) : E(CL.fmtHDay(d))}</small></div>
        <div class="grow">${hol.length ? `<div class="badge b-lilac">${E(hol.map((h) => h.name).join(' · '))}</div>` : ''}
        ${ws.length ? ws.map((w) => `<div style="margin:4px 0"><b>${E(w.kindergarten || 'גן')}</b> · ${E(w.teacherName || '')}<br><span class="muted">${w.start}–${w.end} · ${CL.fmtHours(w.minutes || 0)} שעות</span> ${statusBadge(w)}</div>`).join('') : `<span class="muted">${CL.dow(d) === 6 ? 'שבת שלום ♡' : 'ללא עבודה · הקישי להוספה'}</span>`}</div></div>`;
    }
    return `<div class="week">${out}</div>`;
  }
  function dayPanel() {
    const d = C.anchor; const ws = daysOn(d); const hol = CL.dayHolidays(d);
    return `<div class="card"><div class="date-banner"><div><b>${CL.DOW_HE[CL.dow(d)]}</b><span class="muted">${E(CL.fmtH(d))} · ${CL.fmtGLong(d)}</span></div></div>
      ${hol.length ? `<p><span class="badge b-lilac">${E(hol.map((h) => h.name).join(' · '))}</span></p>` : ''}
      ${ws.length ? ws.map((w) => dayItem(w)).join('') : `<p class="muted">אין יום עבודה בתאריך זה.</p>`}
      <div class="spacer"></div><a class="btn primary block" href="#new-${d}">${I('plus')}הוספת יום עבודה לתאריך זה</a></div>`;
  }
  function yearGrid() {
    const today = T();
    return `<div class="year">${yearMonths().map((f) => {
      const [ff, ll] = monthRange(f); const s = CL.weekStart(ff); let cells = '';
      for (let d = s; d <= ll; d = CL.addDays(d, 1)) cells += d < ff ? '<i class="e"></i>' : `<i class="${cellState(d) ? 's-' + cellState(d) : ''} ${d === today ? 'today' : ''}"></i>`;
      const worked = S.days.filter((w) => CL.isWorked(w) && w.date >= ff && w.date <= ll);
      const name = isHeb() ? CL.hMonthName(CL.hdate(f)) : CL.GMONTHS[CL.parse(f).m - 1];
      return `<button type="button" class="mini" data-act="tomonth" data-d="${f}"><h3>${E(name)}</h3><div class="g">${cells}</div><small>${worked.length} ימי עבודה · ${worked.filter(CL.isMissing).length} חסרים</small></button>`;
    }).join('')}</div>`;
  }
  routes.calendar = async () => {
    const [t, sub] = calTitle();
    const body = { day: dayPanel, week: weekList, month: monthGrid, year: yearGrid }[C.view]();
    return `<h1 class="page-title">היומן שלי</h1>
    <div class="seg" role="tablist" aria-label="סוג לוח">${[['hebrew', 'עברי'], ['gregorian', 'לועזי']].map(([k, l]) => `<button type="button" class="${C.type === k ? 'on' : ''}" data-act="caltype" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="spacer"></div>
    <div class="seg" role="tablist" aria-label="תצוגה">${[['day', 'יומי'], ['week', 'שבועי'], ['month', 'חודשי'], ['year', 'שנתי']].map(([k, l]) => `<button type="button" class="${C.view === k ? 'on' : ''}" data-act="calview" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="cal-head"><button type="button" class="nav-btn" data-act="calnav" data-v="-1" aria-label="הקודם">${I('prev')}</button>
      <h2>${E(t)}<small>${E(sub)}</small></h2>
      <button type="button" class="nav-btn" data-act="calnav" data-v="1" aria-label="הבא">${I('next')}</button></div>
    <div class="row" style="justify-content:center;margin-bottom:10px"><button type="button" class="btn small" data-act="caltoday">${I('today')}היום</button></div>
    ${body}
    <div class="legend"><span><i style="background:var(--ok)"></i>דווח</span><span><i style="background:var(--bad)"></i>טרם דווח</span><span><i style="background:var(--warn)"></i>מתוכנן</span><span><i style="border:2px solid var(--rose)"></i>היום</span><span><i style="background:#fff;border:1px solid #ddd"></i>ללא עבודה</span><span><i style="background:#f7f1fb"></i>שבת / חג</span></div>`;
  };

  /* ================= WORKDAY FORM ================= */
  routes.new = async (arg) => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(arg) ? arg : T();
    S.draft = { id: CL.uid(), isNew: true, date, teacherId: null, teacherName: '', phone: '', kindergarten: '', address: '',
      start: S.settings.workStart, end: S.settings.workEnd, workStatus: date > T() ? 'planned' : 'worked', reportStatus: 'missing',
      payStatus: 'unchecked', notes: '', pending: [] };
    return form();
  };
  routes.day = async (id) => {
    const w = dayById(id);
    if (!w) return empty('♡', 'הרשומה לא נמצאה. ייתכן שנמחקה.', '<a class="btn" href="#calendar">חזרה ליומן</a>');
    S.draft = { ...w, isNew: false, pending: [] };
    return form();
  };
  function form() {
    const w = S.draft; const atts = w.isNew ? [] : attsOf(w.id);
    const hol = CL.dayHolidays(w.date);
    return `<h1 class="page-title">${w.isNew ? 'דיווח יום עבודה' : 'יום העבודה שלי'}</h1>
    <form class="form" id="wform" novalidate autocomplete="off">
      <div class="date-banner"><div class="grow"><b id="f-dname">${CL.DOW_HE[CL.dow(w.date)]}</b><span class="muted" id="f-dlabel">${E(CL.fmtH(w.date))} · ${CL.fmtGLong(w.date)}</span>
        ${hol.length ? `<div><span class="badge b-lilac">${E(hol.map((h) => h.name).join(' · '))}</span></div>` : ''}</div>
        <span>${I('calendar')}</span></div>
      <label class="f"><span>תאריך</span><input type="date" name="date" value="${w.date}" required></label>
      <div class="card"><h2>${I('users')} פרטי העבודה</h2>
        <label class="f suggest"><span>שם הגננת שהחלפתי</span><input type="text" name="teacherName" value="${E(w.teacherName)}" autocomplete="off" aria-autocomplete="list"><ul id="sugg" hidden></ul></label>
        <label class="f"><span>שם הגן</span><input type="text" name="kindergarten" value="${E(w.kindergarten)}" list="gans"></label>
        <datalist id="gans">${[...new Set(S.days.map((d) => d.kindergarten).filter(Boolean))].map((g) => `<option value="${E(g)}">`).join('')}</datalist>
        <label class="f"><span>מספר הטלפון של הגננת</span><input type="tel" name="phone" value="${E(w.phone)}" inputmode="tel" dir="ltr" style="text-align:right" placeholder="050-0000000"><div class="err" id="phone-err" hidden>מספר הטלפון לא נראה תקין. בדקי שוב ♡</div></label>
        <div class="row" style="margin:-4px 0 10px" id="contact-row"></div>
        <label class="f"><span>כתובת הגן (לא חובה)</span><input type="text" name="address" value="${E(w.address)}"></label>
        <div class="two"><label class="f"><span>שעת התחלה</span><input type="time" name="start" value="${w.start}"></label><label class="f"><span>שעת סיום</span><input type="time" name="end" value="${w.end}"></label></div>
        <p class="muted" id="hours">סך הכול: <b>${CL.fmtHours(CL.duration(w.start, w.end))}</b> שעות עבודה</p></div>
      <div class="card"><h2>${I('clock')} סטטוס העבודה</h2>
        <div class="chips" role="radiogroup">${Object.entries(WS).map(([k, l]) => `<button type="button" class="chip ${w.workStatus === k ? 'on' : ''}" data-act="ws" data-v="${k}" role="radio" aria-checked="${w.workStatus === k}">${l}</button>`).join('')}</div>
        <p class="hint">רק ימים שבהם עבדת בפועל נכללים בסיכומי השעות ובמעקב הדיווחים.</p></div>
      <div class="card" id="report-card" ${w.workStatus !== 'worked' ? 'hidden' : ''}><h2>${I('check')} האם הגננת דיווחה עליי?</h2>
        <div class="big-toggle"><button type="button" class="yes ${w.reportStatus === 'reported' ? 'on' : ''}" data-act="rs" data-v="reported">${I('check')}דווחה עליי</button>
        <button type="button" class="no ${w.reportStatus !== 'reported' ? 'on' : ''}" data-act="rs" data-v="missing">${I('x')}עדיין לא דיווחה עליי</button></div>
        <p class="hint">זה סטטוס שאת מעדכנת בעצמך – לא אימות אוטומטי מול משרד החינוך.${w.reportedAt && w.reportStatus === 'reported' ? ` עודכן ב־${new Date(w.reportedAt).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}.` : ''}</p></div>
      <div class="card"><h2>${I('camera')} אישור דיווח ממשרד החינוך</h2>
        <div id="att-area">${attArea(atts, w.pending)}</div>
        <div class="row"><button type="button" class="btn grow" data-act="pick" data-v="gallery">${I('image')}מהגלריה</button><button type="button" class="btn grow" data-act="pick" data-v="camera">${I('camera')}צילום</button></div>
        <div class="upl" id="upl" hidden><i></i></div></div>
      ${S.settings.salary.enabled ? `<div class="card"><h2>${I('coin')} בדיקה בתלוש</h2><select name="payStatus">${Object.entries(PS).map(([k, l]) => `<option value="${k}" ${w.payStatus === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
      <label class="f"><span>הערות אישיות</span><textarea name="notes">${E(w.notes)}</textarea></label>
      <div class="actions-bar"><button type="submit" class="btn primary grow">${I('heart')}שמירת יום עבודה</button>${w.isNew ? '' : `<button type="button" class="btn bad" data-act="delete" aria-label="מחיקה">${I('trash')}</button>`}</div>
    </form>`;
  }
  const attArea = (atts, pending) => {
    const all = [...atts.map((a) => ({ id: a.id, url: thumbUrl(a), saved: true })), ...pending.map((p, i) => ({ id: 'p' + i, url: p.url, saved: false }))];
    return all.length ? `<div class="thumbs">${all.map((a) => `<div class="thumb"><button type="button" class="thumb" style="width:100%;height:100%" data-act="viewatt" data-id="${a.id}" aria-label="הצגת אישור"><img src="${a.url}" alt="אישור דיווח"></button><button type="button" class="x" data-act="delatt" data-id="${a.id}" aria-label="מחיקת תמונה">${I('trash')}</button></div>`).join('')}</div><p class="hint">${I('clip')} ${all.length} אישורים מצורפים${pending.length ? ' (יישמרו בלחיצה על שמירה)' : ''}</p>`
      : '<p class="muted">טרם צורף צילום מסך</p>';
  };
  function formBind() {
    const f = $('#wform'); if (!f) return;
    const w = S.draft;
    const sync = () => {
      const fd = new FormData(f);
      for (const k of ['date', 'teacherName', 'phone', 'kindergarten', 'address', 'start', 'end', 'notes', 'payStatus']) if (fd.has(k)) w[k] = fd.get(k);
      $('#hours').innerHTML = `סך הכול: <b>${CL.fmtHours(CL.duration(w.start, w.end))}</b> שעות עבודה${CL.toMin(w.end) <= CL.toMin(w.start) ? ' <span class="err">שעת הסיום לפני שעת ההתחלה</span>' : ''}`;
      const bad = w.phone && !CL.normPhone(w.phone); $('#phone-err').hidden = !bad;
      const wa = CL.waLink(w.phone, waText(w));
      $('#contact-row').innerHTML = wa ? `<a class="btn wa small" href="${E(wa)}" target="_blank" rel="noopener">${I('wa')}וואטסאפ לגננת</a><a class="btn small" href="${E(CL.telLink(w.phone))}">${I('phone')}חיוג</a>` : '';
      if (w.date && /^\d{4}-\d{2}-\d{2}$/.test(w.date)) { $('#f-dname').textContent = CL.DOW_HE[CL.dow(w.date)]; $('#f-dlabel').textContent = `${CL.fmtH(w.date)} · ${CL.fmtGLong(w.date)}`; }
    };
    f.addEventListener('input', sync); sync();
    const tn = f.teacherName; const ul = $('#sugg');
    const showSug = () => {
      const q = tn.value.trim(); if (!q) { ul.hidden = true; return; }
      const list = S.teachers.filter((t) => t.name.includes(q) || (t.phone || '').includes(q.replace(/\D/g, '') || '~')).slice(0, 6);
      ul.innerHTML = list.map((t) => `<li><button type="button" data-act="pickteacher" data-id="${t.id}"><b>${E(t.name)}</b> <small>${E((t.gans || []).join(', '))} · ${E(CL.displayPhone(t.phone))}</small></button></li>`).join('');
      ul.hidden = !list.length;
    };
    tn.addEventListener('input', showSug); tn.addEventListener('focus', showSug);
    tn.addEventListener('blur', () => setTimeout(() => { ul.hidden = true; }, 200));
    f.addEventListener('submit', (e) => { e.preventDefault(); saveDraft(); });
  }
  async function saveDraft() {
    const w = S.draft;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w.date || '')) return toast('יש לבחור תאריך תקין', 'err');
    if (!w.teacherName.trim() && !w.kindergarten.trim()) return toast('נא למלא לפחות את שם הגננת או את שם הגן', 'err');
    if (w.phone && !CL.normPhone(w.phone)) { if (!(await ask('מספר הטלפון לא תקין', 'לשמור בכל זאת? כפתור הוואטסאפ לא יעבוד עד לתיקון המספר.', 'שמירה בכל זאת'))) return; }
    if (CL.toMin(w.end) <= CL.toMin(w.start)) return toast('שעת הסיום צריכה להיות אחרי שעת ההתחלה', 'err');
    const dup = S.days.filter((d) => d.date === w.date && d.id !== w.id);
    if (dup.length) {
      const same = dup.find((d) => (d.teacherName || '').trim() === w.teacherName.trim() || (CL.normPhone(d.phone) && CL.normPhone(d.phone) === CL.normPhone(w.phone)));
      const r = await modal(`<h3>כבר קיים יום עבודה בתאריך הזה</h3><p class="muted">${E(dup.map((d) => `${d.teacherName || ''} · ${d.kindergarten || ''}`).join(', '))}${same ? '<br><b>נראה שזו אותה רשומה בדיוק.</b>' : ''}</p>`,
        [{ label: 'פתיחת הרשומה הקיימת', value: 'open', cls: 'primary' }, ...(same ? [] : [{ label: 'שמירה כיום נוסף', value: 'save' }]), { label: 'ביטול', value: null, cls: 'ghost' }]);
      if (r === 'open') return go('day-' + dup[0].id);
      if (r !== 'save') return;
    }
    const now = Date.now();
    // teacher upsert (dedupe by normalized phone, else by exact name)
    let teacher = null; const np = CL.normPhone(w.phone);
    if (w.teacherName.trim()) {
      teacher = (np && S.teachers.find((t) => t.phone === np)) || S.teachers.find((t) => t.name.trim() === w.teacherName.trim() && (!np || !t.phone));
      if (!teacher) teacher = { id: CL.uid(), name: w.teacherName.trim(), phone: np, gans: [], address: '', notes: '', createdAt: now };
      teacher.phone = teacher.phone || np;
      if (w.kindergarten.trim() && !teacher.gans.includes(w.kindergarten.trim())) teacher.gans.push(w.kindergarten.trim());
      if (w.address && !teacher.address) teacher.address = w.address;
      teacher.updatedAt = now;
    }
    const prev = w.isNew ? null : dayById(w.id);
    const rec = { id: w.id, date: w.date, teacherId: teacher ? teacher.id : null, teacherName: w.teacherName.trim(), phone: w.phone.trim(),
      kindergarten: w.kindergarten.trim(), address: (w.address || '').trim(), start: w.start, end: w.end, minutes: CL.duration(w.start, w.end),
      workStatus: w.workStatus, reportStatus: w.workStatus === 'worked' ? w.reportStatus : (prev ? prev.reportStatus : 'missing'),
      reportedAt: w.reportStatus === 'reported' ? (prev && prev.reportStatus === 'reported' ? prev.reportedAt : now) : null,
      payStatus: w.payStatus || 'unchecked', notes: (w.notes || '').trim(), snoozeUntil: w.reportStatus === 'reported' ? null : (prev ? prev.snoozeUntil || null : null),
      createdAt: prev ? prev.createdAt : now, updatedAt: now };
    rec.attachmentIds = [];
    try {
      if (teacher) await CL.db.put('teachers', teacher);
      await CL.db.put('workdays', rec);
      for (const p of w.pending) await storeAtt(rec.id, p);
      rec.attachmentIds = (await CL.db.byIndex('attachments', 'workdayId', rec.id)).map((a) => a.id);
      await CL.db.put('workdays', rec);
      if (rec.reportStatus === 'reported') await cancelReminders(rec.id);
    } catch (e) {
      console.error(e);
      return toast(e && e.name === 'QuotaExceededError' ? 'אין מספיק מקום אחסון במכשיר. נסי למחוק תמונות ישנות.' : 'השמירה נכשלה. נסי שוב.', 'err');
    }
    requestPersist();
    S.draft = null;
    await load();
    toast('יום העבודה נשמר ♡', 'ok'); syncPush();
    C.anchor = rec.date;
    history.length > 1 && !w.isNew ? history.back() : go('calendar');
  }
  /** Mark scheduled/sent reminders for a record as resolved so they never repeat. */
  async function cancelReminders(id) {
    if (S.reg && S.reg.getNotifications) {
      try { for (const n of await S.reg.getNotifications()) if (n.data && n.data.workdayId === id) n.close(); } catch (e) { /* ignore */ }
    }
  }
  async function storeAtt(workdayId, p, ownerId) {
    await CL.db.put('attachments', { id: CL.uid(), workdayId: workdayId || null, ownerId: ownerId || null, type: p.blob.type || 'image/jpeg', blob: p.blob, thumb: p.thumb, size: p.blob.size, w: p.w, h: p.h, uploadedAt: Date.now() });
  }
  async function processFiles(files, onEach) {
    const bar = $('#upl'); const list = Array.from(files || []); let ok = 0;
    if (bar) { bar.hidden = false; bar.firstElementChild.style.width = '5%'; }
    for (let i = 0; i < list.length; i++) {
      try { const p = await UI.compressImage(list[i]); await onEach(p); ok++; }
      catch (e) { console.error(e); toast(e.message === 'not-image' ? 'אפשר לצרף רק קבצי תמונה' : e.name === 'QuotaExceededError' ? 'אין מספיק מקום אחסון במכשיר' : 'העלאת התמונה נכשלה. נסי שוב.', 'err'); }
      if (bar) bar.firstElementChild.style.width = Math.round(((i + 1) / list.length) * 100) + '%';
    }
    if (bar) setTimeout(() => { bar.hidden = true; }, 500);
    return ok;
  }
  let pickTarget = null;
  const pick = (kind, target) => { pickTarget = target; const inp = $(kind === 'camera' ? '#file-camera' : '#file-gallery'); inp.value = ''; inp.click(); };
  async function onFiles(e) {
    const files = e.target.files; if (!files || !files.length) return;
    const t = pickTarget; pickTarget = null;
    if (t && t.kind === 'form') {
      const w = S.draft;
      if (w.isNew) { await processFiles(files, async (p) => { w.pending.push({ ...p, url: URL.createObjectURL(p.thumb) }); }); }
      else { const n = await processFiles(files, (p) => storeAtt(w.id, p)); await load(); if (n) toast(`${n} תמונות נשמרו ♡`, 'ok'); }
      $('#att-area').innerHTML = attArea(w.isNew ? [] : attsOf(w.id), w.pending); UI.paintIcons($('#att-area'));
    } else if (t && t.kind === 'day') {
      const n = await processFiles(files, (p) => storeAtt(t.id, p));
      if (n) { toast('צילום המסך נשמר ♡', 'ok'); await refresh(); }
    } else if (t && t.kind === 'payment') {
      const n = await processFiles(files, (p) => storeAtt(null, p, t.id));
      if (n) { toast('התלוש נשמר באופן פרטי ♡', 'ok'); await refresh(); }
    }
  }
  $('#file-gallery').addEventListener('change', onFiles);
  $('#file-camera').addEventListener('change', onFiles);

  /* ================= MISSING ================= */
  routes.missing = async () => {
    const m = missing(); const mins = m.reduce((a, w) => a + (w.minutes || 0), 0);
    const today = T();
    const row = (w) => `<div class="card" style="padding:14px"><div class="row"><div class="grow" data-act="open" data-id="${w.id}" role="button" tabindex="0">
        <b>${E(w.teacherName || 'ללא שם')}</b>${w.kindergarten ? ` · ${E(w.kindergarten)}` : ''}<br><span class="muted">${dateLine(w.date)}</span><br>
        <span class="badge b-bad">לפני ${CL.diffDays(today, w.date)} ימים</span> ${w.phone ? `<span class="muted" dir="ltr">${E(CL.displayPhone(w.phone))}</span>` : '<span class="badge b-gray">אין טלפון</span>'}
        ${attsOf(w.id).length ? '<span class="badge b-ok">' + I('clip') + ' צילום מצורף</span>' : ''}</div>${contactBtns(w)}</div>
      <div class="row" style="margin-top:10px"><button type="button" class="btn ok small grow" data-act="markrep" data-id="${w.id}">${I('check')}סמני כדווח</button>
      <button type="button" class="btn small" data-act="dayupload" data-id="${w.id}">${I('camera')}צילום מסך</button><button type="button" class="btn small ghost" data-act="open" data-id="${w.id}">פרטים</button></div></div>`;
    let body;
    if (!m.length) body = empty('♡', S.days.some(CL.isWorked) ? 'איזה כיף! כל ימי העבודה שלך דווחו בהצלחה ♡' : 'עדיין אין ימי עבודה. כשיהיו – הם יופיעו כאן עד שתסמני שדווחו.');
    else if (S.missGroup) {
      const groups = {};
      for (const w of m) { const k = CL.normPhone(w.phone) || w.teacherName || '—'; (groups[k] = groups[k] || []).push(w); }
      body = Object.values(groups).map((g) => {
        const w0 = g[0]; const dates = g.map((w) => CL.fmtG(w.date)).join(', ');
        const wa = CL.waLink(w0.phone, CL.fill(S.settings.waMulti, { 'שם הגננת': w0.teacherName || '', 'תאריכים': dates, 'תאריך': dates }));
        return `<div class="card"><h2>${E(w0.teacherName || 'ללא שם')} <span class="badge b-bad">${g.length} ימים</span></h2>
          ${g.map((w) => `<div class="item"><div class="who" data-act="open" data-id="${w.id}" role="button" tabindex="0"><b>${E(w.kindergarten || '')}</b><small>${dateLine(w.date)}</small></div><button type="button" class="round ok" data-act="markrep" data-id="${w.id}" aria-label="סמני כדווח">${I('check')}</button></div>`).join('')}
          ${wa ? `<a class="btn wa block" href="${E(wa)}" target="_blank" rel="noopener">${I('wa')}הודעה אחת עם כל התאריכים</a>` : '<p class="muted">אין מספר טלפון לגננת הזו.</p>'}</div>`;
      }).join('');
    } else body = m.map(row).join('');
    return `<h1 class="page-title">מי עדיין לא דיווחה עליי?</h1>
      <div class="stats" style="grid-template-columns:1fr 1fr"><div class="stat red"><b>${m.length}</b><span>דיווחים חסרים</span></div><div class="stat pink"><b>${CL.fmtHours(mins)}</b><span>שעות שטרם דווחו</span></div></div>
      ${m.length ? `<div class="seg" style="margin-bottom:12px"><button type="button" class="${S.missGroup ? '' : 'on'}" data-act="mgroup" data-v="0">לפי תאריך</button><button type="button" class="${S.missGroup ? 'on' : ''}" data-act="mgroup" data-v="1">לפי גננת</button></div>` : ''}
      ${body}
      ${m.length ? `<button type="button" class="btn ghost block" data-act="export-missing">${I('download')}ייצוא רשימת החסרים (Excel)</button>` : ''}`;
  };

  /* ================= SUMMARY ================= */
  const SM = S.sum;
  function periodRange() {
    const a = SM.anchor; const heb = SM.cal === 'hebrew';
    switch (SM.period) {
      case 'today': return [a, a];
      case 'week': { const s = CL.weekStart(a); return [s, CL.addDays(s, 6)]; }
      case 'month': return monthRange(a, heb);
      case 'year': { const ms = yearMonths(a, heb); const last = ms[ms.length - 1]; return [ms[0], monthRange(last, heb)[1]]; }
      default: return [SM.from || a, SM.to || a];
    }
  }
  function periodName([f, l]) {
    const heb = SM.cal === 'hebrew';
    if (SM.period === 'today') return `${CL.DOW_HE[CL.dow(f)]}, ${heb ? CL.fmtH(f) : CL.fmtG(f)}`;
    if (SM.period === 'month') return heb ? `${CL.hMonthName(CL.hdate(f))} ${CL.gematriya(CL.hdate(f).getFullYear())}` : `${CL.GMONTHS[CL.parse(f).m - 1]} ${CL.parse(f).y}`;
    if (SM.period === 'year') return heb ? `שנת ${CL.gematriya(CL.hdate(f).getFullYear())}` : `שנת ${CL.parse(f).y}`;
    return heb ? `${CL.fmtHDay(f)} – ${CL.fmtH(l)}` : `${CL.fmtG(f)} – ${CL.fmtG(l)}`;
  }
  function shiftPeriod(dir) {
    const heb = SM.cal === 'hebrew'; const a = SM.anchor;
    if (SM.period === 'today') SM.anchor = CL.addDays(a, dir);
    else if (SM.period === 'week') SM.anchor = CL.addDays(a, 7 * dir);
    else if (SM.period === 'month') SM.anchor = heb ? CL.fromHDate(new (hebcal.HDate)(1, CL.hdate(a).getMonth(), CL.hdate(a).getFullYear()).add(dir, 'M')) : CL.fromUTC(new Date(Date.UTC(CL.parse(a).y, CL.parse(a).m - 1 + dir, 1)));
    else if (SM.period === 'year') SM.anchor = heb ? CL.fromHDate(new (hebcal.HDate)(1, 7, CL.hdate(a).getFullYear() + dir)) : CL.ymd(CL.parse(a).y + dir, 1, 1);
  }
  function stats(list) {
    const worked = list.filter(CL.isWorked); const ac = attCount();
    const rep = worked.filter((w) => w.reportStatus === 'reported'); const miss = worked.filter(CL.isMissing);
    return { worked, rep, miss, mins: worked.reduce((a, w) => a + (w.minutes || 0), 0), missMins: miss.reduce((a, w) => a + (w.minutes || 0), 0),
      gans: new Set(worked.map((w) => w.kindergarten).filter(Boolean)).size, teachers: new Set(worked.map((w) => CL.normPhone(w.phone) || w.teacherName).filter(Boolean)).size,
      withImg: rep.filter((w) => ac[w.id]), noImg: rep.filter((w) => !ac[w.id]), imgs: worked.reduce((a, w) => a + (ac[w.id] || 0), 0),
      pct: worked.length ? Math.round((rep.length / worked.length) * 100) : 0 };
  }
  const donut = (a, b) => {
    const t = a + b; const r = 54, c = 2 * Math.PI * r; const p = t ? a / t : 0;
    return `<svg class="donut" viewBox="0 0 140 140" role="img" aria-label="${a} דווחו, ${b} טרם דווחו"><circle cx="70" cy="70" r="${r}" fill="none" style="stroke:${t ? '#D94C58' : '#eee'}" stroke-width="20"/>
      ${t ? `<circle cx="70" cy="70" r="${r}" fill="none" style="stroke:#27965C" stroke-width="20" stroke-dasharray="${p * c} ${c}" transform="rotate(-90 70 70)" stroke-linecap="${p > 0 && p < 1 ? 'round' : 'butt'}"/>` : ''}
      <text x="70" y="68" text-anchor="middle" font-size="26" font-weight="800" style="fill:#49343F">${t ? Math.round(p * 100) : 0}%</text><text x="70" y="90" text-anchor="middle" font-size="12" style="fill:#7d6572">הושלמו</text></svg>`;
  };
  function bars(f, l, list) {
    const groups = [];
    if (SM.period === 'year') for (const m of yearMonths(SM.anchor, SM.cal === 'hebrew')) { const [a, b] = monthRange(m, SM.cal === 'hebrew'); groups.push({ label: SM.cal === 'hebrew' ? CL.hMonthName(CL.hdate(m)) : CL.GMONTHS[CL.parse(m).m - 1].slice(0, 3), a, b }); }
    else if (SM.period === 'week' || SM.period === 'today') for (let d = CL.weekStart(f); d <= CL.addDays(CL.weekStart(f), 6); d = CL.addDays(d, 1)) groups.push({ label: CL.DOW_SHORT[CL.dow(d)], a: d, b: d });
    else { for (let s = CL.weekStart(f); s <= l; s = CL.addDays(s, 7)) groups.push({ label: CL.fmtGShort(s < f ? f : s), a: s < f ? f : s, b: CL.addDays(s, 6) > l ? l : CL.addDays(s, 6) }); }
    if (groups.length > 26) return '';
    const vals = groups.map((g) => { const ws = S.days.filter((w) => CL.isWorked(w) && w.date >= g.a && w.date <= g.b); return { ...g, n: ws.length, miss: ws.filter(CL.isMissing).length }; });
    const max = Math.max(1, ...vals.map((v) => v.n));
    return `<div class="card"><h2>${I('chart')} ימי עבודה לפי ${SM.period === 'year' ? 'חודשים' : SM.period === 'month' || SM.period === 'custom' ? 'שבועות' : 'ימים'}</h2>
      <div class="bars">${vals.map((v) => `<button type="button" class="bar" data-act="slist" data-a="${v.a}" data-b="${v.b}" aria-label="${E(v.label)}: ${v.n} ימים"><b>${v.n || ''}</b><i style="height:${(v.n / max) * 100}%">${v.miss ? `<u style="height:${(v.miss / v.n) * 100}%"></u>` : ''}</i><small>${E(v.label)}</small></button>`).join('')}</div>
      <p class="hint">ורוד – ימי עבודה, אדום – מתוכם טרם דווחו. הקישי על עמודה לפירוט.</p></div>`;
  }
  routes.summary = async () => {
    const [f, l] = periodRange(); const list = S.days.filter((w) => w.date >= f && w.date <= l); const s = stats(list);
    S.sumLists = { worked: s.worked, rep: s.rep, miss: s.miss, withImg: s.withImg, noImg: s.noImg };
    const tRep = {}, tMiss = {};
    for (const w of s.rep) tRep[w.teacherName || '—'] = (tRep[w.teacherName || '—'] || 0) + 1;
    for (const w of s.miss) tMiss[w.teacherName || '—'] = (tMiss[w.teacherName || '—'] || 0) + 1;
    return `<h1 class="page-title">סיכום העבודה שלי</h1>
    <div class="chips" style="margin-bottom:10px">${[['today', 'היום'], ['week', 'השבוע'], ['month', 'החודש'], ['year', 'השנה'], ['custom', 'טווח מותאם']].map(([k, lb]) => `<button type="button" class="chip ${SM.period === k ? 'on' : ''}" data-act="period" data-v="${k}">${lb}</button>`).join('')}</div>
    <div class="seg" style="margin-bottom:10px">${[['hebrew', 'לוח עברי'], ['gregorian', 'לוח לועזי']].map(([k, lb]) => `<button type="button" class="${SM.cal === k ? 'on' : ''}" data-act="sumcal" data-v="${k}">${lb}</button>`).join('')}</div>
    ${SM.period === 'custom' ? `<div class="two"><label class="f"><span class="muted">מתאריך</span><input type="date" id="sfrom" value="${f}"></label><label class="f"><span class="muted">עד תאריך</span><input type="date" id="sto" value="${l}"></label></div>`
      : `<div class="cal-head"><button type="button" class="nav-btn" data-act="pnav" data-v="-1" aria-label="התקופה הקודמת">${I('prev')}</button><h2>${E(periodName([f, l]))}<small>${CL.fmtG(f)}${f !== l ? ' – ' + CL.fmtG(l) : ''}</small></h2><button type="button" class="nav-btn" data-act="pnav" data-v="1" aria-label="התקופה הבאה">${I('next')}</button></div>`}
    <div class="card"><div class="donut-wrap">${donut(s.rep.length, s.miss.length)}<div class="grow"><p><b style="color:var(--ok)">${s.rep.length}</b> דיווחים תקינים</p><p><b style="color:var(--bad)">${s.miss.length}</b> דיווחים חסרים</p>
      <div class="progress"><i style="width:${s.worked.length ? s.pct : 0}%"></i></div></div></div></div>
    <div class="kv">
      <button type="button" data-act="sl" data-v="worked"><b>${s.worked.length}</b><span>ימי עבודה בפועל</span></button>
      <button type="button" class="l" data-act="sl" data-v="worked"><b>${CL.fmtHours(s.mins)}</b><span>סך שעות עבודה</span></button>
      <button type="button" class="s" data-act="sl" data-v="worked"><b>${s.gans}</b><span>גנים</span></button>
      <button type="button" class="s" data-act="sl" data-v="worked"><b>${s.teachers}</b><span>גננות שהחלפתי</span></button>
      <button type="button" class="g" data-act="sl" data-v="rep"><b>${s.rep.length}</b><span>ימים שדווחו</span></button>
      <button type="button" class="r" data-act="sl" data-v="miss"><b>${s.miss.length}</b><span>ימים שלא דווחו</span></button>
      <button type="button" class="g" data-act="sl" data-v="withImg"><b>${s.imgs}</b><span>אישורים מצולמים</span></button>
      <button type="button" class="l" data-act="sl" data-v="noImg"><b>${s.noImg.length}</b><span>דווחו ללא צילום</span></button>
      <button type="button" data-act="sl" data-v="rep"><b>${s.pct}%</b><span>אחוז השלמה</span></button>
      <button type="button" class="r" data-act="sl" data-v="miss"><b>${CL.fmtHours(s.missMins)}</b><span>שעות שטרם דווחו</span></button>
    </div><div class="spacer"></div>
    ${bars(f, l, list)}
    <div class="card"><h2>${I('x')} גננות שטרם דיווחו</h2>${Object.keys(tMiss).length ? Object.entries(tMiss).map(([n, c]) => `<div class="item"><span class="grow">${E(n)}</span><span class="badge b-bad">${c} ימים</span></div>`).join('') : '<p class="muted">אין ♡</p>'}</div>
    <div class="card"><h2>${I('check')} גננות שדיווחו</h2>${Object.keys(tRep).length ? Object.entries(tRep).map(([n, c]) => `<div class="item"><span class="grow">${E(n)}</span><span class="badge b-ok">${c} ימים</span></div>`).join('') : '<p class="muted">עדיין אין.</p>'}</div>
    <div class="card"><h2>${I('download')} ייצוא דוח לתקופה</h2>
      <label class="switch"><span>לכלול צילומי מסך בדוח PDF</span><input type="checkbox" id="pdfimg"></label>
      <div class="row"><button type="button" class="btn grow" data-act="exp" data-v="pdf">PDF</button><button type="button" class="btn grow" data-act="exp" data-v="xlsx">Excel</button><button type="button" class="btn grow" data-act="exp" data-v="csv">CSV</button></div>
      <p class="hint">בטלפון: בדוח PDF בחרי ״שמירה כ־PDF״ בחלון ההדפסה.</p></div>`;
  };
  function listModal(title, list) {
    list = list.slice().sort((a, b) => b.date.localeCompare(a.date));
    return modal(`<h3>${E(title)}</h3>${list.length ? list.map((w) => dayItem(w)).join('') : '<p class="muted">אין רשומות.</p>'}`, [{ label: 'סגירה', value: null, cls: 'ghost' }], {
      onOpen: (bg, close) => bg.addEventListener('click', (e) => { const o = e.target.closest('[data-act="open"]'); if (o) { close(); go('day-' + o.dataset.id); } })
    });
  }
  async function doExport(kind, list, name, title, sub, st) {
    const ac = attCount();
    if (kind === 'csv') return UI.shareOrSave(EXP.csv(EXP.rows(list, ac)), name + '.csv');
    if (kind === 'xlsx') return UI.shareOrSave(EXP.xlsx([{ name: 'ימי עבודה', rows: EXP.rows(list, ac) }, { name: 'דיווחים חסרים', rows: EXP.rows(list.filter(CL.isMissing), ac) }]), name + '.xlsx');
    const attBy = {}; for (const a of S.atts) if (a.workdayId) (attBy[a.workdayId] = attBy[a.workdayId] || []).push(a);
    return EXP.printReport({ title, sub, days: list, attByDay: attBy, includeImages: $('#pdfimg') ? $('#pdfimg').checked : false, stats: st });
  }

  /* ================= TEACHERS ================= */
  const tStats = (t) => {
    const ws = S.days.filter((w) => w.teacherId === t.id || (t.phone && CL.normPhone(w.phone) === t.phone));
    const worked = ws.filter(CL.isWorked);
    return { ws, rep: worked.filter((w) => w.reportStatus === 'reported').length, miss: worked.filter(CL.isMissing).length, last: ws.map((w) => w.date).sort().pop() };
  };
  routes.teachers = async () => {
    const q = (S.tq || '').trim();
    const list = S.teachers.filter((t) => !q || t.name.includes(q) || (t.phone || '').includes(q.replace(/\D/g, '') || '~') || (t.gans || []).some((g) => g.includes(q))).sort((a, b) => a.name.localeCompare(b.name, 'he'));
    return `<h1 class="page-title">מאגר הגננות<small>${S.teachers.length} אנשי קשר</small></h1>
      <div class="row" style="margin-bottom:12px"><input type="search" id="tq" placeholder="חיפוש לפי שם, גן או טלפון" value="${E(q)}" class="grow" aria-label="חיפוש גננת"><button type="button" class="btn primary" data-act="tedit">${I('plus')}גננת</button></div>
      ${list.length ? list.map((t) => { const s = tStats(t); const wa = CL.waLink(t.phone);
        return `<div class="card" style="padding:14px"><div class="row"><div class="grow" data-act="tview" data-id="${t.id}" role="button" tabindex="0"><b>${E(t.name)}</b><br><span class="muted">${E((t.gans || []).join(' · ') || 'ללא גן')}${t.phone ? ` · <span dir="ltr">${E(CL.displayPhone(t.phone))}</span>` : ''}</span><br>
          <span class="badge b-ok">${s.rep} דווחו</span> <span class="badge ${s.miss ? 'b-bad' : 'b-gray'}">${s.miss} חסרים</span> ${s.last ? `<span class="muted">אחרון: ${CL.fmtG(s.last)}</span>` : ''}</div>
          ${wa ? `<a class="round wa" href="${E(wa)}" target="_blank" rel="noopener" aria-label="וואטסאפ">${I('wa')}</a><a class="round call" href="${E(CL.telLink(t.phone))}" aria-label="חיוג">${I('phone')}</a>` : ''}</div></div>`; }).join('')
        : empty('♡', S.teachers.length ? 'לא נמצאו גננות מתאימות.' : 'המאגר עדיין ריק. כל גננת שתוסיפי ביום עבודה תישמר כאן אוטומטית.')}`;
  };
  routes.teacher = async (id) => {
    const t = S.teachers.find((x) => x.id === id); if (!t) return empty('♡', 'איש הקשר לא נמצא.', '<a class="btn" href="#teachers">למאגר הגננות</a>');
    const s = tStats(t); const wa = CL.waLink(t.phone);
    return `<h1 class="page-title">${E(t.name)}<small>${E((t.gans || []).join(' · '))}</small></h1>
      <div class="card"><p dir="ltr" style="text-align:right">${E(CL.displayPhone(t.phone) || 'אין מספר טלפון')}</p>${t.address ? `<p>${E(t.address)}</p>` : ''}${t.notes ? `<p class="muted">${E(t.notes)}</p>` : ''}
        <div class="row">${wa ? `<a class="btn wa grow" href="${E(wa)}" target="_blank" rel="noopener">${I('wa')}וואטסאפ</a><a class="btn grow" href="${E(CL.telLink(t.phone))}">${I('phone')}חיוג</a>` : ''}
        <button type="button" class="btn" data-act="tedit" data-id="${t.id}">${I('edit')}עריכה</button><button type="button" class="btn bad" data-act="tdel" data-id="${t.id}" aria-label="מחיקה">${I('trash')}</button></div></div>
      <div class="stats"><div class="stat"><b>${s.ws.filter(CL.isWorked).length}</b><span>ימי החלפה</span></div><div class="stat green"><b>${s.rep}</b><span>דווחו</span></div><div class="stat red"><b>${s.miss}</b><span>חסרים</span></div></div>
      <div class="card"><h2>היסטוריית ימי החלפה</h2>${s.ws.length ? s.ws.sort((a, b) => b.date.localeCompare(a.date)).map((w) => dayItem(w)).join('') : '<p class="muted">אין עדיין ימי עבודה.</p>'}</div>`;
  };
  async function editTeacher(id) {
    const t = id ? S.teachers.find((x) => x.id === id) : { name: '', phone: '', gans: [], address: '', notes: '' };
    const v = await modal(`<h3>${id ? 'עריכת גננת' : 'גננת חדשה'}</h3><div class="form">
      <label class="f"><span>שם מלא</span><input type="text" id="t-name" value="${E(t.name)}"></label>
      <label class="f"><span>טלפון</span><input type="tel" id="t-phone" dir="ltr" style="text-align:right" value="${E(CL.displayPhone(t.phone))}"></label>
      <label class="f"><span>גנים (מופרדים בפסיק)</span><input type="text" id="t-gans" value="${E((t.gans || []).join(', '))}"></label>
      <label class="f"><span>כתובת</span><input type="text" id="t-addr" value="${E(t.address || '')}"></label>
      <label class="f"><span>הערות</span><textarea id="t-notes">${E(t.notes || '')}</textarea></label></div>`,
    [{ label: 'שמירה', value: 'save', cls: 'primary' }, { label: 'ביטול', value: null, cls: 'ghost' }],
    { collect: (bg, v) => v && { name: $('#t-name', bg).value.trim(), phone: $('#t-phone', bg).value.trim(), gans: $('#t-gans', bg).value.split(',').map((s) => s.trim()).filter(Boolean), address: $('#t-addr', bg).value.trim(), notes: $('#t-notes', bg).value.trim() } });
    if (!v) return;
    if (!v.name) return toast('נא להזין שם', 'err');
    const np = CL.normPhone(v.phone);
    if (v.phone && !np) return toast('מספר הטלפון לא תקין', 'err');
    const clash = np && S.teachers.find((x) => x.phone === np && x.id !== id);
    if (clash) return toast(`המספר כבר שמור אצל ${clash.name}`, 'err');
    await CL.db.put('teachers', { ...t, id: id || CL.uid(), name: v.name, phone: np, gans: v.gans, address: v.address, notes: v.notes, createdAt: t.createdAt || Date.now(), updatedAt: Date.now() });
    toast('נשמר ♡', 'ok'); refresh();
  }

  /* ================= GALLERY ================= */
  routes.gallery = async () => {
    const g = S.gal;
    const items = S.atts.filter((a) => a.workdayId && dayById(a.workdayId)).map((a) => ({ a, w: dayById(a.workdayId) }));
    const months = [...new Set(items.map((x) => x.w.date.slice(0, 7)))].sort().reverse();
    const years = [...new Set(items.map((x) => x.w.date.slice(0, 4)))].sort().reverse();
    const teachers = [...new Set(items.map((x) => x.w.teacherName).filter(Boolean))];
    const gans = [...new Set(items.map((x) => x.w.kindergarten).filter(Boolean))];
    const shown = items.filter(({ w }) => (!g.month || w.date.startsWith(g.month)) && (!g.year || w.date.startsWith(g.year)) && (!g.teacher || w.teacherName === g.teacher) && (!g.gan || w.kindergarten === g.gan) && (!g.date || w.date === g.date) && (!g.rs || (g.rs === 'reported' ? w.reportStatus === 'reported' : w.reportStatus !== 'reported')))
      .sort((x, y) => y.w.date.localeCompare(x.w.date));
    const sel = (k, label, opts) => `<select data-gal="${k}" aria-label="${label}"><option value="">${label}</option>${opts.map(([v, l]) => `<option value="${E(v)}" ${g[k] === v ? 'selected' : ''}>${E(l)}</option>`).join('')}</select>`;
    return `<h1 class="page-title">גלריית אישורי דיווח<small>${items.length} צילומים שמורים</small></h1>
      <div class="list-filters">${sel('month', 'כל החודשים', months.map((m) => [m, `${CL.GMONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}`]))}${sel('year', 'כל השנים', years.map((y) => [y, y]))}
      ${sel('teacher', 'כל הגננות', teachers.map((t) => [t, t]))}${sel('gan', 'כל הגנים', gans.map((t) => [t, t]))}${sel('rs', 'כל הסטטוסים', [['reported', 'דווחו'], ['missing', 'טרם דווחו']])}
      <input type="date" data-gal="date" value="${g.date || ''}" aria-label="תאריך"><button type="button" class="btn small ghost" data-act="galreset">איפוס</button></div>
      ${shown.length ? `<div class="gal">${shown.map(({ a, w }) => `<figure><button type="button" data-act="galview" data-id="${a.id}"><img src="${thumbUrl(a)}" alt="אישור דיווח ${E(w.teacherName)}" loading="lazy"></button><figcaption><b>${E(w.teacherName || '')}</b> · ${E(w.kindergarten || '')}<br>${CL.fmtG(w.date)} · ${E(CL.fmtHDay(w.date))}<br>${statusBadge(w)}</figcaption></figure>`).join('')}</div>`
        : empty('♡', items.length ? 'אין צילומים שתואמים לסינון.' : 'עדיין לא צורפו צילומי מסך. אפשר לצרף אותם מכל יום עבודה.')}`;
  };

  /* ================= NOTIFICATIONS CENTER ================= */
  routes.notifications = async () => {
    const cats = [['all', 'הכול'], ['new', 'חדשות'], ['read', 'נקראו'], ['missing', 'דיווחים חסרים'], ['weekly', 'שבועיים'], ['monthly', 'חודשיים'], ['photo', 'אישורים חסרים']];
    const photoMissing = S.days.filter((w) => CL.isWorked(w) && w.reportStatus === 'reported' && !attsOf(w.id).length);
    const list = S.notes.filter((n) => !n.hidden).sort((a, b) => b.createdAt - a.createdAt).filter((n) => S.ncat === 'all' || (S.ncat === 'new' && !n.read) || (S.ncat === 'read' && n.read) || (S.ncat === 'missing' && ['missing', 'digest', 'fill'].includes(n.type)) || n.type === S.ncat);
    return `<h1 class="page-title">מרכז התראות</h1>
      <div class="chips" style="margin-bottom:12px">${cats.map(([k, l]) => `<button type="button" class="chip ${S.ncat === k ? 'on' : ''}" data-act="ncat" data-v="${k}">${l}</button>`).join('')}</div>
      ${S.ncat === 'photo' ? (photoMissing.length ? `<div class="card"><h2>דווחו אבל חסר צילום מסך</h2>${photoMissing.map((w) => dayItem(w)).join('')}</div>` : empty('♡', 'לכל הדיווחים שהושלמו יש צילום מסך.'))
        : list.length ? `<div class="row" style="margin-bottom:10px"><button type="button" class="btn small" data-act="nreadall">סימון הכול כנקרא</button><button type="button" class="btn small ghost" data-act="nclean">מחיקת התראות שנקראו</button></div>
          ${list.map((n) => `<button type="button" class="nitem ${n.read ? 'read' : 'unread'}" data-act="nopen" data-id="${n.id}"><i class="dotn"></i><span class="grow"><b>${E(n.title)}</b><br><span class="muted">${E(n.body)}</span><br><small class="muted">${new Date(n.createdAt).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' })}${n.delivered ? '' : ' · הוצגה באפליקציה'}</small></span></button>`).join('')}`
        : empty('♡', 'אין התראות כרגע.')}`;
  };

  /* ================= SEARCH ================= */
  routes.search = async () => {
    const s = S.search; const q = s.q.trim(); const qd = q.replace(/\D/g, ''); const ac = attCount();
    const F = s.f;
    const res = S.days.filter((w) => {
      if (q) {
        const hay = [w.teacherName, w.kindergarten, w.address, w.notes, CL.fmtG(w.date), CL.fmtH(w.date), w.date].join(' ');
        if (!hay.includes(q) && !(qd.length >= 3 && (CL.normPhone(w.phone) || '').includes(qd.replace(/^0/, '')))) return false;
      }
      if (F.rep && !(CL.isWorked(w) && w.reportStatus === 'reported')) return false;
      if (F.miss && !CL.isMissing(w)) return false;
      if (F.img && !ac[w.id]) return false;
      if (F.noimg && ac[w.id]) return false;
      if (F.paid && w.payStatus !== 'paid') return false;
      if (F.unpaid && w.payStatus !== 'unpaid') return false;
      if (F.from && w.date < F.from) return false;
      if (F.to && w.date > F.to) return false;
      return true;
    }).sort((a, b) => b.date.localeCompare(a.date));
    const chip = (k, l) => `<button type="button" class="chip ${F[k] ? 'on' : ''}" data-act="sf" data-v="${k}">${l}</button>`;
    const any = q || Object.values(F).some(Boolean);
    return `<h1 class="page-title">חיפוש</h1>
      <input type="search" id="sq" placeholder="שם גננת, גן, טלפון או תאריך" value="${E(s.q)}" aria-label="חיפוש">
      <div class="chips" style="margin:10px 0">${chip('rep', 'דווח')}${chip('miss', 'לא דווח')}${chip('img', 'אישור מצולם קיים')}${chip('noimg', 'אישור מצולם חסר')}${chip('paid', 'שולם')}${chip('unpaid', 'לא שולם')}</div>
      <div class="two"><label class="f"><span class="muted">מתאריך</span><input type="date" data-sf="from" value="${F.from || ''}"></label><label class="f"><span class="muted">עד תאריך</span><input type="date" data-sf="to" value="${F.to || ''}"></label></div>
      ${any ? `<button type="button" class="btn small ghost" data-act="sreset">איפוס סינונים</button>` : ''}
      <div class="card" style="margin-top:10px"><h2>${res.length} תוצאות</h2>${res.length ? res.slice(0, 200).map((w) => dayItem(w)).join('') : '<p class="muted">לא נמצאו רשומות.</p>'}</div>`;
  };

  /* ================= SALARY ================= */
  routes.salary = async (arg) => {
    const sal = S.settings.salary;
    const ym = /^\d{4}-\d{2}$/.test(arg || '') ? arg : (S.salYm || T().slice(0, 7)); S.salYm = ym;
    const worked = S.days.filter((w) => CL.isWorked(w) && w.date.startsWith(ym)).sort((a, b) => a.date.localeCompare(b.date));
    const rate = (w) => sal.mode === 'daily' ? (+sal.daily || 0) : ((+sal.hourly || 0) * (w.minutes || 0)) / 60;
    const sum = (l) => l.reduce((a, w) => a + rate(w), 0);
    const pays = S.payments.filter((p) => p.month === ym);
    const got = pays.reduce((a, p) => a + (+p.amount || 0), 0);
    const est = sum(worked); const money = (n) => '₪' + (Math.round(n * 100) / 100).toLocaleString('he-IL');
    const [y, m] = ym.split('-').map(Number);
    const prevYm = CL.fromUTC(new Date(Date.UTC(y, m - 2, 1))).slice(0, 7), nextYm = CL.fromUTC(new Date(Date.UTC(y, m, 1))).slice(0, 7);
    const hasRate = sal.mode === 'daily' ? +sal.daily > 0 : +sal.hourly > 0;
    return `<h1 class="page-title">מעקב השכר שלי</h1>
      <div class="note warn">החישובים הם הערכה בלבד לפי הנתונים שהזנת, ואינם חישוב שכר רשמי של משרד החינוך.</div>
      <div class="card"><h2>${I('coin')} תעריף משוער</h2><div class="seg" style="margin-bottom:10px"><button type="button" class="${sal.mode === 'hourly' ? 'on' : ''}" data-act="salmode" data-v="hourly">לפי שעה</button><button type="button" class="${sal.mode === 'daily' ? 'on' : ''}" data-act="salmode" data-v="daily">לפי יום</button></div>
        <label class="f"><span>${sal.mode === 'daily' ? 'שכר יומי משוער (₪)' : 'שכר שעתי משוער (₪)'}</span><input type="number" min="0" step="0.01" inputmode="decimal" id="salrate" value="${E(sal.mode === 'daily' ? sal.daily : sal.hourly)}"></label></div>
      <div class="cal-head"><a class="nav-btn" href="#salary-${prevYm}" aria-label="החודש הקודם">${I('prev')}</a><h2>${CL.GMONTHS[m - 1]} ${y}</h2><a class="nav-btn" href="#salary-${nextYm}" aria-label="החודש הבא">${I('next')}</a></div>
      ${hasRate ? '' : '<p class="muted">הזיני תעריף כדי לראות הערכת שכר.</p>'}
      <div class="kv"><button type="button" class="l"><b>${CL.fmtHours(worked.reduce((a, w) => a + (w.minutes || 0), 0))}</b><span>שעות עבודה החודש</span></button>
        <button type="button"><b>${money(est)}</b><span>שכר משוער</span></button>
        <button type="button" class="g"><b>${money(sum(worked.filter((w) => w.reportStatus === 'reported')))}</b><span>משוער – ימים שדווחו</span></button>
        <button type="button" class="r"><b>${money(sum(worked.filter(CL.isMissing)))}</b><span>משוער – ימים שלא דווחו</span></button>
        <button type="button" class="s"><b>${money(got)}</b><span>התקבל בפועל</span></button>
        <button type="button" class="${got - est < 0 ? 'r' : 'g'}"><b>${money(got - est)}</b><span>פער</span></button></div>
      <div class="card" style="margin-top:14px"><h2>${I('coin')} תשלומים שהתקבלו</h2>
        ${pays.map((p) => `<div class="item"><div class="who"><b>${money(+p.amount || 0)}</b><small>${E(p.note || '')}</small></div>
          ${S.atts.filter((a) => a.ownerId === p.id).map((a) => `<button type="button" class="thumb" style="width:44px;height:56px" data-act="payview" data-id="${a.id}"><img src="${thumbUrl(a)}" alt="תלוש"></button>`).join('')}
          <button type="button" class="round pink" data-act="payslip" data-id="${p.id}" aria-label="צירוף תלוש">${I('camera')}</button><button type="button" class="round pink" data-act="paydel" data-id="${p.id}" aria-label="מחיקה">${I('trash')}</button></div>`).join('') || '<p class="muted">לא הוזנו תשלומים לחודש זה.</p>'}
        <button type="button" class="btn block" data-act="payadd">${I('plus')}הוספת תשלום שהתקבל</button></div>
      <div class="card"><h2>בדיקה בתלוש לפי יום</h2>${worked.length ? worked.map((w) => `<div class="item"><div class="who" data-act="open" data-id="${w.id}" role="button" tabindex="0"><b>${CL.fmtG(w.date)} · ${E(w.kindergarten || '')}</b><small>${E(w.teacherName || '')} · ${hasRate ? money(rate(w)) : ''}</small></div>
        <select data-pay="${w.id}" aria-label="סטטוס תשלום" style="width:auto">${Object.entries(PS).map(([k, l]) => `<option value="${k}" ${(w.payStatus || 'unchecked') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`).join('') : '<p class="muted">אין ימי עבודה בחודש זה.</p>'}</div>`;
  };

  /* ================= SETTINGS ================= */
  routes.settings = async () => {
    const s = S.settings; const n = s.notify;
    const perm = window.Notification ? Notification.permission : 'unsupported';
    const permTxt = { granted: '<span class="badge b-ok">פעילה</span>', denied: '<span class="badge b-bad">נחסמה</span>', default: '<span class="badge b-warn">טרם אושרה</span>', unsupported: '<span class="badge b-gray">לא נתמכת בדפדפן זה</span>' }[perm];
    const ps = await pushState();
    const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    let est = ''; try { const e = await navigator.storage.estimate(); est = `${(e.usage / 1048576).toFixed(1)}MB בשימוש`; } catch (e) { /* ignore */ }
    let persisted = false; try { persisted = await navigator.storage.persisted(); } catch (e) { /* ignore */ }
    const tsel = (k, v) => `<input type="time" data-set="notify.${k}" value="${v}">`;
    const sw = (k, v, l) => `<label class="switch"><span>${l}</span><input type="checkbox" data-set="${k}" ${v ? 'checked' : ''}></label>`;
    return `<h1 class="page-title">הגדרות</h1>
    <div class="sec-links"><a href="#teachers">${I('users')}ניהול אנשי קשר</a><a href="#gallery">${I('gallery')}גלריית אישורים</a>${s.salary.enabled ? `<a href="#salary">${I('coin')}מעקב השכר</a>` : ''}<a href="#notifications">${I('bell')}מרכז התראות</a></div>
    <div class="card"><h2>${I('heart')} כללי</h2>
      <label class="f"><span>שם המשתמשת</span><input type="text" data-set="userName" value="${E(s.userName)}"></label>
      <label class="switch"><span>לוח ברירת מחדל</span><select data-set="calendarType"><option value="hebrew" ${s.calendarType === 'hebrew' ? 'selected' : ''}>עברי</option><option value="gregorian" ${s.calendarType === 'gregorian' ? 'selected' : ''}>לועזי</option></select></label>
      <label class="switch"><span>תצוגת יומן ברירת מחדל</span><select data-set="calendarView">${[['day', 'יומית'], ['week', 'שבועית'], ['month', 'חודשית'], ['year', 'שנתית']].map(([k, l]) => `<option value="${k}" ${s.calendarView === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="switch"><span>שעת התחלה קבועה</span><input type="time" data-set="workStart" value="${s.workStart}"></label>
      <label class="switch"><span>שעת סיום קבועה</span><input type="time" data-set="workEnd" value="${s.workEnd}"></label></div>

    <div class="card" id="notify-card"><h2>${I('bell')} התראות</h2>
      <div class="switch"><span>הרשאת התראות</span>${permTxt}</div>
      <div class="switch"><span>בדיקות רקע אוטומטיות (כשהאפליקציה סגורה)</span>${ps.periodic}</div>
      <div class="switch"><span>שרת Push</span>${ps.push}</div>
      ${perm === 'denied' ? '<div class="note warn">ההתראות נחסמו. כדי להפעיל: הגדרות הטלפון ← אפליקציות ← Chrome (או ״היומן שלי״) ← התראות ← אפשרי.</div>' : ''}
      <div class="row" style="margin:8px 0">${perm !== 'granted' && perm !== 'unsupported' ? `<button type="button" class="btn primary grow" data-act="perm">${I('bell')}הפעלת התראות</button>` : ''}<button type="button" class="btn grow" data-act="testnote">שלחי לי התראת ניסיון</button></div>
      ${sw('notify.enabled', n.enabled, 'תזכורות פעילות')}
      <label class="switch"><span>תזכורת למלא יום מתוכנן</span>${tsel('fillTime', n.fillTime)}</label>
      <label class="switch"><span>תזכורת ראשונה על דיווח חסר</span>${tsel('missing1', n.missing1)}</label>
      <label class="switch"><span>תזכורת נוספת באותו ערב</span>${tsel('missing2', n.missing2)}</label>
      <label class="switch"><span>תזכורת חוזרת למחרת</span>${tsel('nextDay', n.nextDay)}</label>
      <label class="switch"><span>תזכורת על דיווחים פתוחים</span><select data-set="notify.followUp"><option value="workdays" ${n.followUp === 'workdays' ? 'selected' : ''}>בימי עבודה (א׳–ה׳)</option><option value="daily" ${n.followUp === 'daily' ? 'selected' : ''}>כל יום</option><option value="off" ${n.followUp === 'off' ? 'selected' : ''}>כבוי</option></select></label>
      <label class="switch"><span>בשעה</span>${tsel('followUpTime', n.followUpTime)}</label>
      ${sw('notify.weekly', n.weekly, 'סיכום שבועי')}
      <label class="switch"><span>ביום</span><select data-set="notify.weeklyDow">${CL.DOW_HE.map((d, i) => `<option value="${i}" ${+n.weeklyDow === i ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
      <label class="switch"><span>בשעה</span>${tsel('weeklyTime', n.weeklyTime)}</label>
      ${sw('notify.monthly', n.monthly, 'סיכום חודשי (ביום האחרון בחודש)')}
      <label class="switch"><span>בשעה</span>${tsel('monthlyTime', n.monthlyTime)}</label>
      ${sw('notify.quiet', n.quiet, 'שעות שקטות')}
      <label class="switch"><span>משעה</span>${tsel('quietFrom', n.quietFrom)}</label>
      <label class="switch"><span>עד שעה</span>${tsel('quietTo', n.quietTo)}</label>
      ${sw('notify.muteShabbat', n.muteShabbat, 'ללא התראות בשבתות ובחגים')}
      ${sw('notify.hideNames', n.hideNames, 'הסתרת שמות גננות במסך הנעילה')}</div>

    <div class="card" id="push-card"><h2>${I('bell')} שרת התראות (תזכורות מדויקות גם כשהאפליקציה סגורה)</h2>
      ${s.push && s.push.deviceId ? `<p><span class="badge b-ok">מחובר</span> ${s.push.lastSync ? `<span class="muted">סנכרון אחרון: ${new Date(s.push.lastSync).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' })} · ${s.push.scheduled || 0} תזכורות מתוזמנות</span>` : ''}</p>
        <p class="hint">לשרת נשלחים רק מועדי התזכורות. שמות, טלפונים ותמונות נשארים בטלפון בלבד.</p>
        <div class="row"><button type="button" class="btn grow" data-act="pushsync">${I('refresh')}סנכרון עכשיו</button><button type="button" class="btn ghost" data-act="pushoff">ניתוק</button></div>`
      : `<p class="muted">אופציונלי. בלי שרת, התזכורות עובדות כשהאפליקציה פתוחה ובבדיקות רקע של הטלפון.</p>
        <label class="f"><span>כתובת השרת</span><input type="url" id="push-url" dir="ltr" placeholder="https://xxxx.supabase.co/functions/v1/chanili-push" value="${E((s.push && s.push.url) || '')}"></label>
        <label class="f"><span>קוד צימוד</span><input type="text" id="push-code" dir="ltr" autocomplete="off"></label>
        <button type="button" class="btn primary block" data-act="pushon">${I('bell')}חיבור הטלפון לשרת</button>`}</div>

    <div class="card"><h2>${I('wa')} נוסחי הודעות וואטסאפ</h2><p class="hint">אפשר להשתמש ב־[שם הגננת], [תאריך] ו־[תאריכים].</p>
      <label class="f"><span>תזכורת לדיווח</span><textarea data-set="waReminder">${E(s.waReminder)}</textarea></label>
      <label class="f"><span>בקשת צילום מסך (כשכבר דיווחה)</span><textarea data-set="waScreenshot">${E(s.waScreenshot)}</textarea></label>
      <label class="f"><span>הודעה עם כמה תאריכים</span><textarea data-set="waMulti">${E(s.waMulti)}</textarea></label></div>

    <div class="card"><h2>${I('coin')} מעקב שכר</h2>${sw('salary.enabled', s.salary.enabled, 'הצגת ״מעקב השכר שלי״')}</div>

    <div class="card"><h2>${I('download')} גיבוי, שחזור וייצוא</h2>
      <div class="note">כל המידע נשמר רק במכשיר שלך (${est}${persisted ? ', אחסון מוגן' : ''}). הסרת האפליקציה או ניקוי נתוני הדפדפן ימחקו אותו – לכן כדאי לגבות מדי פעם ולשמור את הקובץ בדרייב או במייל.</div>
      <div class="row"><button type="button" class="btn primary grow" data-act="backup">${I('download')}יצירת קובץ גיבוי</button><button type="button" class="btn grow" data-act="restore">${I('upload')}שחזור מגיבוי</button></div>
      <div class="spacer"></div><div class="row"><button type="button" class="btn grow small" data-act="expall" data-v="xlsx">ייצוא הכול ל־Excel</button><button type="button" class="btn grow small" data-act="expall" data-v="csv">ייצוא הכול ל־CSV</button><a class="btn grow small" href="#summary">דוח PDF לתקופה</a></div></div>

    <div class="card"><h2>${I('install')} התקנת האפליקציה</h2>
      ${installed ? '<p>האפליקציה מותקנת במסך הבית ♡</p>' : S.installEvt ? `<button type="button" class="btn primary block" data-act="install">${I('install')}התקנת האפליקציה</button>`
        : `<p class="muted">${/iPhone|iPad/.test(navigator.userAgent) ? 'באייפון: לחצי על כפתור השיתוף ב־Safari ← ״הוספה למסך הבית״.' : 'בכרום באנדרואיד: תפריט ⋮ ← ״התקנת האפליקציה״ או ״הוספה למסך הבית״.'}</p>`}</div>
    <div class="card"><h2>${I('alert')} פרטיות</h2><p class="muted">אין הרשמה ואין שרת: מספרי הטלפון, הרשומות וצילומי המסך נשמרים במכשיר בלבד ואינם נשלחים לשום מקום. האפליקציה לא מתחברת למערכת משרד החינוך ולא מבקשת את פרטי ההתחברות שלך. סטטוס ״דווחה״ הוא סימון אישי שלך.</p></div>
    <p class="muted" style="text-align:center">יומן ההחלפות שלי · גרסה ${CL.VERSION}</p>`;
  };
  async function pushState() {
    const out = { periodic: '<span class="badge b-gray">לא נתמך במכשיר זה</span>', push: '<span class="badge b-gray">לא מחובר</span>' };
    try {
      if (S.reg && 'periodicSync' in S.reg) {
        const tags = await S.reg.periodicSync.getTags();
        out.periodic = tags.includes('chanili-reminders') ? '<span class="badge b-ok">פעילות</span>' : '<span class="badge b-warn">יופעלו אחרי התקנה והרשאה</span>';
      }
      if (S.reg && S.reg.pushManager) { const sub = await S.reg.pushManager.getSubscription(); if (sub && S.settings.push && S.settings.push.deviceId) out.push = '<span class="badge b-ok">רשום ופעיל</span>'; }
    } catch (e) { /* ignore */ }
    return out;
  }
  async function setSetting(path, val) {
    const s = S.settings; const ks = path.split('.'); let o = s;
    while (ks.length > 1) o = o[ks.shift()];
    o[ks[0]] = val;
    await CL.saveSettings(s);
    if (path === 'calendarType') S.cal.type = val;
    if (path === 'calendarView') S.cal.view = val;
  }

  /* ---------------- Notifications runtime ---------------- */
  async function enableNotifications() {
    if (!window.Notification) return toast('הדפדפן הזה לא תומך בהתראות', 'err');
    const ok = await modal(`<h3>התראות קטנות ונעימות ♡</h3><p class="muted">כדי שלא תפספסי אף דיווח, אשלח לך תזכורת כשגננת עדיין לא דיווחה עלייך, וסיכום בסוף השבוע. אפשר לשנות או לכבות הכול בהגדרות.</p>`,
      [{ label: 'כן, אשמח', value: true, cls: 'primary' }, { label: 'לא עכשיו', value: false, cls: 'ghost' }]);
    if (!ok) return;
    const p = await Notification.requestPermission();
    if (p === 'granted') { await registerBackground(); toast('ההתראות הופעלו ♡', 'ok'); checkReminders(); }
    else toast('ההרשאה לא ניתנה. אפשר להפעיל אותה בהגדרות הטלפון.', 'err');
    route();
  }
  async function registerBackground() {
    try {
      if (S.reg && 'periodicSync' in S.reg) {
        const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
        if (st.state === 'granted') await S.reg.periodicSync.register('chanili-reminders', { minInterval: 60 * 60 * 1000 });
      }
    } catch (e) { /* not supported */ }
  }
  async function checkReminders() {
    try { const n = await CL.fireDue(S.reg); if (n) { await load(); if (['home', 'notifications'].includes(current.split('-')[0])) route(); } } catch (e) { console.error(e); }
  }
  async function testNotification() {
    const rec = { id: CL.uid(), type: 'test', dedupeKey: 'test:' + Date.now(), title: 'התראת ניסיון ♡', body: 'ככה ייראו התזכורות שלך. הכול עובד!', createdAt: Date.now(), read: false, delivered: false };
    if (window.Notification && Notification.permission === 'granted' && S.reg) {
      try {
        await S.reg.showNotification(rec.title, { body: rec.body, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', dir: 'rtl', lang: 'he', tag: rec.dedupeKey, data: { id: rec.id, type: 'test' } });
        rec.delivered = true; toast('נשלחה התראת ניסיון ♡', 'ok');
      } catch (e) { toast('שליחת ההתראה נכשלה: ' + (e.message || ''), 'err'); }
    } else {
      toast('צריך קודם להפעיל הרשאת התראות', 'err');
      return;
    }
    await CL.db.put('notifications', rec); await load(); badges();
  }
  /* ---------------- Push server (optional) ---------------- */
  const b64u = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
  async function pushCall(url, action, body) {
    const r = await fetch(`${url}?action=${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) });
    let j = {}; try { j = await r.json(); } catch (e) { /* ignore */ }
    if (!r.ok) { const er = new Error(j.error || 'http'); er.status = r.status; throw er; }
    return j;
  }
  async function pushConnect() {
    const url = ($('#push-url').value || '').trim().replace(/\/+$/, ''); const code = ($('#push-code').value || '').trim();
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/functions\/v1\/[a-z0-9-]+$/i.test(url)) return toast('כתובת השרת לא תקינה', 'err');
    if (!code) return toast('נא להזין קוד צימוד', 'err');
    if (!window.Notification || Notification.permission !== 'granted') { await enableNotifications(); if (Notification.permission !== 'granted') return; }
    if (!S.reg || !S.reg.pushManager) return toast('הדפדפן הזה לא תומך ב־Push', 'err');
    try {
      const { vapidPublicKey } = await pushCall(url, 'config');
      let sub = await S.reg.pushManager.getSubscription();
      if (sub) await sub.unsubscribe();
      sub = await S.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(vapidPublicKey) });
      const r = await pushCall(url, 'register', { code, subscription: sub.toJSON() });
      S.settings.push = { url, deviceId: r.deviceId, secret: r.secret };
      await CL.saveSettings(S.settings);
      await syncPush(true);
      toast('הטלפון מחובר לשרת ההתראות ♡', 'ok');
    } catch (e) {
      console.error(e);
      toast(e.status === 403 ? 'קוד הצימוד שגוי' : e.message === 'too_many_devices' ? 'כבר מחוברים יותר מדי מכשירים לשרת' : 'החיבור לשרת נכשל. בדקי את הכתובת והאינטרנט.', 'err');
    }
    route();
  }
  let syncT = null;
  /** Send upcoming reminder times (only times!) to the push server. */
  async function syncPush(now) {
    clearTimeout(syncT);
    const run = async () => {
      const p = (await CL.getSettings()).push;
      if (!p || !p.deviceId || !navigator.onLine) return;
      try {
        const times = await CL.upcomingTimes(null, 14);
        const sub = S.reg && S.reg.pushManager ? await S.reg.pushManager.getSubscription() : null;
        const r = await pushCall(p.url, 'sync', { deviceId: p.deviceId, secret: p.secret, times, subscription: sub ? sub.toJSON() : undefined });
        const st = await CL.getSettings(); st.push = { ...p, lastSync: Date.now(), scheduled: r.scheduled }; await CL.saveSettings(st);
      } catch (e) {
        console.warn('push sync', e);
        if (e.status === 401) { const st = await CL.getSettings(); st.push = { url: p.url }; await CL.saveSettings(st); toast('החיבור לשרת ההתראות פג. אפשר להתחבר מחדש בהגדרות.', 'err'); }
      }
    };
    if (now) return run();
    syncT = setTimeout(run, 1500);
  }
  async function pushDisconnect() {
    if (!(await ask('ניתוק משרת ההתראות', 'התזכורות ימשיכו לעבוד כשהאפליקציה פתוחה ובבדיקות רקע.', 'ניתוק', true))) return;
    const p = S.settings.push;
    try { await pushCall(p.url, 'unregister', { deviceId: p.deviceId, secret: p.secret }); } catch (e) { /* server may be gone */ }
    try { const sub = await S.reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (e) { /* ignore */ }
    S.settings.push = { url: p.url }; await CL.saveSettings(S.settings); toast('נותק', 'ok'); route();
  }
  function requestPersist() { try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { /* ignore */ } }

  /* ---------------- Global event delegation ---------------- */
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const a = el.dataset.act; const id = el.dataset.id; const v = el.dataset.v;
    const w = id ? dayById(id) : null;
    switch (a) {
      case 'new': return go('new-' + (current.startsWith('calendar') && C.view === 'day' ? C.anchor : T()));
      case 'open': return go('day-' + id);
      case 'goto-notify': e.preventDefault(); location.hash = 'settings'; afterRender = () => $('#notify-card') && $('#notify-card').scrollIntoView({ behavior: 'smooth' }); return;
      case 'install': if (S.installEvt) { S.installEvt.prompt(); const r = await S.installEvt.userChoice; S.installEvt = null; if (r.outcome === 'accepted') toast('האפליקציה הותקנה ♡', 'ok'); route(); } return;
      case 'nophone': return toast('לא הוזן מספר טלפון לגננת הזו. אפשר להוסיף אותו בפרטי היום.', 'err');
      // calendar
      case 'caltype': C.type = v; return route();
      case 'calview': C.view = v; return route();
      case 'calnav': shift(+v); return route();
      case 'caltoday': C.anchor = T(); return route();
      case 'tomonth': C.anchor = el.dataset.d; C.view = 'month'; return route();
      case 'cell': {
        const d = el.dataset.d; const ws = daysOn(d);
        if (C.view === 'day' && !ws.length) return go('new-' + d);
        if (ws.length === 1) return go('day-' + ws[0].id);
        if (ws.length > 1) { C.anchor = d; C.view = 'day'; return route(); }
        return go('new-' + d);
      }
      // form
      case 'ws': S.draft.workStatus = v; $$('[data-act="ws"]').forEach((b) => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-checked', b.dataset.v === v); }); $('#report-card').hidden = v !== 'worked'; return;
      case 'rs': S.draft.reportStatus = v; $$('[data-act="rs"]').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); return;
      case 'pick': return pick(v, { kind: 'form' });
      case 'pickteacher': {
        const t = S.teachers.find((x) => x.id === id); const f = $('#wform');
        f.teacherName.value = t.name; f.phone.value = CL.displayPhone(t.phone);
        if (t.gans && t.gans.length && !f.kindergarten.value) f.kindergarten.value = t.gans[t.gans.length - 1];
        if (t.address && !f.address.value) f.address.value = t.address;
        S.draft.teacherId = t.id; $('#sugg').hidden = true; f.dispatchEvent(new Event('input')); return;
      }
      case 'viewatt': {
        if (id.startsWith('p')) { const p = S.draft.pending[+id.slice(1)]; return UI.viewer(URL.createObjectURL(p.blob), 'אישור דיווח (טרם נשמר)'); }
        const at = S.atts.find((x) => x.id === id); return UI.viewer(fullUrl(at), `${S.draft.teacherName || ''} · ${CL.fmtG(S.draft.date)}`);
      }
      case 'delatt': {
        if (!(await ask('מחיקת תמונה', 'למחוק את צילום המסך הזה?', 'מחיקה', true))) return;
        if (id.startsWith('p')) S.draft.pending.splice(+id.slice(1), 1);
        else { await CL.db.del('attachments', id); await load(); }
        $('#att-area').innerHTML = attArea(S.draft.isNew ? [] : attsOf(S.draft.id), S.draft.pending); UI.paintIcons($('#att-area'));
        return toast('התמונה נמחקה', 'ok');
      }
      case 'delete': {
        const n = attsOf(S.draft.id).length;
        if (!(await ask('מחיקת יום עבודה', `למחוק את יום העבודה מתאריך ${CL.fmtG(S.draft.date)}${n ? ` יחד עם ${n} צילומי מסך` : ''}? לא ניתן לבטל.`, 'מחיקה', true))) return;
        for (const at of attsOf(S.draft.id)) await CL.db.del('attachments', at.id);
        await CL.db.del('workdays', S.draft.id); await cancelReminders(S.draft.id);
        await load(); toast('הרשומה נמחקה', 'ok'); syncPush(); return go('calendar');
      }
      // missing
      case 'markrep': {
        if (!w) return;
        w.reportStatus = 'reported'; w.reportedAt = Date.now(); w.updatedAt = Date.now(); w.snoozeUntil = null;
        await CL.db.put('workdays', w); await cancelReminders(w.id);
        toast(`מעולה! ${w.teacherName || 'הגננת'} דיווחה ♡`, 'ok'); return refresh();
      }
      case 'dayupload': return pick('gallery', { kind: 'day', id });
      case 'mgroup': S.missGroup = v === '1'; return route();
      case 'export-missing': return UI.shareOrSave(EXP.xlsx([{ name: 'דיווחים חסרים', rows: EXP.rows(missing(), attCount()) }]), `דיווחים-חסרים-${T()}.xlsx`);
      // summary
      case 'period': SM.period = v; if (v === 'custom' && !SM.from) { const [f, l] = monthRange(T(), false); SM.from = f; SM.to = l; } if (v !== 'custom') SM.anchor = T(); return route();
      case 'sumcal': SM.cal = v; return route();
      case 'pnav': shiftPeriod(+v); return route();
      case 'sl': return listModal(el.querySelector('span').textContent, S.sumLists[v] || []);
      case 'slist': return listModal(`${CL.fmtG(el.dataset.a)}${el.dataset.a !== el.dataset.b ? ' – ' + CL.fmtG(el.dataset.b) : ''}`, S.days.filter((x) => CL.isWorked(x) && x.date >= el.dataset.a && x.date <= el.dataset.b));
      case 'exp': {
        const [f, l] = periodRange(); const list = S.days.filter((x) => x.date >= f && x.date <= l); const s = stats(list);
        return doExport(v, list, `ChaniLi-${f}-${l}`, 'דוח ימי עבודה', `${periodName([f, l])} · ${CL.fmtG(f)}–${CL.fmtG(l)}`, { days: s.worked.length, hours: CL.fmtHours(s.mins), reported: s.rep.length, missing: s.miss.length, pct: s.pct });
      }
      case 'expall': return doExport(v, S.days, `ChaniLi-הכול-${T()}`);
      // teachers
      case 'tview': return go('teacher-' + id);
      case 'tedit': return editTeacher(id);
      case 'tdel': {
        const t = S.teachers.find((x) => x.id === id);
        if (!(await ask('מחיקת איש קשר', `למחוק את ${t.name} מהמאגר? ימי העבודה הקודמים אצלה יישמרו.`, 'מחיקה', true))) return;
        await CL.db.del('teachers', id); await load(); toast('איש הקשר נמחק', 'ok'); return go('teachers');
      }
      // gallery
      case 'galview': {
        const at = S.atts.find((x) => x.id === id); const wd = dayById(at.workdayId);
        return UI.viewer(fullUrl(at), `${wd.teacherName || ''} · ${wd.kindergarten || ''} · ${CL.fmtG(wd.date)}`, () => go('day-' + wd.id));
      }
      case 'galreset': S.gal = {}; return route();
      // notifications
      case 'ncat': S.ncat = v; return route();
      case 'nopen': {
        const n = S.notes.find((x) => x.id === id); n.read = true; await CL.db.put('notifications', n); await load();
        if (n.workdayId && dayById(n.workdayId)) return go('day-' + n.workdayId);
        return go(n.type === 'weekly' || n.type === 'monthly' ? 'summary' : n.type === 'digest' ? 'missing' : 'notifications');
      }
      case 'nreadall': for (const n of S.notes) if (!n.read && !n.hidden) { n.read = true; await CL.db.put('notifications', n); } await load(); return route();
      case 'nclean': {
        if (!(await ask('מחיקת התראות', 'למחוק את כל ההתראות שכבר נקראו?', 'מחיקה', true))) return;
        // keep the dedupe record (so reminders never repeat) but hide it from the list
        for (const n of S.notes) if (n.read) { if (n.type === 'test') await CL.db.del('notifications', n.id); else { n.hidden = true; await CL.db.put('notifications', n); } }
        await load(); return route();
      }
      // search
      case 'sf': S.search.f[v] = !S.search.f[v]; if (v === 'rep' && S.search.f.rep) S.search.f.miss = false; if (v === 'miss' && S.search.f.miss) S.search.f.rep = false; if (v === 'img' && S.search.f.img) S.search.f.noimg = false; if (v === 'noimg' && S.search.f.noimg) S.search.f.img = false; return route();
      case 'sreset': S.search = { q: '', f: {} }; return route();
      // salary
      case 'salmode': await setSetting('salary.mode', v); return route();
      case 'payadd': {
        const r = await modal(`<h3>תשלום שהתקבל</h3><div class="form"><label class="f"><span>סכום (₪)</span><input type="number" id="p-amt" min="0" step="0.01" inputmode="decimal"></label><label class="f"><span>הערה</span><input type="text" id="p-note" placeholder="למשל: תלוש חודש ${CL.GMONTHS[+S.salYm.slice(5) - 1]}"></label></div>`,
          [{ label: 'שמירה', value: true, cls: 'primary' }, { label: 'ביטול', value: null, cls: 'ghost' }], { collect: (bg, ok) => ok && { amount: $('#p-amt', bg).value, note: $('#p-note', bg).value } });
        if (!r) return; if (!(+r.amount > 0)) return toast('נא להזין סכום', 'err');
        await CL.db.put('payments', { id: CL.uid(), month: S.salYm, amount: +r.amount, note: r.note.trim(), createdAt: Date.now() }); return refresh();
      }
      case 'paydel': if (await ask('מחיקת תשלום', 'למחוק את התשלום ואת התלוש המצורף?', 'מחיקה', true)) { for (const at of S.atts.filter((x) => x.ownerId === id)) await CL.db.del('attachments', at.id); await CL.db.del('payments', id); refresh(); } return;
      case 'payslip': return pick('gallery', { kind: 'payment', id });
      case 'payview': { const at = S.atts.find((x) => x.id === id); return UI.viewer(fullUrl(at), 'תלוש שכר'); }
      // settings
      case 'perm': return enableNotifications();
      case 'pushon': return pushConnect();
      case 'pushoff': return pushDisconnect();
      case 'pushsync': await syncPush(true); toast('סונכרן ♡', 'ok'); return route();
      case 'testnote': return testNotification();
      case 'backup': {
        try { const b = await EXP.backup(); await UI.shareOrSave(b, `ChaniLi-גיבוי-${T()}.json`); } catch (er) { console.error(er); toast('יצירת הגיבוי נכשלה', 'err'); }
        return;
      }
      case 'restore': { const inp = $('#file-backup'); inp.value = ''; inp.click(); return; }
    }
  });
  // keyboard activation for role=button rows
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role="button"][data-act]')) { e.preventDefault(); e.target.click(); } });

  $('#file-backup').addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    let d; try { d = await EXP.readBackup(file); } catch (er) { return toast(er.message, 'err'); }
    const mode = await modal(`<h3>שחזור מגיבוי</h3><p class="muted">בקובץ: ${d.workdays.length} ימי עבודה, ${d.teachers.length} גננות, ${(d.attachments || []).length} תמונות (נוצר ${new Date(d.createdAt).toLocaleDateString('he-IL')}).</p>
      <p><b>מיזוג</b> – מוסיף רק מה שחסר ומדלג על כפילויות.<br><b>החלפה</b> – מוחק את כל המידע הנוכחי ומחליף בגיבוי.</p>`,
    [{ label: 'מיזוג', value: 'merge', cls: 'primary' }, { label: 'החלפה', value: 'replace', cls: 'bad' }, { label: 'ביטול', value: null, cls: 'ghost' }]);
    if (!mode) return;
    if (mode === 'replace' && !(await ask('אזהרה', `כל ${S.days.length} ימי העבודה והתמונות הקיימים יימחקו ויוחלפו בגיבוי. להמשיך?`, 'כן, להחליף', true))) return;
    try { const r = await EXP.restore(d, mode); await refresh(); toast(`השחזור הושלם ♡ נוספו ${r.added} ימים${r.skipped ? `, ${r.skipped} כפילויות דולגו` : ''}`, 'ok'); }
    catch (er) { console.error(er); toast('השחזור נכשל: ' + (er.name === 'QuotaExceededError' ? 'אין מספיק מקום' : 'הקובץ פגום'), 'err'); }
  });

  // settings / filters inputs
  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.set) {
      const val = t.type === 'checkbox' ? t.checked : t.value;
      if (t.type === 'time' && !val) return;
      await setSetting(t.dataset.set, val); toast('נשמר ♡', 'ok'); if (t.dataset.set.startsWith('notify')) syncPush();
      if (t.dataset.set === 'salary.enabled' || t.type === 'checkbox') route();
      return;
    }
    if (t.dataset.gal !== undefined) { S.gal[t.dataset.gal] = t.value; return route(); }
    if (t.dataset.sf) { S.search.f[t.dataset.sf] = t.value; return route(); }
    if (t.dataset.pay) { const w = dayById(t.dataset.pay); w.payStatus = t.value; w.updatedAt = Date.now(); await CL.db.put('workdays', w); toast('עודכן ♡', 'ok'); return load(); }
    if (t.id === 'sfrom' || t.id === 'sto') { SM[t.id === 'sfrom' ? 'from' : 'to'] = t.value; if (SM.from && SM.to && SM.from > SM.to) [SM.from, SM.to] = [SM.to, SM.from]; return route(); }
    if (t.id === 'salrate') { await setSetting(S.settings.salary.mode === 'daily' ? 'salary.daily' : 'salary.hourly', t.value); return route(); }
  });
  let searchT;
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'sq' || t.id === 'tq') {
      clearTimeout(searchT);
      searchT = setTimeout(async () => {
        if (t.id === 'sq') S.search.q = t.value; else S.tq = t.value;
        const pos = t.selectionStart; await route(); const n = $('#' + t.id); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (er) { /* ignore */ } }
      }, 250);
    }
  });
  $('#fab').addEventListener('click', () => go('new-' + (current.startsWith('calendar') && C.view === 'day' ? C.anchor : T())));

  // routes needing post-render binding
  const origRoute = route;
  const bindAfter = new MutationObserver(() => { if ($('#wform') && !$('#wform').dataset.bound) { $('#wform').dataset.bound = '1'; formBind(); } });
  bindAfter.observe(view, { childList: true });

  /* ---------------- Boot ---------------- */
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installEvt = e; if (['home', 'settings'].includes(current.split('-')[0])) route(); });
  window.addEventListener('appinstalled', () => { S.installEvt = null; registerBackground(); });
  const net = () => { $('#offline').hidden = navigator.onLine; };
  window.addEventListener('online', net); window.addEventListener('offline', net);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { load().then(() => route()); checkReminders(); syncPush(); } });

  (async function boot() {
    UI.paintIcons(document);
    net();
    try { await load(); } catch (e) {
      view.innerHTML = empty('♡', 'לא הצלחתי לפתוח את מאגר הנתונים במכשיר. ודאי שהדפדפן אינו במצב גלישה פרטית ונסי שוב.');
      $('#splash').classList.add('out'); return;
    }
    if (!location.hash) history.replaceState(null, '', '#home');
    await origRoute();
    setTimeout(() => $('#splash').classList.add('out'), 700);
    setTimeout(() => $('#splash').remove(), 1300);
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      try {
        S.reg = await navigator.serviceWorker.register('sw.js');
        await navigator.serviceWorker.ready; S.reg = await navigator.serviceWorker.getRegistration() || S.reg;
        const showUpdate = (sw) => { $('#update-bar').hidden = false; $('#update-btn').onclick = () => sw.postMessage('skipWaiting'); };
        if (S.reg.waiting && navigator.serviceWorker.controller) showUpdate(S.reg.waiting);
        S.reg.addEventListener('updatefound', () => { const nw = S.reg.installing; nw && nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdate(nw); }); });
        let reloaded = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
        navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.nav) go(e.data.nav); if (e.data && e.data.refresh) refresh(); });
        if (window.Notification && Notification.permission === 'granted') registerBackground();
      } catch (e) { console.warn('SW', e); }
    }
    checkReminders();
    syncPush();
    setInterval(checkReminders, 60 * 1000);
  })();
})();
