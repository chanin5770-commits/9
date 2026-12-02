/* Core engine for the "מושקי" birthday clip.
 * Everything is procedural and deterministic: the same time t always gives the same frame.
 * Logical canvas: 1080 x 1920 (9:16). */
(function (global) {
  'use strict';

  const M = (global.M = global.M || {});
  M.W = 1080; M.H = 1920;
  const W = M.W, H = M.H, TAU = Math.PI * 2;
  M.TAU = TAU;

  // ---------------------------------------------------------------- math
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const inv = (a, b, x) => clamp((x - a) / (b - a));
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeIn = (t) => t * t * t;
  const easeOutBack = (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
  const smooth = (t) => t * t * (3 - 2 * t);
  const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  // damped spring 0 -> 1 (overshoots), t in seconds since start
  const spring = (t, f = 2.2, d = 5) => (t <= 0 ? 0 : 1 - Math.exp(-d * t) * Math.cos(TAU * f * t));
  // value-noise 1D for organic motion
  const noise1 = (x) => { const i = Math.floor(x), f = x - i; const a = rnd(i), b = rnd(i + 1); return lerp(a, b, smooth(f)) * 2 - 1; };
  Object.assign(M, { clamp, lerp, inv, ease, easeOut, easeIn, easeOutBack, smooth, rnd, spring, noise1 });

  M.mk = function (w, h) { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
  const mk = M.mk;

  // ---------------------------------------------------------------- palette
  M.C = {
    powder: '#f6c9cf', rose: '#e9a3ae', blush: '#fbe3e1', cream: '#fff4e6', pearl: '#fffaf3',
    gold: '#d9a441', goldL: '#f6d58a', goldD: '#a4701f', bordeaux: '#7a1f35', ink: '#5a1f2c',
    sky1: '#f9d7c9', sky2: '#f4b8bd', sky3: '#e99aab',
  };

  // ---------------------------------------------------------------- sprites
  const S = (M.S = {});
  function radial(size, stops) {
    const c = mk(size, size), g = c.getContext('2d');
    const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [o, col] of stops) gr.addColorStop(o, col);
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
    return c;
  }
  function buildSprites() {
    S.glowWarm = radial(256, [[0, 'rgba(255,236,190,1)'], [0.25, 'rgba(255,214,150,0.55)'], [0.6, 'rgba(255,190,150,0.15)'], [1, 'rgba(255,180,150,0)']]);
    S.glowPink = radial(256, [[0, 'rgba(255,220,230,1)'], [0.3, 'rgba(255,180,200,0.45)'], [1, 'rgba(255,170,190,0)']]);
    S.glowGold = radial(256, [[0, 'rgba(255,250,220,1)'], [0.2, 'rgba(255,215,120,0.8)'], [0.5, 'rgba(240,170,60,0.25)'], [1, 'rgba(230,150,50,0)']]);
    S.glowWhite = radial(256, [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,250,240,0.5)'], [1, 'rgba(255,245,235,0)']]);
    // bokeh disc with soft rim
    {
      const s = 192, c = mk(s, s), g = c.getContext('2d');
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(0.78, 'rgba(255,255,255,0.45)');
      gr.addColorStop(0.9, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(s / 2, s / 2, s / 2, 0, TAU); g.fill();
      S.bokeh = c;
    }
    // 4-point sparkle
    {
      const s = 128, c = mk(s, s), g = c.getContext('2d');
      g.drawImage(S.glowGold, s * 0.2, s * 0.2, s * 0.6, s * 0.6);
      g.translate(s / 2, s / 2);
      g.fillStyle = 'rgba(255,252,235,1)';
      for (let k = 0; k < 2; k++) {
        g.save(); g.rotate(k * Math.PI / 2);
        g.beginPath(); g.moveTo(0, -s * 0.48); g.quadraticCurveTo(s * 0.03, -s * 0.03, s * 0.48, 0);
        g.quadraticCurveTo(s * 0.03, s * 0.03, 0, s * 0.48); g.quadraticCurveTo(-s * 0.03, s * 0.03, -s * 0.48, 0);
        g.quadraticCurveTo(-s * 0.03, -s * 0.03, 0, -s * 0.48); g.fill(); g.restore();
      }
      S.sparkle = c;
    }
    // blossoms (5 petals) in a few tints
    S.blossom = [
      blossom(['#fde4ea', '#f7b6c6', '#ec8aa5'], 1), blossom(['#fff1f3', '#f9c9d4', '#f09bb2'], 2),
      blossom(['#fff7f0', '#fbd5d0', '#f3a7a9'], 3), blossom(['#fbd3df', '#f19ab6', '#d96a8e'], 4),
    ];
    S.peony = [peony(['#fde7ec', '#f6b5c5', '#e7849f'], 5), peony(['#fff3ec', '#fbd0c4', '#f0a191'], 6), peony(['#fce0ea', '#f2a6bf', '#d9708f'], 7)];
    S.leaf = leafSprite();
    S.petal = petalSprite();
    S.clouds = [0, 1, 2, 3].map((i) => cloudSprite(i));
    S.paperTex = paperTexture(512, 512);
    S.vignette = vignette();
    S.grain = [0, 1, 2, 3].map((i) => grain(i));
  }

  function blossom(cols, seed) {
    const s = 160, c = mk(s, s), g = c.getContext('2d');
    g.translate(s / 2, s / 2);
    for (let i = 0; i < 5; i++) {
      g.save(); g.rotate(i * TAU / 5 + rnd(seed + i) * 0.2);
      const gr = g.createRadialGradient(0, -s * 0.05, 2, 0, -s * 0.2, s * 0.32);
      gr.addColorStop(0, cols[0]); gr.addColorStop(0.6, cols[1]); gr.addColorStop(1, cols[2]);
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, 0);
      g.bezierCurveTo(-s * 0.22, -s * 0.12, -s * 0.2, -s * 0.42, -s * 0.04, -s * 0.44);
      g.lineTo(0, -s * 0.4); g.lineTo(s * 0.04, -s * 0.44);
      g.bezierCurveTo(s * 0.2, -s * 0.42, s * 0.22, -s * 0.12, 0, 0); g.fill();
      g.strokeStyle = 'rgba(200,90,120,0.18)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(0, -s * 0.05); g.lineTo(0, -s * 0.3); g.stroke();
      g.restore();
    }
    const cg = g.createRadialGradient(0, 0, 0, 0, 0, s * 0.1);
    cg.addColorStop(0, '#fff3b0'); cg.addColorStop(1, 'rgba(230,120,140,0.0)');
    g.fillStyle = cg; g.beginPath(); g.arc(0, 0, s * 0.1, 0, TAU); g.fill();
    for (let i = 0; i < 9; i++) {
      const a = i * TAU / 9, r = s * 0.08;
      g.fillStyle = '#e7a93d'; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, 2.6, 0, TAU); g.fill();
    }
    return c;
  }
  function peony(cols, seed) {
    const s = 220, c = mk(s, s), g = c.getContext('2d');
    g.translate(s / 2, s / 2);
    const rings = [[0.46, 11], [0.38, 9], [0.29, 8], [0.2, 7], [0.12, 5]];
    rings.forEach(([rr, n], ri) => {
      for (let i = 0; i < n; i++) {
        const a = i * TAU / n + ri * 0.5 + rnd(seed * 9 + ri * 13 + i) * 0.3;
        g.save(); g.rotate(a);
        const R = s * rr;
        const gr = g.createLinearGradient(0, 0, 0, -R);
        gr.addColorStop(0, cols[2]); gr.addColorStop(0.55, cols[1]); gr.addColorStop(1, cols[0]);
        g.fillStyle = gr;
        g.beginPath(); g.moveTo(-R * 0.1, 0);
        g.bezierCurveTo(-R * 0.65, -R * 0.35, -R * 0.45, -R * 1.02, 0, -R);
        g.bezierCurveTo(R * 0.45, -R * 1.02, R * 0.65, -R * 0.35, R * 0.1, 0); g.fill();
        g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5;
        g.beginPath(); g.arc(0, -R * 0.55, R * 0.42, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
        g.restore();
      }
    });
    const cg = g.createRadialGradient(0, 0, 0, 0, 0, s * 0.12);
    cg.addColorStop(0, 'rgba(255,240,200,0.9)'); cg.addColorStop(1, 'rgba(255,220,200,0)');
    g.fillStyle = cg; g.beginPath(); g.arc(0, 0, s * 0.12, 0, TAU); g.fill();
    return c;
  }
  function leafSprite() {
    const c = mk(80, 140), g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 80, 140);
    gr.addColorStop(0, '#9fbf7a'); gr.addColorStop(1, '#5d8a4c');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(40, 136); g.bezierCurveTo(0, 100, 4, 30, 40, 4); g.bezierCurveTo(76, 30, 80, 100, 40, 136); g.fill();
    g.strokeStyle = 'rgba(230,255,200,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(40, 130); g.lineTo(40, 14); g.stroke();
    return c;
  }
  function petalSprite() {
    const c = mk(48, 60), g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 48, 60);
    gr.addColorStop(0, '#fff0f3'); gr.addColorStop(1, '#f19cb3');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(24, 58); g.bezierCurveTo(-4, 40, 4, 6, 20, 2); g.lineTo(24, 8); g.lineTo(28, 2);
    g.bezierCurveTo(44, 6, 52, 40, 24, 58); g.fill();
    return c;
  }
  function cloudSprite(seed) {
    const w = 900, h = 420, c = mk(w, h), g = c.getContext('2d');
    const puffs = [];
    for (let i = 0; i < 26; i++) {
      const x = 120 + rnd(seed * 50 + i) * (w - 240);
      const d = 1 - Math.abs((x - w / 2) / (w / 2));
      const r = 50 + rnd(seed * 70 + i) * 70 * (0.5 + d);
      const y = h * 0.66 - rnd(seed * 90 + i) * 120 * (0.4 + d) ;
      puffs.push([x, y, r]);
    }
    // shadow body
    for (const [x, y, r] of puffs) {
      const gr = g.createRadialGradient(x, y - r * 0.4, r * 0.1, x, y, r);
      gr.addColorStop(0, 'rgba(255,250,248,1)'); gr.addColorStop(0.55, 'rgba(255,226,230,0.98)');
      gr.addColorStop(0.85, 'rgba(245,190,205,0.9)'); gr.addColorStop(1, 'rgba(240,180,200,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    // warm rim light on top
    g.globalCompositeOperation = 'source-atop';
    const top = g.createLinearGradient(0, 0, 0, h);
    top.addColorStop(0, 'rgba(255,236,200,0.55)'); top.addColorStop(0.5, 'rgba(255,255,255,0)'); top.addColorStop(1, 'rgba(220,150,180,0.35)');
    g.fillStyle = top; g.fillRect(0, 0, w, h);
    return c;
  }
  function paperTexture(w, h) {
    const c = mk(w, h), g = c.getContext('2d');
    const id = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const x = i % w, y = (i / w) | 0;
      const n = (rnd(i * 0.37) - 0.5) * 18 + noise1(x * 0.02 + y * 0.013) * 8 + noise1(y * 0.05 + 50) * 5;
      id.data[i * 4] = 250 + n; id.data[i * 4 + 1] = 238 + n; id.data[i * 4 + 2] = 214 + n; id.data[i * 4 + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    return c;
  }
  function vignette() {
    const c = mk(540, 960), g = c.getContext('2d');
    const gr = g.createRadialGradient(270, 440, 200, 270, 480, 620);
    gr.addColorStop(0, 'rgba(60,10,25,0)'); gr.addColorStop(0.7, 'rgba(70,15,30,0.18)'); gr.addColorStop(1, 'rgba(50,8,20,0.5)');
    g.fillStyle = gr; g.fillRect(0, 0, 540, 960);
    return c;
  }
  function grain(seed) {
    const s = 256, c = mk(s, s), g = c.getContext('2d');
    const id = g.createImageData(s, s);
    for (let i = 0; i < s * s; i++) {
      const v = rnd(i * 1.7 + seed * 1000) * 255;
      id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 14;
    }
    g.putImageData(id, 0, 0);
    return c;
  }

  // ---------------------------------------------------------------- drawing helpers
  M.spr = function (g, img, x, y, size, alpha = 1, rot = 0, comp) {
    if (alpha <= 0.002 || size <= 0.5) return;
    g.save();
    if (comp) g.globalCompositeOperation = comp;
    g.globalAlpha *= alpha;
    g.translate(x, y); if (rot) g.rotate(rot);
    const k = size / Math.max(img.width, img.height);
    g.drawImage(img, -img.width * k / 2, -img.height * k / 2, img.width * k, img.height * k);
    g.restore();
  };
  M.glow = (g, x, y, r, a = 1, img = S.glowWarm) => M.spr(g, img, x, y, r * 2, a, 0, 'lighter');

  M.vgrad = function (g, x0, y0, x1, y1, stops) {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    for (const [o, c] of stops) gr.addColorStop(o, c);
    return gr;
  };
  M.rrect = function (g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  };
  M.heartPath = function (g, x, y, s) { // centered heart, s = width
    const k = s / 2;
    g.beginPath(); g.moveTo(x, y + k * 0.9);
    g.bezierCurveTo(x - k * 1.25, y + k * 0.05, x - k * 0.95, y - k * 1.05, x, y - k * 0.4);
    g.bezierCurveTo(x + k * 0.95, y - k * 1.05, x + k * 1.25, y + k * 0.05, x, y + k * 0.9); g.closePath();
  };
  // point on heart outline, u in [0,1)
  M.heartPoint = function (u, x, y, s) {
    const a = u * TAU, k = s / 34;
    const hx = 16 * Math.pow(Math.sin(a), 3);
    const hy = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
    return [x + hx * k, y - hy * k];
  };
  // glowing neon line heart (partial draw by u)
  M.neonHeart = function (g, x, y, s, a = 1, u = 1, width = 6) {
    if (a <= 0 || u <= 0) return;
    g.save(); g.globalAlpha *= a; g.globalCompositeOperation = 'lighter';
    const n = Math.max(2, Math.floor(120 * u));
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(M.heartPoint(0.5 + (i / 120) * 1.0 * (u >= 1 ? 120 / n * (n / 120) : 1), x, y, s));
    for (const [lw, col] of [[width * 5, 'rgba(255,170,90,0.10)'], [width * 2.6, 'rgba(255,200,120,0.28)'], [width, 'rgba(255,245,215,0.95)']]) {
      g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath();
      pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.stroke();
    }
    g.restore();
  };

  // flowers in a cluster (branch) that sway
  M.flowerCluster = function (g, x, y, scale, t, seed, opts = {}) {
    const n = opts.n || 9;
    const sway = Math.sin(t * 1.3 + seed) * 0.04 + noise1(t * 0.6 + seed) * 0.03;
    g.save(); g.translate(x, y); g.rotate(sway * (opts.swayAmp || 1));
    for (let i = 0; i < n + 3; i++) {
      const a = rnd(seed * 3 + i) * TAU, r = rnd(seed * 5 + i) * 110 * scale;
      M.spr(g, S.leaf, Math.cos(a) * r * 1.1, Math.sin(a) * r * 0.8 + 20 * scale, 60 * scale, 0.9, a + Math.PI / 2);
    }
    for (let i = 0; i < n; i++) {
      const a = rnd(seed * 7 + i) * TAU, r = Math.sqrt(rnd(seed * 11 + i)) * 100 * scale;
      const bloom = opts.bloom == null ? 1 : clamp(opts.bloom * 1.6 - rnd(seed + i * 3) * 0.6);
      const s = (opts.peony ? 150 : 95) * scale * (0.7 + rnd(seed * 13 + i) * 0.5) * (0.25 + 0.75 * easeOutBack(bloom));
      const img = opts.peony ? S.peony[(seed + i) % 3] : S.blossom[(seed + i) % 4];
      M.spr(g, img, Math.cos(a) * r, Math.sin(a) * r * 0.75, s, 1, a + Math.sin(t * 0.9 + i) * 0.08);
    }
    g.restore();
  };

  // ---------------------------------------------------------------- particles
  // gold dust drifting upward; density in particles, region whole frame
  M.goldDust = function (g, t, n = 60, a = 1, seed = 1, speed = 1) {
    if (a <= 0) return;
    for (let i = 0; i < n; i++) {
      const r1 = rnd(seed * 100 + i), r2 = rnd(seed * 200 + i), r3 = rnd(seed * 300 + i);
      const y = ((r2 * H * 1.2 - t * (20 + r3 * 40) * speed) % (H * 1.2) + H * 1.2) % (H * 1.2) - H * 0.1;
      const x = r1 * W + Math.sin(t * (0.3 + r3) + i) * 30;
      const tw = 0.5 + 0.5 * Math.sin(t * (2 + r3 * 4) + i * 3);
      const s = 6 + r3 * 18;
      M.spr(g, i % 4 === 0 ? S.sparkle : S.glowGold, x, y, s * (i % 4 === 0 ? 2.4 : 1), a * (0.25 + 0.75 * tw), t * 0.5, 'lighter');
    }
  };
  M.bokehField = function (g, t, n = 18, a = 1, seed = 2, tint = 'warm') {
    if (a <= 0) return;
    const img = tint === 'pink' ? S.glowPink : S.glowWarm;
    for (let i = 0; i < n; i++) {
      const r1 = rnd(seed * 31 + i), r2 = rnd(seed * 37 + i), r3 = rnd(seed * 41 + i);
      const x = r1 * W + Math.sin(t * 0.15 + i) * 40, y = r2 * H + Math.cos(t * 0.12 + i * 2) * 30;
      const s = 60 + r3 * 160;
      M.spr(g, S.bokeh, x, y, s, a * (0.05 + r3 * 0.08), 0, 'lighter');
      M.spr(g, img, x, y, s * 1.3, a * 0.05, 0, 'lighter');
    }
  };
  M.petals = function (g, t, n = 24, a = 1, seed = 3, wind = 1) {
    if (a <= 0) return;
    for (let i = 0; i < n; i++) {
      const r1 = rnd(seed * 13 + i), r2 = rnd(seed * 17 + i), r3 = rnd(seed * 19 + i);
      const fall = 60 + r3 * 90;
      const y = ((r2 * (H + 200) + t * fall) % (H + 200)) - 100;
      const x = ((r1 * (W + 300) + t * 40 * wind + Math.sin(t * (0.8 + r3) + i) * 60) % (W + 300) + W + 300) % (W + 300) - 150;
      const s = 16 + r3 * 26;
      g.save(); g.globalAlpha *= a * (0.6 + r3 * 0.4); g.translate(x, y); g.rotate(t * (1 + r3 * 2) + i);
      g.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + i)));
      g.drawImage(S.petal, -s / 2, -s * 0.6, s, s * 1.25); g.restore();
    }
  };
  const CONF = ['#f6d58a', '#e9a3ae', '#ffffff', '#d9a441', '#f7b6c6', '#c9405f', '#fbe3e1'];
  // confetti burst from (x,y) at time t0; local time lt
  M.confettiBurst = function (g, lt, x, y, n = 70, seed = 5, power = 1, a = 1) {
    if (lt < 0 || lt > 4.5 || a <= 0) return;
    for (let i = 0; i < n; i++) {
      const r1 = rnd(seed * 7 + i), r2 = rnd(seed * 9 + i), r3 = rnd(seed * 11 + i);
      const ang = -Math.PI / 2 + (r1 - 0.5) * 2.6;
      const v = (500 + r2 * 900) * power;
      const drag = 1.8;
      const k = (1 - Math.exp(-drag * lt)) / drag;
      const px = x + Math.cos(ang) * v * k + Math.sin(lt * 3 + i) * 20 * lt;
      const py = y + Math.sin(ang) * v * k + 260 * lt * lt * 0.5 + 90 * lt;
      const fade = 1 - inv(3, 4.5, lt);
      g.save(); g.globalAlpha *= a * fade; g.translate(px, py); g.rotate(lt * (4 + r3 * 8) + i);
      g.fillStyle = CONF[i % CONF.length];
      const s = 10 + r3 * 12;
      if (i % 3 === 0) { g.scale(1, Math.abs(Math.sin(lt * 6 + i))); g.beginPath(); g.arc(0, 0, s * 0.45, 0, TAU); g.fill(); }
      else { g.scale(Math.abs(Math.cos(lt * 5 + i)) + 0.15, 1); g.fillRect(-s * 0.3, -s * 0.7, s * 0.6, s * 1.4); }
      g.restore();
    }
  };
  // continuous confetti rain
  M.confettiRain = function (g, t, n = 50, a = 1, seed = 8) {
    if (a <= 0) return;
    for (let i = 0; i < n; i++) {
      const r1 = rnd(seed * 3 + i), r2 = rnd(seed * 5 + i), r3 = rnd(seed * 7 + i);
      const y = ((r2 * (H + 100) + t * (140 + r3 * 160)) % (H + 100)) - 50;
      const x = r1 * W + Math.sin(t * (1 + r3) + i) * 50;
      g.save(); g.globalAlpha *= a; g.translate(x, y); g.rotate(t * (2 + r3 * 4) + i);
      g.fillStyle = CONF[i % CONF.length];
      const s = 10 + r3 * 10;
      g.scale(Math.abs(Math.cos(t * 4 + i)) + 0.1, 1); g.fillRect(-s * 0.3, -s * 0.7, s * 0.6, s * 1.4);
      g.restore();
    }
  };

  // ---------------------------------------------------------------- text
  M.FONT = { title: '"Suez One", "Frank Ruhl Libre", serif', serif: '"Frank Ruhl Libre", serif', hand: '"Amatic SC", "Suez One", serif' };
  M.stripNiqqud = (s) => s.replace(/[֑-ׇ]/g, '');

  // Split a line into words, measure, and lay them out right-to-left, centered at cx.
  M.layoutRTL = function (g, text, cx) {
    const words = text.split(/\s+/).filter(Boolean);
    const sp = g.measureText(' ').width;
    const ws = words.map((w) => g.measureText(w).width);
    const total = ws.reduce((a, b) => a + b, 0) + sp * (words.length - 1);
    let x = cx + total / 2;
    return words.map((w, i) => { const r = { w, right: x, width: ws[i] }; x -= ws[i] + sp; return r; });
  };
  // wrap text to max width, return lines
  M.wrap = function (g, text, maxW) {
    const words = text.split(/\s+/).filter(Boolean), lines = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? cur + ' ' + w : w;
      if (g.measureText(test).width > maxW && cur) { lines.push(cur); cur = w; } else cur = test;
    }
    if (cur) lines.push(cur);
    return lines;
  };

  // Elegant gold 3D-ish text: extrusion + gradient face + highlight
  M.goldText = function (g, text, x, y, size, opts = {}) {
    const font = opts.font || M.FONT.title;
    g.save();
    g.font = `${opts.weight || ''} ${size}px ${font}`.trim();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
    const depth = opts.depth == null ? Math.max(3, size * 0.07) : opts.depth;
    // soft shadow
    g.shadowColor = 'rgba(90,25,40,0.45)'; g.shadowBlur = size * 0.25; g.shadowOffsetY = size * 0.08;
    g.fillStyle = '#7a4a12'; g.fillText(text, x, y + depth);
    g.shadowColor = 'transparent';
    for (let i = Math.ceil(depth); i > 0; i--) {
      g.fillStyle = i > depth * 0.5 ? '#8a5a18' : '#a8741f';
      g.fillText(text, x, y + i);
    }
    const face = g.createLinearGradient(0, y - size * 0.55, 0, y + size * 0.5);
    face.addColorStop(0, '#fff6d0'); face.addColorStop(0.35, '#f6d58a'); face.addColorStop(0.55, '#d9a441');
    face.addColorStop(0.8, '#f2c86a'); face.addColorStop(1, '#b07a22');
    g.fillStyle = face; g.fillText(text, x, y);
    if (opts.shine != null) { // moving specular sweep
      g.globalCompositeOperation = 'source-atop';
    }
    g.lineWidth = Math.max(1, size * 0.018); g.strokeStyle = 'rgba(255,250,225,0.65)'; g.strokeText(text, x, y - 1);
    g.restore();
    if (opts.shine != null) {
      // sweep highlight drawn with lighter blending across text bounds
      g.save(); g.font = `${opts.weight || ''} ${size}px ${font}`.trim();
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
      const w = g.measureText(text).width;
      const sx = x + w / 2 - (w + size * 2) * opts.shine;
      const gr = g.createLinearGradient(sx - size, y - size, sx + size, y + size);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,240,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.globalAlpha = 0.6; g.fillText(text, x, y);
      g.restore();
    }
  };

  // Torn parchment note with handwriting-ish text. reveal 0..1 writes text right-to-left.
  const noteCache = new Map();
  function noteShape(w, h, seed) {
    const key = `${w | 0}x${h | 0}:${seed}`;
    if (noteCache.has(key)) return noteCache.get(key);
    const pad = 30, c = mk(w + pad * 2, h + pad * 2), g = c.getContext('2d');
    g.translate(pad, pad);
    const pts = [];
    const step = 14;
    for (let x = 0; x <= w; x += step) pts.push([x, (rnd(seed + x) - 0.5) * 8]);
    for (let y = 0; y <= h; y += step) pts.push([w + (rnd(seed + 99 + y) - 0.5) * 8, y]);
    for (let x = w; x >= 0; x -= step) pts.push([x, h + (rnd(seed + 199 + x) - 0.5) * 8]);
    for (let y = h; y >= 0; y -= step) pts.push([(rnd(seed + 299 + y) - 0.5) * 8, y]);
    g.shadowColor = 'rgba(110,40,40,0.35)'; g.shadowBlur = 22; g.shadowOffsetY = 10;
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    g.fillStyle = '#f7ead2'; g.fill();
    g.shadowColor = 'transparent';
    g.save(); g.clip();
    g.drawImage(S.paperTex, 0, 0, w, h);
    const edge = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.65);
    edge.addColorStop(0, 'rgba(255,250,235,0)'); edge.addColorStop(1, 'rgba(170,110,60,0.35)');
    g.fillStyle = edge; g.fillRect(0, 0, w, h);
    g.restore();
    noteCache.set(key, c);
    return c;
  }
  M.note = function (g, lines, x, y, opts = {}) {
    const size = opts.size || 64;
    const font = opts.font || M.FONT.title;
    g.save();
    g.font = `${size}px ${font}`;
    const lh = size * (opts.lh || 1.25);
    const tw = Math.max(...lines.map((l) => g.measureText(l).width));
    const w = opts.w || tw + size * 1.4, h = lines.length * lh + size * 1.0;
    const app = opts.appear == null ? 1 : opts.appear;
    if (app <= 0) { g.restore(); return; }
    const sc = 0.6 + 0.4 * easeOutBack(clamp(app));
    g.translate(x, y + (1 - easeOut(clamp(app))) * 60);
    g.rotate((opts.rot || 0) + Math.sin((opts.t || 0) * 0.8) * 0.006);
    g.scale(sc, sc);
    g.globalAlpha *= clamp(app * 1.5);
    const img = noteShape(w, h, opts.seed || 7);
    g.drawImage(img, -w / 2 - 30, -h / 2 - 30);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
    g.fillStyle = opts.color || M.C.ink;
    const rev = opts.reveal == null ? 1 : opts.reveal;
    lines.forEach((l, i) => {
      const ly = -h / 2 + size * 0.5 + lh * (i + 0.5) + size * 0.03;
      const lr = clamp(rev * lines.length - i);
      if (lr <= 0) return;
      g.save();
      if (lr < 1) { // reveal from right to left with soft edge
        const lw = g.measureText(l).width;
        g.beginPath(); g.rect(lw / 2 - lw * lr - 4, ly - lh, lw * lr + 40, lh * 2); g.clip();
      }
      g.fillText(l, 0, ly);
      g.restore();
    });
    if (opts.heart) { g.strokeStyle = 'rgba(122,31,53,0.75)'; g.lineWidth = 4; M.heartPath(g, -w / 2 + size * 0.75, h / 2 - size * 0.55, size * 0.6); g.stroke(); }
    g.restore();
  };

  // ---------------------------------------------------------------- shared objects
  // Pink luxury suitcase. lid 0 closed .. 1 fully open (3/4 front view, lid hinges at top back)
  M.suitcase = function (g, x, y, s, opts = {}) {
    const lid = clamp(opts.lid || 0);
    const w = 420 * s, h = 300 * s, d = 120 * s;
    g.save(); g.translate(x, y);
    if (opts.rot) g.rotate(opts.rot);
    if (opts.squash) g.scale(1 + opts.squash * 0.08, 1 - opts.squash * 0.08);
    // shadow
    if (!opts.noShadow) {
      g.save(); g.globalAlpha *= 0.35; g.fillStyle = '#7a2e3a';
      g.beginPath(); g.ellipse(0, h / 2 + 8 * s, w * 0.55, 26 * s, 0, 0, TAU); g.filter = 'blur(8px)'; g.fill(); g.restore();
    }
    // body
    const body = M.vgrad(g, -w / 2, 0, w / 2, 0, [[0, '#e7a3b1'], [0.25, '#f8c9d2'], [0.55, '#f3b5c2'], [1, '#d98a9c']]);
    M.rrect(g, -w / 2, -h / 2, w, h, 34 * s); g.fillStyle = body; g.fill();
    // ribs
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 4 * s;
    for (const k of [-0.22, 0.22]) { g.beginPath(); g.moveTo(w * k, -h / 2 + 18 * s); g.lineTo(w * k, h / 2 - 18 * s); g.stroke(); }
    g.strokeStyle = 'rgba(160,70,90,0.25)'; g.lineWidth = 2 * s;
    for (const k of [-0.22, 0.22]) { g.beginPath(); g.moveTo(w * k + 5 * s, -h / 2 + 18 * s); g.lineTo(w * k + 5 * s, h / 2 - 18 * s); g.stroke(); }
    // gold corners
    g.fillStyle = M.vgrad(g, 0, -h / 2, 0, h / 2, [[0, '#fbe3a0'], [0.5, '#d9a441'], [1, '#a4701f']]);
    for (const [cx, cy, a] of [[-1, -1, 0], [1, -1, 1], [1, 1, 2], [-1, 1, 3]]) {
      g.save(); g.translate(cx * (w / 2 - 2 * s), cy * (h / 2 - 2 * s)); g.rotate(a * Math.PI / 2);
      g.beginPath(); g.moveTo(-2 * s, -2 * s); g.lineTo(44 * s, -2 * s); g.quadraticCurveTo(14 * s, 8 * s, -2 * s, 44 * s); g.closePath(); g.fill();
      g.restore();
    }
    // gold edge trim
    M.rrect(g, -w / 2, -h / 2, w, h, 34 * s); g.lineWidth = 6 * s; g.strokeStyle = '#d9a441'; g.stroke();
    // handle
    g.lineWidth = 14 * s; g.strokeStyle = '#c98f3a'; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-60 * s, -h / 2 - 2 * s); g.bezierCurveTo(-60 * s, -h / 2 - 60 * s, 60 * s, -h / 2 - 60 * s, 60 * s, -h / 2 - 2 * s); g.stroke();
    g.lineWidth = 6 * s; g.strokeStyle = '#f6d58a';
    g.beginPath(); g.moveTo(-54 * s, -h / 2 - 8 * s); g.bezierCurveTo(-54 * s, -h / 2 - 52 * s, 54 * s, -h / 2 - 52 * s, 54 * s, -h / 2 - 8 * s); g.stroke();
    // label / tag
    if (opts.label) {
      g.save(); g.translate(0, 8 * s); g.rotate(-0.04);
      M.rrect(g, -120 * s, -70 * s, 240 * s, 140 * s, 16 * s);
      g.fillStyle = '#fff4e6'; g.fill(); g.lineWidth = 4 * s; g.strokeStyle = '#d9a441'; g.stroke();
      g.fillStyle = M.C.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
      const ls = opts.label;
      ls.forEach((l, i) => { g.font = `${(i === ls.length - 1 ? 40 : 34) * s}px ${M.FONT.title}`; g.fillText(l, 0, (-40 + i * 44 + (3 - ls.length) * 20) * s); });
      g.restore();
    }
    // ribbon bow
    if (opts.bow !== false) {
      const b = opts.bow == null ? 1 : opts.bow;
      g.save(); g.globalAlpha *= clamp(b);
      g.fillStyle = M.vgrad(g, 0, -h / 2 - 30 * s, 0, h / 2, [[0, '#f6d58a'], [1, '#c48a2e']]);
      g.fillRect(w * 0.3, -h / 2, 26 * s, h);
      g.translate(w * 0.3 + 13 * s, -h / 2 + 40 * s); g.scale(b, b);
      for (const sd of [-1, 1]) {
        g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(sd * 70 * s, -60 * s, sd * 90 * s, 20 * s, 0, 0); g.fill();
        g.beginPath(); g.moveTo(0, 0); g.lineTo(sd * 40 * s, 70 * s); g.lineTo(sd * 22 * s, 66 * s); g.closePath(); g.fill();
      }
      g.beginPath(); g.arc(0, 0, 12 * s, 0, TAU); g.fillStyle = '#f6d58a'; g.fill();
      g.restore();
    }
    // open lid (drawn as a panel rising up behind, foreshortened)
    if (lid > 0) {
      const lh = h * 0.95 * Math.sin(lid * Math.PI / 2);
      // inner cavity
      g.fillStyle = M.vgrad(g, 0, -h / 2 - d * 0.5, 0, -h / 2 + 10 * s, [[0, '#8e3c52'], [1, '#c26a80']]);
      g.beginPath(); g.ellipse(0, -h / 2 + 4 * s, w / 2 - 10 * s, d * 0.45 * lid, 0, Math.PI, TAU); g.fill();
      // lid panel
      g.save(); g.translate(0, -h / 2);
      M.rrect(g, -w / 2, -lh, w, lh, 30 * s);
      g.fillStyle = M.vgrad(g, 0, -lh, 0, 0, [[0, '#f9d3db'], [1, '#e7a3b1']]); g.fill();
      g.lineWidth = 6 * s; g.strokeStyle = '#d9a441'; g.stroke();
      // satin lining
      M.rrect(g, -w / 2 + 18 * s, -lh + 16 * s, w - 36 * s, Math.max(0, lh - 30 * s), 20 * s);
      g.fillStyle = M.vgrad(g, -w / 2, 0, w / 2, 0, [[0, '#fff2f4'], [0.5, '#ffd9e1'], [1, '#f6bfcc']]); g.fill();
      g.restore();
      if (opts.innerGlow) M.glow(g, 0, -h / 2, w * 0.6 * opts.innerGlow, 0.5 * opts.innerGlow, S.glowGold);
    }
    g.restore();
  };

  // Pink airplane with gold stripes, side view facing left (direction of flight = -x)
  M.plane = function (g, x, y, s, opts = {}) {
    g.save(); g.translate(x, y); g.rotate(opts.rot || 0); if (opts.flip) g.scale(-1, 1);
    g.scale(s, s);
    // far wing
    g.fillStyle = '#e9a3ae';
    g.beginPath(); g.moveTo(10, -6); g.lineTo(90, -70); g.lineTo(120, -70); g.lineTo(70, -4); g.closePath(); g.fill();
    // tail fin
    g.fillStyle = M.vgrad(g, 0, -120, 0, 0, [[0, '#f3b5c2'], [1, '#e48fa4']]);
    g.beginPath(); g.moveTo(170, -10); g.lineTo(215, -95); g.lineTo(245, -95); g.lineTo(235, -12); g.closePath(); g.fill();
    g.fillStyle = '#d9a441'; g.beginPath(); g.moveTo(205, -76); g.lineTo(240, -76); g.lineTo(238, -66); g.lineTo(200, -66); g.closePath(); g.fill();
    // heart on fin
    g.fillStyle = '#fff4e6'; M.heartPath(g, 224, -52, 22); g.fill();
    // fuselage
    const fus = M.vgrad(g, 0, -34, 0, 34, [[0, '#fff5f6'], [0.35, '#fbd7de'], [0.75, '#f1aebd'], [1, '#d98a9c']]);
    g.fillStyle = fus;
    g.beginPath(); g.moveTo(-200, 6);
    g.bezierCurveTo(-200, -24, -170, -32, -120, -32); g.lineTo(190, -26);
    g.bezierCurveTo(230, -24, 250, -14, 252, -4); g.bezierCurveTo(250, 8, 230, 18, 190, 22);
    g.lineTo(-130, 30); g.bezierCurveTo(-180, 30, -200, 24, -200, 6); g.fill();
    // gold stripes
    g.fillStyle = '#d9a441'; g.fillRect(-170, 2, 400, 6);
    g.fillStyle = '#f6d58a'; g.fillRect(-160, 10, 380, 3);
    // windows
    g.fillStyle = '#7c3a4c';
    for (let i = 0; i < 12; i++) { g.beginPath(); g.ellipse(-110 + i * 24, -10, 5.5, 7, 0, 0, TAU); g.fill(); }
    // cockpit
    g.fillStyle = '#5b2a3a'; g.beginPath(); g.moveTo(-185, -6); g.quadraticCurveTo(-176, -24, -150, -26); g.lineTo(-148, -10); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.moveTo(-178, -10); g.quadraticCurveTo(-172, -20, -158, -22); g.lineTo(-160, -16); g.closePath(); g.fill();
    // near wing
    g.fillStyle = M.vgrad(g, 0, 0, 0, 90, [[0, '#f8c9d2'], [1, '#e48fa4']]);
    g.beginPath(); g.moveTo(-20, 14); g.lineTo(80, 96); g.lineTo(118, 96); g.lineTo(70, 14); g.closePath(); g.fill();
    g.fillStyle = '#d9a441'; g.beginPath(); g.moveTo(72, 90); g.lineTo(118, 90); g.lineTo(118, 96); g.lineTo(80, 96); g.closePath(); g.fill();
    // engine
    g.fillStyle = M.vgrad(g, 0, 30, 0, 62, [[0, '#fbe3e1'], [1, '#d98a9c']]);
    M.rrect(g, 0, 32, 64, 28, 14); g.fill();
    g.fillStyle = '#d9a441'; g.fillRect(0, 34, 6, 24);
    // shine
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-120, -26); g.lineTo(150, -21); g.stroke();
    g.restore();
  };

  // balloon with string. inflate 0..1
  M.balloon = function (g, x, y, r, col, t, seed, inflate = 1) {
    if (inflate <= 0) return;
    const R = r * easeOutBack(clamp(inflate), 2.2);
    const sway = Math.sin(t * 1.2 + seed) * 0.08;
    g.save(); g.translate(x, y); g.rotate(sway);
    g.strokeStyle = 'rgba(200,160,120,0.8)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, R * 1.15);
    g.bezierCurveTo(12 * Math.sin(t * 2 + seed), R * 1.8, -12 * Math.sin(t * 2.3 + seed), R * 2.6, 6, R * 3.6); g.stroke();
    const gr = g.createRadialGradient(-R * 0.35, -R * 0.45, R * 0.05, 0, 0, R * 1.2);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.15, col[0]); gr.addColorStop(0.7, col[1]); gr.addColorStop(1, col[2]);
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(0, R * 1.08);
    g.bezierCurveTo(R * 1.25, R * 0.6, R * 1.1, -R * 1.1, 0, -R * 1.05);
    g.bezierCurveTo(-R * 1.1, -R * 1.1, -R * 1.25, R * 0.6, 0, R * 1.08); g.fill();
    g.fillStyle = col[2]; g.beginPath(); g.moveTo(-7, R * 1.18); g.lineTo(7, R * 1.18); g.lineTo(0, R * 1.04); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(-R * 0.4, -R * 0.45, R * 0.14, R * 0.26, -0.5, 0, TAU); g.fill();
    g.restore();
  };
  M.BALLOONS = [['#ffe9ef', '#f4a9bb', '#cf6e88'], ['#fff6e0', '#f2cd7c', '#b8862c'], ['#fff', '#fbe3e1', '#e0aab4'], ['#ffe2e8', '#e98ea5', '#b9506d']];

  // gift box. lid 0 closed .. 1 popped open; ribbon untie u 0..1
  M.gift = function (g, x, y, w, h, cols, opts = {}) {
    const lid = clamp(opts.lid || 0);
    g.save(); g.translate(x, y); if (opts.rot) g.rotate(opts.rot);
    if (opts.bounce) g.scale(1 + opts.bounce * 0.06, 1 - opts.bounce * 0.06);
    // shadow
    g.save(); g.globalAlpha *= 0.25; g.fillStyle = '#7a2e3a'; g.beginPath(); g.ellipse(0, h / 2 + 4, w * 0.6, 14, 0, 0, TAU); g.fill(); g.restore();
    g.fillStyle = M.vgrad(g, -w / 2, 0, w / 2, 0, [[0, cols[1]], [0.5, cols[0]], [1, cols[2]]]);
    g.fillRect(-w / 2, -h / 2, w, h);
    g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(-w / 2, -h / 2, w, h * 0.08);
    // ribbon vertical
    const rw = w * 0.14;
    g.fillStyle = M.vgrad(g, -rw / 2, 0, rw / 2, 0, [[0, '#c48a2e'], [0.5, '#f6d58a'], [1, '#c48a2e']]);
    g.fillRect(-rw / 2, -h / 2, rw, h);
    // lid
    const lh = h * 0.24, ly = -h / 2 - lid * h * 0.9, lr = lid * 0.5 * (opts.lidDir || 1);
    g.save(); g.translate(0, ly); g.rotate(lr);
    g.fillStyle = M.vgrad(g, -w * 0.55, 0, w * 0.55, 0, [[0, cols[1]], [0.5, cols[0]], [1, cols[2]]]);
    g.fillRect(-w * 0.56, -lh, w * 1.12, lh);
    g.fillStyle = M.vgrad(g, -rw / 2, 0, rw / 2, 0, [[0, '#c48a2e'], [0.5, '#f6d58a'], [1, '#c48a2e']]);
    g.fillRect(-rw / 2, -lh, rw, lh);
    // bow
    const bu = 1 - clamp(opts.untie || 0);
    if (bu > 0) {
      g.fillStyle = '#e9b850';
      for (const sd of [-1, 1]) {
        g.save(); g.rotate(sd * (1 - bu) * 0.8);
        g.beginPath(); g.moveTo(0, -lh); g.bezierCurveTo(sd * w * 0.45 * bu, -lh - w * 0.4 * bu, sd * w * 0.5 * bu, -lh + w * 0.05, 0, -lh); g.fill();
        g.restore();
      }
      g.beginPath(); g.arc(0, -lh, w * 0.06, 0, TAU); g.fillStyle = '#f6d58a'; g.fill();
    }
    g.restore();
    if (lid > 0.05 && opts.innerGlow !== false) M.glow(g, 0, -h / 2, w * 0.9 * lid, 0.9 * lid, S.glowGold);
    g.restore();
  };

  // ---------------------------------------------------------------- post FX
  M.post = function (g, t, opts = {}) {
    // warm grade lift
    g.save();
    g.globalCompositeOperation = 'soft-light';
    g.fillStyle = 'rgba(255,200,170,0.16)'; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'overlay'; g.fillStyle = 'rgba(120,40,60,0.10)'; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(S.vignette, 0, 0, W, H);
    g.globalAlpha = 1;
    const gi = S.grain[Math.floor(t * 24) % 4];
    const ox = Math.floor(rnd(Math.floor(t * 24)) * 256);
    g.translate(-ox, -ox);
    const pat = g.createPattern(gi, 'repeat');
    g.fillStyle = pat; g.fillRect(ox, ox, W, H);
    g.restore();
    if (opts.flash > 0) { g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(255,240,220,${opts.flash})`; g.fillRect(0, 0, W, H); g.restore(); }
  };

  M.buildSprites = buildSprites;
})(window);
