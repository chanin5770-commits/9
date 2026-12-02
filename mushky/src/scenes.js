/* Scene painters. Each scene: fn(g, lt, dur, X) where lt = local time (s), dur = scene length,
 * X = { t: global time, beat: {i, ph, pulse, on}, fast: 0..1 energy } */
(function (global) {
  'use strict';
  const M = global.M;
  const { W, H, TAU, clamp, lerp, inv, ease, easeOut, easeIn, easeOutBack, smooth, rnd, spring, noise1, S, C } = M;
  const SC = (M.SCENES_FN = {});

  // ------------------------------------------------------------ shared backdrops
  function sunsetSky(g, t, o = {}) {
    const top = o.top || '#f3b3be', mid = o.mid || '#f9cfc4', low = o.low || '#ffe7cf';
    g.fillStyle = M.vgrad(g, 0, 0, 0, H, [[0, top], [0.45, mid], [0.75, low], [1, o.bottom || '#ffd9c2']]);
    g.fillRect(0, 0, W, H);
    const sx = o.sunX == null ? W * 0.5 : o.sunX, sy = o.sunY == null ? H * 0.55 : o.sunY;
    M.glow(g, sx, sy, 700, 0.55, S.glowWarm);
    M.glow(g, sx, sy, 260, 0.9, S.glowWhite);
    g.save(); g.fillStyle = 'rgba(255,250,235,0.95)'; g.beginPath(); g.arc(sx, sy, o.sunR || 70, 0, TAU); g.fill(); g.restore();
  }
  function cloudLayer(g, t, y, scale, speed, alpha, seed, n = 3) {
    for (let i = 0; i < n; i++) {
      const img = S.clouds[(seed + i) % 4];
      const w = img.width * scale;
      const span = W + w * 1.2;
      const x = ((rnd(seed * 5 + i) * span - t * speed) % span + span) % span - w * 0.6;
      g.save(); g.globalAlpha *= alpha;
      g.drawImage(img, x, y + rnd(seed * 9 + i) * 120 - 60, w, img.height * scale);
      g.restore();
    }
  }
  function mountains(g, baseY, h, col, seed, t = 0, drift = 0) {
    g.fillStyle = col;
    g.beginPath(); g.moveTo(-50, H);
    for (let x = -50; x <= W + 50; x += 12) {
      const u = (x + drift) / W;
      const y = baseY - h * (0.55 + 0.45 * Math.sin(u * 3.1 + seed) * Math.cos(u * 1.7 + seed * 2)) - h * 0.25 * noise1(u * 6 + seed * 10);
      g.lineTo(x, y);
    }
    g.lineTo(W + 50, H); g.closePath(); g.fill();
  }
  function flowerBorder(g, t, y, seed, scale = 1, peony = true, bloom = 1) {
    for (let i = 0; i < 7; i++) {
      const x = -60 + i * 200 + rnd(seed + i) * 60;
      M.flowerCluster(g, x, y + rnd(seed * 3 + i) * 80, scale * (0.8 + rnd(seed * 7 + i) * 0.4), t, seed + i * 7, { peony: i % 2 === 0 && peony, n: 8, bloom });
    }
  }
  function camera(g, cx, cy, zoom, rot = 0) {
    g.translate(W / 2, H / 2); g.scale(zoom, zoom); if (rot) g.rotate(rot); g.translate(-cx, -cy);
  }
  M.sunsetSky = sunsetSky; M.cloudLayer = cloudLayer; M.mountains = mountains; M.flowerBorder = flowerBorder;

  // ============================================================ live footage (supplied animations)
  SC.clip = function (g, lt, dur, X, s) {
    const [a, b, f] = M.clipIndex(s, lt);
    const A = M.clipFrame(s.clip, a), B = M.clipFrame(s.clip, b);
    const p = clamp((lt + 0.6) / (dur + 1.2));
    const z = 1.02 + p * 0.06 + (X.beat.on ? X.beat.pulse * 0.012 : 0);
    g.save(); g.fillStyle = '#f3c9c4'; g.fillRect(0, 0, W, H);
    g.translate(W / 2, H / 2); g.scale(z, z); g.translate(-W / 2, -H / 2 + (p - 0.5) * 20);
    if (A) g.drawImage(A, 0, 0, W, H);
    if (B && f > 0.02) { g.globalAlpha = f; g.drawImage(B, 0, 0, W, H); g.globalAlpha = 1; }
    if (s.clip === 'house') signPatch(g, lt);
    g.restore();
    // shared magic layer so footage blends with the animated world
    M.bokehField(g, lt, 10, 0.7, 300 + s.from | 0);
    M.goldDust(g, lt, 34, 0.75, 310 + s.from | 0, X.beat.on ? 2.5 : 1);
    if (X.beat.on) { const bar = Math.floor(X.beat.i / 4); for (let k = 0; k < 2; k++) M.confettiBurst(g, (X.beat.i - (bar - k) * 4 + X.beat.ph) * X.beat.len, k ? 220 : 860, 1500, 40, bar * 2 + k, 0.9); }
  };
  // the AI sign is misspelled - cover it with a matching plank carrying the correct text
  function signPatch(g, lt) {
    const x = 372, y = 806, w = 720, h = 392;
    g.save();
    g.shadowColor = 'rgba(60,30,10,0.35)'; g.shadowBlur = 14;
    M.rrect(g, x, y, w, h, 14);
    g.fillStyle = M.vgrad(g, x, y, x, y + h, [[0, '#e3c7a0'], [0.5, '#d5b48a'], [1, '#c49d70']]); g.fill();
    g.shadowColor = 'transparent';
    g.save(); g.clip();
    g.strokeStyle = 'rgba(120,80,40,0.18)'; g.lineWidth = 2;
    for (let i = 0; i < 16; i++) { g.beginPath(); g.moveTo(x, y + 20 + i * 24); g.bezierCurveTo(x + 200, y + 14 + i * 24 + Math.sin(i) * 6, x + 500, y + 28 + i * 24, x + w, y + 18 + i * 24); g.stroke(); }
    const lg = g.createLinearGradient(x, 0, x + w, 0); lg.addColorStop(0, 'rgba(255,220,170,0.25)'); lg.addColorStop(1, 'rgba(90,50,20,0.15)');
    g.fillStyle = lg; g.fillRect(x, y, w, h);
    g.restore();
    g.fillStyle = '#5a3a22'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
    g.font = `112px ${M.FONT.title}`; g.fillText('שליחות', x + w * 0.42, y + h * 0.3);
    g.font = `104px ${M.FONT.title}`; g.fillText('מונטנגרו', x + w * 0.42, y + h * 0.7);
    g.fillStyle = '#8a6a48'; for (const [px, py] of [[x + 30, y + 30], [x + w - 30, y + 30], [x + 30, y + h - 30]]) { g.beginPath(); g.arc(px, py, 9, 0, TAU); g.fill(); }
    g.restore();
  }

  // ============================================================ 1. gift window
  SC.gift = function (g, lt, dur, X) {
    const p = lt / dur;
    g.save();
    camera(g, W / 2, H / 2 + 40 - p * 80, 1.06 + p * 0.14);
    // warm room wall
    g.fillStyle = M.vgrad(g, 0, 0, 0, H, [[0, '#f7d9cf'], [1, '#efc0b8']]); g.fillRect(-100, -100, W + 200, H + 200);
    // window
    const wx = 140, wy = 230, ww = 800, wh = 900;
    sunsetSkyClip(g, wx, wy, ww, wh, lt);
    // frame
    g.strokeStyle = '#fff6ec'; g.lineWidth = 34; g.strokeRect(wx, wy, ww, wh);
    g.lineWidth = 16; g.beginPath(); g.moveTo(wx + ww / 2, wy); g.lineTo(wx + ww / 2, wy + wh); g.moveTo(wx, wy + wh * 0.45); g.lineTo(wx + ww, wy + wh * 0.45); g.stroke();
    // light rays through window
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const a = 0.025 + 0.02 * Math.sin(lt * 0.7 + i * 1.3);
      g.fillStyle = `rgba(255,230,180,${a})`;
      g.beginPath(); g.moveTo(wx + 120 + i * 110, wy + 80); g.lineTo(wx + 160 + i * 110, wy + 80);
      g.lineTo(wx + 380 + i * 150, H + 200); g.lineTo(wx + 200 + i * 150, H + 200); g.fill();
    }
    g.restore();
    // curtains (waving)
    for (const side of [-1, 1]) curtain(g, side, lt, wx, wy, ww, wh);
    // sill / table
    g.fillStyle = M.vgrad(g, 0, 1150, 0, 1300, [[0, '#fff3e6'], [1, '#e9c9b6']]);
    g.fillRect(-100, 1150, W + 200, 900);
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(-100, 1150, W + 200, 8);
    // lace runner
    g.fillStyle = 'rgba(255,255,255,0.45)';
    for (let i = 0; i < 26; i++) { g.beginPath(); g.arc(80 + i * 36, 1330, 16, 0, Math.PI); g.fill(); }
    g.fillRect(60, 1180, 960, 150);
    // lantern + vase
    lantern(g, 170, 1110, lt);
    M.flowerCluster(g, 900, 980, 1.1, lt, 31, { peony: true, n: 10 });
    vase(g, 900, 1120);
    // suitcase with light gathering
    const gather = inv(0.5, dur * 0.8, lt);
    M.suitcase(g, 540, 1180, 0.95, { bow: 1, squash: Math.sin(lt * 2) * 0.05 * gather });
    // particles converge on suitcase
    for (let i = 0; i < 50; i++) {
      const k = ((lt * 0.25 + rnd(i)) % 1);
      const sx = wx + rnd(i * 3) * ww, sy = wy + rnd(i * 5) * wh * 0.6;
      const x = lerp(sx, 540 + (rnd(i * 7) - 0.5) * 300, ease(k)), y = lerp(sy, 1180 + (rnd(i * 9) - 0.5) * 200, ease(k));
      M.spr(g, i % 3 ? S.glowGold : S.sparkle, x, y, (i % 3 ? 14 : 34) * (1 - k * 0.5), gather * Math.sin(k * Math.PI), lt, 'lighter');
    }
    M.glow(g, 540, 1180, 260 * (0.6 + gather * 0.5), 0.22 + 0.22 * gather, S.glowGold);
    // foreground flowers
    M.flowerCluster(g, 60, 1500, 1.5, lt, 5, { peony: true, n: 12 });
    M.flowerCluster(g, 1040, 1560, 1.4, lt, 9, { peony: true, n: 12 });
    g.restore();
    M.bokehField(g, lt, 14, 0.9, 4);
    M.goldDust(g, lt, 40, 0.8, 1);
  };
  function sunsetSkyClip(g, x, y, w, h, t) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = M.vgrad(g, 0, y, 0, y + h, [[0, '#f6c3c3'], [0.6, '#fde1cf'], [1, '#fff0de']]); g.fillRect(x, y, w, h);
    M.glow(g, x + w * 0.62, y + h * 0.62, 420, 0.8, S.glowWarm);
    // distant hills and blossom trees
    g.fillStyle = 'rgba(214,150,160,0.5)';
    g.beginPath(); g.moveTo(x, y + h); for (let i = 0; i <= 20; i++) g.lineTo(x + i * w / 20, y + h * 0.72 - Math.sin(i * 0.7) * 50 - 30); g.lineTo(x + w, y + h); g.fill();
    for (let i = 0; i < 5; i++) M.flowerCluster(g, x + 80 + i * 170, y + h * 0.78, 0.9, t, 70 + i * 3, { n: 10 });
    M.cloudLayer(g, t, y + 40, 0.6, 8, 0.7, 2, 2);
    g.restore();
  }
  function curtain(g, side, t, wx, wy, ww, wh) {
    const x0 = side < 0 ? wx - 20 : wx + ww + 20;
    const width = 170;
    g.save();
    const folds = 4;
    for (let f = 0; f < folds; f++) {
      const fx = x0 - side * (f * width / folds);
      const wave = Math.sin(t * 1.4 + f * 0.9) * 22 + noise1(t * 0.8 + f) * 14;
      g.fillStyle = M.vgrad(g, fx - 30, 0, fx + 30, 0, [[0, 'rgba(236,196,190,0.75)'], [0.5, 'rgba(255,240,236,0.8)'], [1, 'rgba(226,182,178,0.75)']]);
      g.beginPath(); g.moveTo(fx - 32, wy - 80);
      g.bezierCurveTo(fx - 30 + wave * 0.3, wy + wh * 0.3, fx - 30 - wave, wy + wh * 0.7, fx - 30 + wave * side * 1.6, wy + wh + 120);
      g.lineTo(fx + 30 + wave * side * 1.6, wy + wh + 120);
      g.bezierCurveTo(fx + 30 - wave, wy + wh * 0.7, fx + 30 + wave * 0.3, wy + wh * 0.3, fx + 32, wy - 80); g.fill();
    }
    g.restore();
  }
  function lantern(g, x, y, t) {
    g.save(); g.translate(x, y);
    g.fillStyle = '#c99a5a'; g.fillRect(-60, -10, 120, 18);
    g.fillStyle = 'rgba(255,226,180,0.85)'; g.fillRect(-50, -180, 100, 170);
    g.strokeStyle = '#b8873d'; g.lineWidth = 6; g.strokeRect(-50, -180, 100, 170);
    g.beginPath(); g.moveTo(-60, -180); g.lineTo(0, -230); g.lineTo(60, -180); g.closePath(); g.fillStyle = '#c99a5a'; g.fill();
    g.beginPath(); g.arc(0, -245, 14, 0, TAU); g.lineWidth = 5; g.stroke();
    const fl = 1 + 0.12 * Math.sin(t * 13) + 0.08 * noise1(t * 7);
    g.fillStyle = '#fff6e6'; g.fillRect(-12, -80, 24, 70);
    g.save(); g.translate(0, -88); g.scale(1, fl);
    g.fillStyle = '#ffd36b'; g.beginPath(); g.ellipse(0, -12, 8, 16, 0, 0, TAU); g.fill(); g.restore();
    M.glow(g, 0, -100, 160 * fl, 0.9, S.glowWarm);
    g.restore();
  }
  function vase(g, x, y) {
    g.save(); g.translate(x, y);
    g.fillStyle = M.vgrad(g, -60, 0, 60, 0, [[0, '#e9c0c4'], [0.4, '#fff3f2'], [1, '#d9a2aa']]);
    g.beginPath(); g.moveTo(-40, -130); g.bezierCurveTo(-90, -60, -70, 30, -40, 40); g.lineTo(40, 40); g.bezierCurveTo(70, 30, 90, -60, 40, -130); g.closePath(); g.fill();
    g.strokeStyle = '#d9a441'; g.lineWidth = 4; g.beginPath(); g.moveTo(-58, -40); g.lineTo(58, -40); g.stroke();
    g.restore();
  }

  // ============================================================ 2. globe
  let GEO = null;
  M.loadGeo = async function (base) {
    const topo = await fetch(base + 'assets/lib/countries-50m.json').then((r) => r.json());
    const land = topojson.feature(topo, topo.objects.land || topo.objects.countries);
    const borders = topojson.mesh(topo, topo.objects.countries, (a, b) => a !== b);
    const countries = topojson.feature(topo, topo.objects.countries).features;
    GEO = {
      land: topojson.merge(topo, topo.objects.countries.geometries),
      borders,
      il: countries.find((f) => f.properties.name === 'Israel'),
      me: countries.find((f) => f.properties.name === 'Montenegro'),
      grat: d3.geoGraticule10(),
    };
  };
  const IL = [34.85, 31.9], ME = [19.26, 42.44]; // Jerusalem-ish / Podgorica
  M.IL = IL; M.ME = ME;
  // draw globe; o: {cx, cy, r, rot:[lambda,phi], arc:0..1, pins, labels, bordersFade}
  M.globe = function (g, o, lt) {
    if (!GEO) return;
    const proj = d3.geoOrthographic().scale(o.r).translate([o.cx, o.cy]).rotate(o.rot).clipAngle(90).precision(0.4);
    const path = d3.geoPath(proj, g);
    g.save();
    // halo
    M.glow(g, o.cx, o.cy, o.r * 1.5, 0.5, S.glowWarm);
    // ocean
    const oc = g.createRadialGradient(o.cx - o.r * 0.35, o.cy - o.r * 0.4, o.r * 0.1, o.cx, o.cy, o.r);
    oc.addColorStop(0, '#f3e9d6'); oc.addColorStop(0.6, '#d8cdb4'); oc.addColorStop(1, '#a99a83');
    g.fillStyle = oc; g.beginPath(); path({ type: 'Sphere' }); g.fill();
    g.save(); g.beginPath(); path({ type: 'Sphere' }); g.clip();
    g.strokeStyle = 'rgba(140,110,80,0.22)'; g.lineWidth = 1.2; g.beginPath(); path(GEO.grat); g.stroke();
    // land
    g.fillStyle = M.vgrad(g, o.cx - o.r, o.cy - o.r, o.cx + o.r, o.cy + o.r, [[0, '#f2dcae'], [0.5, '#e3c48d'], [1, '#c79e64']]);
    g.beginPath(); path(GEO.land); g.fill();
    g.strokeStyle = 'rgba(120,80,40,0.55)'; g.lineWidth = 1.4; g.stroke();
    const bf = o.bordersFade == null ? 1 : o.bordersFade;
    if (bf > 0) { g.strokeStyle = `rgba(120,80,40,${0.35 * bf})`; g.lineWidth = 1; g.beginPath(); path(GEO.borders); g.stroke(); }
    // highlight countries
    for (const [f, a] of [[GEO.il, o.hlIL || 0], [GEO.me, o.hlME || 0]]) {
      if (a > 0 && f) { g.fillStyle = `rgba(233,120,150,${0.75 * a})`; g.beginPath(); path(f); g.fill(); }
    }
    // shading terminator
    const sh = g.createRadialGradient(o.cx - o.r * 0.4, o.cy - o.r * 0.45, o.r * 0.2, o.cx, o.cy, o.r * 1.02);
    sh.addColorStop(0, 'rgba(255,250,235,0.25)'); sh.addColorStop(0.7, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(90,40,30,0.4)');
    g.fillStyle = sh; g.fillRect(o.cx - o.r, o.cy - o.r, o.r * 2, o.r * 2);
    g.restore();
    // rim
    g.strokeStyle = 'rgba(255,235,200,0.8)'; g.lineWidth = 4; g.beginPath(); path({ type: 'Sphere' }); g.stroke();
    // arc of light (great circle lifted above surface)
    const arcU = o.arc || 0;
    if (arcU > 0) {
      const interp = d3.geoInterpolate(IL, ME);
      const pts = [];
      const N = 80;
      for (let i = 0; i <= N * arcU; i++) {
        const u = i / N;
        const p = proj(interp(u));
        if (!p) continue;
        // lift toward viewer: push away from center
        const lift = Math.sin(u * Math.PI) * o.r * 0.22;
        const dx = p[0] - o.cx, dy = p[1] - o.cy, dl = Math.hypot(dx, dy) || 1;
        pts.push([p[0] + dx / dl * lift, p[1] + dy / dl * lift - lift * 0.6]);
      }
      g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.lineJoin = 'round';
      for (const [lw, col, dash] of [[22, 'rgba(255,170,90,0.15)', []], [10, 'rgba(255,205,130,0.4)', []], [4, 'rgba(255,248,220,1)', [18, 14]]]) {
        g.setLineDash(dash); g.lineDashOffset = -lt * 60;
        g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      }
      g.setLineDash([]);
      const head = pts[pts.length - 1];
      if (head && arcU < 1) { M.glow(g, head[0], head[1], 70, 1, S.glowGold); M.spr(g, S.sparkle, head[0], head[1], 70, 1, lt * 2); }
      g.restore();
    }
    // pins + labels
    const pins = [[IL, 'ישראל', o.pinIL || 0], [ME, 'מונטנגרו', o.pinME || 0]];
    for (const [ll, name, a] of pins) {
      if (a <= 0) continue;
      const p = proj(ll); if (!p) continue;
      const sc = easeOutBack(clamp(a)) * (o.pinScale || 1);
      g.save(); g.translate(p[0], p[1]);
      M.glow(g, 0, 0, 60 * sc, 0.9 * clamp(a), S.glowGold);
      g.scale(sc, sc);
      g.fillStyle = '#c9405f'; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-26, -34, -22, -66, 0, -66); g.bezierCurveTo(22, -66, 26, -34, 0, 0); g.fill();
      g.fillStyle = '#fff4e6'; g.beginPath(); g.arc(0, -46, 9, 0, TAU); g.fill();
      // label tag
      g.font = `44px ${M.FONT.title}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
      const tw = g.measureText(name).width + 40;
      const ly = -110;
      M.rrect(g, -tw / 2, ly - 32, tw, 64, 22); g.fillStyle = 'rgba(255,240,236,0.95)'; g.fill();
      g.strokeStyle = '#e9a3ae'; g.lineWidth = 3; g.stroke();
      g.fillStyle = M.C.ink; g.fillText(name, 0, ly + 2);
      g.restore();
    }
    g.restore();
  };
  SC.globe = function (g, lt, dur, X) {
    const p = lt / dur;
    // background: warm cosmic sunset
    g.fillStyle = M.vgrad(g, 0, 0, 0, H, [[0, '#f0b9bf'], [0.5, '#f8d6c8'], [1, '#f3c0b8']]); g.fillRect(0, 0, W, H);
    M.bokehField(g, lt, 16, 1, 11, 'pink');
    const lam = lerp(-6, -27, ease(p)), phi = lerp(-30, -38, ease(p));
    const r = lerp(520, 640, ease(p));
    M.globe(g, { cx: W / 2, cy: H * 0.5, r, rot: [lam, phi, -8], arc: inv(dur * 0.25, dur * 0.8, lt), pinIL: inv(0.4, 1.4, lt), pinME: inv(dur * 0.75, dur * 0.85, lt), hlIL: inv(0.6, 1.6, lt), hlME: inv(dur * 0.75, dur * 0.9, lt) }, lt);
    M.goldDust(g, lt, 40, 0.8, 12);
    // map-paper edges in foreground
    M.flowerCluster(g, 40, 1820, 1.5, lt, 13, { peony: true, n: 12 });
    M.flowerCluster(g, 1040, 1860, 1.4, lt, 17, { peony: true, n: 12 });
  };
  // reprise: "friendship without borders" – borders dissolve, many hearts orbit
  SC.borders = function (g, lt, dur, X) {
    const p = lt / dur;
    g.fillStyle = M.vgrad(g, 0, 0, 0, H, [[0, '#eeb0bb'], [0.55, '#f7d3c6'], [1, '#f4c4b8']]); g.fillRect(0, 0, W, H);
    M.bokehField(g, lt, 20, 1, 21, 'pink');
    const r = 600 + Math.sin(lt * 0.5) * 10;
    M.globe(g, { cx: W / 2, cy: H * 0.5, r, rot: [-27 + Math.sin(lt * 0.3) * 4 - p * 8, -37, -8], arc: 1, pinIL: 1, pinME: 1, hlIL: 1, hlME: 1, bordersFade: 1 - inv(dur * 0.2, dur * 0.6, lt), pinScale: 0.85 }, lt);
    // heart orbit
    for (let i = 0; i < 10; i++) {
      const a = lt * 0.6 + i * TAU / 10;
      const x = W / 2 + Math.cos(a) * 700, y = H * 0.5 + Math.sin(a) * 260;
      const front = Math.sin(a) > 0;
      g.save(); g.globalAlpha = front ? 0.95 : 0.45;
      g.fillStyle = i % 2 ? '#f6d58a' : '#f19ab6'; M.heartPath(g, x, y, front ? 44 : 30); g.fill(); g.restore();
    }
    M.goldDust(g, lt, 50, 0.9, 22);
    M.petals(g, lt, 18, 0.8, 23);
  };

  // ============================================================ 3. houses
  function house(g, x, y, s, o = {}) {
    const door = clamp(o.door || 0), lights = o.lights == null ? 1 : o.lights;
    g.save(); g.translate(x, y); g.scale(s, s);
    if (o.mirror) g.scale(-1, 1);
    // body
    g.fillStyle = M.vgrad(g, -170, 0, 170, 0, [[0, '#f6e2cf'], [0.5, '#fff1e3'], [1, '#ead0ba']]);
    g.fillRect(-170, -260, 340, 260);
    // second floor gable
    g.fillStyle = M.vgrad(g, 0, -460, 0, -260, [[0, '#fff3e6'], [1, '#f1dbc6']]);
    g.beginPath(); g.moveTo(-120, -260); g.lineTo(-120, -360); g.lineTo(0, -460); g.lineTo(120, -360); g.lineTo(120, -260); g.fill();
    // roofs
    g.fillStyle = M.vgrad(g, 0, -480, 0, -250, [[0, '#d9828e'], [1, '#b85d6c']]);
    g.beginPath(); g.moveTo(-200, -250); g.lineTo(-130, -330); g.lineTo(130, -330); g.lineTo(200, -250); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-145, -350); g.lineTo(0, -485); g.lineTo(145, -350); g.lineTo(125, -345); g.lineTo(0, -460); g.lineTo(-125, -345); g.closePath(); g.fill();
    // roof tiles hint
    g.strokeStyle = 'rgba(255,220,220,0.3)'; g.lineWidth = 2;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(-200 + i * 18, -250 - i * 20); g.lineTo(200 - i * 18, -250 - i * 20); g.stroke(); }
    // chimney
    g.fillStyle = '#c8737f'; g.fillRect(70, -470, 34, 70);
    // windows
    const win = (wx, wy, ww, wh) => {
      g.fillStyle = '#fff6ea'; g.fillRect(wx - 6, wy - 6, ww + 12, wh + 12);
      const lg = g.createLinearGradient(0, wy, 0, wy + wh);
      lg.addColorStop(0, `rgba(255,${200 + 40 * lights | 0},120,1)`); lg.addColorStop(1, `rgba(255,${170 + 30 * lights | 0},90,1)`);
      g.fillStyle = lights > 0.05 ? lg : '#c9a99a'; g.fillRect(wx, wy, ww, wh);
      g.strokeStyle = '#fff6ea'; g.lineWidth = 5; g.beginPath(); g.moveTo(wx + ww / 2, wy); g.lineTo(wx + ww / 2, wy + wh); g.moveTo(wx, wy + wh / 2); g.lineTo(wx + ww, wy + wh / 2); g.stroke();
      if (lights > 0) M.glow(g, wx + ww / 2, wy + wh / 2, ww * 1.4, 0.45 * lights, S.glowWarm);
      // shutters
      g.fillStyle = '#e8a6b0'; g.fillRect(wx - 26, wy - 4, 18, wh + 8); g.fillRect(wx + ww + 8, wy - 4, 18, wh + 8);
      // flower box
      g.fillStyle = '#c98f6a'; g.fillRect(wx - 10, wy + wh + 6, ww + 20, 14);
      for (let i = 0; i < 5; i++) M.spr(g, S.blossom[i % 4], wx + i * ww / 4, wy + wh + 2, 26);
    };
    win(-140, -200, 70, 90); win(70, -200, 70, 90); win(-35, -400, 70, 80);
    // door
    g.fillStyle = '#7a3a2a'; g.fillRect(-46, -150, 92, 150);
    if (door > 0) { M.glow(g, 0, -70, 160 * door, 0.9 * door, S.glowWarm); g.fillStyle = `rgba(255,220,150,${door})`; g.fillRect(-42, -146, 84, 146); }
    g.save(); g.translate(-46, -150); g.scale(Math.cos(door * 1.2), 1);
    g.fillStyle = M.vgrad(g, 0, 0, 92, 0, [[0, '#c78a5a'], [1, '#a46a40']]); g.fillRect(0, 0, 92, 150);
    g.strokeStyle = 'rgba(80,40,20,0.4)'; g.lineWidth = 3; g.strokeRect(12, 14, 68, 50); g.strokeRect(12, 78, 68, 58);
    g.fillStyle = '#e9c46a'; g.beginPath(); g.arc(78, 80, 5, 0, TAU); g.fill();
    g.restore();
    // mezuzah on right doorpost (from viewer)
    g.fillStyle = '#d9a441'; g.save(); g.translate(56, -110); g.rotate(-0.35); g.fillRect(-4, -18, 8, 36); g.restore();
    // porch
    g.fillStyle = '#f3e1cf'; g.fillRect(-190, 0, 380, 18);
    g.strokeStyle = '#fff8ee'; g.lineWidth = 5;
    for (let i = 0; i < 13; i++) { const px = -185 + i * 30; if (Math.abs(px) < 60) continue; g.beginPath(); g.moveTo(px, 0); g.lineTo(px, -50); g.stroke(); }
    g.beginPath(); g.moveTo(-190, -50); g.lineTo(-60, -50); g.moveTo(60, -50); g.lineTo(190, -50); g.stroke();
    g.restore();
  }
  M.house = house;
  function gardenScene(g, lt, sep, doors, zoom, camY, t) {
    sunsetSky(g, lt, { sunY: H * 0.33, sunR: 60, top: '#f4b6c0', mid: '#fbd8c9' });
    cloudLayer(g, lt, 150, 0.7, 10, 0.8, 1, 3);
    g.save();
    camera(g, W / 2, camY, zoom);
    mountains(g, 860, 160, 'rgba(225,160,170,0.6)', 2);
    // trees behind
    for (let i = 0; i < 6; i++) M.flowerCluster(g, -40 + i * 230, 780 + rnd(i) * 40, 1.5, lt, 40 + i * 5, { n: 14 });
    // lawn
    g.fillStyle = M.vgrad(g, 0, 860, 0, 1900, [[0, '#b9cf8f'], [1, '#7fa766']]); g.fillRect(-300, 860, W + 600, 1400);
    // path between houses
    g.fillStyle = '#efd9c3';
    g.beginPath(); g.moveTo(W / 2 - sep * 0.75, 1060); g.quadraticCurveTo(W / 2, 1000, W / 2 + sep * 0.75, 1060);
    g.lineTo(W / 2 + 140, 1900); g.lineTo(W / 2 - 140, 1900); g.closePath(); g.fill();
    g.fillStyle = '#e4c8ad';
    for (let i = 0; i < 18; i++) { const yy = 1080 + i * 46; const ww = 30 + i * 4; g.beginPath(); g.ellipse(W / 2 + Math.sin(i * 1.7) * 30, yy, ww, 8 + i * 0.6, 0, 0, TAU); g.fill(); }
    // houses
    house(g, W / 2 - sep, 1060, 1, { door: doors, lights: 1 });
    house(g, W / 2 + sep, 1060, 1, { door: doors, lights: 1, mirror: true });
    // fences + flowers
    for (const sd of [-1, 1]) {
      g.strokeStyle = '#fff8ee'; g.lineWidth = 6;
      for (let i = 0; i < 8; i++) { const fx = W / 2 + sd * (sep + 80 + i * 26); g.beginPath(); g.moveTo(fx, 1120); g.lineTo(fx, 1070); g.stroke(); }
    }
    // glowing heart between
    M.neonHeart(g, W / 2, 860, 130, 0.9, 1, 5);
    M.flowerCluster(g, W / 2 - sep - 200, 1150, 1.1, lt, 61, { peony: true });
    M.flowerCluster(g, W / 2 + sep + 200, 1150, 1.1, lt, 65, { peony: true });
    for (let i = 0; i < 6; i++) M.flowerCluster(g, W / 2 + (i % 2 ? 1 : -1) * (180 + (i >> 1) * 40), 1250 + (i >> 1) * 170, 0.7, lt, 80 + i, { n: 6 });
    g.restore();
  }
  SC.houses = function (g, lt, dur, X) {
    const p = lt / dur;
    gardenScene(g, lt, 290, inv(dur * 0.35, dur * 0.6, lt), 0.92 + ease(p) * 0.28, 1000 + ease(p) * 60);
    M.petals(g, lt, 26, 0.9, 31);
    M.goldDust(g, lt, 30, 0.6, 32);
  };
  SC.wish = function (g, lt, dur, X) {
    const p = ease(inv(0.5, dur * 0.85, lt));
    gardenScene(g, lt, lerp(330, 205, p), 1, 0.95 + p * 0.1, 1010);
    M.neonHeart(g, W / 2, 700, 300, p, p, 7);
    M.petals(g, lt, 30, 0.9, 41);
    M.goldDust(g, lt, 50, 0.9, 42);
  };

  // ============================================================ 4. coffee
  function cup(g, x, y, s, label, t, seed) {
    g.save(); g.translate(x, y); g.scale(s, s);
    // saucer
    g.fillStyle = M.vgrad(g, -200, 0, 200, 0, [[0, '#f0c3cb'], [0.5, '#fff1f2'], [1, '#e5aab5']]);
    g.beginPath(); g.ellipse(0, 150, 220, 60, 0, 0, TAU); g.fill();
    g.strokeStyle = '#d9a441'; g.lineWidth = 4; g.beginPath(); g.ellipse(0, 150, 200, 52, 0, 0, TAU); g.stroke();
    // handle
    g.strokeStyle = '#f2bcc7'; g.lineWidth = 26;
    g.beginPath(); g.ellipse(150, 30, 60, 70, 0, -1.2, 1.3); g.stroke();
    g.strokeStyle = '#d9a441'; g.lineWidth = 4; g.beginPath(); g.ellipse(150, 30, 74, 84, 0, -1.1, 1.2); g.stroke();
    // body
    g.fillStyle = M.vgrad(g, -150, 0, 150, 0, [[0, '#eeb3bf'], [0.35, '#fde2e6'], [0.7, '#f7c6cf'], [1, '#d995a3']]);
    g.beginPath(); g.moveTo(-160, -70); g.bezierCurveTo(-160, 60, -110, 140, 0, 140); g.bezierCurveTo(110, 140, 160, 60, 160, -70); g.closePath(); g.fill();
    // rim + coffee top
    g.fillStyle = '#fff4f3'; g.beginPath(); g.ellipse(0, -70, 160, 42, 0, 0, TAU); g.fill();
    g.fillStyle = M.vgrad(g, 0, -100, 0, -40, [[0, '#c48a5e'], [1, '#9b6440']]); g.beginPath(); g.ellipse(0, -66, 142, 32, 0, 0, TAU); g.fill();
    // latte heart
    g.save(); g.translate(0, -66); g.scale(1, 0.25); g.fillStyle = '#fbe9d6'; M.heartPath(g, 0, 0, 120); g.fill(); g.restore();
    g.strokeStyle = '#d9a441'; g.lineWidth = 5; g.beginPath(); g.ellipse(0, -70, 160, 42, 0, 0, TAU); g.stroke();
    // label
    g.fillStyle = M.C.bordeaux; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
    g.font = `64px ${M.FONT.title}`;
    label.forEach((l, i) => g.fillText(l, 0, 10 + i * 66 - (label.length - 1) * 33));
    g.restore();
    // steam
    steam(g, x, y - 100 * s, s, t, seed);
  }
  function steam(g, x, y, s, t, seed) {
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const off = (k - 1) * 50 * s;
      g.beginPath();
      for (let i = 0; i <= 40; i++) {
        const u = i / 40;
        const px = x + off + Math.sin(u * 7 - t * 2.2 + k * 2 + seed) * 28 * s * (0.3 + u) + noise1(u * 3 - t + k) * 18 * s;
        const py = y - u * 420 * s;
        i ? g.lineTo(px, py) : g.moveTo(px, py);
      }
      const gr = g.createLinearGradient(0, y, 0, y - 420 * s);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.2, 'rgba(255,250,245,0.35)'); gr.addColorStop(1, 'rgba(255,250,245,0)');
      g.strokeStyle = gr; g.lineWidth = 26 * s; g.stroke();
      g.lineWidth = 10 * s; g.stroke();
    }
    g.restore();
  }
  function cookie(g, x, y, r, seed) {
    g.save(); g.translate(x, y);
    g.fillStyle = M.vgrad(g, 0, -r, 0, r, [[0, '#e9b878'], [1, '#c08546']]);
    g.beginPath(); g.ellipse(0, 0, r, r * 0.55, 0, 0, TAU); g.fill();
    g.fillStyle = '#5a3020';
    for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse((rnd(seed + i) - 0.5) * r * 1.3, (rnd(seed + i * 3) - 0.5) * r * 0.6, r * 0.12, r * 0.08, 0, 0, TAU); g.fill(); }
    g.restore();
  }
  SC.coffee = function (g, lt, dur, X) {
    const p = lt / dur;
    const orb = Math.sin(lerp(-0.6, 0.6, ease(p)));
    g.fillStyle = M.vgrad(g, 0, 0, 0, H, [[0, '#f5c9c4'], [0.55, '#fbe2d4'], [1, '#e9bfb0']]); g.fillRect(0, 0, W, H);
    // garden bokeh background
    M.bokehField(g, lt, 24, 1.3, 51);
    for (let i = 0; i < 5; i++) M.flowerCluster(g, 100 + i * 220 - orb * 80, 520 + rnd(i) * 80, 1.2, lt, 90 + i, { n: 10 });
    // table
    g.save(); g.translate(W / 2, 1300); g.scale(1, 1);
    g.fillStyle = M.vgrad(g, 0, -120, 0, 400, [[0, '#fff7ef'], [1, '#e8cbb8']]);
    g.beginPath(); g.ellipse(0, 0, 720, 260, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; g.beginPath(); g.arc(Math.cos(a) * 690, Math.sin(a) * 245 + 8, 12, 0, TAU); g.fill(); }
    g.restore();
    // cookies plate & flowers move with parallax (fake orbit)
    cookie(g, W / 2 + 330 + orb * 160, 1460, 60, 1); cookie(g, W / 2 + 420 + orb * 160, 1420, 52, 2); cookie(g, W / 2 + 380 + orb * 160, 1500, 56, 3);
    cookie(g, W / 2 - 400 + orb * 160, 1480, 54, 4); cookie(g, W / 2 - 330 + orb * 160, 1520, 50, 5);
    const sep = 230 * Math.cos(orb * 0.6);
    const back = orb > 0 ? 1 : -1;
    const cups = [[W / 2 + sep + orb * 40, ['אני', 'כאן'], 1], [W / 2 - sep + orb * 40, ['את', 'שם'], 2]];
    if (back < 0) cups.reverse();
    for (const [cx, lab, sd] of cups) cup(g, cx, 1180, 0.95 - (sd === 1 ? orb : -orb) * 0.05, lab, lt, sd * 3);
    // hearts rising from steam meet in the middle
    const hm = inv(dur * 0.3, dur * 0.6, lt);
    M.neonHeart(g, W / 2, 640, 220, hm, hm, 6);
    M.flowerCluster(g, 60, 1800, 1.5, lt, 101, { peony: true, n: 12 });
    M.flowerCluster(g, 1020, 1760, 1.5, lt, 105, { peony: true, n: 12 });
    M.goldDust(g, lt, 40, 0.7, 52);
  };

  // ============================================================ 5. phone
  const BUBBLES = [
    { side: 'r', text: 'רגע, את לא מבינה מה קרה...' },
    { side: 'l', voice: true },
    { side: 'r', text: 'יש לך דקה?' },
    { side: 'l', text: 'תמיד! 💗' },
    { side: 'r', text: 'חייבת לספר לך!' },
    { side: 'l', voice: true },
    { side: 'r', text: '😂😂😂' },
  ];
  function knit(g) {
    if (!S.knit) {
      const c = M.mk(120, 120), k = c.getContext('2d');
      k.fillStyle = '#f2c4bb'; k.fillRect(0, 0, 120, 120);
      for (let y = 0; y < 120; y += 20) for (let x = 0; x < 120; x += 30) {
        for (const sd of [-1, 1]) {
          k.fillStyle = M.vgrad(k, x, y, x, y + 20, [[0, '#fbe0d8'], [1, '#e2a69c']]);
          k.save(); k.translate(x + 15 + sd * 7, y + 10); k.rotate(sd * 0.5);
          k.beginPath(); k.ellipse(0, 0, 7, 13, 0, 0, TAU); k.fill(); k.restore();
        }
      }
      S.knit = c;
    }
    g.save(); g.fillStyle = g.createPattern(S.knit, 'repeat'); g.fillRect(-200, -200, W + 400, H + 400); g.restore();
  }
  SC.phone = function (g, lt, dur, X) {
    const p = lt / dur;
    g.save();
    camera(g, W / 2, H / 2, 1.05 + p * 0.08, -0.04 + p * 0.03);
    knit(g);
    M.glow(g, W * 0.7, H * 0.2, 900, 0.5, S.glowWarm);
    // phone
    const px = W / 2, py = 1000, pw = 600, ph = 1180;
    g.save(); g.translate(px, py); g.rotate(-0.06 + Math.sin(lt * 0.5) * 0.01);
    g.shadowColor = 'rgba(110,40,50,0.45)'; g.shadowBlur = 60; g.shadowOffsetY = 30;
    M.rrect(g, -pw / 2, -ph / 2, pw, ph, 80); g.fillStyle = M.vgrad(g, -pw / 2, 0, pw / 2, 0, [[0, '#e9a3ae'], [0.5, '#f7c9d1'], [1, '#d98a9c']]); g.fill();
    g.shadowColor = 'transparent';
    M.rrect(g, -pw / 2 + 18, -ph / 2 + 18, pw - 36, ph - 36, 64); g.fillStyle = '#fff6f5'; g.fill();
    // header
    g.fillStyle = '#fbe3e6'; M.rrect(g, -pw / 2 + 18, -ph / 2 + 18, pw - 36, 140, 64); g.fill(); g.fillRect(-pw / 2 + 18, -ph / 2 + 100, pw - 36, 58);
    g.fillStyle = '#2b1218'; M.rrect(g, -70, -ph / 2 + 34, 140, 34, 17); g.fill();
    g.fillStyle = '#e48fa4'; g.beginPath(); g.arc(pw / 2 - 90, -ph / 2 + 118, 30, 0, TAU); g.fill();
    g.fillStyle = '#fff'; M.heartPath(g, pw / 2 - 90, -ph / 2 + 118, 30); g.fill();
    g.fillStyle = M.C.ink; g.font = `40px ${M.FONT.title}`; g.textAlign = 'right'; g.direction = 'rtl'; g.textBaseline = 'middle';
    g.fillText('מושקי 💗', pw / 2 - 140, -ph / 2 + 118);
    // bubbles
    g.save(); M.rrect(g, -pw / 2 + 18, -ph / 2 + 160, pw - 36, ph - 200, 50); g.clip();
    const n = BUBBLES.length;
    const per = dur * 0.82 / n;
    let y = -ph / 2 + 200;
    const shown = [];
    for (let i = 0; i < n; i++) {
      const a = lt - 0.3 - i * per;
      if (a < 0) break;
      shown.push([i, a]);
    }
    // scroll so last bubble visible
    const bh = 120;
    const scroll = Math.max(0, shown.length * bh - (ph - 330));
    y -= scroll;
    for (const [i, a] of shown) {
      const b = BUBBLES[i];
      const sp = clamp(spring(a, 1.6, 6));
      const right = b.side === 'r';
      g.font = `40px ${M.FONT.serif}`;
      const tw = b.voice ? 300 : Math.min(420, g.measureText(b.text).width + 60);
      const bx = right ? pw / 2 - 50 - tw : -pw / 2 + 50;
      g.save(); g.translate(bx + (right ? tw : 0), y + 45); g.scale(sp, sp); g.translate(-(bx + (right ? tw : 0)), -(y + 45));
      M.rrect(g, bx, y, tw, 90, 40);
      g.fillStyle = right ? '#f7c3cf' : '#ffffff'; g.fill();
      g.strokeStyle = 'rgba(217,164,65,0.6)'; g.lineWidth = 2; g.stroke();
      if (b.voice) {
        g.fillStyle = '#c9405f'; g.beginPath(); g.arc(bx + tw - 46, y + 45, 22, 0, TAU); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.moveTo(bx + tw - 40, y + 45); g.lineTo(bx + tw - 52, y + 35); g.lineTo(bx + tw - 52, y + 55); g.fill();
        const prog = clamp(a / 2);
        for (let k = 0; k < 22; k++) {
          const hh = 10 + Math.abs(Math.sin(k * 1.9 + i)) * 40 * (k / 22 < prog ? 0.6 + 0.4 * Math.sin(lt * 10 + k) : 0.5);
          g.fillStyle = k / 22 < prog ? '#c9405f' : '#e7b0bc';
          g.fillRect(bx + tw - 90 - k * 9, y + 45 - hh / 2, 5, hh);
        }
      } else {
        g.fillStyle = M.C.ink; g.textAlign = 'center'; g.fillText(b.text, bx + tw / 2, y + 47);
      }
      g.restore();
      y += bh;
    }
    // typing dots
    const dots = (lt * 2) % 1;
    g.fillStyle = '#ffffff'; M.rrect(g, -pw / 2 + 50, y, 120, 70, 35); g.fill();
    for (let k = 0; k < 3; k++) { g.fillStyle = `rgba(201,64,95,${0.3 + 0.7 * Math.max(0, Math.sin((lt * 6 - k) ))})`; g.beginPath(); g.arc(-pw / 2 + 80 + k * 30, y + 35, 9, 0, TAU); g.fill(); }
    g.restore();
    g.restore();
    // floating hearts rising
    for (let i = 0; i < 14; i++) {
      const k = (lt * 0.25 + rnd(i * 5)) % 1;
      const x = 120 + rnd(i) * 840 + Math.sin(lt * 2 + i) * 30, yy = 1700 - k * 1500;
      g.save(); g.globalAlpha = Math.sin(k * Math.PI) * 0.85; g.fillStyle = i % 3 ? '#f19ab6' : '#f6d58a';
      M.heartPath(g, x, yy, 30 + rnd(i * 3) * 40); g.fill(); g.restore();
    }
    g.restore();
    M.goldDust(g, lt, 30, 0.6, 61);
  };

  // ============================================================ 6. girls on swings
  function girlBack(g, x, y, s, hair, dress, t, seed) {
    // modest girl seen from behind: long sleeves, dress below knee, tights, hair in braid/bow
    g.save(); g.translate(x, y); g.scale(s, s);
    // legs (tights) & shoes
    g.fillStyle = '#f3e3dc';
    g.fillRect(-26, 70, 18, 70); g.fillRect(8, 70, 18, 70);
    g.fillStyle = '#c9405f'; M.rrect(g, -30, 136, 26, 16, 7); g.fill(); M.rrect(g, 4, 136, 26, 16, 7); g.fill();
    // dress
    g.fillStyle = M.vgrad(g, -70, 0, 70, 0, [[0, dress[1]], [0.5, dress[0]], [1, dress[1]]]);
    g.beginPath(); g.moveTo(-36, -70); g.lineTo(36, -70); g.bezierCurveTo(50, 0, 70, 50, 74, 96); g.quadraticCurveTo(0, 110, -74, 96); g.bezierCurveTo(-70, 50, -50, 0, -36, -70); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-72, 90); g.quadraticCurveTo(0, 104, 72, 90); g.stroke();
    // bow at back
    g.fillStyle = '#fff4f2'; g.beginPath(); g.ellipse(-16, -10, 18, 10, -0.3, 0, TAU); g.ellipse(16, -10, 18, 10, 0.3, 0, TAU); g.fill();
    // sleeves (arms raised to hold ropes)
    g.strokeStyle = dress[0]; g.lineWidth = 22; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-30, -60); g.lineTo(-52, -120); g.moveTo(30, -60); g.lineTo(52, -120); g.stroke();
    g.fillStyle = '#f6d6c6'; g.beginPath(); g.arc(-54, -128, 10, 0, TAU); g.arc(54, -128, 10, 0, TAU); g.fill();
    // head (back of head: hair)
    g.fillStyle = M.vgrad(g, -40, -150, 40, -70, [[0, hair[0]], [1, hair[1]]]);
    g.beginPath(); g.arc(0, -112, 40, 0, TAU); g.fill();
    // braid
    const sw = Math.sin(t * 2 + seed) * 6;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(sw * i / 5, -72 + i * 18, 12 - i, 11, 0, 0, TAU); g.fill(); }
    g.fillStyle = '#f19ab6'; g.beginPath(); g.ellipse(-10 + sw, -22, 12, 7, -0.4, 0, TAU); g.ellipse(10 + sw, -22, 12, 7, 0.4, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,230,190,0.35)'; g.beginPath(); g.arc(-12, -126, 16, 0, TAU); g.fill();
    g.restore();
  }
  M.girlBack = girlBack;
  function bicycle(g, x, y, s, t, speed, col) {
    g.save(); g.translate(x, y); g.scale(s, s);
    const wr = 60, rot = t * speed;
    for (const wx of [-90, 90]) {
      g.strokeStyle = '#7a4a3a'; g.lineWidth = 8; g.beginPath(); g.arc(wx, 0, wr, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(122,74,58,0.6)'; g.lineWidth = 2;
      for (let k = 0; k < 8; k++) { const a = rot + k * Math.PI / 8; g.beginPath(); g.moveTo(wx - Math.cos(a) * wr, -Math.sin(a) * wr); g.lineTo(wx + Math.cos(a) * wr, Math.sin(a) * wr); g.stroke(); }
    }
    g.strokeStyle = col; g.lineWidth = 10; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-90, 0); g.lineTo(-20, -80); g.lineTo(60, -80); g.lineTo(90, 0); g.moveTo(-20, -80); g.lineTo(0, 0); g.lineTo(60, -80); g.moveTo(-90, 0); g.lineTo(0, 0); g.stroke();
    g.beginPath(); g.moveTo(60, -80); g.lineTo(70, -120); g.lineTo(100, -124); g.stroke();
    g.fillStyle = '#7a4a3a'; M.rrect(g, -50, -100, 60, 14, 7); g.fill();
    // basket with flowers
    g.fillStyle = '#d7a86e'; M.rrect(g, 80, -150, 70, 48, 8); g.fill();
    g.strokeStyle = '#b98a50'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(84 + i * 15, -150); g.lineTo(84 + i * 15, -102); g.stroke(); }
    for (let i = 0; i < 4; i++) M.spr(g, S.blossom[i], 92 + i * 16, -156 - (i % 2) * 10, 34);
    // pedals
    g.strokeStyle = '#7a4a3a'; g.lineWidth = 5; g.beginPath(); g.moveTo(Math.cos(rot) * 22, Math.sin(rot) * 22); g.lineTo(-Math.cos(rot) * 22, -Math.sin(rot) * 22); g.stroke();
    g.restore();
  }
  function swingSet(g, x, y, t, girls) {
    const top = y - 620, legW = 360;
    g.save();
    g.strokeStyle = M.vgrad(g, 0, top, 0, y, [[0, '#f0a0b0'], [1, '#d97a90']]); g.lineWidth = 26; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x - legW - 60, y); g.lineTo(x - legW + 40, top); g.lineTo(x - legW + 140, y); g.stroke();
    g.beginPath(); g.moveTo(x + legW - 140, y); g.lineTo(x + legW - 40, top); g.lineTo(x + legW + 60, y); g.stroke();
    g.beginPath(); g.moveTo(x - legW + 30, top); g.lineTo(x + legW - 30, top); g.stroke();
    // two swings in sync
    const ang = Math.sin(t * 2.0) * 0.38;
    for (const [i, sx] of [[0, x - 170], [1, x + 170]]) {
      g.save(); g.translate(sx, top); g.rotate(ang);
      g.strokeStyle = '#e8d2b8'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(-70, 0); g.lineTo(-70, 470); g.moveTo(70, 0); g.lineTo(70, 470); g.stroke();
      g.fillStyle = '#e9a3ae'; M.rrect(g, -90, 462, 180, 22, 10); g.fill();
      if (girls) girlBack(g, 0, 400, 1.05, i ? ['#b07850', '#7a4a2a'] : ['#8a5a3a', '#5a3420'], i ? ['#f7c3cf', '#e99aab'] : ['#fbd7de', '#eeaab8'], t, i * 3);
      g.restore();
    }
    g.restore();
  }
  SC.girls = function (g, lt, dur, X) {
    const p = lt / dur;
    sunsetSky(g, lt, { sunY: H * 0.36, top: '#f3b0bd', mid: '#fbd3c6' });
    cloudLayer(g, lt, 200, 0.7, 12, 0.7, 2, 3);
    g.save();
    camera(g, W / 2 + Math.sin(p * Math.PI) * 30, 1050, 0.98 + ease(p) * 0.12);
    for (let i = 0; i < 6; i++) M.flowerCluster(g, -60 + i * 230, 760 + rnd(i * 4) * 50, 1.6, lt, 120 + i * 5, { n: 14 });
    g.fillStyle = M.vgrad(g, 0, 880, 0, 1900, [[0, '#bcd294'], [1, '#86ab6a']]); g.fillRect(-300, 880, W + 600, 1400);
    swingSet(g, W / 2, 1300, lt, true);
    // path & bicycles riding side by side
    g.fillStyle = '#efd9c3'; g.fillRect(-300, 1480, W + 600, 120);
    const bx = ((lt * 130) % (W + 900)) - 450;
    bicycle(g, bx, 1560, 0.95, lt, -5, '#f19ab6');
    bicycle(g, bx - 360, 1560, 0.95, lt, -5, '#f7c3cf');
    // backpacks & ball
    backpack(g, 120, 1440, 0.8, '#f4b6c2'); backpack(g, 230, 1450, 0.75, '#fbd0d8');
    const ballX = 900 + Math.sin(lt * 1.3) * 60;
    g.save(); g.translate(ballX, 1440); g.rotate(Math.sin(lt * 1.3) * 2);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 40, 0, TAU); g.fill();
    g.fillStyle = '#e9a3ae'; for (let k = 0; k < 5; k++) { const a = k * TAU / 5; g.beginPath(); g.arc(Math.cos(a) * 26, Math.sin(a) * 26, 10, 0, TAU); g.fill(); }
    g.restore();
    M.flowerCluster(g, -20, 1750, 1.6, lt, 131, { peony: true, n: 12 });
    M.flowerCluster(g, 1100, 1760, 1.6, lt, 137, { peony: true, n: 12 });
    g.restore();
    M.petals(g, lt, 26, 0.9, 71);
    M.goldDust(g, lt, 40, 0.7, 72);
  };
  function backpack(g, x, y, s, col) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.fillStyle = M.vgrad(g, -70, 0, 70, 0, [[0, col], [0.5, '#fff0f2'], [1, col]]);
    M.rrect(g, -70, -110, 140, 170, 40); g.fill();
    g.fillStyle = col; M.rrect(g, -50, -10, 100, 60, 18); g.fill();
    g.strokeStyle = '#d9a441'; g.lineWidth = 3; g.beginPath(); g.moveTo(-50, 10); g.lineTo(50, 10); g.stroke();
    g.fillStyle = '#fff'; M.heartPath(g, 0, 28, 24); g.fill();
    g.strokeStyle = col; g.lineWidth = 10; g.beginPath(); g.arc(0, -110, 30, Math.PI, 0); g.stroke();
    g.restore();
  }

  // ============================================================ 7. next generation
  function bracelet(g, x, y, r, cols, t, seed) {
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU + t * 0.2;
      const bx = x + Math.cos(a) * r, by = y + Math.sin(a) * r * 0.45;
      const gr = g.createRadialGradient(bx - 4, by - 4, 1, bx, by, 12);
      gr.addColorStop(0, '#fff'); gr.addColorStop(1, cols[i % cols.length]);
      g.fillStyle = gr; g.beginPath(); g.arc(bx, by, 11, 0, TAU); g.fill();
    }
    g.fillStyle = '#d9a441'; M.heartPath(g, x, y + r * 0.45 + 16, 30); g.fill();
  }
  function hairClip(g, x, y, s, col) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.fillStyle = col;
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-60, -50, -80, 40, 0, 0); g.bezierCurveTo(80, 40, 60, -50, 0, 0); g.fill();
    g.fillStyle = '#f6d58a'; g.beginPath(); g.arc(0, 0, 12, 0, TAU); g.fill();
    g.restore();
  }
  function drawingPaper(g, x, y, s, rot, seed) {
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s);
    g.fillStyle = '#fffdf8'; g.shadowColor = 'rgba(100,40,40,0.25)'; g.shadowBlur = 12; g.fillRect(-90, -110, 180, 220); g.shadowColor = 'transparent';
    g.lineCap = 'round'; g.lineWidth = 6;
    g.strokeStyle = '#f2b63b'; g.beginPath(); g.arc(50, -60, 22, 0, TAU); g.stroke();
    for (let k = 0; k < 8; k++) { const a = k * TAU / 8; g.beginPath(); g.moveTo(50 + Math.cos(a) * 30, -60 + Math.sin(a) * 30); g.lineTo(50 + Math.cos(a) * 42, -60 + Math.sin(a) * 42); g.stroke(); }
    g.strokeStyle = '#e9789a'; M.heartPath(g, -20, 10, 80); g.stroke();
    g.strokeStyle = '#7cb36a'; g.beginPath(); g.moveTo(-80, 90); for (let i = 0; i < 8; i++) g.lineTo(-80 + i * 22, 80 + (i % 2) * 14); g.stroke();
    // two stick-figure girls holding hands (child's drawing)
    g.strokeStyle = '#c9405f'; g.lineWidth = 4;
    for (const fx of [-50, 0]) { g.beginPath(); g.arc(fx, 30, 9, 0, TAU); g.moveTo(fx, 39); g.lineTo(fx - 14, 70); g.lineTo(fx + 14, 70); g.closePath(); g.stroke(); }
    g.beginPath(); g.moveTo(-40, 50); g.lineTo(-10, 50); g.stroke();
    g.restore();
  }
  SC.nextgen = function (g, lt, dur, X) {
    const p = lt / dur;
    g.fillStyle = M.vgrad(g, 0, 0, 0, H, [[0, '#f7d3cf'], [1, '#efbdb6']]); g.fillRect(0, 0, W, H);
    M.bokehField(g, lt, 20, 1.2, 81);
    // tablecloth
    g.fillStyle = M.vgrad(g, 0, 500, 0, H, [[0, '#fff3ea'], [1, '#f1d6c8']]); g.fillRect(0, 520, W, H);
    g.strokeStyle = 'rgba(233,163,174,0.35)'; g.lineWidth = 3;
    for (let i = 0; i < 14; i++) { g.beginPath(); g.moveTo(0, 560 + i * 100); g.lineTo(W, 560 + i * 100); g.stroke(); g.beginPath(); g.moveTo(i * 90, 520); g.lineTo(i * 90, H); g.stroke(); }
    const fly = ease(inv(dur * 0.62, dur * 0.92, lt));
    const ribbonU = inv(dur * 0.15, dur * 0.55, lt);
    const target = [W / 2, 1560];
    const items = [
      [300, 760, (gg, x, y) => bracelet(gg, x, y, 70, ['#f7b6c6', '#fff', '#f6d58a'], lt, 1)],
      [780, 760, (gg, x, y) => bracelet(gg, x, y, 70, ['#e98ea5', '#fbe3e1', '#d9a441'], lt, 2)],
      [290, 1010, (gg, x, y) => hairClip(gg, x, y, 1.2, '#f19ab6')],
      [790, 1010, (gg, x, y) => hairClip(gg, x, y, 1.2, '#f7c3cf')],
      [310, 1260, (gg, x, y) => drawingPaper(gg, x, y, 0.95, -0.1, 1)],
      [770, 1260, (gg, x, y) => drawingPaper(gg, x, y, 0.95, 0.1, 2)],
    ];
    // gold ribbon weaving between pairs
    g.save(); g.lineCap = 'round';
    const pts = [];
    for (let i = 0; i <= 120 * ribbonU; i++) {
      const u = i / 120;
      pts.push([W / 2 + Math.sin(u * TAU * 1.5) * 300 * (1 - fly), 700 + u * 640 + (target[1] - 700 - u * 640) * fly]);
    }
    for (const [lw, col] of [[24, 'rgba(196,138,46,0.9)'], [12, '#f6d58a'], [3, '#fff6d0']]) {
      g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    }
    g.restore();
    items.forEach(([x, y, f], i) => {
      const d = clamp(fly * 1.3 - i * 0.05);
      const xx = lerp(x, target[0] + (i % 2 ? 60 : -60), d), yy = lerp(y, target[1] - 60, d) - Math.sin(d * Math.PI) * 200;
      g.save(); g.translate(xx, yy); const sc = 1 - d * 0.6; g.scale(sc, sc); g.rotate(d * (i % 2 ? 1 : -1) * 1.5); g.translate(-xx, -yy);
      f(g, xx, yy + Math.sin(lt * 1.5 + i) * 6 * (1 - d));
      g.restore();
    });
    M.suitcase(g, target[0], target[1] + 80, 0.75, { lid: inv(dur * 0.45, dur * 0.6, lt), innerGlow: fly, bow: false });
    // pair glows
    for (let i = 0; i < 3; i++) M.glow(g, W / 2, 760 + i * 250, 180, 0.4 * ribbonU * (1 - fly), S.glowGold);
    M.goldDust(g, lt, 50, 0.9, 82);
  };

  // ============================================================ 8. shlichut – Montenegro
  function townHouse(g, x, y, w, h, roof, lit) {
    g.fillStyle = M.vgrad(g, x, 0, x + w, 0, [[0, '#f4e2cc'], [1, '#e2c6a9']]); g.fillRect(x, y - h, w, h);
    g.fillStyle = roof; g.beginPath(); g.moveTo(x - 6, y - h); g.lineTo(x + w / 2, y - h - w * 0.35); g.lineTo(x + w + 6, y - h); g.closePath(); g.fill();
    const cols = Math.max(1, Math.floor(w / 26)), rows = Math.max(1, Math.floor(h / 34));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const wx = x + 8 + c * (w - 16) / cols, wy = y - h + 10 + r * 32;
      const on = lit(r * 7 + c);
      g.fillStyle = on > 0.05 ? `rgba(255,${190 + on * 50 | 0},110,${0.6 + on * 0.4})` : 'rgba(120,80,70,0.55)';
      g.fillRect(wx, wy, 10, 14);
      if (on > 0.3) M.glow(g, wx + 5, wy + 7, 22, on * 0.5, S.glowWarm);
    }
  }
  SC.shlichut = function (g, lt, dur, X) {
    const split = dur * 0.58;
    if (lt < split) montenegroWide(g, lt, split, X); else jewishHome(g, lt - split, dur - split, X);
    if (Math.abs(lt - split) < 0.6) { const f = 1 - Math.abs(lt - split) / 0.6; g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgba(255,230,190,${f * 0.8})`; g.fillRect(0, 0, W, H); g.restore(); }
  };
  function montenegroWide(g, lt, dur, X) {
    const p = lt / dur;
    g.save(); camera(g, W / 2, H / 2, 1.02 + p * 0.1);
    sunsetSky(g, lt, { sunX: W * 0.6, sunY: 760, sunR: 80, top: '#e9a6b6', mid: '#f9cdbb', low: '#ffe3c4' });
    cloudLayer(g, lt, 260, 0.6, 6, 0.6, 3, 3);
    // mountains around a bay (Kotor-like)
    mountains(g, 860, 340, '#c99bb0', 1.3, lt);
    mountains(g, 900, 240, '#b88aa0', 4.1, lt);
    mountains(g, 960, 130, '#a77b8e', 7.7, lt);
    // sea with sun glitter
    g.fillStyle = M.vgrad(g, 0, 940, 0, 1500, [[0, '#f5c4b8'], [0.4, '#d7a3b2'], [1, '#a77f98']]); g.fillRect(-100, 940, W + 200, 700);
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 90; i++) {
      const yy = 950 + rnd(i) * 520, spread = 30 + (yy - 950) * 0.5;
      const xx = W * 0.6 + (rnd(i * 3) - 0.5) * spread * 2 + Math.sin(lt * 1.5 + i) * 10;
      const a = 0.3 + 0.7 * Math.max(0, Math.sin(lt * 3 + i * 1.7));
      g.fillStyle = `rgba(255,240,210,${a * 0.6})`; g.fillRect(xx, yy, 14 + rnd(i * 5) * 30, 3);
    }
    g.restore();
    // boats
    for (let i = 0; i < 3; i++) {
      const bx = 200 + i * 300 + Math.sin(lt * 0.4 + i) * 20, by = 1180 + i * 60 + Math.sin(lt * 1.6 + i) * 4;
      g.fillStyle = '#fff6ee'; g.beginPath(); g.moveTo(bx - 50, by); g.lineTo(bx + 50, by); g.lineTo(bx + 34, by + 18); g.lineTo(bx - 34, by + 18); g.fill();
      g.strokeStyle = '#d9a441'; g.lineWidth = 3; g.beginPath(); g.moveTo(bx, by); g.lineTo(bx, by - 70); g.stroke();
      g.fillStyle = 'rgba(255,248,240,0.95)'; g.beginPath(); g.moveTo(bx + 4, by - 66); g.lineTo(bx + 40, by - 8); g.lineTo(bx + 4, by - 8); g.fill();
    }
    // shore town (spreading light from home at center-left)
    const spread = inv(dur * 0.2, dur * 0.95, lt);
    const home = [380, 1560];
    g.fillStyle = '#9fb27a'; g.beginPath(); g.moveTo(-100, 1500); g.quadraticCurveTo(W / 2, 1440, W + 100, 1520); g.lineTo(W + 100, H + 100); g.lineTo(-100, H + 100); g.fill();
    for (let i = 0; i < 16; i++) {
      const hx = -40 + i * 74 + (rnd(i) - 0.5) * 20, hw = 60 + rnd(i * 2) * 40, hh = 70 + rnd(i * 3) * 80;
      const by = 1530 + (i % 3) * 40;
      const dist = Math.hypot(hx - home[0], by - home[1]) / 900;
      const lit = (k) => clamp((spread - dist) * 4 - rnd(i * 10 + k) * 0.6);
      townHouse(g, hx, by, hw, hh, i % 2 ? '#c8645a' : '#d77a68', lit);
    }
    // the home (larger)
    g.save(); g.translate(home[0], home[1] + 150);
    house(g, 0, 0, 0.62, { door: 1, lights: 1 });
    g.restore();
    M.glow(g, home[0], home[1] + 30, 260, 0.7, S.glowWarm);
    // sparks flying out from home
    for (let i = 0; i < 60; i++) {
      const k = ((lt * 0.35 + rnd(i * 7)) % 1);
      const a = -Math.PI * (0.1 + rnd(i) * 0.8);
      const r = k * (500 + rnd(i * 3) * 700);
      const x = home[0] + Math.cos(a) * r * 1.3, y = home[1] - 60 + Math.sin(a) * r * 0.6 + k * k * 200;
      M.spr(g, i % 3 ? S.glowGold : S.sparkle, x, y, (i % 3 ? 18 : 40) * (1 - k * 0.4), Math.sin(k * Math.PI) * clamp(spread * 3), lt, 'lighter');
    }
    flowerBorder(g, lt, 1840, 141, 1.2, true);
    g.restore();
    M.goldDust(g, lt, 40, 0.7, 91);
  }
  function jewishHome(g, lt, dur, X) {
    const p = lt / dur;
    g.save(); camera(g, W / 2, H / 2 + 40, 1.0 + ease(p) * 0.12);
    // interior warm room
    g.fillStyle = M.vgrad(g, 0, 0, 0, H, [[0, '#f3d1bf'], [0.6, '#f8dfcd'], [1, '#e7bfa9']]); g.fillRect(-100, -100, W + 200, H + 200);
    // window to the bay (evening)
    g.save(); g.beginPath(); M.rrect(g, 560, 220, 420, 560, 200); g.clip();
    g.fillStyle = M.vgrad(g, 0, 220, 0, 780, [[0, '#d98fa8'], [0.6, '#f6c2a8'], [1, '#c98fa0']]); g.fillRect(560, 220, 420, 560);
    mountainsClip(g, lt);
    g.restore();
    g.strokeStyle = '#fff3e6'; g.lineWidth = 22; M.rrect(g, 560, 220, 420, 560, 200); g.stroke();
    // bookshelf with sefarim
    g.fillStyle = '#8a5a3a'; g.fillRect(70, 160, 420, 700);
    g.fillStyle = '#6a3f28'; for (let r = 0; r < 4; r++) g.fillRect(70, 160 + r * 175 + 160, 420, 16);
    for (let r = 0; r < 4; r++) {
      let bx = 90;
      for (let k = 0; bx < 470; k++) {
        const bw = 22 + rnd(r * 30 + k) * 18, bh = 120 + rnd(r * 40 + k) * 30;
        const col = ['#5b1f2c', '#2f2a4a', '#6b2a2a', '#3c2d22', '#7a1f35'][(r + k) % 5];
        g.fillStyle = col; g.fillRect(bx, 160 + r * 175 + 160 - bh, bw - 3, bh);
        g.fillStyle = '#d9a441'; g.fillRect(bx + 3, 160 + r * 175 + 160 - bh + 18, bw - 9, 4); g.fillRect(bx + 3, 160 + r * 175 + 160 - 26, bw - 9, 4);
        bx += bw;
      }
    }
    // table with white cloth
    g.fillStyle = '#fffaf2'; g.beginPath(); g.moveTo(-60, 1180); g.lineTo(W + 60, 1180); g.lineTo(W + 160, H + 100); g.lineTo(-160, H + 100); g.fill();
    g.fillStyle = 'rgba(220,190,160,0.35)'; for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(i * 100, 1186, 22, 0, Math.PI); g.fill(); }
    // challah covered
    g.save(); g.translate(560, 1420);
    g.fillStyle = M.vgrad(g, 0, -90, 0, 70, [[0, '#ffffff'], [1, '#ead8c8']]);
    g.beginPath(); g.ellipse(0, 0, 240, 90, 0, 0, TAU); g.fill();
    g.strokeStyle = '#d9a441'; g.lineWidth = 6; g.beginPath(); g.ellipse(0, 0, 220, 78, 0, 0, TAU); g.stroke();
    g.fillStyle = '#c7a14a'; g.font = `56px ${M.FONT.title}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
    g.fillText('שבת קודש', 0, 4);
    g.restore();
    // kiddush cup
    g.save(); g.translate(850, 1380);
    g.fillStyle = M.vgrad(g, -50, 0, 50, 0, [[0, '#c48a2e'], [0.5, '#fbe3a0'], [1, '#a4701f']]);
    g.beginPath(); g.moveTo(-50, -120); g.quadraticCurveTo(-50, -30, 0, -20); g.quadraticCurveTo(50, -30, 50, -120); g.fill();
    g.fillRect(-8, -24, 16, 70); g.beginPath(); g.ellipse(0, 50, 46, 14, 0, 0, TAU); g.fill();
    g.fillStyle = '#7a1f35'; g.beginPath(); g.ellipse(0, -112, 46, 10, 0, 0, TAU); g.fill();
    g.restore();
    // candlesticks with flames
    for (const [cx, sd] of [[200, 0], [330, 1]]) {
      g.save(); g.translate(cx, 1300);
      g.fillStyle = M.vgrad(g, -30, 0, 30, 0, [[0, '#a8a8b0'], [0.5, '#ffffff'], [1, '#8a8a94']]);
      g.beginPath(); g.ellipse(0, 90, 60, 18, 0, 0, TAU); g.fill(); g.fillRect(-10, -80, 20, 170);
      g.beginPath(); g.ellipse(0, -80, 34, 10, 0, 0, TAU); g.fill();
      g.fillStyle = '#fffaf0'; g.fillRect(-12, -220, 24, 140);
      const fl = 1 + 0.15 * Math.sin(lt * 14 + sd * 3) + 0.1 * noise1(lt * 8 + sd * 10);
      g.save(); g.translate(Math.sin(lt * 5 + sd) * 2, -232); g.scale(1, fl);
      g.fillStyle = 'rgba(255,190,80,0.9)'; g.beginPath(); g.moveTo(0, -40); g.quadraticCurveTo(16, -10, 0, 12); g.quadraticCurveTo(-16, -10, 0, -40); g.fill();
      g.fillStyle = '#fff6d6'; g.beginPath(); g.moveTo(0, -24); g.quadraticCurveTo(7, -6, 0, 8); g.quadraticCurveTo(-7, -6, 0, -24); g.fill();
      g.restore();
      M.glow(g, 0, -250, 260 * fl, 0.9, S.glowWarm);
      g.restore();
    }
    // flowers on table
    M.flowerCluster(g, 980, 1240, 1.0, lt, 151, { peony: true, n: 10 });
    g.restore();
    // light spreading out of the home window
    M.goldDust(g, lt, 60, 1, 101, 1.4);
    M.bokehField(g, lt, 12, 0.8, 102);
  }
  function mountainsClip(g, t) {
    g.fillStyle = '#b98aa0'; g.beginPath(); g.moveTo(560, 640);
    for (let i = 0; i <= 20; i++) g.lineTo(560 + i * 21, 560 - Math.sin(i * 0.6) * 60 - Math.cos(i * 1.3) * 30);
    g.lineTo(980, 780); g.lineTo(560, 780); g.fill();
    g.fillStyle = '#d6a7b6'; g.fillRect(560, 650, 420, 130);
    for (let i = 0; i < 14; i++) { const on = 0.5 + 0.5 * Math.sin(t * 2 + i); g.fillStyle = `rgba(255,220,140,${0.5 + on * 0.5})`; g.fillRect(580 + i * 28, 630 + (i % 3) * 8, 6, 8); }
  }

  // ============================================================ 9. packing
  const PACK = [
    (g, x, y, s) => { g.save(); g.translate(x, y); g.scale(s * 0.35, s * 0.35); cupMini(g); g.restore(); },
    (g, x, y, s) => bracelet(g, x, y, 50 * s, ['#f7b6c6', '#fff', '#f6d58a'], 0, 1),
    (g, x, y, s) => M.flowerCluster(g, x, y, 0.6 * s, 0, 7, { peony: true, n: 6 }),
    (g, x, y, s) => envelope(g, x, y, s),
    (g, x, y, s) => M.gift(g, x, y, 110 * s, 100 * s, ['#fbd7de', '#f4b6c2', '#e48fa4']),
    (g, x, y, s) => ticket(g, x, y, s),
    (g, x, y, s) => M.gift(g, x, y, 90 * s, 90 * s, ['#fff2d8', '#f6d58a', '#d9a441']),
    (g, x, y, s) => envelope(g, x, y, s * 0.9, true),
  ];
  function cupMini(g) {
    g.fillStyle = M.vgrad(g, -150, 0, 150, 0, [[0, '#eeb3bf'], [0.5, '#fde2e6'], [1, '#d995a3']]);
    g.beginPath(); g.moveTo(-160, -70); g.bezierCurveTo(-160, 60, -110, 140, 0, 140); g.bezierCurveTo(110, 140, 160, 60, 160, -70); g.closePath(); g.fill();
    g.fillStyle = '#9b6440'; g.beginPath(); g.ellipse(0, -70, 160, 40, 0, 0, TAU); g.fill();
    g.strokeStyle = '#d9a441'; g.lineWidth = 8; g.stroke();
    g.strokeStyle = '#f2bcc7'; g.lineWidth = 26; g.beginPath(); g.ellipse(150, 30, 60, 70, 0, -1.2, 1.3); g.stroke();
  }
  function envelope(g, x, y, s, gold) {
    g.save(); g.translate(x, y); g.scale(s, s);
    g.fillStyle = gold ? '#fbe7b5' : '#fff4ea'; g.fillRect(-90, -60, 180, 120);
    g.strokeStyle = 'rgba(160,100,80,0.4)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-90, -60); g.lineTo(0, 10); g.lineTo(90, -60); g.stroke();
    g.fillStyle = '#c9405f'; g.beginPath(); g.arc(0, 8, 16, 0, TAU); g.fill();
    g.fillStyle = '#fff'; M.heartPath(g, 0, 8, 16); g.fill();
    g.restore();
  }
  function ticket(g, x, y, s) {
    g.save(); g.translate(x, y); g.scale(s, s);
    M.rrect(g, -150, -60, 300, 120, 16); g.fillStyle = '#fff6ef'; g.fill(); g.strokeStyle = '#d9a441'; g.lineWidth = 4; g.stroke();
    g.fillStyle = '#f7c3cf'; g.fillRect(70, -56, 76, 112);
    g.fillStyle = M.C.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
    g.font = `30px ${M.FONT.title}`; g.fillText('כרטיס טיסה', -40, -26);
    g.font = `26px ${M.FONT.serif}`; g.fillText('ישראל ← מונטנגרו', -40, 18);
    M.plane(g, 108, 0, 0.13, { rot: -0.3 });
    g.restore();
  }
  M.ticket = ticket;
  SC.packing = function (g, lt, dur, X) {
    const p = lt / dur;
    g.fillStyle = M.vgrad(g, 0, 0, 0, H, [[0, '#f6cdd0'], [1, '#efbfb9']]); g.fillRect(0, 0, W, H);
    M.bokehField(g, lt, 22, 1.2, 111, 'pink');
    // satin floor
    g.fillStyle = M.vgrad(g, 0, 1100, 0, H, [[0, '#fde6e4'], [1, '#f1c7c3']]); g.fillRect(0, 1100, W, H);
    const closeT = dur * 0.82;
    const lid = lt < closeT ? ease(inv(0, 0.8, lt)) : 1 - easeIn(inv(closeT, closeT + 0.35, lt));
    const hop = lt > closeT + 0.35 ? Math.abs(Math.sin((lt - closeT - 0.35) * 7)) * Math.exp(-(lt - closeT - 0.35) * 3) : 0;
    const cx = W / 2, cy = 1320 - hop * 120;
    M.suitcase(g, cx, cy, 1.25, { lid, innerGlow: lid, bow: inv(closeT + 0.3, closeT + 0.9, lt), squash: hop ? -hop : 0, label: lt > closeT ? ['חבילת', 'יום הולדת', 'למושקי'] : null });
    // items fly in on beats (X.beat gives grid), fallback evenly
    const n = PACK.length, span = closeT - 1.0;
    PACK.forEach((f, i) => {
      const t0 = 0.8 + i * span / n;
      const k = inv(t0, t0 + 0.7, lt);
      if (k <= 0 || k >= 1) return;
      const sx = (i % 2 ? W + 120 : -120), sy = 300 + (i % 4) * 200;
      const ex = cx + (rnd(i) - 0.5) * 200, ey = cy - 200;
      const e = ease(k);
      const x = lerp(sx, ex, e), y = lerp(sy, ey, e) - Math.sin(e * Math.PI) * 300;
      g.save(); g.translate(x, y); g.rotate((1 - e) * (i % 2 ? -2 : 2)); g.translate(-x, -y);
      f(g, x, y, 1.6 - e * 0.8);
      g.restore();
      M.spr(g, S.sparkle, x, y, 60, 1 - e, lt * 3, 'lighter');
    });
    // sparkle bursts when items land
    PACK.forEach((_, i) => {
      const t0 = 0.8 + i * span / n + 0.7;
      const k = lt - t0;
      if (k > 0 && k < 0.8) for (let j = 0; j < 10; j++) {
        const a = j / 10 * TAU; const r = easeOut(k / 0.8) * 160;
        M.spr(g, S.sparkle, cx + Math.cos(a) * r, cy - 200 + Math.sin(a) * r * 0.6, 40, 1 - k / 0.8, a, 'lighter');
      }
    });
    if (lt > closeT + 0.35) M.confettiBurst(g, lt - closeT - 0.35, cx, cy - 200, 60, 3, 0.8);
    M.flowerCluster(g, 60, 1800, 1.4, lt, 161, { peony: true, n: 12 });
    M.flowerCluster(g, 1020, 1800, 1.4, lt, 165, { peony: true, n: 12 });
    M.goldDust(g, lt, 40, 0.8, 112);
  };

  // ============================================================ 10. takeoff + journey (fast)
  SC.takeoff = function (g, lt, dur, X) {
    const b = X.beat;
    const p = lt / dur;
    const half = dur * 0.5;
    const roll = Math.sin(lt * 0.9) * 0.05 + (lt > half ? Math.sin((lt - half) * 0.6) * 0.06 : 0);
    const bump = b.pulse * 0.025;
    g.save();
    camera(g, W / 2, H / 2, 1.04 + bump, roll);
    g.fillStyle = M.vgrad(g, 0, -200, 0, H + 200, [[0, '#eaa4b6'], [0.5, '#f7c9c4'], [1, '#fde3d2']]); g.fillRect(-300, -300, W + 600, H + 600);
    M.glow(g, W * 0.8, 400, 800, 0.6, S.glowWarm);
    // distant mountains in second half
    if (lt > half * 0.8) {
      const a = inv(half * 0.8, half * 1.2, lt);
      g.save(); g.globalAlpha = a;
      mountains(g, 1500, 420, 'rgba(210,150,175,0.8)', 3, lt, lt * 140);
      mountains(g, 1600, 300, 'rgba(190,130,160,0.85)', 5, lt, lt * 260);
      g.restore();
    }
    // cloud layers parallax (fast)
    cloudLayer(g, lt, 200, 0.8, 160, 0.85, 4, 3);
    cloudLayer(g, lt, 900, 1.1, 320, 0.9, 6, 3);
    // plane: climbs in first half, cruises second
    const climb = ease(inv(0, half, lt));
    const px = lerp(W + 300, W * 0.48, climb) + Math.sin(lt * 1.3) * 30;
    const py = lerp(1500, 760, climb) + Math.sin(lt * 2.1) * 20 - b.pulse * 18;
    const prot = lerp(-0.4, -0.08, climb) + Math.sin(lt * 1.7) * 0.03;
    // light trail
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (const [lw, col] of [[34, 'rgba(255,190,120,0.12)'], [12, 'rgba(255,230,180,0.45)'], [4, 'rgba(255,255,240,0.9)']]) {
      g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
      for (let i = 0; i < 60; i++) { const u = i / 60; const x = px + 230 + u * 900; const y = py + 10 + u * u * 300 * (1 - climb) + Math.sin(u * 8 - lt * 6) * 14 * u; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
    g.restore();
    M.plane(g, px, py, 1.55, { rot: prot });
    // suitcase flying alongside with tag
    const sx = px + 140 + Math.sin(lt * 2.4) * 30, sy = py + 330 + Math.cos(lt * 2) * 30 - b.pulse * 30;
    M.suitcase(g, sx, sy, 0.55, { rot: Math.sin(lt * 2) * 0.12, noShadow: true, label: ['משלוח', 'למונטנגרו'] });
    // little gold wings on suitcase
    for (const sd of [-1, 1]) {
      g.save(); g.translate(sx + sd * 130, sy - 40); g.rotate(sd * (0.4 + Math.sin(lt * 18) * 0.35)); g.scale(sd, 1);
      g.fillStyle = '#f6d58a'; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(60, -50, 110, -30, 120, 10); g.bezierCurveTo(80, 0, 40, 20, 0, 0); g.fill();
      g.restore();
    }
    // ribbons streaming
    for (let i = 0; i < 6; i++) {
      g.strokeStyle = i % 2 ? '#f6d58a' : '#f19ab6'; g.lineWidth = 8; g.lineCap = 'round';
      g.beginPath();
      const ry = 300 + i * 260;
      for (let k = 0; k < 30; k++) { const u = k / 30; const x = ((W + 400) - ((lt * 600 + i * 300) % (W + 800))) + u * 300; const y = ry + Math.sin(u * 10 + lt * 8 + i) * 30; k ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
    // balloons rising in journey half
    if (lt > half) for (let i = 0; i < 8; i++) {
      const k = ((lt - half) * 0.35 + rnd(i * 3)) % 1;
      M.balloon(g, 100 + rnd(i) * 880, H + 200 - k * (H + 600), 55 + rnd(i * 2) * 25, M.BALLOONS[i % 4], lt, i, 1);
    }
    // foreground clouds
    cloudLayer(g, lt, 1500, 1.5, 520, 1, 9, 2);
    g.restore();
    // confetti bursts on downbeats
    if (b.on) {
      const bar = Math.floor(b.i / 4);
      for (let k = 0; k < 3; k++) {
        const bt = (bar - k) * 4;
        const since = (b.i - bt + b.ph) * b.len;
        M.confettiBurst(g, since, 200 + rnd(bar - k) * 680, 1600, 50, bar - k, 0.9);
      }
    }
    M.goldDust(g, lt, 40, 0.9, 121, 3);
  };

  // ============================================================ 12. celebration
  function cake(g, x, y, s, t, candles) {
    g.save(); g.translate(x, y); g.scale(s, s);
    // stand
    g.fillStyle = M.vgrad(g, -260, 0, 260, 0, [[0, '#d9a441'], [0.5, '#fbe3a0'], [1, '#a4701f']]);
    g.beginPath(); g.ellipse(0, 40, 300, 50, 0, 0, TAU); g.fill(); g.fillRect(-30, 40, 60, 120); g.beginPath(); g.ellipse(0, 160, 120, 26, 0, 0, TAU); g.fill();
    const tier = (w, h, yy, col) => {
      g.fillStyle = M.vgrad(g, -w, 0, w, 0, [[0, col[1]], [0.45, col[0]], [1, col[1]]]);
      g.fillRect(-w, yy - h, w * 2, h);
      g.beginPath(); g.ellipse(0, yy, w, w * 0.18, 0, 0, Math.PI); g.fill();
      g.fillStyle = col[2]; g.beginPath(); g.ellipse(0, yy - h, w, w * 0.18, 0, 0, TAU); g.fill();
      // drips
      g.fillStyle = '#fff7f2';
      g.beginPath(); g.ellipse(0, yy - h, w, w * 0.18, 0, 0, TAU); g.fill();
      for (let i = 0; i < 14; i++) {
        const a = Math.PI * (i / 13); const dx = -Math.cos(a) * w * 0.98; const dy = yy - h + Math.sin(a) * w * 0.18;
        const L = 20 + rnd(i + w) * 50;
        g.beginPath(); g.moveTo(dx - 12, dy); g.lineTo(dx - 10, dy + L); g.arc(dx, dy + L, 10, Math.PI, 0, true); g.lineTo(dx + 12, dy); g.fill();
      }
      // pearls
      g.fillStyle = '#fff';
      for (let i = 0; i < 20; i++) { const a = Math.PI * (i / 19); g.beginPath(); g.arc(-Math.cos(a) * w, yy + Math.sin(a) * w * 0.18 - 6, 6, 0, TAU); g.fill(); }
    };
    tier(240, 170, 20, ['#fbd7de', '#e9a3ae', '#fff']);
    tier(180, 150, -150, ['#fff4ea', '#f1d6c8', '#fff']);
    tier(120, 120, -300, ['#fbd7de', '#e9a3ae', '#fff']);
    // roses on tiers
    for (let i = 0; i < 5; i++) M.spr(g, S.peony[i % 3], -200 + i * 100, 0, 80, 1, i);
    for (let i = 0; i < 4; i++) M.spr(g, S.peony[(i + 1) % 3], -135 + i * 90, -160, 70, 1, i);
    // candles
    for (let i = 0; i < candles; i++) {
      const cx = -80 + i * 40, cy = -420 + Math.abs(i - (candles - 1) / 2) * 6;
      g.fillStyle = M.vgrad(g, cx - 8, 0, cx + 8, 0, [[0, '#f6d58a'], [0.5, '#fff8e8'], [1, '#e9b850']]);
      g.fillRect(cx - 8, cy, 16, 90);
      g.strokeStyle = '#e9789a'; g.lineWidth = 3; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(cx - 8, cy + 10 + k * 22); g.lineTo(cx + 8, cy + 20 + k * 22); g.stroke(); }
      const fl = 1 + 0.18 * Math.sin(t * 15 + i * 2) + 0.12 * noise1(t * 9 + i * 5);
      g.save(); g.translate(cx + Math.sin(t * 6 + i) * 2, cy - 10); g.scale(1, fl);
      g.fillStyle = 'rgba(255,170,60,0.9)'; g.beginPath(); g.moveTo(0, -36); g.quadraticCurveTo(14, -8, 0, 10); g.quadraticCurveTo(-14, -8, 0, -36); g.fill();
      g.fillStyle = '#fff6d6'; g.beginPath(); g.moveTo(0, -22); g.quadraticCurveTo(6, -6, 0, 6); g.quadraticCurveTo(-6, -6, 0, -22); g.fill();
      g.restore();
      M.glow(g, cx, cy - 20, 110 * fl, 0.8, S.glowWarm);
    }
    g.restore();
  }
  SC.celebrate = function (g, lt, dur, X) {
    const b = X.beat;
    const p = lt / dur;
    g.save();
    camera(g, W / 2, H / 2 + 60, 1.0 + b.pulse * 0.02 + p * 0.06, Math.sin(lt * 0.7) * 0.015);
    g.fillStyle = M.vgrad(g, 0, -200, 0, H + 200, [[0, '#f2b6c2'], [0.5, '#f9d8cf'], [1, '#f3c6bc']]); g.fillRect(-300, -300, W + 600, H + 600);
    M.bokehField(g, lt, 26, 1.4, 131, 'pink');
    // balloons inflate + rise
    const bl = [[150, 700, 0], [330, 520, 1], [800, 560, 2], [960, 760, 3], [80, 1050, 1], [1000, 1080, 0], [560, 330, 2]];
    bl.forEach(([x, y, c], i) => {
      const t0 = 0.5 + i * 0.35;
      const inf = inv(t0, t0 + 0.6, lt);
      const rise = Math.max(0, lt - t0 - 0.6) * 12;
      M.balloon(g, x, y - rise + Math.sin(lt * 1.5 + i) * 10 - b.pulse * 8, 95, M.BALLOONS[c], lt, i, inf);
    });
    // table
    g.fillStyle = M.vgrad(g, 0, 1350, 0, H, [[0, '#fff3ea'], [1, '#efd2c4']]); g.fillRect(-300, 1380, W + 600, 900);
    // cake
    const cakeIn = easeOutBack(inv(0, 0.9, lt));
    cake(g, W / 2, 1420 + (1 - cakeIn) * 300 - b.pulse * 6, 1.05 * (0.8 + 0.2 * cakeIn), lt, 5);
    // gifts with untying ribbons
    const gifts = [[160, 1560, 200, 170, ['#fbd7de', '#f4b6c2', '#e48fa4']], [930, 1570, 180, 190, ['#fff2d8', '#f6d58a', '#d9a441']], [300, 1700, 150, 130, ['#fff', '#fbe3e1', '#e9b8c0']], [800, 1720, 160, 140, ['#fbd7de', '#f19ab6', '#c9708a']]];
    gifts.forEach(([x, y, w, h, col], i) => {
      const t0 = 1.2 + i * 0.6;
      M.gift(g, x, y, w, h, col, { untie: inv(t0, t0 + 0.6, lt), lid: ease(inv(t0 + 0.5, t0 + 1.0, lt)) * 0.6, bounce: b.pulse * (i % 2 ? 1 : -1), lidDir: i % 2 ? 1 : -1 });
    });
    g.restore();
    // gold 3D letters popping on beats
    const t1 = 0.15;
    const word1 = 'מזל טוב,', word2 = 'מושקי!';
    const a1 = inv(t1, t1 + 0.5, lt), a2 = inv(t1 + 0.9, t1 + 1.4, lt);
    if (a1 > 0) {
      g.save(); g.translate(W / 2, 330); const s = easeOutBack(a1, 2.5) * (1 + b.pulse * 0.04); g.scale(s, s); g.rotate(Math.sin(lt * 1.2) * 0.02);
      M.goldText(g, word1, 0, 0, 170, { shine: ((lt * 0.4) % 1.6) });
      g.restore();
    }
    if (a2 > 0) {
      g.save(); g.translate(W / 2, 540); const s = easeOutBack(a2, 2.5) * (1 + b.pulse * 0.05); g.scale(s, s); g.rotate(-Math.sin(lt * 1.2) * 0.02);
      M.goldText(g, word2, 0, 0, 210, { shine: (((lt + 0.6) * 0.4) % 1.6) });
      g.restore();
      M.neonHeart(g, W / 2 + 330, 600, 90, a2, 1, 4);
    }
    // confetti bursts each bar, plus rain
    const bar = Math.floor(b.i / 4);
    for (let k = 0; k < 3; k++) { const since = (b.i - (bar - k) * 4 + b.ph) * b.len; M.confettiBurst(g, since, k % 2 ? 250 : 830, 1350, 45, bar * 3 + k, 1); }
    M.confettiRain(g, lt, 45, inv(0.5, 2, lt), 132);
    M.goldDust(g, lt, 50, 0.9, 133, 2);
  };

  // ============================================================ 13. blessings
  M.BLESSINGS = ['בריאות איתנה', 'שמחה אמיתית', 'נחת מהילדים', 'שפע והצלחה', 'הצלחה בשליחות', 'ניסים גלויים', 'הגשמת כל משאלות הלב לטובה'];
  SC.blessings = function (g, lt, dur, X) {
    const b = X.beat;
    g.fillStyle = M.vgrad(g, 0, 0, 0, H, [[0, '#f4bfc8'], [0.6, '#fadbd0'], [1, '#f1c3b8']]); g.fillRect(0, 0, W, H);
    M.bokehField(g, lt, 24, 1.3, 141);
    // ribbon scroll background
    const n = M.BLESSINGS.length;
    const per = (dur - 1.2) / n;
    // list of revealed blessings
    g.save(); g.translate(W / 2, 330);
    for (let i = 0; i < n; i++) {
      const t0 = 0.6 + i * per + 0.45;
      const a = inv(t0, t0 + 0.5, lt);
      if (a <= 0) continue;
      const y = i * 128;
      const sz = i === n - 1 ? 64 : 76;
      g.save(); g.translate(0, y + (1 - easeOut(a)) * 380); g.globalAlpha = clamp(a * 1.4);
      const s = 0.4 + 0.6 * easeOutBack(a); g.scale(s, s);
      M.goldText(g, M.BLESSINGS[i], 0, 0, sz, { depth: 4 });
      // heart bullet
      g.font = `${sz}px ${M.FONT.title}`;
      const w = g.measureText(M.BLESSINGS[i]).width;
      g.fillStyle = '#c9405f'; M.heartPath(g, w / 2 + 50, 0, 40); g.fill();
      g.restore();
    }
    g.restore();
    // gift boxes row: the current one pops
    const cur = clamp(Math.floor((lt - 0.6) / per), 0, n - 1);
    const xs = [170, 400, 680, 910];
    for (let k = 0; k < 4; k++) {
      const idx = cur + k - 1;
      if (idx < 0 || idx >= n) continue;
      const t0 = 0.6 + idx * per;
      const op = ease(inv(t0 + 0.2, t0 + 0.6, lt));
      const x = xs[(idx % 4)];
      const cols = [['#fbd7de', '#f4b6c2', '#e48fa4'], ['#fff2d8', '#f6d58a', '#d9a441'], ['#fff', '#fbe3e1', '#e9b8c0'], ['#fbd7de', '#f19ab6', '#c9708a']][idx % 4];
      M.gift(g, x, 1600 - b.pulse * 10, 190, 170, cols, { untie: inv(t0, t0 + 0.3, lt), lid: op, bounce: b.pulse, lidDir: idx % 2 ? 1 : -1 });
      if (op > 0 && op < 1) for (let j = 0; j < 14; j++) {
        const a = -Math.PI / 2 + (rnd(idx * 20 + j) - 0.5) * 1.6; const r = easeOut(op) * 420;
        M.spr(g, S.sparkle, x + Math.cos(a) * r * 0.6, 1500 + Math.sin(a) * r, 46, 1 - op, j, 'lighter');
      }
    }
    M.flowerCluster(g, 40, 1840, 1.4, lt, 171, { peony: true, n: 12 });
    M.flowerCluster(g, 1040, 1840, 1.4, lt, 175, { peony: true, n: 12 });
    M.confettiRain(g, lt, 30, 0.8, 142);
    M.goldDust(g, lt, 50, 0.9, 143, 2);
  };

  // ============================================================ 15a. thread of friendship (globe in the sky + plane)
  SC.thread = function (g, lt, dur, X) {
    const b = X.beat;
    const p = lt / dur;
    sunsetSky(g, lt, { sunY: H * 0.72, sunR: 90, top: '#e8a0b4', mid: '#f7c4bd', low: '#ffdcc0' });
    cloudLayer(g, lt, 1250, 1.1, 40, 0.9, 5, 3);
    M.globe(g, { cx: W / 2, cy: 900, r: 470 + b.pulse * 6, rot: [-27 - p * 6, -37, -8], arc: inv(0.3, dur * 0.6, lt), pinIL: 1, pinME: inv(dur * 0.55, dur * 0.65, lt), hlIL: 1, hlME: inv(dur * 0.55, dur * 0.7, lt), pinScale: 0.9 }, lt);
    // small plane circling
    const a = lt * 0.9;
    const px = W / 2 + Math.cos(a) * 560, py = 900 + Math.sin(a) * 200;
    const front = Math.sin(a) > 0;
    if (!front) M.plane(g, px, py, 0.5, { rot: Math.cos(a) * 0.2, flip: Math.sin(a) < 0 });
    if (front) M.plane(g, px, py, 0.65, { rot: Math.cos(a) * 0.2, flip: Math.sin(a) < 0 });
    flowerBorder(g, lt, 1850, 181, 1.3, true);
    M.goldDust(g, lt, 60, 1, 151, 2);
    M.petals(g, lt, 20, 0.8, 152);
  };

  // ============================================================ 15b. heart of light – "the heart doesn't need a ticket"
  SC.heart = function (g, lt, dur, X) {
    const b = X.beat;
    const p = lt / dur;
    sunsetSky(g, lt, { sunY: H * 0.62, sunR: 85, top: '#eaa3b5', mid: '#f9cbbd', low: '#ffe1c6' });
    mountains(g, 1380, 200, 'rgba(206,150,170,0.8)', 2.2);
    // little town at the bottom (no towers)
    for (let i = 0; i < 12; i++) townHouse(g, -20 + i * 95, 1480 + (i % 3) * 30, 70 + rnd(i) * 20, 70 + rnd(i * 2) * 50, '#c8645a', () => 0.8);
    cloudLayer(g, lt, 1100, 1.0, 30, 0.6, 7, 2);
    // plane drawing heart trail
    const u = clamp(lt / (dur * 0.55));
    const pts = [];
    for (let i = 0; i <= 160 * u; i++) pts.push(M.heartPoint(0.5 + i / 160, W / 2, 900, 820));
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [lw, col] of [[48, 'rgba(255,170,90,0.12)'], [20, 'rgba(255,210,140,0.35)'], [7, 'rgba(255,250,230,1)']]) {
      g.strokeStyle = col; g.lineWidth = lw * (1 + b.pulse * 0.15); g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    }
    g.restore();
    if (u < 1 && pts.length > 2) {
      const [hx, hy] = pts[pts.length - 1], [qx, qy] = pts[pts.length - 3];
      M.plane(g, hx, hy, 0.45, { rot: Math.atan2(hy - qy, hx - qx) + Math.PI, flip: false });
    } else {
      // sparkles along the heart
      for (let i = 0; i < 30; i++) { const [x, y] = M.heartPoint(i / 30 + lt * 0.05, W / 2, 900, 820); M.spr(g, S.sparkle, x, y, 40 + 30 * Math.max(0, Math.sin(lt * 4 + i)), 0.9, lt, 'lighter'); }
    }
    // balloons rising at sides
    for (let i = 0; i < 6; i++) { const k = (lt * 0.12 + rnd(i * 9)) % 1; M.balloon(g, i % 2 ? 980 - rnd(i) * 80 : 100 + rnd(i) * 80, H + 200 - k * (H + 500), 60, M.BALLOONS[i % 4], lt, i, 1); }
    flowerBorder(g, lt, 1840, 191, 1.4, true);
    M.goldDust(g, lt, 60, 1, 161, 1.5);
    M.petals(g, lt, 24, 0.9, 162);
  };

  // ============================================================ 15c. finale titles
  SC.finale = function (g, lt, dur, X) {
    const b = X.beat;
    g.fillStyle = M.vgrad(g, 0, 0, 0, H, [[0, '#eeaabb'], [0.5, '#f8d1c7'], [1, '#f2bfb6']]); g.fillRect(0, 0, W, H);
    M.bokehField(g, lt, 30, 1.5, 171, 'pink');
    M.neonHeart(g, W / 2, 860, 980 + b.pulse * 20, 0.9, clamp(lt / 1.5), 8);
    // balloons cluster both sides
    for (let i = 0; i < 5; i++) { M.balloon(g, 90 + i * 40, 420 + i * 120 + Math.sin(lt + i) * 10, 70, M.BALLOONS[i % 4], lt, i, inv(i * 0.2, i * 0.2 + 0.6, lt)); M.balloon(g, 990 - i * 40, 470 + i * 120 + Math.cos(lt + i) * 10, 70, M.BALLOONS[(i + 2) % 4], lt, i + 9, inv(i * 0.2, i * 0.2 + 0.6, lt)); }
    flowerBorder(g, lt, 1830, 201, 1.5, true, inv(0, 2, lt));
    M.suitcase(g, W / 2, 1580, 0.7, { lid: 0.85, innerGlow: 1, bow: false });
    M.confettiRain(g, lt, 60, 1, 172);
    M.goldDust(g, lt, 70, 1, 173, 2);
  };
})(window);
