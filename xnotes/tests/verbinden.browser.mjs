// Browser-Test (WebKit) für „Mit Claude/ChatGPT verbinden“ (konto.js) mit nachgestelltem OAuth-Server, ohne echtes Konto.
// Aufruf wie bei quellen.browser.mjs: Server im Repo-Ordner (py -m http.server 8765 --bind 127.0.0.1), dann
//   PW_DIR=<Ordner mit playwright@1.49.1> node xnotes/tests/verbinden.browser.mjs [Ordner für Bildschirmfotos]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { webkit } = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/' : import.meta.url)('playwright');

const OUT = process.argv[2] || '.', APP = 'http://127.0.0.1:8765/xnotes/';
const browser = await webkit.launch();
const page = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' })).newPage();
page.setDefaultTimeout(8000); const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.route(/supabase\.co/, r => r.abort());

/* Weiterleitung vom OAuth-Server: ohne Anmeldung zuerst das Anmeldefenster */
await page.goto('http://127.0.0.1:8765/xbubekir/verbinden/?authorization_id=abc');
await page.waitForURL(APP + '?authorization_id=abc');
await page.waitForSelector('#authDlg[open]');
assert.equal(await page.innerText('#authMsg'), 'Melde dich an, dann geht es weiter.');

/* Angemeldet: die Freigabe fragt nach und nennt das Ziel */
await page.evaluate(() => {
  window.calls = []; window.grants = [{ client: { id: 'c1', name: 'Claude <b>' }, scopes: [], granted_at: '2026-12-22T10:00:00Z' }];
  window.details = { authorization_id: 'abc', redirect_uri: 'https://claude.ai/api/mcp/auth_callback', client: { name: 'Claude' }, user: { email: 'test@example.com' } };
  sb = {
    from: () => { const q = { select: () => q, eq: () => q, order: () => q, gte: () => q, limit: async () => ({ data: [], error: null }), upsert: async () => ({ error: null }) }; return q; },
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'tok' } } }),
      oauth: {
        getAuthorizationDetails: async id => { calls.push('frage ' + id); return details ? { data: details, error: null } : { data: null, error: new Error('weg') }; },
        approveAuthorization: async id => { calls.push('ja ' + id); return { data: {}, error: null }; }, denyAuthorization: async id => { calls.push('nein ' + id); return { data: null, error: new Error('weg') }; },
        listGrants: async () => ({ data: grants, error: null }), revokeGrant: async o => { calls.push('trennen ' + o.clientId); grants = []; return { data: {}, error: null }; }
      }
    }
  };
  session = { user: { id: 'u1', email: 'test@example.com' } };
  onSession(session);
});
await page.waitForSelector('#grantDlg[open]');
assert.equal(await page.innerText('#grantTitle'), 'Claude mit xnotes verbinden?');
assert.match(await page.innerText('#grantWho'), /test@example\.com.*claude\.ai/);
assert.equal(page.url(), APP, 'Neuladen fragt nicht noch einmal');
await page.waitForTimeout(500); await page.screenshot({ path: OUT + '/freigabe.png' });
await page.click('#grantNo'); await page.waitForFunction(() => document.querySelector('#grantErr').textContent);
await page.click('#grantYes');
assert.deepEqual(await page.evaluate(() => calls), ['frage abc', 'nein abc', 'ja abc']);
await page.evaluate(() => closeDlg($('#grantDlg'))); await page.waitForSelector('#grantDlg:not([open])', { state: 'attached' });

/* Wer sich nur „Claude“ nennt, aber woanders hinführt, lässt sich nicht erlauben */
for (const uri of ['https://claude.ai.boese.example/cb', 'http://claude.ai/cb', 'http://localhost:3118/callback']) {
  await page.evaluate(u => { details.redirect_uri = u; grantId = 'x'; return askGrant(); }, uri);
  await page.waitForSelector('#grantDlg[open]');
  assert.deepEqual([await page.isVisible('#grantYes'), await page.innerText('#grantTitle')], [false, 'Unbekannte App'], uri);
  await page.click('#grantNo'); await page.waitForSelector('#grantDlg:not([open])', { state: 'attached' });
}
await page.evaluate(() => { details = null; grantId = 'alt'; return askGrant(); });
assert.match(await page.innerText('#toast'), /gilt nicht mehr/);

/* Das Fenster: Adresse, Schritte je KI, Verbindungen trennen */
await page.click('#libNew'); await page.click('#menu button:has-text("Mit Claude/ChatGPT verbinden")');
await page.waitForSelector('#connDlg[open]');
assert.match(await page.inputValue('#connUrl'), /^https:\/\/\w+\.supabase\.co\/functions\/v1\/xnotes-mcp$/);
await page.waitForSelector('[data-revoke]');
assert.match(await page.innerText('#connList'), /Claude <b>/, 'der Name der KI wird nicht als HTML gelesen');
await page.waitForTimeout(500); await page.screenshot({ path: OUT + '/verbinden.png' });
const add = new URL(await page.getAttribute('#connClaude', 'href')).searchParams;
assert.deepEqual([add.get('connectorName'), add.get('connectorUrl')], ['xnotes', await page.inputValue('#connUrl')], 'Claude bekommt Name und Adresse mit');
await page.click('[data-ai="chatgpt"]');
assert.deepEqual([await page.isVisible('[data-steps="claude"]'), await page.isVisible('[data-steps="chatgpt"]')], [false, true]);
await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300); await page.screenshot({ path: OUT + '/verbinden-handy.png' });
assert.ok(await page.evaluate(() => { const d = $('#connDlg'); return d.scrollWidth <= d.clientWidth; }), 'am Handy nichts abgeschnitten');
await page.click('[data-revoke]'); await page.waitForSelector('[data-revoke]', { state: 'detached' });
assert.equal(await page.evaluate(() => calls.at(-1)), 'trennen c1');

/* Auftrag an die KI: erst hochladen, dann mit Text und IDs öffnen */
await page.click('#connClose'); await page.waitForSelector('#connDlg:not([open])', { state: 'attached' });
await page.setViewportSize({ width: 1180, height: 820 });
await page.evaluate(() => {
  window.opened = []; window.failUp = false; const from = sb.from;
  sb.from = () => { const q = from(); q.upsert = async rows => { opened.push('hoch ' + rows.length); return { error: failUp ? new Error('kaputt') : null }; }; return q; };
  window.open = u => { opened.push('auf ' + u); return { location: { replace: x => opened.push('ziel ' + x) }, close: () => opened.push('zu') }; };
  openNotebook(store.notebooks[0].id); showPanel('gestalten');
});
await page.fill('#aiIn', 'Kürzer & mit 100 % Übung?');
await page.waitForTimeout(400); await page.screenshot({ path: OUT + '/auftrag.png' });
await page.evaluate(() => { nb().pages[0].title = 'Gerade geändert'; nb().pages[0] = { ...nb().pages[0] }; save(); });
await page.click('button[value="claude"]'); await page.waitForFunction(() => opened.some(x => x.startsWith('ziel ')));
let log = await page.evaluate(() => opened);
assert.equal(log[0], 'auf ', 'das Fenster öffnet sofort, aber noch leer');
assert.ok(log.findIndex(x => x.startsWith('hoch ')) < log.findIndex(x => x.startsWith('ziel ')), 'erst hochladen, dann die KI: ' + log);
const goal = new URL(log.at(-1).slice(5)), ids = await page.evaluate(() => { const n = nb(), p = n.pages.find(x => x.id === ui.currentPage) || n.pages[0]; return ['nb:' + n.id, 'pg:' + n.id + ':' + p.id]; });
assert.equal(goal.origin + goal.pathname, 'https://claude.ai/new');
assert.ok(goal.searchParams.get('q').startsWith('Kürzer & mit 100 % Übung?\n'), 'der Auftrag kommt unverändert an');
for (const id of ids) assert.ok(goal.searchParams.get('q').includes('(' + id + ')'), id);
await page.evaluate(() => { opened.length = 0; });
await page.click('button[value="chatgpt"]');
log = await page.evaluate(() => opened);
assert.ok(log.length === 1 && log[0].startsWith('auf https://chatgpt.com/?q='), 'nichts zu speichern: sofort zu ChatGPT, ' + log);
await page.evaluate(() => { opened.length = 0; failUp = true; nb().pages[0] = { ...nb().pages[0], title: 'Noch einmal' }; save(); });
await page.click('button[value="claude"]'); await page.waitForFunction(() => opened.includes('zu'));
assert.ok(!(await page.evaluate(() => opened)).some(x => x.startsWith('ziel ')), 'ohne Abgleich geht kein Auftrag raus');

assert.deepEqual(errors, []);
await browser.close();
console.log('verbinden: alle Prüfungen bestanden');
