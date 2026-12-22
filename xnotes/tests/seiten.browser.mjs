// Browser-Test (WebKit) für Suche, Seite löschen mit Rückgängig und die Werkzeugzeile am Handy. Ohne Konto, ohne KI.
// Aufruf wie bei quellen.browser.mjs: Server im Repo-Ordner (py -m http.server 8765 --bind 127.0.0.1), dann
//   PW_DIR=<Ordner mit playwright@1.49.1> node xnotes/tests/seiten.browser.mjs [Ordner für Bildschirmfotos]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { webkit } = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/' : import.meta.url)('playwright');

const OUT = process.argv[2] || '.';
const browser = await webkit.launch();
const page = await (await browser.newContext({ viewport: { width: 1180, height: 820 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
let asked = [], answer = true;
page.on('dialog', d => { asked.push(d.message()); return answer ? d.accept() : d.dismiss(); });
await page.addInitScript(() => localStorage.setItem('xnotes:guest', '1'));
await page.goto('http://127.0.0.1:8765/xnotes/');
const ready = async () => { await page.waitForSelector('#lib:not([hidden])'); await page.waitForFunction(() => getComputedStyle(document.querySelector('#xsplash')).visibility === 'hidden'); }; // der Ladebildschirm ist weg
await ready();

// Notizbuch mit drei Seiten, Textfeldern (auch auf einer weit entfernten leeren Seite) und einer Quelle
await page.evaluate(() => {
  const far = blankPage(); far.id = 'leer';
  far.texts.push({ id: 'tx2', b: '_page', x: .1, y: 1.1, fs: .03, color: '#1F1D24', text: 'Zebrastreifen ganz unten' });
  const n = normNotebook({ id: 'sn', title: 'Suchen', pages: [
    { id: 'a', title: 'Erste', blocks: [{ id: 'b1', type: 'text', text: 'Hier steht ==Huffman==.' }], texts: [{ id: 'tx1', b: 'b1', x: 0, y: .1, fs: .03, color: '#1F1D24', text: 'Merkzettel' }] },
    { id: 'b', title: 'Zweite', blocks: [{ id: 'b2', type: 'text', text: 'Nur Text.' }] }, { id: 'c', title: 'Dritte', blocks: [{ id: 'b3', type: 'text', text: 'Noch mehr.' }] }, far],
    sources: [{ id: 'q1', title: 'Skript', kind: 'text', added: 1, text: 'Zeile\n\n'.repeat(400) + 'Der ==Quagga==baum (a+b) wächst.\n\nNoch ein Quagga.' }] });
  store.notebooks.push(n); openNotebook('sn');
});
await page.waitForTimeout(400);

/* Suche */
await page.click('[data-show-panel="suchen"]');
const closeSrc = async () => { await page.click('#srcClose'); await page.waitForSelector('#srcDlg:not([open])', { state: 'attached' }); };
const find = async q => { await page.fill('#searchIn', q); return page.locator('#searchOut button').allInnerTexts(); };
assert.match((await find('huffman'))[0], /^Erste/);
assert.match((await find('merkzettel'))[0], /^Erste/, 'Textfeld auf einer Lernseite');
const zebra = await find('zebra');
assert.equal(zebra.length, 1);
assert.match(zebra[0], /^Seite 4/, 'leere Seiten heißen nach ihrer Nummer');
await page.click('#searchOut button');
await page.waitForFunction(() => { const r = document.querySelector('.tx[data-id="tx2"]')?.getBoundingClientRect(); return r && r.top > 100 && r.bottom < innerHeight; }, null, { timeout: 5000 });
await page.screenshot({ path: OUT + '/suche-textfeld.png' });
assert.match((await find('quaggabaum (a'))[0], /^Quelle: Skript/, 'Quelle, über eine Markierung hinweg und mit Sonderzeichen');
await page.click('#searchOut button');
await page.waitForSelector('#srcDlg[open]');
assert.equal(await page.locator('#srcText mark.hit').allInnerTexts().then(t => t.join('')), 'Quaggabaum (a');
const inView = () => page.evaluate(() => { const b = document.querySelector('#srcText').getBoundingClientRect(), m = document.querySelector('#srcText mark.hit').getBoundingClientRect(); return m.top >= b.top && m.bottom <= b.bottom; });
assert.ok(await inView(), 'die Quelle springt zum Treffer');
await page.waitForTimeout(300);
await page.screenshot({ path: OUT + '/suche-quelle.png' });
await closeSrc();
await find('quagga'); await page.click('#searchOut button');
assert.equal(await page.locator('#srcText mark.hit').count(), 2);
await closeSrc();
await page.evaluate(() => openSource('q1'));
assert.equal(await page.locator('#srcText mark.hit').count(), 0, 'ohne Suche keine Markierung');
await closeSrc();
await find('gibt es nicht');
assert.match(await page.innerText('#searchOut'), /Nichts gefunden/);
await page.click('[data-show-panel="suchen"]');

/* Seite löschen und zurückholen */
const ids = () => page.evaluate(() => nb().pages.map(p => p.id).join());
const del = pid => page.evaluate(id => { scrollToPage(id); document.querySelector('#delPage').click(); }, pid);
answer = false; asked = [];
await del('b');
assert.equal(await ids(), 'a,b,c,leer', 'abgebrochen');
answer = true;
await page.evaluate(() => { const p = pageById('b'), s = snapshot('b'); p.blocks[0].text = 'Geändert.'; renderPage('b'); commit('b', s); });
await del('b');
assert.equal(asked.length, 2); assert.match(asked[1], /„Zweite“ samt Handschrift/);
assert.equal(await ids(), 'a,c,leer');
await page.waitForSelector('#toast.on button');
await page.screenshot({ path: OUT + '/seite-geloescht.png' });
await page.click('#toast button');
assert.equal(await ids(), 'a,b,c,leer', 'der Hinweis holt sie an ihren Platz zurück');
await page.waitForFunction(() => document.querySelector('#pageNo').textContent === 'S. 2 / 4');
await page.click('#undo');
assert.equal(await page.evaluate(() => pageById('b').blocks[0].text), 'Nur Text.', 'auch die Schritte davor gehen noch');
await page.click('#redo'); await page.click('#redo');
assert.equal(await ids(), 'a,c,leer', 'Wiederholen löscht wieder');
// ein Abgleich, der die gelöschte Seite meldet, nimmt den Schritt nicht weg
await page.evaluate(() => { persist(true); store.sync.dirty = {}; applyRows([{ id: 'pg:sn:b', updated: Date.now(), deleted: true, data: null }]); });
await page.keyboard.press('Control+z');
assert.equal(await ids(), 'a,b,c,leer');
assert.equal(await page.evaluate(() => pageById('b').blocks[0].text), 'Geändert.');
assert.ok(await page.evaluate(() => { persist(true); return store.sync.dirty['pg:sn:b'] > 0; }), 'die zurückgeholte Seite geht wieder in die Cloud');
// zwischendurch weitergeschrieben, dann erst der Hinweis; danach ein anderes Notizbuch
await del('b');
await page.evaluate(() => { const s = snapshot('a'); pageById('a').title = 'Neu'; renderPage('a'); commit('a', s); });
await page.click('#toast button');
assert.equal(await ids(), 'a,b,c,leer'); assert.equal(await page.evaluate(() => pageById('a').title), 'Neu');
await del('c');
await page.evaluate(() => openNotebook(store.notebooks[0].id));
await page.click('#toast button');
assert.equal(await page.evaluate(() => nbById('sn').pages.map(p => p.id).join()), 'a,b,c,leer', 'auch wenn inzwischen ein anderes Notizbuch offen ist');
// leere Seite: ohne Rückfrage. Letzte Seite: das Notizbuch bekommt eine leere, Rückgängig räumt sie wieder weg
await page.evaluate(() => { store.notebooks.push(normNotebook({ id: 'ln', title: 'Leer', pages: [{ id: 'l1', blank: true }, { id: 'l2', blank: true }] })); openNotebook('ln'); });
asked = [];
await del('l2');
assert.equal(asked.length, 0); assert.equal(await ids(), 'l1');
answer = false;
await del('l1');
assert.equal(asked.length, 1); assert.match(asked[0], /ist jetzt leer/);
assert.equal(await page.evaluate(() => nb().pages.length === 1 && nb().pages[0].id !== 'l1'), true);
await page.click('#toast button');
assert.equal(await ids(), 'l1');
await page.click('#undo');
assert.equal(await ids(), 'l1,l2');
// übersteht das Neuladen
await page.evaluate(() => persist(true)); await page.reload(); await ready();
assert.equal(await page.evaluate(() => nbById('sn').pages.map(p => p.id).join() + '|' + nbById('ln').pages.map(p => p.id).join()), 'a,b,c,leer|l1,l2');

/* Werkzeugzeile: nichts überdeckt sich, von 320 px bis zum iPad */
await page.evaluate(() => openNotebook('sn'));
for (const w of [320, 360, 375, 393, 430, 600, 601, 640, 744, 820, 1180]) {
  await page.setViewportSize({ width: w, height: 812 });
  await page.waitForTimeout(250); // Leiste gleitet an ihren Platz
  const r = await page.evaluate(() => {
    const b = q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.right]; }, L = b('.tg-left'), T = b('.tools-row .tg-tools'), R = b('.tg-right');
    const kids = q => [...document.querySelectorAll(q + ' .tb')].filter(x => x.offsetParent).map(x => x.getBoundingClientRect());
    const sub = document.querySelector('#subbar'), sw = [...document.querySelectorAll('#subbar .sw')].filter(x => x.offsetParent), s = sub.getBoundingClientRect();
    const mid = (x, dy) => { const c = x.getBoundingClientRect(); return document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2 + dy) === x; };
    return { left: Math.max(...kids('.tg-left').map(x => x.right)) <= T[0] + .5, right: T[1] <= Math.min(...kids('.tg-right').map(x => x.left)) + .5, out: R[1] <= innerWidth && L[0] >= 0,
      size: sw[0].getBoundingClientRect().width, hit: mid(sw[0], 17) && mid(sw[0], -17), cut: sw.at(-1).getBoundingClientRect().right > s.right, v: sub.scrollHeight > sub.clientHeight };
  });
  assert.ok(r.left && r.right && r.out, `Werkzeugzeile bei ${w} px: ${JSON.stringify(r)}`);
  assert.ok(r.size >= 26 && r.hit && !r.v, `Farbpunkte bei ${w} px: ${JSON.stringify(r)}`);
  if (w >= 375) assert.ok(!r.cut, `alle Farben sichtbar bei ${w} px: ${JSON.stringify(r)}`);
  if (w === 375 || w === 820) await page.screenshot({ path: `${OUT}/leiste-${w}.png` });
}
assert.deepEqual(errors, []);
await browser.close();
console.log('seiten.browser: alle Prüfungen bestanden');
