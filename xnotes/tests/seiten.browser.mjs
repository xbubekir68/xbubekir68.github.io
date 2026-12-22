// Browser-Test (WebKit) für Suche, Seite löschen mit Rückgängig, die Seitenübersicht und die Werkzeugzeile am Handy. Ohne Konto, ohne KI.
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
assert.deepEqual((await page.locator('#menu button:not([data-cover])').allInnerTexts()).filter(t => /Umbenennen|Umschlag|Als PDF|Sicherungsdatei|Papierkorb/.test(t)).length, 5);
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

/* Seitenübersicht: Miniaturen mit Handschrift, ziehen, Menü, Auswahl, anderes Notizbuch, Rückgängig */
await page.evaluate(() => {
  const line = y => ({ id: uid(), b: '_page', tool: 'pen', color: '#1F1D24', w: .004, pts: [[.1, y, .5], [.5, y, .5], [.8, y, .5]] });
  store.notebooks.push(normNotebook({ id: 'zn', title: 'Ziel', pages: [{ id: 'z1', blank: true }] }),
    normNotebook({ id: 'ov', title: 'Übersicht', pages: ['o1', 'o2', 'o3', 'o4', 'o5'].map((id, i) => ({ id, blank: true, ink: [line(.2 + i / 10)] })) }));
  openNotebook('ov');
});
const tile = id => page.locator(`.pgt[data-p="${id}"]`), openPg = async () => { await page.click('#pageBtn'); await page.waitForSelector('#pgs:not([hidden])'); };
const drawn = n => page.waitForFunction(k => document.querySelectorAll('.pgt .page svg.ink path').length === k, n);
await openPg(); await drawn(5);
assert.equal(await page.getAttribute('.pgt[data-p="o1"] .pgt-open', 'aria-current'), 'true');
assert.deepEqual(await page.evaluate(() => { const a = document.querySelector('.pgt[data-p="o1"] .page').getBoundingClientRect(), b = document.querySelector('.pgt[data-p="o1"] .page path').getBoundingClientRect(); return [b.left - a.left, b.width].map(v => Math.round(v / a.width * 10) / 10); }), [.1, .7], 'die Handschrift sitzt auch in klein an ihrer Stelle');
assert.equal(await page.locator('[id="page-o1"]').count(), 1, 'keine doppelten ids');
// ziehen: o1 hinter o3
const mid = async (id, fx = .5) => { const r = await tile(id).locator('.pgt-box').boundingBox(); return [r.x + r.width * fx, r.y + r.height / 2]; };
const pull = async (a, b, fx) => { await page.mouse.move(...await mid(a)); await page.mouse.down(); const [x, y] = await mid(b, fx); await page.mouse.move(x - 30, y, { steps: 5 }); await page.mouse.move(x, y, { steps: 2 }); await page.waitForTimeout(60); };
await pull('o1', 'o3', .8);
assert.ok(await page.isVisible('#pgsLine')); assert.equal(await page.locator('.pg-ghost > b').count(), 0);
await page.screenshot({ path: OUT + '/uebersicht-ziehen.png' });
await page.mouse.up();
assert.equal(await ids(), 'o2,o3,o1,o4,o5');
assert.deepEqual([await page.locator('.pg-ghost').count(), await page.isVisible('#pgs')], [0, true], 'loslassen öffnet keine Seite');
await page.click('#undo');
assert.equal(await ids(), 'o1,o2,o3,o4,o5', 'Rückgängig ist über der Übersicht erreichbar');
await page.keyboard.press('Control+y'); assert.equal(await ids(), 'o2,o3,o1,o4,o5');
await page.keyboard.press('Control+z');
await pull('o2', 'o4', .8); await page.keyboard.press('Escape'); await page.mouse.up();
assert.deepEqual([await ids(), await page.isVisible('#pgs')], ['o1,o2,o3,o4,o5', true], 'Esc bricht das Ziehen ab');
await page.waitForTimeout(30);
// Tasten: Pfeile wandern, Alt+Pfeil verschiebt, der Fokus bleibt an der Seite; Kürzel der Werkzeuge gelten hier nicht
await tile('o2').locator('.pgt-open').focus();
await page.keyboard.press('ArrowRight');
assert.equal(await page.evaluate(() => document.activeElement.closest('.pgt').dataset.p), 'o3');
await page.keyboard.press('Alt+ArrowLeft'); await page.keyboard.press('Alt+ArrowLeft');
assert.deepEqual([await ids(), await page.evaluate(() => document.activeElement.closest('.pgt').dataset.p)], ['o3,o1,o2,o4,o5', 'o3']);
await page.keyboard.press('e'); assert.equal(await page.evaluate(() => ui.tool), 'pen');
await page.click('#undo'); await page.click('#undo');
// Menü: duplizieren; die Kopie trägt die Handschrift und lässt sich zurücknehmen
await tile('o2').locator('.pgt-more').click(); await page.click('#menu button:has-text("Duplizieren")');
assert.equal(await page.evaluate(() => nb().pages.length === 6 && nb().pages[2].id !== 'o2' && nb().pages[2].ink.length === 1 && pageJSON(nb().pages[2]).replace(nb().pages[2].id, 'o2') === pageJSON(pageById('o2'))), true);
await drawn(6);
assert.match(await page.innerText('#pageNo'), /\/ 6$/);
await page.click('#toast button'); assert.equal(await ids(), 'o1,o2,o3,o4,o5');
await page.keyboard.press('ArrowDown');
assert.ok(await page.isVisible('#pgs'));
// Auswahl: zwei Seiten in ein anderes Notizbuch und zurück, zwei ziehen, zwei löschen
const pick = async (...list) => { await page.click('#pgsSel'); for (const id of list) await tile(id).locator('.pgt-open').click(); };
await pick('o2', 'o4');
assert.equal(await page.innerText('#pgsPicked'), '2 ausgewählt');
await page.screenshot({ path: OUT + '/uebersicht-auswahl.png' });
await page.click('[data-pg-do="move"]'); await page.waitForSelector('#moveDlg[open]');
assert.match(await page.innerText('#moveSub'), /^2 Seiten/); assert.equal(await page.locator('#moveTree [data-to="ov"]').count(), 0, 'das offene Notizbuch steht nicht zur Wahl');
await page.click('#moveTree [data-to="zn"]'); await page.click('#moveGo');
await page.waitForSelector('#moveDlg:not([open])', { state: 'attached' });
const inZn = () => page.evaluate(() => nbById('zn').pages.map(p => p.ink.length).join());
assert.deepEqual([await ids(), await inZn(), await page.isVisible('#pgsBar')], ['o1,o3,o5', '0,1,1', false]);
await page.click('#undo'); assert.deepEqual([await ids(), await inZn()], ['o1,o2,o3,o4,o5', '0']);
await page.click('#redo'); assert.deepEqual([await ids(), await inZn()], ['o1,o3,o5', '0,1,1']);
await page.click('#undo');
await pick('o1', 'o2'); await pull('o2', 'o5', .8);
assert.equal(await page.innerText('.pg-ghost > b'), '2'); await page.mouse.up();
assert.equal(await ids(), 'o3,o4,o5,o1,o2'); await page.click('#undo'); await page.click('#pgsDone');
asked = []; answer = false; await pick('o1', 'o2'); await page.click('[data-pg-do="del"]');
assert.equal(asked[0], '2 Seiten samt Handschrift löschen?'); assert.equal(await ids(), 'o1,o2,o3,o4,o5');
answer = true; await page.click('[data-pg-do="del"]'); assert.equal(await ids(), 'o3,o4,o5'); await page.click('#undo');
// alle in ein neues Notizbuch: hier bleibt eine leere Seite, Rückgängig räumt beides auf
const nbs = await page.evaluate(() => store.notebooks.length);
await page.click('#pgsSel'); await page.click('#pgsAll'); await page.click('[data-pg-do="move"]'); await page.waitForSelector('#moveDlg[open]');
await page.click('#moveTree [data-to="+neu"]'); await page.click('#moveGo');
assert.deepEqual(await page.evaluate(() => [store.notebooks.length, store.notebooks.at(-1).title, store.notebooks.at(-1).pages.length, nb().pages.length, pageEmpty(nb().pages[0])]), [nbs + 1, 'Neues Notizbuch', 5, 1, true]);
await page.waitForSelector('#moveDlg:not([open])', { state: 'attached' });
await page.click('#undo'); assert.deepEqual([await ids(), await page.evaluate(() => store.notebooks.length)], ['o1,o2,o3,o4,o5', nbs]);
// Finger: kurz tippen öffnet, halten und ziehen verschiebt, halten ohne ziehen öffnet das Menü, wischen scrollt
const finger = (type, x, y) => page.evaluate(([t, x, y]) => { const el = t === 'pointerdown' ? document.elementFromPoint(x, y) : document.querySelector('#pgsGrid'); el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, button: t === 'pointermove' ? -1 : 0 })); }, [type, x, y]);
const [ax, ay] = await mid('o1'), [bx, by] = await mid('o2', .8);
await finger('pointerdown', ax, ay); await finger('pointermove', ax, ay - 30); await page.waitForTimeout(420); await finger('pointermove', bx, by); await finger('pointerup', bx, by);
assert.equal(await ids(), 'o1,o2,o3,o4,o5', 'wischen verschiebt nichts');
await finger('pointerdown', ax, ay); await page.waitForTimeout(420); await finger('pointermove', bx, by); await finger('pointerup', bx, by);
assert.equal(await ids(), 'o2,o1,o3,o4,o5'); await page.click('#undo'); await page.waitForTimeout(320);
await finger('pointerdown', ax, ay); await page.waitForTimeout(420); await finger('pointerup', ax, ay);
assert.match(await page.innerText('#menu'), /In ein anderes Notizbuch/); await page.keyboard.press('Escape');
assert.ok(await page.isVisible('#pgs'), 'Esc im Menü schließt nur das Menü');
// öffnen springt sofort zur Seite; Esc und ein Werkzeug schließen
await tile('o4').locator('.pgt-open').click();
assert.equal(await page.isVisible('#pgs'), false);
await page.waitForFunction(() => document.querySelector('#pageNo').textContent === 'S. 4 / 5');
await openPg(); await page.keyboard.press('Escape'); assert.equal(await page.isVisible('#pgs'), false);
assert.equal(await page.evaluate(() => document.activeElement.id), 'pageBtn');
await openPg(); await page.click('[data-tool="marker"]'); assert.deepEqual([await page.isVisible('#pgs'), await page.evaluate(() => ui.tool)], [false, 'marker']);
await page.click('[data-tool="pen"]');
// die Seite, die man liest, bleibt im Blick, wenn davor etwas dazukommt; geschriebene Kopien verschwinden nicht durch den Hinweis
await page.evaluate(() => goPage('o3')); await page.waitForTimeout(300);
const topO3 = () => page.evaluate(() => Math.round(document.querySelector('#book .page[data-p="o3"]').getBoundingClientRect().top)), t3 = await topO3();
await page.evaluate(() => { openPages(); dupPages([pageById('o1')]); });
assert.ok(Math.abs(await topO3() - t3) <= 3, 'WebKit rundet beim Scrollen');
await page.evaluate(() => { const c = nb().pages[1], s = snapshot(c.id); c.ink.push({ ...clone(c.ink[0]), id: 'neu' }); renderPage(c.id); commit(c.id, s); });
await page.click('#toast button');
assert.equal(await page.evaluate(() => nb().pages.length), 6, 'die beschriebene Kopie bleibt');
await page.keyboard.press('Escape');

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

/* Tab-Leiste in der Bibliothek: Das Haus ist der aktive Tab und geht in die Seitenleiste über, die offenen Notizbücher stehen daneben */
await page.setViewportSize({ width: 1180, height: 820 });
await page.evaluate(() => { store.folders.push({ id: 'fo', title: 'Fach', parent: '', color: COVERS[0][0] }); store.notebooks.push(normNotebook({ id: 'zwei', title: 'Zweites' })); openNotebook('zwei'); openNotebook('sn'); });
await page.waitForTimeout(300);
const tabs = () => page.evaluate(() => {
  const h = $('#homeBtn'), r = h.getBoundingClientRect(), bg = el => getComputedStyle(el).backgroundColor;
  return { lib: libOpen(), home: h.hasAttribute('aria-current'), same: bg(h) === bg($('.lib-side')), left: r.left, gap: Math.round($('#lib').getBoundingClientRect().top - r.bottom), on: $('.tab.on')?.dataset.tab || '',
    tabs: ui.tabs.filter(id => ['sn', 'zwei'].includes(id) && $('[data-tab="' + id + '"]')).sort().join(), top: $('.tabs').getBoundingClientRect().top };
});
const inBook = await tabs();
assert.deepEqual([inBook.lib, inBook.home, inBook.on, inBook.left], [false, false, 'sn', 0]);
await page.click('#homeBtn'); await page.waitForSelector('#lib:not([hidden])'); await page.waitForTimeout(500);
let t = await tabs();
assert.deepEqual(t, { lib: true, home: true, same: true, left: 0, gap: 0, on: '', tabs: 'sn,zwei', top: inBook.top }, 'Haus aktiv, Leiste an derselben Stelle');
assert.equal(await page.isVisible('#tabAdd'), false);
await page.screenshot({ path: OUT + '/home-tab.png' });
// das zuletzt offene Notizbuch öffnet sich wieder, statt ein Menü zu zeigen
await page.click('[data-tabopen="sn"]'); await page.waitForSelector('#lib', { state: 'hidden' });
assert.deepEqual([(await tabs()).on, await page.isVisible('#menu')], ['sn', false]);
await page.goBack(); await page.waitForSelector('#lib:not([hidden])'); await page.waitForTimeout(500); assert.equal((await tabs()).home, true);
// Haus noch einmal: aus einem Ordner zu allen Dokumenten
await page.evaluate(() => { lib.folder = 'fo'; renderLib(); }); assert.equal(await page.textContent('#libTitle'), 'Fach');
await page.click('#homeBtn'); assert.equal(await page.textContent('#libTitle'), 'Dokumente');
// umbenennen, Papierkorb und Schließen wirken auf die Tabs, ohne die Bibliothek zu verlassen
await page.evaluate(() => { nbById('zwei').title = 'Neu benannt'; renderLib(); }); assert.match(await page.textContent('#tabs'), /Neu benannt/);
await page.evaluate(() => { nbById('zwei').trashed = Date.now(); renderLib(); }); assert.equal((await tabs()).tabs, 'sn');
await page.click('[data-tabclose="sn"]'); t = await tabs(); assert.deepEqual([t.lib, t.tabs], [true, '']);
// Handy: ohne offene Notizbücher gehört der Platz der Bibliothek
await page.evaluate(() => { ui.tabs = []; renderTabs(); });
await page.setViewportSize({ width: 375, height: 700 });
assert.deepEqual([await page.isVisible('.tabbar'), await page.evaluate(() => $('#lib').getBoundingClientRect().top)], [false, 0]);
await page.evaluate(() => openNotebook('sn')); await page.waitForTimeout(200); assert.equal(await page.isVisible('#homeBtn'), true);
assert.deepEqual(errors, []);
await browser.close();
console.log('seiten.browser: alle Prüfungen bestanden');
