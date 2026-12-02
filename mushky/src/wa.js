/* Compositor for the re-edited supplied clip: re-timed source frames, cross-fades at cuts,
 * broken burned-in captions blurred and rewritten correctly (RTL), synced subtitles on top. */
(function (global) {
  'use strict';
  const M = global.M;
  const { W, H, clamp, inv, ease } = M;
  const K = W / 720; // source px -> output px
  const cache = new Map();
  let fa, ga, fb, gb, tmp, gt;

  let FLAT = null;
  function flatten() {
    const out = [];
    for (const [s0, s1, d0, d1] of M.WA.segments) {
      let pieces = [[s0, s1]];
      for (const [c0, c1] of M.WA.cut) {
        pieces = pieces.flatMap(([a, b]) => (c1 <= a || c0 >= b ? [[a, b]] : [[a, Math.min(b, c0)], [Math.max(a, c1), b]].filter(([x, y]) => y - x > 0.2)));
      }
      const tot = pieces.reduce((acc, [a, b]) => acc + b - a, 0);
      let cum = 0;
      pieces.forEach(([a, b], k) => {
        const p0 = d0 + (cum / tot) * (d1 - d0); cum += b - a;
        const p1 = d0 + (cum / tot) * (d1 - d0);
        out.push([a, b, p0, p1, k > 0]);
      });
    }
    FLAT = out;
    // caption windows in output time
    for (const c of M.WA.caps) {
      let lo = Infinity, hi = -Infinity;
      for (const [a, b, p0, p1] of out) {
        const x0 = Math.max(a, c.t0), x1 = Math.min(b, c.t1);
        if (x1 <= x0) continue;
        lo = Math.min(lo, p0 + (x0 - a) / (b - a) * (p1 - p0)); hi = Math.max(hi, p0 + (x1 - a) / (b - a) * (p1 - p0));
      }
      if (hi - lo < 2.4) { const m = (lo + hi) / 2; lo = m - 1.2; hi = m + 1.2; }
      c.d0 = lo; c.d1 = hi;
    }
  }

  M.initWA = async function (base) {
    M.BASE = base;
    flatten();
    M.buildSprites();
    fa = M.mk(W, H); ga = fa.getContext('2d'); fb = M.mk(W, H); gb = fb.getContext('2d'); tmp = M.mk(W, 760); gt = tmp.getContext('2d');
    if (document.fonts) await Promise.all([document.fonts.load('700 40px "Frank Ruhl Libre"', 'מושקי'), document.fonts.load('900 40px "Frank Ruhl Libre"', 'מושקי')]);
  };

  // dst time -> list of [srcTime, weight]
  function sources(t) {
    const S = FLAT, out = [];
    const XF = (d, inner) => (inner ? 0.4 : d >= 175 ? 0.35 : 0.6);
    for (let i = 0; i < S.length; i++) {
      const [s0, s1, d0, d1, inner] = S[i];
      const xf = XF(d0, inner);
      const lo = i === 0 ? d0 : d0 - xf / 2, hi = i === S.length - 1 ? d1 + 1 : d1 + XF(d1, S[i + 1][4]) / 2;
      if (t < lo || t >= hi) continue;
      const u = (t - d0) / (d1 - d0);
      const st = clamp(s0 + u * (s1 - s0), 0, M.WA.srcFrames / 30 - 0.05);
      let w = 1;
      if (i > 0 && t < d0 + xf / 2) w = ease(clamp((t - (d0 - xf / 2)) / xf));
      out.push([st, w]);
    }
    return out;
  }
  function frameIdx(st) { const f = st * 30; return [Math.floor(f), Math.floor(f) + 1, f - Math.floor(f)]; }
  function load(i) {
    i = clamp(i, 0, M.WA.srcFrames - 1);
    if (cache.has(i)) return Promise.resolve();
    return new Promise((res) => {
      const im = new Image(); im.onload = () => { cache.set(i, im); res(); }; im.onerror = () => res();
      im.src = M.BASE + 'out/waframes/' + String(i + 1).padStart(5, '0') + '.jpg';
    });
  }
  M.prefetchWA = async function (t) {
    const need = [];
    for (const [st] of sources(t)) { const [a, b] = frameIdx(st); need.push(load(a), load(b)); }
    await Promise.all(need);
    if (cache.size > 120) [...cache.keys()].slice(0, 60).forEach((k) => cache.delete(k));
  };
  const img = (i) => cache.get(clamp(i, 0, M.WA.srcFrames - 1));

  // blur a horizontal band of g's canvas (output px) with feathered top/bottom edges
  function blurBand(g, y0, y1, x0 = 0, x1 = W, amt = 1) {
    const h = Math.ceil(y1 - y0), fe = Math.min(40, h * 0.35);
    if (h <= 0 || amt <= 0) return;
    gt.save(); gt.setTransform(1, 0, 0, 1, 0, 0); gt.globalCompositeOperation = 'copy';
    gt.filter = 'blur(16px)'; gt.drawImage(g.canvas, 0, y0 - 20, W, h + 40, 0, -20, W, h + 40); gt.filter = 'none';
    gt.globalCompositeOperation = 'destination-in';
    const gy = gt.createLinearGradient(0, 0, 0, h);
    gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(fe / h, 'rgba(0,0,0,1)'); gy.addColorStop(1 - fe / h, 'rgba(0,0,0,1)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
    gt.fillStyle = gy; gt.fillRect(0, 0, W, h);
    gt.globalCompositeOperation = 'destination-in';
    const gx = gt.createLinearGradient(x0, 0, x1, 0);
    const fx = Math.min(60, (x1 - x0) * 0.2) / (x1 - x0 || 1);
    gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(fx, 'rgba(0,0,0,1)'); gx.addColorStop(1 - fx, 'rgba(0,0,0,1)'); gx.addColorStop(1, 'rgba(0,0,0,0)');
    gt.fillStyle = gx; gt.fillRect(0, 0, W, h);
    gt.restore();
    g.save(); g.globalAlpha = amt;
    // two passes so the old letters disappear completely
    g.drawImage(tmp, 0, 0, W, h, 0, y0, W, h); g.drawImage(tmp, 0, 0, W, h, 0, y0, W, h);
    g.restore();
  }

  function captionText(g, c, a) {
    if (a <= 0) return;
    g.save(); g.globalAlpha = a; g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
    c.lines.forEach((l, i) => {
      const s = (Array.isArray(c.s) ? c.s[i] : c.s) * K, y = c.y[i] * K;
      g.font = `900 ${s}px ${M.FONT.serif}`;
      g.lineJoin = 'round';
      g.shadowColor = 'rgba(40,6,14,0.75)'; g.shadowBlur = s * 0.35; g.shadowOffsetY = s * 0.05;
      g.lineWidth = s * 0.14; g.strokeStyle = 'rgba(70,22,20,0.9)'; g.strokeText(l, W / 2, y);
      g.shadowColor = 'transparent';
      const gr = g.createLinearGradient(0, y - s * 0.55, 0, y + s * 0.5);
      gr.addColorStop(0, '#fff2c2'); gr.addColorStop(0.45, '#f4c766'); gr.addColorStop(1, '#c98f2e');
      g.fillStyle = gr; g.fillText(l, W / 2, y);
    });
    g.restore();
  }

  // one source moment, cleaned: frame (blended for slow motion) + caption fix + bottom band fix
  function paintSource(g, st) {
    const [a, b, f] = frameIdx(st);
    const A = img(a), B = img(b);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    if (A) g.drawImage(A, 0, 0, W, H); else { g.fillStyle = '#3a1a24'; g.fillRect(0, 0, W, H); }
    if (B && f > 0.04) { g.globalAlpha = f; g.drawImage(B, 0, 0, W, H); g.globalAlpha = 1; }
    g.restore();
    // remove the source's reversed subtitle line
    blurBand(g, M.WA.subBand[0] * K, M.WA.subBand[1] * K, 0, W, 1);
  }

  M.renderWA = function (ctx, t, opts = {}) {
    const src = sources(t);
    ctx.save(); ctx.setTransform(ctx.canvas.width / W, 0, 0, ctx.canvas.width / W, 0, 0); ctx.direction = 'rtl';
    if (src.length === 1) { paintSource(ga, src[0][0]); ctx.drawImage(fa, 0, 0); }
    else {
      paintSource(ga, src[0][0]); paintSource(gb, src[1][0]);
      ctx.drawImage(fa, 0, 0); ctx.globalAlpha = src[1][1]; ctx.drawImage(fb, 0, 0); ctx.globalAlpha = 1;
    }
    for (const c of M.WA.caps) {
      if (t < c.d0 - 0.6 || t > c.d1 + 0.6) continue;
      const amt = Math.min(inv(c.d0 - 0.6, c.d0, t), 1 - inv(c.d1, c.d1 + 0.6, t));
      const sMax = Math.max(...[].concat(c.s));
      blurBand(ctx, (c.y[0] - sMax * 0.85) * K, (c.y[c.y.length - 1] + sMax * 0.85) * K, 0, W, amt);
      captionText(ctx, c, Math.min(inv(c.d0 - 0.1, c.d0 + 0.45, t), 1 - inv(c.d1 - 0.4, c.d1 + 0.1, t)));
    }
    const beat = M.beatAt(t);
    if (opts.subtitles !== false) M.drawSubtitles(ctx, t, beat);
    const fin = 1 - inv(0, 0.8, t), fout = inv(M.TL.duration - 1.2, M.TL.duration, t);
    const fa_ = Math.max(fin, fout);
    if (fa_ > 0) { ctx.fillStyle = `rgba(30,8,14,${fa_})`; ctx.fillRect(0, 0, W, H); }
    ctx.restore();
  };
})(window);
