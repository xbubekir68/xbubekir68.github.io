// Browser-Test (WebKit) für den PDF-Export: Datei Byte für Byte prüfen, dann Menüs, Fortschritt, Teilen und Abbrechen.
// Aufruf wie bei den anderen: PW_DIR=<Ordner mit playwright> node tests/pdf.browser.mjs <ordner-für-bilder>  (Server auf 127.0.0.1:8765)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
const { webkit } = createRequire((process.env.PW_DIR || process.cwd()) + '/')('playwright');
const OUT = process.argv[2] || '.';
const browser = await webkit.launch();
const errors = [];
async function open(opts, init) {
  const page = await (await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true, ...opts })).newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('xnotes:guest', '1'));
  if (init) await page.addInitScript(init);
  await page.goto('http://127.0.0.1:8765/xnotes/'); await page.waitForSelector('#lib:not([hidden])');
  await page.evaluate(() => {
    const line = (y, o) => ({ id: uid(), b: '_page', tool: 'pen', pen: 'kuli', color: '#C62828', w: .004, pts: [[.1, y, .5], [.5, y, .5], [.8, y, .5]], ...o });
    const blank = (id, o) => ({ id, blank: true, paper: 'kariert', ...o });
    store.notebooks.push(normNotebook({ id: 'pdf', title: 'Übung: „Maß“ (1)', pages: [
      { id: 'a', title: 'Größe', layout: 'buch', blocks: [{ id: 'b1', type: 'text', text: 'Fließtext über Bäume' }], ink: [], tapes: [{ id: 't', b: 'b1', x: 0, y: 0, w: .5, h: .05 }] },
      blank('b', { ink: [line(.2), line(.3, { pen: 'fueller', sens: .5, tip: .5, color: COLORS[0] }), line(.4, { tool: 'marker', color: '#FFD640', w: .03 }), line(.5, { pts: [[.5, .5, .5]] })] }),
      blank('c', { ink: [line(.6)] }),
      blank('d', { landscape: true, tint: 'dunkel', ink: [line(.2, { color: COLORS[0] })], texts: [{ id: 'x', b: '_page', x: .1, y: .3, fs: .025, color: COLORS[0], text: 'Oben\nunten' }] })
    ] }));
    openNotebook('pdf');
  });
  return page;
}
// Kleiner PDF-Leser: prüft die Tabelle der Fundstellen und packt jeden Strom aus
function readPdf(buf) {
  const s = buf.toString('latin1'), at = +s.match(/startxref\n(\d+)\n%%EOF$/)[1], objs = {};
  assert.ok(s.startsWith('%PDF-1.4\n')); assert.equal(s.slice(at, at + 5), 'xref\n');
  const count = +s.slice(at).match(/xref\n0 (\d+)/)[1], rows = s.slice(at).match(/^\d{10} \d{5} [nf] $/gm);
  assert.equal(rows.length, count);
  rows.slice(1).forEach((r, i) => {
    const o = +r.slice(0, 10), head = `${i + 1} 0 obj\n`;
    assert.equal(s.slice(o, o + head.length), head, 'Fundstelle von Objekt ' + (i + 1));
    const m = s.slice(o + head.length).match(/^[^]*?(?=\nendobj|>>stream\n)/)[0], from = o + head.length + m.length + 9, len = m.match(/\/Length (\d+)$/);
    objs[i + 1] = { dict: m, data: len && s.slice(from - 9, from) === '>>stream\n' ? zlib.inflateSync(buf.subarray(from, from + +len[1])) : null };
    if (objs[i + 1].data) assert.equal(s.slice(from + +len[1], from + +len[1] + 10), '\nendstream');
  });
  const pages = Object.values(objs).filter(o => /^<<\/Type\/Page\//.test(o.dict)).map(o => ({
    box: o.dict.match(/MediaBox\[0 0 ([\d.]+) ([\d.]+)\]/).slice(1).map(Number), dict: o.dict, im: +o.dict.match(/\/Im (\d+)/)[1], mk: +(o.dict.match(/\/Mk (\d+)/) || [])[1],
    body: objs[+o.dict.match(/\/Contents (\d+)/)[1]].data.toString('latin1')
  }));
  for (const p of pages) p.words = [...p.body.matchAll(/<([0-9a-f]+)20> Tj/g)].map(m => Buffer.from(m[1], 'hex').toString('latin1')).join(' ');
  return { objs, pages, title: Buffer.from(s.match(/\/Title<FEFF([0-9a-f]*)>/)[1], 'hex').swap16().toString('utf16le') };
}

/* Datei */
const page = await open({ viewport: { width: 1280, height: 800 } });
await page.evaluate(() => { window.asked = []; const o = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) asked.push(this.download); return o.call(this); }; });
const before = await page.evaluate(() => JSON.stringify(store.notebooks));
const shareMenu = async label => { await page.click('#shareBtn'); await page.click(`#menu button:has-text("${label}")`); };
await page.click('#shareBtn');
assert.deepEqual(await page.locator('#menu button').allInnerTexts(), ['Ganzes Notizbuch (4 Seiten)', 'Nur Seite 1', 'Seiten auswählen …', 'Sicherungsdatei für xnotes']);
await page.screenshot({ path: OUT + '/pdf-menu.png' });
let [dl] = await Promise.all([page.waitForEvent('download'), page.click('#menu button:has-text("Ganzes Notizbuch")')]);
assert.equal(dl.suggestedFilename(), 'Übung „Maß“ (1).pdf');
const buf = fs.readFileSync(await dl.path()), pdf = readPdf(buf);
fs.writeFileSync(OUT + '/export.pdf', buf);
assert.equal(pdf.title, 'Übung: „Maß“ (1)');
assert.deepEqual(pdf.pages.map(p => p.box.map(Math.round)), [[595, 842], [595, 842], [595, 842], [842, 595]], 'A4, hoch und quer');
const [a, b, c, d] = pdf.pages;
assert.equal(a.words, 'Größe Fließtext über Bäume', 'durchsuchbar, auch unter Klebeband');
assert.equal(d.words, 'Oben unten');
assert.deepEqual(pdf.pages.map(p => p.body.match(/\((\d+)\) Tj/)[1]), ['1', '2', '3', '4']);
// Handschrift sitzt als Vektor an ihrer Stelle, in ihrer Farbe; der Textmarker verschmilzt mit dem Papier
assert.match(b.body, /0\.78 0\.16 0\.16 RG 7\.94 w 1 J 1 j\n198\.5 397 m\n[^]*?1588 397 l\nS/);
assert.match(b.body, /0\.12 0\.11 0\.14 rg\n[^S]*?\nh\nf/, 'Füller als gefüllter Umriss');
assert.ok(b.mk && /BM\/Multiply/.test(b.dict) && /BM\/Screen/.test(d.dict)); assert.ok(!c.mk);
assert.match(pdf.objs[b.mk].data.toString(), /^\/A gs\n1 0\.84 0\.25 RG 59\.55 w 0 J/);
assert.match(d.body, /0\.93 0\.92 0\.94 RG/, 'schwarze Tinte ist auf dunklem Papier hell');
// Bilder: gleiche leere Seiten teilen sich eins, Größe und Inhalt stimmen
assert.equal(b.im, c.im); assert.equal(new Set(pdf.pages.map(p => p.im)).size, 3);
const image = p => { const o = pdf.objs[p.im], [w, h] = [/Width (\d+)/, /Height (\d+)/].map(r => +o.dict.match(r)[1]); assert.equal(o.data.length, w * h * 3); return { w, h, at: (x, y) => [...o.data.subarray((y * w + x) * 3, (y * w + x) * 3 + 3)], dark: () => { let n = 0; for (let i = 0; i < o.data.length; i += 3) if (o.data[i] < 90) n++; return n; } }; };
assert.deepEqual([image(a).w, image(d).w], [1985, 2807]);
assert.deepEqual([image(b).at(5, 5), image(d).at(5, 5)], [[255, 255, 255], [41, 40, 46]]);
assert.ok(image(a).dark() > 1500, 'der Text steht im Bild');
assert.equal(image(b).dark(), 0, 'Handschrift und Seitenzahl stecken nicht zusätzlich im Bild');
assert.deepEqual(await page.evaluate(() => [JSON.stringify(store.notebooks), document.querySelectorAll('body > div[aria-hidden="true"][style*="-9999"]').length]), [before, 0], 'der Export ändert nichts und räumt auf');
await page.waitForSelector('#pdfDlg:not([open])', { state: 'attached' });

/* Eine Seite, Auswahl in der Übersicht, Notizbuch aus der Bibliothek, Sicherungsdatei */
const pages = async click => { [dl] = await Promise.all([page.waitForEvent('download'), click()]); const n = dl.suggestedFilename(); const r = n.endsWith('.pdf') ? readPdf(fs.readFileSync(await dl.path())).pages.map(p => p.body.match(/\((\d+)\) Tj/)[1]).join() : ''; await page.waitForSelector('#pdfDlg:not([open])', { state: 'attached' }); return [n, r]; };
assert.deepEqual(await pages(() => shareMenu('Nur Seite 1')), ['Übung „Maß“ (1) Seite 1.pdf', '1']);
await shareMenu('Seiten auswählen');
await page.click('.pgt[data-p="c"] .pgt-open'); await page.click('.pgt[data-p="b"] .pgt-open');
assert.deepEqual(await pages(() => page.click('[data-pg-do="pdf"]')), ['Übung „Maß“ (1).pdf', '2,3']);
await page.click('#pgsDone');
await page.click('.pgt[data-p="d"] .pgt-more');
assert.equal((await pages(() => page.click('#menu button:has-text("Als PDF")')))[1], '4');
await page.keyboard.press('Escape');
await page.evaluate(() => showLibrary()); await page.evaluate(() => { store.current = store.notebooks[0].id; });
assert.equal((await pages(() => page.evaluate(() => { const x = nbById('pdf'); exportPdf(x, x.pages); })))[1], '1,2,3,4', 'auch ein Notizbuch, das nicht offen ist');
await page.evaluate(() => openNotebook('pdf'));
assert.match((await pages(() => shareMenu('Sicherungsdatei')))[0], /\.xnotes\.json$/);

/* Fehler: verständlicher Hinweis statt endlosem Balken */
await page.evaluate(() => { window.realImage = pageImage; pageImage = () => Promise.reject(new Error('Test')); });
await shareMenu('Nur Seite 1');
await page.waitForFunction(() => document.querySelector('#pdfTitle').textContent === 'Das hat nicht geklappt');
assert.equal(await page.isVisible('.pdf-track'), false);
await page.click('#pdfCancel'); await page.waitForSelector('#pdfDlg:not([open])', { state: 'attached' });

/* Abbrechen: keine Datei */
await page.evaluate(() => { asked = []; pageImage = async (...a) => { await new Promise(r => setTimeout(r, 250)); return realImage(...a); }; });
await shareMenu('Ganzes Notizbuch');
await page.waitForFunction(() => document.querySelector('#pdfInfo').textContent === 'Seite 2 von 4');
await page.screenshot({ path: OUT + '/pdf-laeuft.png' });
await page.keyboard.press('Escape');
await page.waitForTimeout(1200);
assert.deepEqual([await page.evaluate(() => asked.length), await page.isVisible('#pdfDlg'), await page.evaluate(() => document.querySelectorAll('[style*="-9999"]').length)], [0, false, 0]);

/* iPad und iPhone: teilen statt herunterladen */
const touch = await open({ viewport: { width: 375, height: 760 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, () => {
  window.shared = []; window.shareErr = '';
  const coarse = matchMedia; window.matchMedia = q => q === '(pointer: coarse)' ? { matches: true, addEventListener() {} } : coarse.call(window, q);
  navigator.canShare = () => true; navigator.share = async d => { shared.push([d.files[0].name, d.files[0].type, d.files[0].size]); if (shareErr) throw new DOMException('', shareErr); };
});
await touch.tap('#moreBtn'); await touch.tap('#menu button:has-text("Exportieren")'); await touch.tap('#menu button:has-text("Ganzes Notizbuch")');
await touch.waitForSelector('#pdfGo:not([hidden])');
assert.match(await touch.innerText('#pdfInfo'), /\.pdf · 4 Seiten · \d+ KB$/);
await touch.waitForTimeout(300); await touch.screenshot({ path: OUT + '/pdf-teilen.png' });
await touch.evaluate(() => { shareErr = 'AbortError'; }); await touch.tap('#pdfGo');
assert.ok(await touch.isVisible('#pdfDlg'), 'Teilen abgebrochen: Das Fenster bleibt für einen neuen Versuch');
await touch.evaluate(() => { shareErr = ''; }); await touch.tap('#pdfGo');
await touch.waitForSelector('#pdfDlg:not([open])', { state: 'attached' });
const got = await touch.evaluate(() => shared);
assert.equal(got.length, 2); assert.equal(got[1][1], 'application/pdf'); assert.ok(got[1][2] > 20000);
await touch.evaluate(() => { openPages(); pickMode(true); }); await touch.waitForTimeout(400);
await touch.tap('.pgt[data-p="a"] .pgt-open');
assert.ok(await touch.evaluate(() => { const r = document.querySelector('#pgsBar').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && [...document.querySelectorAll('#pgsBar button')].every(b => b.getBoundingClientRect().right <= r.right && b.scrollWidth <= b.clientWidth + 1); }), 'die Leiste passt aufs Handy');
await touch.screenshot({ path: OUT + '/pdf-auswahl.png' });

await browser.close();
assert.deepEqual(errors, []);
console.log('PDF-Export: alle Prüfungen bestanden');
