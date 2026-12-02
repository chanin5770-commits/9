/* Compositor: scene sequencing, transitions, key-phrase notes, synced subtitles. */
(function (global) {
  'use strict';
  const M = global.M;
  const { W, H, TAU, clamp, lerp, inv, ease, easeOut, easeOutBack, rnd } = M;

  let bufA, bufB, gA, gB;

  M.init = async function (base = '') {
    M.buildSprites();
    bufA = M.mk(W, H); bufB = M.mk(W, H); gA = bufA.getContext('2d'); gB = bufB.getContext('2d');
    const fonts = document.fonts ? Promise.all([
      document.fonts.load(`64px "Suez One"`, 'מושקי'), document.fonts.load(`700 64px "Frank Ruhl Libre"`, 'מושקי'),
      document.fonts.load(`500 64px "Frank Ruhl Libre"`, 'מושקי'), document.fonts.load(`700 64px "Amatic SC"`, 'מושקי'),
    ]) : Promise.resolve();
    M.BASE = base;
    await Promise.all([fonts, M.loadPanels(base)]);
  };

  // ---------------------------------------------------------------- live footage frames
  const cache = new Map();
  M.clipFrame = (name, i) => cache.get(name + ':' + i);
  function load(name, i) {
    const key = name + ':' + i;
    if (cache.has(key)) return Promise.resolve();
    return new Promise((res) => {
      const img = new Image();
      img.onload = () => { cache.set(key, img); res(); };
      img.onerror = () => res();
      img.src = (M.BASE || '') + 'footage/' + name + '/' + String(i + 1).padStart(4, '0') + '.jpg';
    });
  }
  M.clipIndex = function (s, lt) {
    const n = M.TL.clips[s.clip];
    const dur = s.to - s.from + 1.2; // include transition overlap
    const speed = Math.min(1, (n - 1) / (dur * 30));
    const f = clamp((lt + 0.6) * 30 * speed, 0, n - 1);
    return [Math.floor(f), Math.min(n - 1, Math.floor(f) + 1), f - Math.floor(f)];
  };
  M.prefetch = async function (t) {
    const need = [];
    for (const s of M.TL.scenes) {
      if (!s.wide || t < s.from - 1.2 || t > s.to + 1.2) continue;
      const n = M.TL.wide[s.wide];
      const f = Math.floor((t - s.from + 0.5) * 30);
      if (f > n + 2) continue;
      const a = Math.max(0, Math.min(n - 1, f)), b = Math.max(0, Math.min(n - 1, f + 1));
      need.push(load('wide/' + s.wide, a), load('wide/' + s.wide, b));
    }
    await Promise.all(need);
    if (cache.size > 400) { const ks = [...cache.keys()].slice(0, 150); ks.forEach((k) => cache.delete(k)); }
  };

  // ---------------------------------------------------------------- beat clock
  M.beatAt = function (t) {
    const TL = M.TL;
    const B = TL.beats;
    const len = 60 / B.bpm;
    const x = (t - B.t0) / len;
    const i = Math.floor(x), ph = x - i;
    const fast = TL.fast.some(([a, b]) => t >= a && t < b) ? 1 : 0;
    // in calm parts the "pulse" follows half-time and is soft
    const pulse = fast ? Math.exp(-ph * 5) : 0.25 * Math.exp(-((x / 2) % 1) * 3);
    return { i, ph, len, pulse, on: !!fast };
  };

  // ---------------------------------------------------------------- frame
  M.render = function (ctx, t, opts = {}) {
    const TL = M.TL;
    const k = ctx.canvas.width / W;
    const beat = M.beatAt(t);
    const X = { t, beat };
    const scenes = TL.scenes;
    let cur = scenes.findIndex((s) => t >= s.from && t < s.to);
    if (cur < 0) cur = t < scenes[0].from ? 0 : scenes.length - 1;
    const s = scenes[cur], nxt = scenes[cur + 1];
    const tr = nxt ? (nxt.tr == null ? 0.9 : nxt.tr) : 0;
    const tStart = s.to - tr / 2;
    ctx.save(); ctx.setTransform(k, 0, 0, k, 0, 0); ctx.direction = 'rtl';
    if (nxt && t >= tStart) {
      const u = clamp((t - tStart) / tr);
      paint(gA, s, t, X); paint(gB, nxt, t, X, true);
      grade(gA, s); grade(gB, nxt);
      transition(ctx, u, nxt.tx || 'glow', beat);
    } else {
      const prev = scenes[cur - 1];
      const ptr = s.tr == null ? 0.9 : s.tr;
      if (prev && t < s.from + ptr / 2) {
        const u = clamp((t - (s.from - ptr / 2)) / ptr);
        paint(gA, prev, t, X); paint(gB, s, t, X, true);
        grade(gA, prev); grade(gB, s);
        transition(ctx, u, s.tx || 'glow', beat);
      } else {
        paint(gA, s, t, X);
        grade(gA, s);
        ctx.drawImage(bufA, 0, 0);
      }
    }
    // key-phrase notes
    for (const c of TL.captions) drawCaption(ctx, c, t);
    M.post(ctx, t, { flash: beat.on ? beat.pulse * 0.05 : 0 });
    if (opts.subtitles !== false) drawSubtitles(ctx, t, beat);
    // fade from/to black-rose at start and end
    const fin = 1 - inv(0, 1.2, t), fout = inv(TL.duration - 1.6, TL.duration, t);
    const fa = Math.max(fin, fout);
    if (fa > 0) { ctx.fillStyle = `rgba(40,10,18,${fa})`; ctx.fillRect(0, 0, W, H); }
    ctx.restore();
  };

  // richer contrast/saturation for the procedural scenes so they sit with the live footage
  let tmp, gT;
  function grade(g, s) {
    if (s.id === 'clip' || s.id === 'panel') return;
    if (!tmp) { tmp = M.mk(W, H); gT = tmp.getContext('2d'); }
    gT.globalCompositeOperation = 'copy'; gT.filter = 'contrast(1.14) saturate(1.22) brightness(0.97)';
    gT.drawImage(g.canvas, 0, 0); gT.filter = 'none'; gT.globalCompositeOperation = 'source-over';
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'copy'; g.drawImage(tmp, 0, 0); g.restore();
  }
  function paint(g, s, t, X) {
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.direction = 'rtl';
    const fn = M.SCENES_FN[s.id];
    const lt = t - s.from, dur = s.to - s.from;
    // allow scenes to be evaluated a bit before start / after end during transitions
    fn(g, Math.max(-1, lt), dur, X, s);
    g.restore();
  }

  function transition(ctx, u, kind, beat) {
    const e = ease(u);
    if (kind === 'heart') {
      ctx.drawImage(bufA, 0, 0);
      ctx.save(); M.heartPath(ctx, W / 2, H / 2, Math.max(1, e * 3600)); ctx.clip(); ctx.drawImage(bufB, 0, 0); ctx.restore();
      M.neonHeart(ctx, W / 2, H / 2 - e * 3600 * 0.02, e * 3600, 1 - e, 1, 8);
    } else if (kind === 'whip') {
      const dx = e * W;
      ctx.save();
      for (let i = 0; i < 5; i++) { ctx.globalAlpha = i === 0 ? 1 : 0.18 * Math.sin(u * Math.PI); ctx.drawImage(bufA, -dx - i * 40 * Math.sin(u * Math.PI), 0); }
      for (let i = 0; i < 5; i++) { ctx.globalAlpha = i === 0 ? 1 : 0.18 * Math.sin(u * Math.PI); ctx.drawImage(bufB, W - dx + i * 40 * Math.sin(u * Math.PI), 0); }
      ctx.restore();
    } else if (kind === 'zoom') {
      ctx.save();
      const sa = 1 + e * 0.6;
      ctx.translate(W / 2, H / 2); ctx.scale(sa, sa); ctx.translate(-W / 2, -H / 2); ctx.globalAlpha = 1; ctx.drawImage(bufA, 0, 0);
      ctx.restore();
      ctx.save();
      const sb = 1.3 - e * 0.3;
      ctx.globalAlpha = e; ctx.translate(W / 2, H / 2); ctx.scale(sb, sb); ctx.translate(-W / 2, -H / 2); ctx.drawImage(bufB, 0, 0);
      ctx.restore();
      flash(ctx, Math.sin(u * Math.PI) * 0.35);
    } else { // glow: crossfade through warm light + sparkle sweep
      ctx.drawImage(bufA, 0, 0);
      ctx.save(); ctx.globalAlpha = e; ctx.drawImage(bufB, 0, 0); ctx.restore();
      flash(ctx, Math.sin(u * Math.PI) * 0.4);
      for (let i = 0; i < 26; i++) {
        const x = lerp(-200, W + 200, u) + (rnd(i) - 0.5) * 500, y = rnd(i * 3) * H;
        M.spr(ctx, M.S.sparkle, x, y, 30 + rnd(i * 5) * 60, Math.sin(u * Math.PI), i, 'lighter');
      }
    }
  }
  function flash(ctx, a) { if (a <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,228,200,${a})`; ctx.fillRect(0, 0, W, H); ctx.restore(); }

  // ---------------------------------------------------------------- key phrases on parchment
  function drawCaption(ctx, c, t) {
    const lt = t - c.t, dur = c.e - c.t;
    if (lt < 0 || lt > dur) return;
    const appear = Math.min(inv(0, 0.7, lt), 1 - inv(dur - 0.5, dur, lt));
    if (c.style === 'gold') {
      ctx.save(); ctx.globalAlpha = clamp(appear * 1.5);
      const s = 0.7 + 0.3 * easeOutBack(clamp(appear));
      c.lines.forEach((l, i) => {
        ctx.save(); ctx.translate(W / 2, c.y + i * c.size * 1.25); ctx.scale(s, s);
        M.goldText(ctx, l, 0, 0, c.size, { shine: (lt * 0.35) % 1.6 });
        ctx.restore();
      });
      ctx.restore();
      return;
    }
    M.note(ctx, c.lines, W / 2 + (c.x || 0), c.y, { size: c.size || 62, appear, reveal: inv(0.3, 0.3 + Math.min(2, dur * 0.35), lt), rot: c.rot || -0.02, seed: Math.floor(c.t * 10), t, heart: true });
  }

  // ---------------------------------------------------------------- subtitles
  const KEY = ['מתנה', 'המתנה', 'השם', 'לשם', 'קרובים', 'קרוב', 'קפה', 'הלב', 'חברות', 'החברות', 'גבולות', 'הבנות', 'מיוחד', 'השמחה', 'מושקי', 'הולדתך', 'ברכות', 'לבריאות', 'לשמחה', 'ולנחת', 'בשליחות', 'נסים', 'יחד', 'ישראל', 'מונטנגרו', 'מזל', 'טוב,', 'אמתית', 'אמתית,', 'לחיים', 'הקדוש', 'ברוך', 'חוט', 'חברה', 'מתגעגע', 'צעיר'];
  const keyset = new Set(KEY.map((w) => w.replace(/[.,!?]/g, '')));
  M.drawSubtitles = drawSubtitles;
  function drawSubtitles(ctx, t, beat) {
    const L = M.TL.lines;
    const act = L.filter((l) => t >= l.t - 0.25 && t < l.e + 0.35);
    if (!act.length) return;
    // show at most two lines: the current and (briefly) the previous fading out
    const show = act.slice(-2);
    const size = 60;
    ctx.save();
    ctx.font = `700 ${size}px ${M.FONT.serif}`;
    ctx.direction = 'rtl'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
    const baseY = 1700;
    // band for legibility
    const bandA = Math.max(...show.map((l) => Math.min(inv(l.t - 0.25, l.t + 0.1, t), 1 - inv(l.e, l.e + 0.35, t))));
    const band = ctx.createLinearGradient(0, baseY - 190, 0, H);
    band.addColorStop(0, 'rgba(70,15,30,0)'); band.addColorStop(0.4, `rgba(70,15,30,${0.42 * bandA})`); band.addColorStop(1, `rgba(60,10,25,${0.55 * bandA})`);
    ctx.fillStyle = band; ctx.fillRect(0, baseY - 190, W, H - baseY + 190);
    const rows = [];
    show.forEach((l) => { let off = 0; M.wrap(ctx, l.text, 960).forEach((r) => { rows.push({ l, r, off }); off += r.split(/\s+/).length; }); });
    const vis = rows.slice(-2);
    vis.forEach(({ l, r, off }, ri) => {
      const y = baseY + (ri - (vis.length - 1)) * size * 1.3 + (vis.length === 1 ? 0 : size * 0.4);
      const inA = inv(l.t - 0.25, l.t + 0.15, t), outA = 1 - inv(l.e, l.e + 0.35, t);
      const a = clamp(Math.min(inA, outA));
      if (a <= 0) return;
      const words = M.layoutRTL(ctx, r, W / 2);
      const lift = (1 - easeOut(inA)) * 26 - (1 - outA) * 10;
      const bounce = beat.on ? beat.pulse * 4 : 0;
      words.forEach((wd, wi) => {
        // per-word sung time: from alignment if present, else spread over first 70% of the line
        const allWords = l.text.split(/\s+/);
        const gi = off + wi;
        const wt = l.w && gi >= 0 && l.w[gi] != null ? l.w[gi] : l.t + (l.e - l.t) * 0.7 * (gi / Math.max(1, allWords.length));
        const sung = clamp((t - wt + 0.08) / 0.25);
        const isKey = keyset.has(wd.w.replace(/[.,!?]/g, ''));
        ctx.save();
        ctx.globalAlpha = a * (0.62 + 0.38 * sung);
        const yy = y + lift - (isKey ? bounce : 0) - Math.sin(sung * Math.PI) * 5;
        ctx.shadowColor = 'rgba(50,8,20,0.85)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 3;
        if (isKey && sung > 0) {
          const gr = ctx.createLinearGradient(0, yy - size / 2, 0, yy + size / 2);
          gr.addColorStop(0, '#fff3c4'); gr.addColorStop(0.5, '#f2c65e'); gr.addColorStop(1, '#d9a441');
          ctx.fillStyle = gr;
        } else ctx.fillStyle = '#fffaf2';
        ctx.fillText(wd.w, wd.right, yy);
        ctx.restore();
      });
    });
    ctx.restore();
  }
})(window);
