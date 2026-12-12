/* ChaniLi service worker: offline cache, background reminders, notification actions, push. */
const CACHE = 'chanili-v1.1.0';
const ASSETS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/vendor/hebcal.min.js', 'js/core.js', 'js/ui.js', 'js/app.js', 'js/export.js',
  'fonts/heebo-hebrew.woff2', 'fonts/heebo-latin.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/badge-96.png', 'icons/icon.svg'
];
importScripts('js/vendor/hebcal.min.js', 'js/core.js');

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
});
self.addEventListener('activate', (e) => {
  // Only old *code* caches are removed. User data lives in IndexedDB and is never touched.
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('chanili-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
  if (e.data === 'checkReminders') e.waitUntil(CL.fireDue(self.registration));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});

/* Background checks: Periodic Background Sync (installed PWA on Android/Chrome) */
self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'chanili-reminders') e.waitUntil(CL.fireDue(self.registration));
});

/* Server push (when a push backend is connected): payload may carry a ready notification,
   otherwise the worker wakes up and computes due reminders from the local data. */
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let data = {};
    try { data = e.data ? e.data.json() : {}; } catch (_) { /* empty */ }
    if (data.title) {
      return self.registration.showNotification(data.title, { body: data.body || '', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', dir: 'rtl', lang: 'he', data });
    }
    const n = await CL.fireDue(self.registration);
    if (!n) {
      // Chrome requires a visible notification for every push; keep it gentle.
      const open = (await CL.db.all('workdays')).filter(CL.isMissing).length;
      if (open) return self.registration.showNotification('דיווחים פתוחים ♡', { body: `יש לך ${open} דיווחים פתוחים. אל תשכחי לבדוק אותם ♡`, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', dir: 'rtl', lang: 'he', tag: 'digest' });
    }
  })());
});

self.addEventListener('notificationclick', (e) => {
  const n = e.notification;
  const d = n.data || {};
  n.close();
  e.waitUntil((async () => {
    if (d.id) {
      const rec = await CL.db.get('notifications', d.id);
      if (rec) { rec.read = true; await CL.db.put('notifications', rec); }
    }
    const w = d.workdayId ? await CL.db.get('workdays', d.workdayId) : null;
    if (e.action === 'reported' && w) {
      w.reportStatus = 'reported'; w.reportedAt = Date.now(); w.updatedAt = Date.now(); w.snoozeUntil = null;
      await CL.db.put('workdays', w);
      await self.registration.showNotification('עודכן ♡', { body: 'היום סומן כ״דווחה עליי״.', icon: 'icons/icon-192.png', tag: 'done-' + w.id, dir: 'rtl', lang: 'he' });
      return broadcast();
    }
    if (e.action === 'snooze' && w) { await CL.snooze(w.id, 60); return; }
    if (e.action === 'whatsapp' && w) {
      const s = await CL.getSettings();
      const link = CL.waLink(w.phone, CL.fill(s.waReminder, { 'שם הגננת': w.teacherName || '', 'תאריך': CL.fmtG(w.date) }));
      if (link) return self.clients.openWindow(link);
    }
    const url = w ? `./#day-${w.id}` : d.type === 'weekly' || d.type === 'monthly' ? './#summary' : d.type === 'digest' ? './#missing' : './#notifications';
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) {
      if ('focus' in c) { await c.focus(); c.postMessage({ nav: url.slice(2) }); return; }
    }
    return self.clients.openWindow(url);
  })());
});
async function broadcast() {
  for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ refresh: true });
}
