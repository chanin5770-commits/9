/* Storyboard-only scene: a supplied storyboard panel (and, where it exists, the supplied Gemini
 * animation of that same panel) shown full width in the vertical frame, over a blurred copy of itself.
 * Nothing is drawn that is not in the storyboard, except two spelling fixes on map labels. */
(function (global) {
  'use strict';
  const M = global.M;
  const { W, H, clamp, lerp, inv, ease, easeOut, S } = M;
  const SC = (M.SCENES_FN = M.SCENES_FN || {});
  const IMG = {};

  // focus point (0..1 of the panel) the slow camera move drifts toward: keeps the panel's text in view
  M.PANEL_FOCUS = { B1: [0.68, 0.45], B2: [0.45, 0.6], A2: [0.5, 0.6], A3: [0.72, 0.45], B3: [0.5, 0.6], B4: [0.55, 0.5], A1: [0.35, 0.5],
    A4: [0.6, 0.4], B6: [0.6, 0.4], B7: [0.62, 0.45], B8: [0.62, 0.45], A5: [0.62, 0.45], A6: [0.5, 0.4], B10: [0.6, 0.5], A8: [0.62, 0.45],
    B11: [0.62, 0.55], A9: [0.42, 0.5], B9: [0.38, 0.45], B12: [0.5, 0.45] };
  // the storyboard spells the map label "מוטגרו"; cover it with a matching label spelled correctly
  const LABEL_FIX = { A1: { x: 300, y: 110, w: 236, h: 68, size: 44 }, B2: { x: 218, y: 112, w: 308, h: 96, size: 56 } };

  M.loadPanels = function (base) {
    const names = [...new Set(M.TL.scenes.filter((s) => s.panel).map((s) => s.panel))];
    return Promise.all(names.flatMap((n) => [['', '.png'], ['-bg', '.jpg']].map(([suf, ext]) => new Promise((res, rej) => {
      const im = new Image(); im.onload = () => { IMG[n + suf] = im; res(); }; im.onerror = () => rej(new Error('panel ' + n));
      im.src = base + 'storyboard/prepared/' + n + suf + ext;
    }))));
  };

  function labelFix(g, n) {
    const f = LABEL_FIX[n]; if (!f) return;
    g.save();
    M.rrect(g, f.x, f.y, f.w, f.h, f.h * 0.32);
    g.fillStyle = '#fbe7e4'; g.shadowColor = 'rgba(90,30,40,0.25)'; g.shadowBlur = 8; g.fill(); g.shadowColor = 'transparent';
    g.strokeStyle = 'rgba(214,150,160,0.8)'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#5a1f2c'; g.font = `${f.size}px ${M.FONT.title}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
    g.fillText('מונטנגרו', f.x + f.w / 2, f.y + f.h / 2 + 2);
    g.restore();
  }

  SC.panel = function (g, lt, dur, X, s) {
    const n = s.panel, img = IMG[n], bg = IMG[n + '-bg'];
    const p = clamp((lt + 0.5) / (dur + 1));
    const beat = X.beat;
    // background: blurred copy of the same panel, slowly drifting
    g.save();
    const bz = 1.04 + p * 0.06;
    g.translate(W / 2, H / 2); g.scale(bz, bz); g.translate(-W / 2, -H / 2 + (p - 0.5) * 30);
    g.drawImage(bg, 0, 0, W, H);
    g.restore();

    // card geometry (full width, centred a little above the middle to leave room for subtitles)
    const ph = img.height * (W / img.width);
    let ch = ph;
    // supplied animation of this panel at the start of the scene, then dissolve into the panel itself
    let wideA = 0, wf = null;
    if (s.wide) {
      const nfr = M.TL.wide[s.wide];
      const fr = (lt + 0.5) * 30;
      const mdur = nfr / 30;
      wideA = 1 - clamp((lt + 0.5 - (mdur - 0.9)) / 0.9);
      wf = [clamp(Math.floor(fr), 0, nfr - 1), clamp(Math.floor(fr) + 1, 0, nfr - 1), fr - Math.floor(fr)];
      ch = lerp(ph, 608, wideA);
    }
    const cy = 880 + (X.beat.on ? -beat.pulse * 4 : 0);
    const top = cy - ch / 2;
    const pulse = beat.on ? beat.pulse * 0.018 : 0;
    // soft shadow + card clip
    g.save();
    g.shadowColor = 'rgba(40,8,18,0.55)'; g.shadowBlur = 50; g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, top, W, ch); g.shadowColor = 'transparent';
    g.beginPath(); g.rect(0, top, W, ch); g.clip();
    // slow camera move toward the text side of the panel
    const [fx, fy] = M.PANEL_FOCUS[n] || [0.5, 0.5];
    const z = 1.0 + 0.085 * ease(p) + pulse;
    const ox = fx * W, oy = top + fy * ch;
    g.translate(ox, oy); g.scale(z, z); g.translate(-ox, -oy);
    if (wideA < 1) {
      g.globalAlpha = 1;
      g.drawImage(img, 0, cy - ph / 2, W, ph);
      g.save(); g.translate(0, cy - ph / 2); labelFix(g, n); g.restore();
    }
    if (wideA > 0 && wf) {
      const A = M.clipFrame('wide/' + s.wide, wf[0]), B = M.clipFrame('wide/' + s.wide, wf[1]);
      g.globalAlpha = wideA;
      if (A) g.drawImage(A, 0, cy - 304, W, 608);
      if (B && wf[2] > 0.02) { g.globalAlpha = wideA * wf[2]; g.drawImage(B, 0, cy - 304, W, 608); }
      g.globalAlpha = 1;
    }
    g.restore();
    // feather the card edges into the background
    for (const [y0, y1] of [[top - 2, top + 34], [top + ch + 2, top + ch - 34]]) {
      const gr = g.createLinearGradient(0, y0, 0, y1);
      gr.addColorStop(0, 'rgba(60,15,28,0.5)'); gr.addColorStop(1, 'rgba(60,15,28,0)');
      g.fillStyle = gr; g.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0));
    }
    // light sparkle, the storyboard's own look; confetti only in the upbeat part
    M.goldDust(g, lt, 22, 0.55, 400 + (s.from | 0), beat.on ? 2.2 : 1);
    if (beat.on) {
      const bar = Math.floor(beat.i / 4);
      for (let k = 0; k < 2; k++) M.confettiBurst(g, (beat.i - (bar - k) * 4 + beat.ph) * beat.len, k ? 230 : 850, 1350, 36, bar * 2 + k, 0.85);
    }
  };
})(window);
