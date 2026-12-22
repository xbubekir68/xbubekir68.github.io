// Browser-Test (WebKit) für das Aussehen neuer Seiten: Quellen → Gestalten → Beispiel wählen. Gemini wird nachgestellt.
// Aufruf wie bei quellen.browser.mjs: Server im Repo-Ordner (py -m http.server 8765 --bind 127.0.0.1), dann
//   PW_DIR=<Ordner mit playwright@1.49.1> node xnotes/tests/stil.browser.mjs [Ordner für Bildschirmfotos]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { webkit } = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/' : import.meta.url)('playwright');

const OUT = process.argv[2] || '.', calls = [], errors = [];
const browser = await webkit.launch();
const page = await (await browser.newContext({ viewport: { width: 1180, height: 1000 }, serviceWorkers: 'block' })).newPage();
page.setDefaultTimeout(8000);
page.on('pageerror', e => errors.push(String(e)));
const long = Array.from({ length: 30 }, (_, i) => `**Punkt ${i + 1}.** ` + 'Die Kostenrechnung ordnet Kosten den Produkten zu und zeigt, was ein Stück wirklich kostet. '.repeat(3)).join('\n\n');
const MD = `# 1 Kostenrechnung\n## 1 Kostenrechnung\n> **Lernziele:**\n> - Kosten einteilen\n> - Deckungsbeitrag berechnen\n\nEinführung.\n## 1.1 Kostenarten\n${long}\n## 1.2 Zusammenfassung\nKurz.`;
await page.route('**/functions/v1/gemini/**', async r => {
  calls.push(JSON.parse(r.request().postData()));
  await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: MD }] } }] }) });
});
await page.addInitScript(() => localStorage.setItem('xnotes:guest', '1'));
await page.goto('http://127.0.0.1:8765/xnotes/');
await page.waitForSelector('#lib:not([hidden])');

// 1. Quellen im Notizbuch, dann Gestalten: alle Quellen sind schon gewählt, drei Beispiele stehen zur Auswahl
await page.evaluate(() => {
  sync = () => Promise.resolve(); session = { user: { id: 'test' } }; accessToken = async () => 'tok';
  const n = normNotebook({ id: 'bwl', title: 'BWL', pages: [{ id: 'leer', blank: true, title: '' }] });
  n.sources.push(normSource({ title: 'Kosten', text: 'Fixkosten fallen immer an.' }), normSource({ title: 'Folien', text: 'Deckungsbeitrag.' }));
  store.notebooks.push(n); openNotebook('bwl'); showPanel('gestalten');
});
await page.click('#xbuBtn2');
await page.waitForSelector('#xbuDlg[open]');
assert.match(await page.textContent('#xbuFileName'), /^Alle 2 Quellen\.txt/);
assert.deepEqual(await page.$$eval('#xbuStyles label > b', b => b.map(x => x.textContent)), ['Professionell', 'Mit Notizplatz', 'Einfach']);
const fits = () => page.$$eval('#xbuStyles .page', ps => ps.map(p => [...p.querySelectorAll('.blk')].every(b => b.getBoundingClientRect().bottom <= p.getBoundingClientRect().bottom)));
assert.deepEqual(await fits(), [true, true, true], 'Beispiele passen auf ihre Seite');
await page.waitForTimeout(400);
await page.screenshot({ path: OUT + '/stil-auswahl.png' });
await page.setViewportSize({ width: 375, height: 812 });
await page.waitForTimeout(300);
await page.screenshot({ path: OUT + '/stil-auswahl-handy.png' });
assert.ok(await page.evaluate(() => $('#xbuDlg').scrollWidth <= $('#xbuDlg').clientWidth), 'nichts ragt seitlich heraus');
await page.setViewportSize({ width: 1180, height: 1000 });

// 2. Gewählt wird vor dem Erstellen; die KI bekommt die Vorgaben und beide Quellen
await page.click('#xbuStyles label:has([value="notiz"])');
assert.equal(await page.evaluate(() => xbuStyle), 'notiz');
await page.click('#xbuStyles label:has([value="skript"])');
await page.click('#xbuGo');
await page.waitForFunction(() => nb().pages.length > 2);
assert.match(calls[0].systemInstruction.parts[0].text, /professionelles Skriptum/);
assert.match(calls[0].contents[0].parts[0].text, /Fixkosten fallen immer an[\s\S]*Deckungsbeitrag/);

// 3. Zu lange Seiten laufen auf einer Fortsetzung weiter, in der richtigen Reihenfolge und ohne Verlust
const res = await page.evaluate(() => nb().pages.map(p => ({ t: p.title, l: p.layout, n: p.blocks.length })));
assert.ok(res.every(p => p.l === 'skript'));
assert.deepEqual([res[0].t, res[1].t, res[2].t, res.at(-1).t], ['1 Kostenrechnung', '1.1 Kostenarten', '1.1 Kostenarten (Fortsetzung)', '1.2 Zusammenfassung']);
assert.equal(res.slice(1, -1).reduce((s, p) => s + p.n, 0), 30);
const fill = await page.evaluate(() => $$('.page', book).map(p => { p.style.contentVisibility = 'visible'; const r = p.getBoundingClientRect(); return (Math.max(...$$('.blk', p).map(b => b.getBoundingClientRect().bottom)) - r.top) / r.width; }));
assert.ok(fill.slice(1, -2).every(x => x > 1.15), 'volle Seiten vor der letzten Fortsetzung: ' + fill);
await page.waitForTimeout(700);
assert.ok(await page.evaluate(() => $$('.page', book).every(p => {
  p.style.contentVisibility = 'visible';
  const r = p.getBoundingClientRect(), end = r.top + r.width * 1.414;
  return $$('.blk', p).every(b => b.getBoundingClientRect().bottom <= end);
})), 'nichts abgeschnitten');
assert.equal(await page.$$eval('#book .opener .callout li', l => l.length), 2);
await page.evaluate(() => { showPanel(''); $('.page', book).scrollIntoView(); });
await page.waitForTimeout(500);
await page.screenshot({ path: OUT + '/stil-skript.png' });

// Dasselbe noch einmal gestaltet ersetzt die Seiten, statt sie zu verdoppeln
assert.deepEqual(await page.evaluate(md => { insertPages(styled(parseInput(md, 'x')), false, true); return nb().pages.map(p => p.title); }, MD), res.map(p => p.t));

// 4. Noch einmal gestalten schlägt das Aussehen des Notizbuchs vor, und die Seite lässt sich nachträglich umstellen
await page.evaluate(() => { setXbuStyle('buch'); openXbu(); });
assert.equal(await page.evaluate(() => xbuStyle), 'skript');
await page.evaluate(() => closeDlg($('#xbuDlg')));
await page.waitForFunction(() => !$('#xbuDlg').open);
await page.evaluate(() => showPanel('gestalten'));
await page.click('[data-layout="notiz"]');
assert.ok(await page.$('#book .page-body.notiz'));
await page.waitForTimeout(500);
await page.screenshot({ path: OUT + '/stil-notiz.png' });

// 5. Ganzes Notizbuch umstellen: alle vier Aussehen, kein Text und keine Notiz geht verloren, ein Schritt im Verlauf
await page.evaluate(() => {
  const p = nb().pages[2]; // die erste Fortsetzung bekommt eine Notiz an ihrem letzten Block
  p.texts.push({ ...clone(normPage({ blocks: [{ id: 'q', type: 'text', text: 'x' }], texts: [{ b: 'q', text: 'meine Notiz' }] }).texts[0]), b: p.blocks.at(-1).id });
  nb().pages.push(normPage({ id: 'frei', blank: true, title: '' }));
  renderBook(); undoStack.length = 0;
});
const state = () => page.evaluate(() => ({
  looks: [...new Set(nb().pages.filter(p => p.blocks.length).map(p => p.layout))], text: nb().pages.flatMap(p => p.blocks.map(b => b.text)).join('|'),
  note: nb().pages.flatMap(p => p.texts.filter(t => p.blocks.some(b => b.id === t.b)).map(t => t.text)), json: JSON.stringify(nb().pages), n: nb().pages.length, last: nb().pages.at(-1).id }));
const start = await state();
assert.deepEqual(start.note, ['meine Notiz']);
await page.click('[data-scope="all"]');
assert.equal(await page.$$eval('[data-layout][aria-pressed="true"]', b => b.length), 0, 'gemischt: nichts ausgewählt');
for (const [i, look] of ['notiz', 'buch', 'zettel', 'skript'].entries()) {
  await page.click(`[data-layout="${look}"]`);
  const s = await state();
  assert.deepEqual([s.looks, s.text, s.note, s.last], [[look], start.text, start.note, 'frei'], look);
  assert.equal(await page.getAttribute(`[data-layout="${look}"]`, 'aria-pressed'), 'true');
  assert.equal(await page.evaluate(() => undoStack.length), i + 1);
  assert.ok(await page.evaluate(() => $$('.page', book).every(p => { p.style.contentVisibility = 'visible'; const r = p.getBoundingClientRect(); return r.height <= r.width * 1.414 + 2; })), look + ': jede Seite bleibt A4');
  if (look === 'notiz') { await page.waitForTimeout(500); await page.screenshot({ path: OUT + '/stil-alle.png' }); }
}
const end = await state();
await page.evaluate(() => { for (let i = 0; i < 4; i++) undo(); });
assert.equal((await state()).json, start.json, 'Rückgängig stellt alles genau wieder her');
await page.evaluate(() => { for (let i = 0; i < 4; i++) redo(); });
assert.equal((await state()).json, end.json, 'Wiederholen ebenso');

// Nur „Diese Seite“: die anderen bleiben, wie sie sind
await page.click('[data-scope="page"]');
await page.evaluate(() => { ui.currentPage = nb().pages[0].id; syncPageControls(); });
await page.evaluate(() => setLayout('buch'));
assert.deepEqual((await state()).looks, ['buch', 'skript']);

// 6. Jedes Aussehen übersteht Speichern und Laden, Unbekanntes wird einfach
assert.deepEqual(await page.evaluate(() => ['skript', 'notiz', 'buch', 'zettel', 'quatsch'].map(layout => normPage({ layout, blocks: [{ type: 'text', text: 'x' }] }).layout)), ['skript', 'notiz', 'buch', 'zettel', 'buch']);
assert.deepEqual(errors, []);
await browser.close();
console.log('stil: alle Prüfungen bestanden');
