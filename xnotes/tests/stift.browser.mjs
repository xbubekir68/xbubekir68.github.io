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

// 10. Nach dem Neuladen sind die Einstellungen noch da; kaputte Werte fallen auf den Standard zurück
await page.waitForTimeout(500);
await page.reload();
await page.waitForSelector('#lib:not([hidden])');
assert.deepEqual(await ev(() => [ui.colors[0], ui.widths.pen[1], ui.pen, ui.straight, ui.eraseWhole, ui.eraseMarker]), ['#123456', 2, 'fueller', true, true, true]);
// gespeicherte Werte einer älteren oder kaputten Version (so kommen sie über load() herein)
assert.deepEqual(await ev(() => { Object.assign(ui, { size: 1.8, colors: ['x'], widths: { pen: [99, 1, 1] }, wi: { pen: 7 }, pen: 'feder', sens: 3, color: 5 }); normPenUI(); return [ui.colors[0], ui.widths.pen, ui.wi.pen, ui.pen, ui.sens, ui.color, 'size' in ui]; }),
  ['#1F1D24', [0.6, 1, 1.8], 1, 'fueller', .5, '#1F1D24', false]);
await open();
assert.equal(await page.locator('#subbar .sw').count(), 5);

assert.deepEqual(errors, []);
console.log('stift: alle Prüfungen bestanden');
await browser.close();
