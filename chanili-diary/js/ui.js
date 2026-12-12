/* ChaniLi – UI helpers: icons, escaping, toast, dialogs, image viewer, image compression. */
(function () {
  'use strict';
  const UI = (window.UI = {});
  const P = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.6 14H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 10 3.6V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1.3z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/>',
    wa: '<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.4-1.8-.9-.9.8a4 4 0 0 1-2.2-2.2l.8-.9-.9-1.8z" fill="currentColor" stroke="none"/>',
    phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    next: '<path d="M15 6l-6 6 6 6"/>',
    prev: '<path d="M9 6l6 6-6 6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
    gallery: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
    coin: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
    upload: '<path d="M12 20V9M7 14l5-5 5 5M4 4h16"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
    zoom: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4M8 11h6M11 8v6"/>',
    heart: '<path d="M12 20s-8-4.5-8-10a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.5-8 10-8 10z"/>',
    clip: '<path d="M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    install: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M12 7v7M9 11l3 3 3-3"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14-4.5L4 9M4 13a8 8 0 0 0 14 4.5l2-2.5M4 4v5h5M20 20v-5h-5"/>',
    today: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/><circle cx="12" cy="15" r="2" fill="currentColor"/>'
  };
  UI.icon = (n, cls) => `<svg class="ic ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;
  UI.paintIcons = (root) => { (root || document).querySelectorAll('[data-i]').forEach((el) => { if (!el.querySelector('svg')) el.insertAdjacentHTML('afterbegin', UI.icon(el.dataset.i)); }); };

  UI.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  UI.$ = (sel, root) => (root || document).querySelector(sel);
  UI.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  let tt;
  UI.toast = (msg, kind) => {
    const t = UI.$('#toast');
    t.textContent = msg; t.className = 'show ' + (kind || '');
    clearTimeout(tt); tt = setTimeout(() => { t.className = ''; }, 2800);
  };

  /** Promise-based modal. buttons: [{label, value, cls}] */
  UI.modal = (html, buttons, opts) => new Promise((resolve) => {
    const root = UI.$('#modal-root');
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}<div class="row">${(buttons || []).map((b, i) => `<button type="button" class="btn ${b.cls || ''} grow" data-b="${i}">${b.label}</button>`).join('')}</div></div>`;
    const close = (v) => { bg.remove(); document.removeEventListener('keydown', key); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') close(null); };
    bg.addEventListener('click', (e) => {
      if (e.target === bg) return close(null);
      const b = e.target.closest('[data-b]');
      if (b) { const def = buttons[+b.dataset.b]; close(opts && opts.collect ? opts.collect(bg, def.value) : def.value); }
    });
    document.addEventListener('keydown', key);
    root.appendChild(bg);
    UI.paintIcons(bg);
    if (opts && opts.onOpen) opts.onOpen(bg, close);
    const f = bg.querySelector('input,textarea,select,button'); if (f) f.focus();
  });
  UI.confirm = (title, text, okLabel, danger) => UI.modal(`<h3>${UI.esc(title)}</h3><p class="muted">${UI.esc(text || '')}</p>`,
    [{ label: okLabel || 'אישור', value: true, cls: danger ? 'bad' : 'primary' }, { label: 'ביטול', value: false, cls: 'ghost' }]);

  /** Full-screen image viewer with zoom, share/save and link to the workday. */
  UI.viewer = (url, caption, extra) => {
    const v = document.createElement('div');
    v.className = 'viewer'; v.setAttribute('role', 'dialog');
    v.innerHTML = `<div class="vbar"><button type="button" data-a="close" aria-label="סגירה">${UI.icon('x')}</button>
      <span class="grow">${UI.esc(caption || '')}</span>
      <button type="button" data-a="zoom" aria-label="הגדלה">${UI.icon('zoom')}</button>
      <button type="button" data-a="share">${UI.icon('share')}שיתוף</button>
      ${extra ? `<button type="button" data-a="day">${UI.icon('calendar')}ליום</button>` : ''}</div>
      <div class="vimg"><img src="${url}" alt="${UI.esc(caption || 'אישור דיווח')}"></div>`;
    const close = () => { v.remove(); document.removeEventListener('keydown', key); };
    const key = (e) => { if (e.key === 'Escape') close(); };
    v.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'close') close();
      if (a.dataset.a === 'zoom') v.classList.toggle('zoom');
      if (a.dataset.a === 'day') { close(); extra(); }
      if (a.dataset.a === 'share') {
        const blob = await (await fetch(url)).blob();
        UI.shareOrSave(blob, 'אישור-דיווח.jpg', caption);
      }
    });
    document.addEventListener('keydown', key);
    document.body.appendChild(v);
  };

  UI.download = (blob, name) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  UI.shareOrSave = async (blob, name, title) => {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: title || name }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    UI.download(blob, name);
    UI.toast('הקובץ נשמר בהורדות ♡', 'ok');
  };

  /** Compress an image keeping screenshots readable: max 2200px, JPEG q=0.86. Returns {blob, thumb, w, h}. */
  UI.compressImage = async (file) => {
    if (!file.type.startsWith('image/')) throw new Error('not-image');
    let bmp;
    try { bmp = await createImageBitmap(file); } catch (e) {
      bmp = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    }
    const W = bmp.width, H = bmp.height;
    const draw = (max, q) => {
      const s = Math.min(1, max / Math.max(W, H));
      const c = document.createElement('canvas');
      c.width = Math.round(W * s); c.height = Math.round(H * s);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise((res) => c.toBlob(res, 'image/jpeg', q));
    };
    let blob = await draw(2200, 0.86);
    if (file.size < blob.size && file.size < 1.5e6) blob = file; // already small: keep original
    const thumb = await draw(360, 0.75);
    return { blob, thumb, w: W, h: H };
  };
})();
