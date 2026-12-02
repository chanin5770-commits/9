#!/usr/bin/env node
/* Renders the full clip: 1080x1920, 30fps, H.264 + AAC with the original song.
 *   node tools/render.cjs                 -> dist/mushky-birthday.mp4 (subtitles burned in)
 *   node tools/render.cjs --clean         -> dist/mushky-birthday-clean.mp4 (no subtitles)
 *   node tools/render.cjs --from 170 --to 190 --out out/preview.mp4
 * Options: --workers N (default 3) */
'use strict';
const fs = require('fs'), path = require('path');
const { spawn, execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { serve, root } = require('./stills.cjs');

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const CLEAN = args.includes('--clean');
const FPS = 30;
const WORKERS = Number(opt('workers', 3));
const OUT = path.resolve(root, opt('out', CLEAN ? 'dist/mushky-birthday-clean.mp4' : 'dist/mushky-birthday.mp4'));
const SONG = path.join(root, 'assets/audio/song.mp3');

(async () => {
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}/${process.env.PAGE || 'render.html'}`;
  const browser = await chromium.launch();
  const probe = await browser.newPage();
  await probe.goto(url); await probe.evaluate(() => window.__ready);
  const DUR = await probe.evaluate(() => window.__info().duration);
  await probe.close();
  const T0 = Number(opt('from', 0)), T1 = Math.min(DUR, Number(opt('to', DUR)));
  const f0 = Math.round(T0 * FPS), f1 = Math.round(T1 * FPS), total = f1 - f0;
  const work = path.join(root, 'out/segments'); fs.mkdirSync(work, { recursive: true });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  console.log(`rendering ${total} frames (${T0}s-${T1}s) with ${WORKERS} workers`);
  let done = 0; const start = Date.now();
  const chunk = Math.ceil(total / WORKERS);
  const segs = [];
  await Promise.all([...Array(WORKERS).keys()].map(async (w) => {
    const a = f0 + w * chunk, b = Math.min(f1, a + chunk);
    if (a >= b) return;
    const seg = path.join(work, `seg-${w}.mp4`); segs[w] = seg;
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    page.on('pageerror', (e) => { console.error('page error:', e.message); process.exitCode = 1; });
    await page.goto(url); await page.evaluate(() => window.__ready);
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(FPS), seg], { stdio: ['pipe', 'inherit', 'inherit'] });
    const fin = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error('ffmpeg ' + c)))));
    for (let i = a; i < b; i++) {
      const d = await page.evaluate(([t, s]) => window.__frame(t, 'image/jpeg', 0.94, s), [i / FPS, !CLEAN]);
      if (!ff.stdin.write(Buffer.from(d.split(',')[1], 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
      done++;
      if (done % 150 === 0) {
        const el = (Date.now() - start) / 1000;
        process.stdout.write(`  ${done}/${total} frames, ${(done / el).toFixed(1)} fps, eta ${((total - done) / (done / el) / 60).toFixed(1)} min\n`);
      }
    }
    ff.stdin.end(); await fin; await page.close();
  }));
  await browser.close(); server.close();
  const list = path.join(work, 'list.txt');
  fs.writeFileSync(list, segs.filter(Boolean).map((s) => `file '${s}'`).join('\n'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list,
    '-ss', String(T0), '-t', String(T1 - T0), '-i', SONG,
    '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000',
    '-shortest', '-movflags', '+faststart', OUT], { stdio: 'inherit' });
  console.log('wrote', OUT, `in ${((Date.now() - start) / 60000).toFixed(1)} min`);
})().catch((e) => { console.error(e); process.exit(1); });
