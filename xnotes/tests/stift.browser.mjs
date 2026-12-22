// Browser-Test für die Stifte wie bei Goodnotes (WebKit): Stifttypen, Stärken, Farben, Textmarker, Radierer.
// Aufruf wie bei quellen.browser.mjs: Server im Repo-Ordner (py -m http.server 8765 --bind 127.0.0.1), dann
//   PW_DIR=<Ordner mit playwright@1.49.1> node xnotes/tests/stift.browser.mjs [Ordner für Bildschirmfotos]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { webkit } = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/' : import.meta.url)('playwright');

const OUT = process.argv[2] || '.';
const browser = await webkit.launch();
const page = await (await browser.newContext({ viewport: { width: 1180, height: 820 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error' && !/supabase|Failed to load resource/i.test(m.text())) errors.push(m.text()); });

await page.addInitScript(() => localStorage.setItem('xnotes:guest', '1'));
await page.goto('http://127.0.0.1:8765/xnotes/');
await page.waitForSelector('#lib:not([hidden])');
// Der Ladebildschirm liegt mindestens 1,6 s über allem. page.mouse wartet nicht wie page.click, bis das Ziel frei ist:
// Ohne dieses Warten ginge der erste Strich an #xsplash statt an die Seite.
await page.waitForSelector('#xsplash', { state: 'detached' });
// leeres Notizbuch, damit nur unsere Striche zählen
const open = () => page.evaluate(() => { let n = store.notebooks.find(n => n.title === 'Stift'); if (!n) { n = normNotebook({ title: 'Stift' }); store.notebooks.push(n); save(); } openNotebook(n.id); });
await open();
const ink = () => page.evaluate(() => nb().pages[0].ink);
const last = async () => (await ink()).at(-1);
const ev = f => page.evaluate(f);
const box = await page.locator('.page').first().boundingBox();
const at = (x, y) => [box.x + x, box.y + y];
async function draw(pts) {
  await page.mouse.move(...at(...pts[0]));
  await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(...at(...p), { steps: 6 });
  await page.mouse.up();
}
const wave = (y0, x0 = 80) => Array.from({ length: 8 }, (_, i) => [x0 + i * 40, y0 + (i % 2 ? 18 : -18)]);
const menuText = () => page.textContent('#menu');
const closed = () => page.waitForSelector('#menu', { state: 'hidden', timeout: 2000 }); // blendet kurz aus

// 1. Leiste des Stifts: Einstellungen, drei Stärken, fünf Farben
assert.equal(await page.locator('#subbar #toolOpts').count(), 1);
assert.equal(await page.locator('#subbar [data-wi]').count(), 3);
assert.equal(await page.locator('#subbar .sw').count(), 5);

// 2. Füller: Strich mit Druckbreite (gefüllter Umriss), Typ und Einstellungen gespeichert
await draw(wave(150));
let s = await last();
assert.equal(s.pen, 'fueller'); assert.equal(s.sens, .5); assert.equal(s.tip, .5);
assert.ok(new Set(s.pts.map(p => p[2])).size > 2, 'Maus: Druck kommt aus dem Tempo');
const lastPath = () => ev(() => { const el = $('.page svg.ink .pn').lastElementChild; return [el.getAttribute('fill'), el.getAttribute('stroke'), el.getAttribute('d')]; });
let [fill, stroke, d] = await lastPath();
assert.ok(fill && fill !== 'none' && !stroke && /A.*Z$/.test(d), 'Füller ist ein gefüllter Umriss');

// 3. Einstellungen: Stifttyp wechseln, das Fenster bleibt offen und zeigt die passenden Regler
await page.click('#toolOpts');
assert.equal(await page.getAttribute('#menu', 'role'), 'dialog');
assert.match(await menuText(), /Spitze.*Druckempfindlichkeit/);
await page.click('#menu >> text=Pinselstift');
assert.equal(await page.isVisible('#menu'), true);
assert.equal(await ev(() => ui.pen), 'pinsel');
assert.doesNotMatch(await menuText(), /Druckempfindlichkeit/);
assert.match(await menuText(), /Spitze/);
assert.equal(await page.getAttribute('#toolOpts', 'title'), 'Pinselstift');
await page.locator('#menu input[type=range]').fill('0.8');
assert.equal(await ev(() => ui.tip), .8);
assert.match(await menuText(), /80 %/);
const shapes = await ev(() => ui.shapes);
await page.click('#menu >> text=Formen: zeichnen und halten');
assert.equal(await ev(() => ui.shapes), !shapes);
assert.equal(await page.getAttribute('#menu >> text=Formen: zeichnen und halten', 'aria-checked'), String(!shapes));
await page.click('#menu >> text=Formen: zeichnen und halten'); // zurück
await page.click('#menu >> text=Kugelschreiber');
assert.equal(await page.locator('#menu input[type=range]').count(), 0, 'Kugelschreiber hat keine Regler');
await page.keyboard.press('Escape');
await closed();

// 4. Kugelschreiber: gleich breite Linie, wie bisher
await draw(wave(260));
s = await last();
assert.equal(s.pen, undefined);
[fill, stroke] = await lastPath();
assert.equal(fill, 'none'); assert.ok(stroke);

// 5. Stärke: die gewählte noch einmal antippen öffnet den Regler
await page.click('#subbar [data-wi="1"]');
assert.match(await menuText(), /Stärke „Mittel“.*mm/);
await page.locator('#menu input[type=range]').fill('2');
assert.equal(await ev(() => ui.widths.pen[1]), 2);
assert.equal(await page.getAttribute('#subbar [data-wi="1"] path', 'stroke-width'), '4.8');
await page.click('#subbar [data-wi="1"]');
await closed(); // noch einmal antippen schließt
await page.click('#subbar [data-wi="2"]');
assert.equal(await ev(() => ui.wi.pen), 2);
await closed();
await page.click('#subbar [data-wi="1"]');

// 6. Farbe: die gewählte noch einmal antippen öffnet Palette und eigene Farbe
await page.click('#subbar .sw[data-slot="0"]');
assert.equal(await page.locator('#menu [data-cover]').count(), 16);
await page.screenshot({ path: OUT + '/stift-farbe.png' });
await page.click('#menu [aria-label="Rot"]');
assert.deepEqual(await ev(() => [ui.colors[0], ui.color]), ['#C62828', '#C62828']);
assert.equal(await page.isVisible('#menu'), true);
await page.locator('#menu input[type=color]').fill('#123456');
assert.deepEqual(await ev(() => [ui.colors[0], ui.color]), ['#123456', '#123456']);
assert.equal(await ev(() => $('#subbar .sw[data-slot="0"]').style.getPropertyValue('--c')), '#123456');
assert.match(await menuText(), /#123456/);
await page.click('#subbar .sw[data-slot="1"]');
assert.equal(await ev(() => ui.color), '#1F4FBF');
await closed();
await page.click('#subbar .sw[data-slot="0"]'); // wieder die eigene Farbe
await draw(wave(360));
assert.equal((await last()).color, '#123456');

// 7. Textmarker: eigene Farben, gerade Linien
await page.click('[data-tool="marker"]');
assert.equal(await ev(() => ui.markers.length), 5);
await page.click('#toolOpts');
await page.click('#menu >> text=Gerade Linien');
assert.equal(await ev(() => ui.straight), true);
await page.keyboard.press('Escape');
await draw(wave(460));
s = await last();
assert.equal(s.tool, 'marker'); assert.equal(s.pts.length, 2, 'gerade Linie: Anfang und Ende');

// 8. Radierer: drei Größen, keine Farben; nur Teile radieren zerlegt den Strich, Rückgängig holt ihn zurück
await page.click('[data-tool="pen"]');
await draw([[80, 560], [520, 560]]);
const line = (await last()).id, n0 = (await ink()).length;
await page.click('[data-tool="eraser"]');
assert.equal(await page.locator('#subbar [data-wi]').count(), 3);
assert.equal(await page.locator('#subbar .sw').count(), 0);
await page.screenshot({ path: OUT + '/stift-radierer.png', clip: { x: 300, y: 100, width: 580, height: 70 } });
await page.click('#toolOpts');
await page.click('#menu >> text=Ganze Striche radieren');
assert.equal(await ev(() => ui.eraseWhole), false);
await page.keyboard.press('Escape');
await draw([[300, 530], [300, 590]]);
let after = await ink();
assert.equal(after.length, n0 + 1, 'in zwei Stücke geteilt');
assert.ok(!after.some(x => x.id === line));
await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
assert.ok((await ink()).some(x => x.id === line), 'Rückgängig holt den ganzen Strich zurück');
// ganze Striche
await page.click('#toolOpts'); await page.click('#menu >> text=Ganze Striche radieren'); await page.keyboard.press('Escape');
await draw([[300, 530], [300, 590]]);
assert.equal((await ink()).length, n0 - 1);
// nur Textmarker
await page.click('[data-tool="pen"]'); await draw([[80, 640], [520, 640]]);
await page.click('[data-tool="marker"]'); await draw([[80, 640], [520, 640]]);
const n1 = (await ink()).length;
await page.click('[data-tool="eraser"]');
await page.click('#toolOpts'); await page.click('#menu >> text=Nur Textmarker radieren'); await page.click('#menu >> text=Danach zurück zum Werkzeug davor'); await page.keyboard.press('Escape');
await draw([[300, 620], [300, 660]]);
after = await ink();
assert.equal(after.length, n1 - 1);
assert.equal(after.at(-1).tool, 'pen', 'der Stiftstrich bleibt');
assert.equal(await ev(() => ui.tool), 'marker', 'danach zurück zum Werkzeug davor');

// 9. Ältere Striche ohne Stifttyp sehen aus wie früher; Pinsel und Füller mit echtem Druck fürs Bildschirmfoto
await page.click('[data-tool="pen"]');
await ev(() => {
  const p = nb().pages[0], ramp = (y, n = 30) => Array.from({ length: n }, (_, i) => [0.55 + i * 0.012, y + Math.sin(i / 5) * 0.02, +(0.15 + 0.8 * Math.sin(i / (n - 1) * Math.PI)).toFixed(2)]);
  p.ink.push({ id: 'alt', b: '_page', tool: 'pen', color: '#1F1D24', w: 0.004, pts: ramp(0.2) });
  p.ink.push({ id: 'pinsel', b: '_page', tool: 'pen', color: '#1F4FBF', w: 0.0045, pen: 'pinsel', tip: .7, pts: ramp(0.3) });
  p.ink.push({ id: 'fueller', b: '_page', tool: 'pen', color: '#C62828', w: 0.0032, pen: 'fueller', sens: 1, tip: .5, pts: ramp(0.4) });
  renderOverlay($('.page'));
});
const kind = id => page.evaluate(id => { const el = $(`.page svg.ink path[data-id="${id}"]`); return el.getAttribute('fill') === 'none' ? 'linie' : 'umriss'; }, id);
assert.equal(await page.evaluate(id => $(`.page svg.ink path[data-id="${id}"]`).getAttribute('fill'), 'alt'), 'none');
assert.equal(await kind('pinsel'), 'umriss');
await page.screenshot({ path: OUT + '/stift.png' });
await page.click('#toolOpts');
await page.click('#menu >> text=Füller');
await page.screenshot({ path: OUT + '/stift-menu.png' });
await page.keyboard.press('Escape');

// Gesten: Kritzeln löscht, Einkreisen und Halten wählt aus
await page.waitForSelector('#menu', { state: 'hidden' });
const seg = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
async function fast(pts, hold = 0) { // Punkte ohne Zwischenschritte, am Ende halten
  await page.mouse.move(...at(...pts[0])); await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(...at(...p));
  if (hold) await page.waitForTimeout(hold);
  await page.mouse.up();
}
const zig = (x, y, w, h, n = 8) => Array.from({ length: n }, (_, i) => seg([x + w * i / n, i % 2 ? y : y + h], [x + w * (i + 1) / n, i % 2 ? y + h : y], 5)).flat();
const ring = (cx, cy, rx, ry) => Array.from({ length: 41 }, (_, i) => [cx + Math.cos(i / 40 * 6.283) * rx, cy + Math.sin(i / 40 * 6.283) * ry]);
const fresh = () => ev(() => {
  setPaper(nb().pages[0], { paper: 'leer', tint: 'weiss' });
  const s = (id, x, y, o) => ({ id, b: '_page', tool: 'pen', color: '#1F1D24', w: .003, pts: Array.from({ length: 12 }, (_, i) => [x + i * .008, y + (i % 2) * .02, .5]), ...o });
  Object.assign(nb().pages[0], { ink: [s('wort', .15, .2), s('daneben', .4, .2), s('unten', .15, .3), s('gelb', .15, .21, { tool: 'marker', color: '#FFD640', w: .03 })], texts: [{ id: 'feld', b: '_page', x: .15, y: .45, fs: .025, color: '#1F1D24', text: 'Textfeld' }], tapes: [] });
  renderPage(nb().pages[0].id); setTool('pen'); Object.assign(ui, { shapes: true, circle: true, scribble: true, color: '#1F1D24' }); clearSel();
});
const now = () => ev(() => [...nb().pages[0].ink.map(s => ['wort', 'daneben', 'unten', 'gelb'].includes(s.id) ? s.id : 'neu'), ...nb().pages[0].texts.map(t => t.id)].join());
const all = 'wort,daneben,unten,gelb,feld', W = box.width, X = f => f * W;
await fresh();
await fast(zig(X(.14), X(.19), X(.11), X(.04)));
assert.equal(await now(), 'daneben,unten,gelb,feld', 'nur das Wort darunter ist weg, der Textmarker bleibt, das Gekritzel auch nicht da');
assert.match(await page.textContent('#toast'), /Weggekritzelt/);
await page.screenshot({ path: OUT + '/stift-kritzeln.png' });
await page.click('#toast button'); assert.equal(await now(), all);
await page.keyboard.press('Control+y'); assert.equal(await now(), 'daneben,unten,gelb,feld'); await page.keyboard.press('Control+z');
await fast(zig(X(.14), X(.45), X(.14), X(.035))); assert.equal(await now(), 'wort,daneben,unten,gelb', 'Textfelder auch'); await page.keyboard.press('Control+z');
await fast(zig(X(.5), X(.6), X(.1), X(.04))); assert.equal(await now(), 'wort,daneben,unten,gelb,neu,feld', 'ohne etwas darunter bleibt es eine Zeichnung'); await page.keyboard.press('Control+z');
await fast(zig(X(.14), X(.19), X(.11), X(.04), 4)); assert.equal(await now(), 'wort,daneben,unten,gelb,neu,feld', 'vier Züge sind noch Schrift'); await page.keyboard.press('Control+z');
await fast(seg([X(.13), X(.21)], [X(.26), X(.21)], 12)); assert.equal(await now(), 'wort,daneben,unten,gelb,neu,feld', 'durchstreichen löscht nicht'); await page.keyboard.press('Control+z');
await ev(() => { ui.scribble = false; }); await fast(zig(X(.14), X(.19), X(.11), X(.04))); assert.equal(await now(), 'wort,daneben,unten,gelb,neu,feld', 'abgeschaltet');

// Lage der Textfelder: auch auf einem frisch gezeichneten und auf einem fernen leeren Blatt bekannt (Safari überspringt solche Seiten)
await fresh(); await ev(() => textBoxes($('.page'))); await page.waitForTimeout(100); // ein zu frühes Messen darf nicht hängen bleiben
assert.ok(await ev(() => textBoxes($('.page'))[0].w > 40));
await ev(() => { store.notebooks.push(normNotebook({ id: 'fern', title: 'Fern', pages: Array.from({ length: 6 }, (_, i) => ({ id: 'fern' + i, blank: true, texts: [{ id: 't' + i, b: '_page', x: .1, y: .1, fs: .025, color: '#1F1D24', text: 'Textfeld' }] })) })); openNotebook('fern'); });
await page.waitForTimeout(600); // alle Seiten sind vorbereitet, die letzte liegt noch außer Sicht
await ev(() => { book.lastElementChild.scrollIntoView(); }); await page.waitForTimeout(200);
assert.ok(await ev(() => textBoxes(book.lastElementChild)[0].w > 40));
await open(); await page.waitForTimeout(200);
await fresh();
const picked = () => ev(() => sel && [...sel.ids, ...sel.tids].sort().join());
const word = ring(X(.194), X(.21), X(.08), X(.04));
await fast(word); assert.deepEqual([await picked(), await now()], [null, 'wort,daneben,unten,gelb,neu,feld'], 'ohne Halten ist es ein Kreis'); await page.keyboard.press('Control+z');
await fast(word, 700); assert.deepEqual([await picked(), await now()], ['gelb,wort', all]);
await page.screenshot({ path: OUT + '/stift-einkreisen.png' });
// gleich mit dem Stift verschieben, dann daneben tippen: hebt nur auf, setzt keinen Punkt
await fast(seg([X(.19), X(.21)], [X(.19), X(.31)], 8));
assert.ok(await ev(() => nb().pages[0].ink.find(s => s.id === 'wort').pts[0][1] > .29)); assert.equal(await picked(), 'gelb,wort');
await page.mouse.click(...at(X(.7), X(.8))); assert.deepEqual([await picked(), await now()], [null, all]);
await page.mouse.click(...at(X(.7), X(.8))); assert.equal(await now(), 'wort,daneben,unten,gelb,neu,feld', 'der nächste Tipp ist wieder ein Punkt'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
// löschen, umfärben, doch ein Kreis
await fast(word, 700); await page.keyboard.press('Delete'); assert.equal(await now(), 'daneben,unten,feld'); await page.keyboard.press('Control+z');
await fast(word, 700); await page.click('[data-sel="keep"]'); assert.deepEqual([await picked(), await now()], [null, 'wort,daneben,unten,gelb,neu,feld']);
assert.ok(Math.abs(await ev(() => { const P = nb().pages[0].ink.at(-1).pts; return Math.max(...P.map(p => p[0])) - Math.min(...P.map(p => p[0])); }) - .16) < .01); await page.keyboard.press('Control+z');
// Kasten um ein Ergebnis und Kreis im Leeren bleiben Formen
const c4 = [[X(.13), X(.17)], [X(.27), X(.17)], [X(.27), X(.25)], [X(.13), X(.25)], [X(.13), X(.172)]];
await fast(c4.slice(0, -1).flatMap((p, i) => seg(p, c4[i + 1], 12)), 700); assert.deepEqual([await picked(), await now()], [null, 'wort,daneben,unten,gelb,neu,feld']); await page.keyboard.press('Control+z');
await fast(ring(X(.7), X(.8), X(.08), X(.05)), 700); assert.deepEqual([await picked(), await now()], [null, 'wort,daneben,unten,gelb,neu,feld']); await page.keyboard.press('Control+z');
await ev(() => { ui.circle = false; }); await fast(word, 700); assert.deepEqual([await picked(), await now()], [null, 'wort,daneben,unten,gelb,neu,feld'], 'abgeschaltet: ein sauberer Kreis'); await page.keyboard.press('Control+z');
// Schalter im Menü und in der Leiste „Schreiben“ gehören zusammen
await page.click('#toolOpts'); await page.click('#menu >> text=Einkreisen und halten'); assert.equal(await ev(() => ui.circle), true);
await page.click('#menu >> text=Kritzeln löscht'); assert.deepEqual(await ev(() => [ui.scribble, $('#scribbleOn').checked, $('#circleOn').checked, uiState().scribble]), [false, false, true, false]);
await page.keyboard.press('Escape');

// 10. Nach dem Neuladen sind die Einstellungen noch da; kaputte Werte fallen auf den Standard zurück
await page.waitForTimeout(500);
await page.reload();
await page.waitForSelector('#lib:not([hidden])');
assert.deepEqual(await ev(() => [ui.colors[0], ui.widths.pen[1], ui.pen, ui.straight, ui.eraseWhole, ui.eraseMarker, ui.circle, ui.scribble]), ['#123456', 2, 'fueller', true, true, true, true, false]);
// gespeicherte Werte einer älteren oder kaputten Version (so kommen sie über load() herein)
assert.deepEqual(await ev(() => { Object.assign(ui, { size: 1.8, colors: ['x'], widths: { pen: [99, 1, 1] }, wi: { pen: 7 }, pen: 'feder', sens: 3, color: 5 }); normPenUI(); return [ui.colors[0], ui.widths.pen, ui.wi.pen, ui.pen, ui.sens, ui.color, 'size' in ui]; }),
  ['#1F1D24', [0.6, 1, 1.8], 1, 'fueller', .5, '#1F1D24', false]);
await open();
assert.equal(await page.locator('#subbar .sw').count(), 5);

assert.deepEqual(errors, []);
console.log('stift: alle Prüfungen bestanden');
await browser.close();
