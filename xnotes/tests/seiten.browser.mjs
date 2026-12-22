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
const ready = async () => { await page.waitForSelector('#lib:not([hidden])'); await page.waitForFunction(() => { const x = document.querySelector('#xsplash'); return !x || getComputedStyle(x).visibility === 'hidden'; }); }; // der Ladebildschirm ist weg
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
const del = pid => page.evaluate(id => { scrollToPage(id); deletePage(); }, pid);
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

/* Gestalten: Schalter, Menü und was früher doppelt in der Leiste stand */
await page.evaluate(() => {
  store.notebooks.push(normNotebook({ id: 'gn', title: 'Gestalten', pages: [{ id: 'g1', title: 'Mit Begriff', blocks: [{ id: 'x1', type: 'text', text: 'Das ==Quagga== und ==Zebra==.' }] }, { id: 'g2', title: 'Ohne', blocks: [{ id: 'x2', type: 'text', text: 'Nichts markiert.' }] }, { id: 'g3', blank: true, paper: 'kariert' }] }));
  openNotebook('gn'); showPanel('gestalten');
});
const tapes = pid => page.evaluate(id => pageById(id).tapes.length, pid), onSw = () => page.isChecked('#autoTape');
const goTo = async (pid, no) => { await page.evaluate(id => scrollToPage(id), pid); await page.waitForFunction(t => document.querySelector('#pageFor').textContent === t, 'S. ' + no); };
await goTo('g1', 1);
await page.click('label:has(#autoTape)');
assert.deepEqual([await tapes('g1'), await onSw()], [2, true]);
await page.keyboard.press('m'); // der Schalter hat den Fokus, Kürzel gelten trotzdem
assert.equal(await page.evaluate(() => ui.tool), 'marker');
await page.keyboard.press('Control+z');
assert.deepEqual([await tapes('g1'), await onSw()], [0, false], 'Rückgängig stellt auch den Schalter zurück');
await page.click('label:has(#autoTape)'); await page.click('label:has(#autoTape)');
assert.deepEqual([await tapes('g1'), await onSw()], [0, false]);
await goTo('g2', 2);
await page.click('label:has(#autoTape)');
assert.deepEqual([await tapes('g2'), await onSw()], [0, false], 'ohne Fachbegriffe springt der Schalter zurück');
await page.evaluate(() => { xbu = () => new Promise(ok => { window.done = () => ok('## Ohne\n\nJetzt mit ==Begriff==.'); }); });
await page.click('#improveBtn');
assert.match(await page.innerText('#improveBtn'), /xbu verbessert die Seite/); assert.ok(await page.isDisabled('#improveBtn'));
await page.evaluate(() => done());
await page.waitForFunction(() => pageById('g2').blocks[0].text.includes('Begriff'));
assert.match(await page.innerText('#improveBtn'), /^Seite verbessern/);
await goTo('g3', 3);
assert.match(await page.innerText('#paperBtn'), /Jetzt: Kariert/);
await page.click('#paperBtn'); await page.waitForSelector('#nbDlg[open]'); await page.click('#nbCancel'); await page.waitForSelector('#nbDlg:not([open])', { state: 'attached' });
await page.screenshot({ path: OUT + '/gestalten.png' });
await page.click('#nbMenuBtn');
assert.deepEqual((await page.locator('#menu button:not([data-cover])').allInnerTexts()).filter(t => /Umbenennen|Umschlag|Exportieren|Papierkorb/.test(t)).length, 4);
await page.keyboard.press('Escape');
assert.equal(await page.evaluate(() => document.activeElement.id), 'nbMenuBtn', 'der Fokus kommt zurück');

/* Seite hinzufügen: Papierliste unter dem Knopf, Antippen fügt die Seite ein */
const count = () => page.evaluate(() => nb().pages.length), shut = () => page.waitForSelector('#nbDlg:not([open])', { state: 'attached' });
await page.click('#addPageBtn'); await page.waitForSelector('#nbDlg.add-mode[open]');
assert.equal(await page.innerText('#nbWhere'), 'hinter Seite 3');
assert.equal(await page.getAttribute('#nbPane [aria-current]', 'data-tpl'), 'kariert', 'vorgeschlagen ist das Papier der aktuellen leeren Seite');
assert.ok(await page.evaluate(() => { const d = document.querySelector('#nbDlg').getBoundingClientRect(), b = document.querySelector('#addPageBtn').getBoundingClientRect(); return d.top >= b.bottom && Math.abs(d.right - b.right) < 2 && d.bottom <= innerHeight; }), 'die Liste hängt unter dem Knopf');
await page.keyboard.press('ArrowRight');
assert.equal(await page.evaluate(() => document.activeElement.dataset.tpl), 'millimeter');
assert.equal(await count(), 3, 'Pfeiltasten wählen nur aus');
await page.keyboard.press('p');
assert.equal(await page.evaluate(() => ui.tool), 'marker', 'Kürzel wirken nicht hinter dem Fenster');
await page.keyboard.press('Escape'); await shut();
assert.deepEqual([await count(), await page.evaluate(() => ui.panel)], [3, 'gestalten'], 'Esc schließt nur die Liste');
await page.click('#addPageBtn'); await page.waitForSelector('#nbDlg[open]');
await page.mouse.click(200, 500); await shut();
assert.equal(await count(), 3, 'daneben tippen schließt');
await page.click('#addPageBtn'); await page.waitForSelector('#nbDlg[open]');
await page.click('#nbTint [data-tint="gelb"]'); await page.click('#nbOrient [data-orient="quer"]');
assert.equal(await count(), 3);
await page.screenshot({ path: OUT + '/seite-hinzufuegen.png' });
await page.dblclick('#nbPane [data-tpl="cornell"]'); await shut();
assert.equal(await count(), 4, 'ein Doppeltipp fügt nur eine Seite ein');
assert.deepEqual(await page.evaluate(() => paperTpl(nb().pages[3])), { paper: 'cornell', tint: 'gelb', landscape: true });
assert.equal(await page.evaluate(() => nb().tpl.paper), 'liniert-schmal', 'das Papier des Notizbuchs bleibt');
await page.waitForFunction(() => document.querySelector('#pageFor').textContent === 'S. 4');
await page.click('#moreBtn'); await page.click('#menu .danger:has-text("Seite löschen")');
assert.equal(await page.evaluate(() => nb().pages.length), 3);
await page.click('#moreBtn'); await page.click('#menu button:has-text("Mit Claude/ChatGPT verbinden")');
await page.waitForSelector('#connDlg[open]');
assert.deepEqual([await page.isVisible('#connUrl'), await page.isVisible('#connLogin')], [false, true], 'im Gastmodus erst anmelden');
await page.click('#connPaste');
await page.waitForSelector('#pasteDlg[open]');
await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.copied = t; } }, configurable: true }); });
await page.click('#copyPrompt');
await page.waitForFunction(() => document.querySelector('#copyPrompt').textContent.startsWith('Kopiert'));
assert.ok(await page.evaluate(() => window.copied === CLAUDE_PROMPT));
await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('nein'); }; });
await page.fill('#pasteText', 'Mein Text'); await page.click('#copyPrompt');
await page.waitForFunction(() => document.querySelector('#copyPrompt').textContent.includes('Leere das Feld'));
assert.equal(await page.inputValue('#pasteText'), 'Mein Text', 'eigener Text wird nicht überschrieben');
await page.fill('#pasteText', '');
await page.screenshot({ path: OUT + '/markdown.png' });
// das Fenster dient weiter auch zum Ändern des Papiers
await page.evaluate(() => { document.querySelector('#pasteDlg').close(); openNbDlg('page', nb()); });
assert.deepEqual(await page.evaluate(() => [document.querySelector('#nbDlg').className, document.querySelector('#nbGo').hidden, document.querySelector('#nbWhere').textContent, document.querySelectorAll('#nbPane [role="radio"]').length > 10]), ['page-mode', false, '', true]);
await page.click('#nbCancel'); await shut();
await page.evaluate(() => openPaste()); await page.waitForSelector('#pasteDlg[open]');
await page.click('#pasteDlg [value="cancel"]'); await page.waitForSelector('#pasteDlg:not([open])', { state: 'attached' });

/* Karteikarten: nur eine Seite ist zu sehen, blättern ab zwei Karten */
const box = t => ({ id: 'k' + t, type: 'callout', title: 'Merke', text: 'Antwort ' + t });
await page.evaluate(b => { nb().pages[0].blocks.push(b); renderBook(); showPanel('verstehen'); }, box(1));
assert.deepEqual([await page.isVisible('.fc-front'), await page.isVisible('.fc-back'), await page.locator('.card-nav').count()], [true, false, 0]);
await page.click('#flip'); await page.waitForSelector('.fc-front', { state: 'hidden' });
assert.equal(await page.innerText('.fc-back > span'), 'Antwort 1');
await page.evaluate(b => { nb().pages[0].blocks.push(b); renderBook(); }, box(2));
await page.click('[data-card="1"]');
assert.match(await page.innerText('.card-nav'), /2 \/ 2/);
assert.ok(await page.isHidden('.fc-back'), 'die nächste Karte beginnt mit der Frage');

await page.evaluate(() => showPanel(''));
await page.click('[data-tool="pen"]');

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
