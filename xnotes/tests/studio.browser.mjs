// Browser-Test für Mindmap und Quiz in xnotes (WebKit). Gemini wird nachgestellt, es braucht kein Konto.
// Aufruf wie bei quellen.browser.mjs: Server im Repo-Ordner (py -m http.server 8765 --bind 127.0.0.1), dann
//   PW_DIR=<Ordner mit playwright@1.49.1> node xnotes/tests/studio.browser.mjs [Ordner für Bildschirmfotos]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { webkit } = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/' : import.meta.url)('playwright');

const OUT = process.argv[2] || '.';
const browser = await webkit.launch();
const page = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error' && !/supabase|Failed to load resource/i.test(m.text())) errors.push(m.text()); });

// Gemini: 7 Äste (einer zu viel) mit einer Ebene zu tief, ein Quiz mit einer kaputten Frage
const TREE = { t: 'Codieren und Komprimieren', c: [
  { t: 'Huffman', c: [{ t: 'häufig = kurz', c: [{ t: 'zu tief' }] }, { t: 'präfixfrei' }, { t: 'verlustfrei' }] },
  { t: 'RLE', c: [{ t: 'Läufe zählen' }, { t: 'gut bei Flächen' }] },
  { t: 'JPEG', c: [{ t: 'verlustbehaftet' }, { t: 'Fotos' }] },
  { t: 'Zahlensysteme', c: [{ t: 'Binär' }, { t: 'Hexadezimal' }, { t: 'Umrechnen' }] },
  { t: 'Gatter', c: [{ t: 'UND' }, { t: 'ODER' }, { t: 'NICHT' }] },
  { t: 'Entropie', c: [{ t: '$H = -\\sum p \\log p$' }] },
  { t: 'Siebter Ast' }] };
const QUIZ = { fragen: [
  { frage: 'Welches Verfahren ist verlustbehaftet?', antworten: ['RLE', 'Huffman', 'JPEG', 'ZIP'], richtig: 2, warum: 'JPEG verwirft Details [S. 1].' },
  { frage: 'Kaputt', antworten: ['a', 'b'], richtig: 5, warum: '' },
  { frage: 'Was macht RLE?', antworten: ['Zählt gleiche Pixel', 'Sortiert Zeichen', 'Rundet Farben', 'Löscht Zeilen'], richtig: 0, warum: 'RLE fasst Läufe zusammen [S. 1, Q1].' }] };
const calls = [];
await page.route('**/functions/v1/gemini/**', async r => {
  const body = JSON.parse(r.request().postData());
  calls.push(body);
  const sys = body.systemInstruction.parts[0].text;
  const text = JSON.stringify(/Mindmap/.test(sys) ? TREE : QUIZ);
  await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: '```json\n' + text + '\n```' }] } }] }) });
});

await page.addInitScript(() => localStorage.setItem('xnotes:guest', '1'));
await page.goto('http://127.0.0.1:8765/xnotes/');
await page.waitForSelector('#lib:not([hidden])');
await page.evaluate(() => {
  sync = () => Promise.resolve(); session = { user: { id: 'test' } }; accessToken = async () => 'tok';
  openNotebook(SAMPLE_ID);
  nb().sources.push(normSource({ title: 'Skript', text: 'RLE zählt Läufe.' }));
  showPanel('verstehen');
});

// 1. Mindmap: neue Seite hinter der aktuellen, quer, höchstens 6 Äste und 2 Ebenen
const before = await page.evaluate(() => ({ n: nb().pages.length, cur: nb().pages.findIndex(p => p.id === ui.currentPage) }));
assert.match(await page.innerText('#mmBtn'), /^Mindmap/);
await page.click('#mmBtn');
await page.waitForFunction(n => nb().pages.length === n + 1, before.n);
const mm = await page.evaluate(i => { const p = nb().pages[i + 1]; return { chapter: p.chapter, title: p.title, landscape: p.landscape, b: p.blocks[0] }; }, before.cur);
assert.equal(calls[0].generationConfig.responseMimeType, 'application/json');
assert.match(calls[0].contents[0].parts[1].text, /^Quellen:/);
assert.deepEqual([mm.chapter, mm.title, mm.landscape, mm.b.type], ['Mindmap', 'Codieren und Komprimieren', true, 'mindmap']);
assert.equal(mm.b.tree.c.length, 6);
assert.equal(mm.b.tree.c[0].c[0].c, undefined, 'keine dritte Ebene');
assert.match(mm.b.text, /^- Codieren und Komprimieren\n {2}- Huffman\n {4}- häufig = kurz/);
await page.waitForTimeout(700);
const fit = await page.evaluate(() => {
  const blk = $('.blk.mm'), pg = blk.closest('.page'), b = blk.getBoundingClientRect(), r = pg.getBoundingClientRect();
  return { nodes: $$('.mm-b', blk).length, inside: b.bottom <= r.bottom && b.right <= r.right && b.left >= r.left, formula: !!blk.querySelector('.tex, math') };
});
assert.deepEqual(fit, { nodes: 6, inside: true, formula: true });
await page.screenshot({ path: OUT + '/mindmap.png' });

// 2. Suche findet Begriffe der Mindmap, und nach dem Neuladen ist sie noch da
assert.ok(await page.evaluate(() => { showPanel('suchen'); $('#searchIn').value = 'präfixfrei'; search('präfixfrei'); return $('#searchOut').textContent.includes('Codieren und Komprimieren'); }));
await page.evaluate(() => { session = null; persist(true); });
await page.reload();
await page.waitForSelector('#lib:not([hidden])');
assert.equal(await page.evaluate(() => store.notebooks.find(n => n.id === SAMPLE_ID).pages.filter(p => p.blocks[0]?.type === 'mindmap').length), 1);

// 3. Quiz: kaputte Frage fällt weg, Antworten gemischt, richtig/falsch mit Erklärung, Auswertung
await page.evaluate(() => { sync = () => Promise.resolve(); session = { user: { id: 'test' } }; accessToken = async () => 'tok'; openNotebook(SAMPLE_ID); showPanel('verstehen'); });
await page.click('#quizBtn');
await page.waitForSelector('#quizDlg[open]');
assert.equal(await page.textContent('#quizStep'), 'Frage 1 von 2');
assert.equal(await page.isDisabled('#quizNext'), true);
await page.click('.quiz-opt:has-text("JPEG")');
assert.equal(await page.textContent('.quiz-opt.right'), 'JPEG');
assert.equal(await page.$('.quiz-opt.wrong'), null);
assert.match(await page.textContent('#quizWhy'), /^Richtig\. JPEG verwirft Details S\. 1\.$/);
await page.screenshot({ path: OUT + '/quiz-frage.png' });
await page.click('#quizNext');
assert.equal(await page.textContent('#quizStep'), 'Frage 2 von 2');
assert.equal(await page.textContent('#quizNext'), 'Auswertung');
await page.click('.quiz-opt:has-text("Rundet Farben")');
assert.equal(await page.textContent('.quiz-opt.wrong'), 'Rundet Farben');
assert.equal(await page.textContent('.quiz-opt.right'), 'Zählt gleiche Pixel');
assert.deepEqual(await page.$$eval('#quizWhy .pref', els => els.map(e => e.textContent)), ['S. 1', 'Skript']);
await page.click('#quizNext');
assert.equal(await page.textContent('#quizQ'), '1 von 2 richtig');
assert.equal(await page.$$eval('.quiz-miss', els => els.length), 1);
assert.match(await page.textContent('#quizOpts > :first-child'), /^Lies die Stellen/);
await page.screenshot({ path: OUT + '/quiz-auswertung.png' });
await page.click('#quizNext'); // Neues Quiz
await page.waitForFunction(() => $('#quizStep').textContent === 'Frage 1 von 2' && $('#quizDlg').open);
assert.equal(calls.length, 3);

// 4. Ohne Inhalt fragt xnotes Gemini gar nicht erst
await page.evaluate(() => closeDlg($('#quizDlg')));
await page.waitForFunction(() => !$('#quizDlg').open);
await page.evaluate(() => { const n = normNotebook({ title: 'Leer' }); store.notebooks.push(n); openNotebook(n.id); showPanel('verstehen'); });
await page.click('#quizBtn');
assert.match(await page.textContent('#toast'), /Füge erst Seiten oder Quellen hinzu/);
assert.equal(calls.length, 3);

assert.deepEqual(errors, []);
console.log('studio: alle Prüfungen bestanden');
await browser.close();
