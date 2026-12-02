// node tools/stills.cjs 1,20,40 [outdir] [--clean]
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };
function serve() { return new Promise((res) => { const s = http.createServer((q, r) => { const p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); }); s.listen(0, '127.0.0.1', () => res(s)); }); }
module.exports = { serve, root };
if (require.main === module) (async () => {
  const times = process.argv[2].split(',').map(Number);
  const out = path.resolve(process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : path.join(root, 'out/stills'));
  fs.mkdirSync(out, { recursive: true });
  const server = await serve();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('console:', m.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/${process.env.PAGE || 'render.html'}`);
  await page.evaluate(() => window.__ready);
  for (const t of times) {
    const t0 = Date.now();
    const d = await page.evaluate(([t, s]) => window.__frame(t, 'image/jpeg', 0.9, s), [t, !process.argv.includes('--clean')]);
    const f = path.join(out, `f-${t.toFixed(2).padStart(7, '0')}.jpg`);
    fs.writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
    console.log(f, Date.now() - t0, 'ms');
  }
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
