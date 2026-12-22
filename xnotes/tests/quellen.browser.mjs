// Browser-Test für die Quellen in xnotes (WebKit wie Safari auf dem iPad). Gemini wird nachgestellt, es braucht kein Konto.
// 1. Im Repo-Ordner: py -m http.server 8765 --bind 127.0.0.1
// 2. Playwright 1.49.1 in einem eigenen Ordner installieren (npm i playwright@1.49.1), dann:
//    PW_DIR=<dieser Ordner> node xnotes/tests/quellen.browser.mjs [Ordner für Bildschirmfotos]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { webkit } = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/' : import.meta.url)('playwright');

const URL = 'http://127.0.0.1:8765/xnotes/';
const OUT = process.argv[2] || '.';
const browser = await webkit.launch();
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error' && !/supabase|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
// Gemini nachstellen: liest das PDF ab bzw. antwortet mit Belegen
let geminiCalls = [], geminiUrls = [];
await page.route('**/functions/v1/gemini/**', async r => {
  const body = JSON.parse(r.request().postData());
  geminiCalls.push(body); geminiUrls.push(r.request().url());
  const sys = body.systemInstruction.parts[0].text;
  const text = /wörtlich als Markdown/.test(sys)
    ? '--- Seite 1 ---\n# Huffman\nHäufige Zeichen bekommen ==kurze Codes==.\n\n--- Seite 2 ---\nDie Formel $H = -\\sum p \\log p$ gibt die Entropie.'
    : 'Laut deinem Skript ist Huffman **verlustfrei** [Q1]. Siehe auch [S. 1, Q1] und [Q9].';
  await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) });
});

await page.addInitScript(() => localStorage.setItem('xnotes:guest', '1'));
await page.goto(URL);
await page.waitForSelector('#lib:not([hidden])');
await page.evaluate(() => { sync = () => Promise.resolve(); openNotebook(SAMPLE_ID); });
await page.waitForSelector('#srcList', { state: 'attached' });
await page.evaluate(() => { if (!$('#side').classList.contains('open') && sideDrawer()) toggleSide(); });

// 1. Text-Datei wird ohne KI zur Quelle
await page.setInputFiles('#fileIn', { name: 'Skript Kapitel 4.txt', mimeType: 'text/plain', buffer: Buffer.from('# Kapitel 4\nHuffman ist verlustfrei.\n\nZweiter Absatz mit ==Begriff==.') });
await page.waitForSelector('#srcList [data-src]');
assert.equal(await page.textContent('#srcList [data-src] b'), 'Skript Kapitel 4');
assert.match(await page.textContent('#srcList [data-src] small'), /^Text · \d+ Wörter$/);

// 2. Cloud-Zeile sq:<nb>:<quelle> entsteht, wird als geändert markiert, und das Notizbuch bekommt ein neues Datum
const rows = await page.evaluate(() => { persist(true); const r = rowsOf(store); return { keys: Object.keys(r).filter(k => k.startsWith('sq:')), dirty: Object.keys(store.sync.dirty).filter(k => k.startsWith('sq:')), nbRowHasText: /Huffman ist/.test(r['nb:' + store.current]) }; });
assert.equal(rows.keys.length, 1);
assert.deepEqual(rows.dirty, rows.keys);
assert.equal(rows.nbRowHasText, false, 'Text der Quelle gehört nicht in die Notizbuch-Zeile');

// 3. Ansehen, Entfernen, Rückgängig
await page.click('#srcList [data-src]');
await page.waitForSelector('#srcDlg[open]');
assert.equal(await page.textContent('#srcText h3'), 'Kapitel 4');
assert.equal(await page.textContent('#srcText mark'), 'Begriff');
await page.screenshot({ path: OUT + '/quelle-dialog.png' });
await page.click('#srcDel');
await page.waitForFunction(() => !document.querySelector('#srcList [data-src]'));
await page.click('#toast button');
await page.waitForSelector('#srcList [data-src]');

// 4. PDF ohne Konto: fragt nach der Anmeldung statt Gemini zu rufen
await page.waitForFunction(() => !$('#srcDlg').open);
await page.setInputFiles('#fileIn', { name: 'vorlesung.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
await page.waitForSelector('#authDlg[open]');
assert.equal(geminiCalls.length, 0);
await page.evaluate(() => closeDlg($('#authDlg')));
await page.waitForFunction(() => !$('#authDlg').open);

// 5. PDF mit Konto: xbu liest es ab, Seitenmarken und Formeln erscheinen
await page.evaluate(() => { session = { user: { id: 'test' } }; accessToken = async () => 'tok'; });
await page.setInputFiles('#fileIn', { name: 'vorlesung.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
await page.waitForSelector('#srcList [data-src]:nth-child(2)', { state: 'attached' });
await page.evaluate(() => { if (sideDrawer() && !$('#side').classList.contains('open')) toggleSide(); }); // die Anmeldung hatte die Leiste zugeklappt
await page.waitForTimeout(400);
assert.equal(geminiCalls.at(-1).contents[0].parts[0].inlineData.mimeType, 'application/pdf');
assert.match(await page.textContent('#srcList [data-src]:nth-child(2) small'), /^PDF · /);
await page.screenshot({ path: OUT + '/quellen-leiste.png' });
await page.click('#srcList [data-src]:nth-child(2)');
await page.waitForSelector('#srcDlg[open] .src-pg');
assert.deepEqual(await page.$$eval('#srcText .src-pg', els => els.map(e => e.textContent)), ['Seite 1', 'Seite 2']);
assert.ok(await page.$('#srcText .tex, #srcText math'), 'Formel wird als Formel gesetzt');

// 6. Lernseiten aus der Quelle: Dialog „Mit xbu gestalten“ mit ihrem Text, Ziel dieses Notizbuch
await page.click('#srcMake');
await page.waitForSelector('#xbuDlg[open]');
assert.match(await page.textContent('#xbuFileName'), /^vorlesung\.txt · /);
assert.equal(await page.getAttribute('[data-target="add"]', 'aria-pressed'), 'true');
await page.evaluate(() => closeDlg($('#xbuDlg')));
await page.waitForFunction(() => !$('#xbuDlg').open);

// 7. Frag xbu: Quellen gehen mit, [Q1] wird zum Link auf die Quelle, [S. 1, Q1] zu zwei Links, [Q9] bleibt Text
await page.evaluate(() => showPanel('verstehen'));
assert.ok(await page.isVisible('.ask-hint'));
await page.fill('#askIn', 'Ist Huffman verlustfrei?');
await page.press('#askIn', 'Enter');
await page.waitForSelector('#askOut .a:not(.wait) .pref');
const ask = geminiCalls.at(-1);
assert.match(ask.contents[0].parts[1].text, /^Quellen:\n\n\[Q1\] „Skript Kapitel 4“/);
assert.match(ask.systemInstruction.parts[0].text, /\[Q1\] für Quellen/);
const refs = await page.$$eval('#askOut .pref', els => els.map(e => [e.textContent, e.dataset.src ? 'src' : 'page']));
assert.deepEqual(refs, [['Skript Kapitel 4', 'src'], ['S. 1', 'page'], ['Skript Kapitel 4', 'src']]);
assert.match(await page.textContent('#askOut .a'), /\[Q9\]/);
await page.screenshot({ path: OUT + '/frag-xbu.png' });
assert.ok(await page.isHidden('.ask-hint'), 'nach der ersten Antwort ist der Hinweis weg');
// Antworten bleiben bei ihrem Notizbuch
const home = await page.evaluate(() => { const id = nb().id; store.notebooks.push(normNotebook({ id: 'anderes', title: 'Anderes', pages: [{ id: 'a1', title: 'Leer', blocks: [] }] })); openNotebook('anderes'); showPanel('verstehen'); return id; });
assert.deepEqual([await page.isHidden('#askOut .answer'), await page.isVisible('.ask-hint')], [true, true]);
assert.match(await page.innerText('#cards'), /Merke-Kästen fügst du unter „Gestalten“ ein/);
await page.evaluate(id => { openNotebook(id); store.notebooks = store.notebooks.filter(n => n.id !== 'anderes'); showPanel('verstehen'); }, home);
assert.ok(await page.isVisible('#askOut .answer'));
await page.click('#askOut .pref[data-src]');
await page.waitForSelector('#srcDlg[open]');
assert.equal(await page.textContent('#srcTitle'), 'Skript Kapitel 4');
await page.evaluate(() => closeDlg($('#srcDlg')));

// 8. Aus der Cloud: neue Quelle kommt an, gelöschte verschwindet, Reihenfolge nach Datum
const fromCloud = await page.evaluate(() => {
  const n = nb(), first = n.sources[0].id;
  applyRows([{ id: `sq:${n.id}:wolke`, updated: Date.now() + 5, deleted: false, data: { title: 'Vom iPad', kind: 'bild', text: 'Foto-Text', added: 1 } }]);
  const afterAdd = n.sources.map(q => q.title);
  applyRows([{ id: `sq:${n.id}:${first}`, updated: Date.now() + 10, deleted: true, data: null }]);
  return { afterAdd, afterDel: n.sources.map(q => q.title), list: [...document.querySelectorAll('#srcList [data-src] b')].map(b => b.textContent), dirty: Object.keys(store.sync.dirty).filter(k => k.includes('wolke')) };
});
assert.deepEqual(fromCloud.afterAdd, ['Vom iPad', 'Skript Kapitel 4', 'vorlesung']);
assert.deepEqual(fromCloud.afterDel, ['Vom iPad', 'vorlesung']);
assert.deepEqual(fromCloud.list, ['Vom iPad', 'vorlesung']);
assert.equal(await page.textContent('#srcList [data-src] small'), 'Foto · 1 Wort');
assert.deepEqual(fromCloud.dirty, [], 'Übernommenes geht nicht als eigene Änderung zurück');

// 9. Nach dem Neuladen sind die Quellen noch da
await page.evaluate(() => { session = null; persist(true); });
await page.reload();
await page.waitForSelector('#lib:not([hidden])');
const after = await page.evaluate(() => store.notebooks.find(n => n.id === SAMPLE_ID).sources.map(q => q.title));
assert.deepEqual(after, ['Vom iPad', 'vorlesung']);

// 10. Handy: Seitenleiste mit Quellen
await page.setViewportSize({ width: 390, height: 844 });
await page.evaluate(() => { openNotebook(SAMPLE_ID); toggleSide(); });
await page.waitForTimeout(400);
await page.screenshot({ path: OUT + '/handy.png' });

assert.deepEqual(errors, []);
// xbu denkt mit Gemini Helium, niedrige Denkstufe (sonst dauert es lange)
assert.ok(geminiUrls.length && geminiUrls.every(u => u.includes('/models/gemini-helium:generateContent')), 'xnotes fragt Gemini Helium');
assert.ok(geminiCalls.every(b => b.generationConfig?.thinkingConfig?.thinkingLevel === 'LOW'), 'niedrige Denkstufe');
console.log('quellen: alle Prüfungen bestanden');
await browser.close();
