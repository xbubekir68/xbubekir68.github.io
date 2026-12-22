// Browser-Test (WebKit) für den Start ohne Netz (sw.js, konto.js). Bringt seinen eigenen Server mit und schaltet ihn ab, um „offline“ zu sein.
//   PW_DIR=<Ordner mit playwright@1.49.1> node xnotes/tests/offline.browser.mjs [Ordner für Bildschirmfotos]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const { webkit } = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/' : import.meta.url)('playwright');

const OUT = process.argv[2] || '.', ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let mode = 'an', patch = s => s; // an, aus (Verbindung bricht ab), lahm (antwortet nie)
const server = createServer(async (q, a) => {
  if (mode === 'aus') return q.socket.destroy();
  if (mode === 'lahm') return;
  let f = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (f.endsWith('/')) f += 'index.html';
  try {
    let d = await readFile(path.join(ROOT, f));
    if (f === '/xnotes/index.html') d = patch(d.toString());
    a.writeHead(200, { 'content-type': TYPE[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(d);
  } catch (e) { a.writeHead(404).end(); }
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const URL0 = `http://127.0.0.1:${server.address().port}/xnotes/`;
const browser = await webkit.launch();
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 } });
const errors = [];
// ctx.setOffline bricht in WebKit schon das Öffnen ab, bevor der Service Worker antworten kann. Darum: Server aus und navigator.onLine nachstellen.
// Zu Supabase geht nie eine Anfrage, auch nicht im Schritt mit Konto.
await ctx.addInitScript(() => {
  let off = localStorage.getItem('test:aus') === '1';
  Object.defineProperty(Navigator.prototype, 'onLine', { get: () => !off });
  const f = window.fetch;
  window.fetch = (u, o) => /supabase\.co/.test(u?.url || u) ? Promise.reject(new TypeError('Load failed')) : f(u, o);
});
const net = async (on, p) => { mode = on ? 'an' : 'aus'; await p.evaluate(o => o ? localStorage.removeItem('test:aus') : localStorage.setItem('test:aus', '1'), on); };
const open = async () => { const p = await ctx.newPage(); p.on('pageerror', e => errors.push(String(e))); await p.goto(URL0); return p; };
const shell = p => p.evaluate(async () => (await (await caches.open('xnotes-shell')).keys()).map(r => r.url.replace(location.origin, '')).sort());
// waitForFunction wartet bei async-Funktionen nicht auf das Ergebnis, darum selbst nachsehen
const until = async (f, what) => { for (let i = 0; i < 50; i++) { if (await f()) return; await new Promise(ok => setTimeout(ok, 200)); } assert.fail(what); };

/* Gast: einmal online öffnen, dann ohne Netz */
let p = await open();
await p.evaluate(() => localStorage.setItem('xnotes:guest', '1'));
await p.evaluate(() => navigator.serviceWorker.ready);
await until(async () => (await shell(p)).includes('/xnotes/'), 'index.html liegt im Speicher');
const v1 = await shell(p);
assert.ok(v1.some(u => /\/xnotes\/app\.js\?v=/.test(u)) && v1.includes('/xbubekir/vendor/supabase.js') && v1.includes('/xnotes/'), v1.join());
await net(false, p); await p.close();
p = await open();
await p.waitForSelector('#lib:not([hidden])');
assert.match(await p.innerText('#lib'), /Grundlagen Informatik/);
assert.ok(await p.evaluate(() => document.querySelector('.lib-brand img').naturalWidth > 0 && document.styleSheets.length > 1), 'Logo und Stile');
await p.evaluate(() => { openNotebook('nb-informatik'); const s = snapshot(nb().pages[0].id); nb().pages[0].title = 'Offline geschrieben'; commit(nb().pages[0].id, s); persist(true); });
await p.reload();
assert.equal(await p.evaluate(() => store.notebooks[0].pages[0].title), 'Offline geschrieben');
await net(true, p); await p.close();

/* Neue Version: online sofort da, danach passt auch die Offline-Fassung zusammen und die alte ist weg */
patch = s => s.replace(/\.\/sample\.js\?v=\w+/, './sample.js?v=neu');
p = await open();
assert.ok(await p.evaluate(() => !!document.querySelector('script[src="./sample.js?v=neu"]')));
await until(async () => (await shell(p)).filter(u => u.includes('sample.js')).join() === '/xnotes/sample.js?v=neu', 'neue Fassung im Speicher, alte weg');
await p.close();

/* Netz da, aber der Server antwortet nicht: nach wenigen Sekunden die Fassung vom Gerät */
mode = 'lahm';
let t = Date.now();
p = await ctx.newPage(); await p.goto(URL0, { waitUntil: 'commit', timeout: 15000 });
await p.waitForSelector('#lib:not([hidden])', { timeout: 15000 });
t = Date.now() - t;
assert.ok(t > 3500 && t < 14000, `lahmes Netz: ${t} ms`);
assert.ok(await p.evaluate(() => !!document.querySelector('script[src="./sample.js?v=neu"]')), 'die neue Fassung, nicht die alte');
await p.close();

/* Mit Konto: abgelaufene Anmeldung, kein Netz. Die Notizbücher des Kontos bleiben offen */
mode = 'an';
p = await open();
await net(false, p);
await p.evaluate(() => {
  localStorage.removeItem('xnotes:guest');
  const b64 = o => btoa(JSON.stringify(o)).replace(/=+$/, ''), exp = Math.floor(Date.now() / 1000) - 7200;
  localStorage.setItem(AUTH_KEY, JSON.stringify({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp })}.x`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id: 'u1', email: 'test@example.com' } }));
  const s = { ...JSON.parse(localStorage.getItem('xnotes:v1')) }; s.notebooks = [{ id: 'kn', title: 'Mein Kontobuch', pages: [] }];
  localStorage.setItem('xnotes:u:u1', JSON.stringify(s));
  addEventListener('pagehide', e => e.stopImmediatePropagation(), true);
});
await p.close();
p = await open();
await p.waitForSelector('#lib:not([hidden])');
assert.match(await p.innerText('#lib'), /Mein Kontobuch/);
assert.equal(await p.evaluate(() => syncLabel()), 'Offline');
await p.evaluate(() => openAccount());
assert.match(await p.innerText('#libAcctPage'), /test@example\.com/, 'nicht „Gastmodus“, solange Supabase noch lädt');
await p.waitForFunction(() => session !== null, null, { timeout: 45000 }); // Supabase gibt das Erneuern auf und meldet „keine Sitzung“
assert.ok(await p.evaluate(() => document.querySelector('#start').hidden && KEY === 'xnotes:u:u1' && syncLabel() === 'Offline'), 'keine Abmeldung, keine Startseite');
await p.screenshot({ path: OUT + '/offline-konto.png' });
// Fragen an xbu sagen ehrlich, woran es liegt
assert.match(await p.evaluate(() => xbuRaw(['x'], '{}').catch(e => e.message)), /Keine Verbindung/);
// Abmelden ohne Netz hält auch nach dem Neuladen
p.on('dialog', d => d.accept());
await p.evaluate(() => signOut());
await p.reload();
await p.waitForSelector('#start:not([hidden])');
assert.equal(await p.evaluate(() => localStorage.getItem(AUTH_KEY)), null);
assert.deepEqual(errors, []);
await browser.close(); server.closeAllConnections(); server.close();
console.log('offline.browser: alle Prüfungen bestanden');
