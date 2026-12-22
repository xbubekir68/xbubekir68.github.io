// Selbsttest für xnotes/lib.js: node xnotes/lib.test.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const L = createRequire(import.meta.url)('./lib.js');

// Formerkennung mit leicht zittrigen Handstrichen
const jitter = (P, a = 2) => P.map(([x, y], i) => [x + Math.sin(i * 1.7) * a, y + Math.cos(i * 2.3) * a, 0.5]);
const along = (pts, n = 20) => pts.slice(0, -1).flatMap((a, i) => Array.from({ length: n }, (_, k) => [a[0] + (pts[i + 1][0] - a[0]) * k / n, a[1] + (pts[i + 1][1] - a[1]) * k / n]));
const circle = Array.from({ length: 60 }, (_, i) => [200 + Math.cos(i / 60 * 6.283) * 80, 200 + Math.sin(i / 60 * 6.283) * 50]);
assert.equal(L.recognize(jitter(along([[10, 10], [300, 40]], 40)))?.kind, 'line');
assert.equal(L.recognize(jitter(along([[10, 10], [210, 10], [210, 120], [10, 120], [12, 14]])))?.kind, 'rect');
assert.equal(L.recognize(jitter(along([[100, 10], [190, 160], [10, 160], [98, 14]])))?.kind, 'triangle');
assert.equal(L.recognize(jitter(circle, 1.5))?.kind, 'ellipse');
assert.equal(L.recognize(jitter(along([[10, 10], [100, 80], [200, 10], [300, 90]]))), null); // Zickzack ist keine Form
// Gekritzel: waagrecht, senkrecht und schräg; Schrift, Zickzack und Schraffur mit Abstand nicht
const zig = (n, step, amp, turn = 0) => { const c = Math.cos(turn), s = Math.sin(turn); return along(Array.from({ length: n }, (_, i) => { const x = i * step, y = i % 2 ? amp : 0; return [200 + x * c - y * s, 200 + x * s + y * c]; }), 12); };
for (const turn of [0, .6, Math.PI / 2]) assert.ok(L.scribble(jitter(zig(9, 7, 40, turn))), 'Gekritzel ' + turn);
assert.equal(L.scribble(zig(5, 7, 40)), null); // ein „w“
assert.equal(L.scribble(zig(9, 40, 40)), null); // weites Zickzack
assert.equal(L.scribble(zig(9, 1, 6)), null); // winzig: ein ausgemalter Punkt
assert.equal(L.scribble(jitter(circle, 1.5)), null);
assert.equal(L.scribble(along([[0, 0], [400, 6]], 60)), null);
const flat = L.scribble(along([[0, 0], [100, 1], [0, 2], [100, 3], [0, 4], [100, 5], [0, 6]], 12));
assert.ok(L.inPoly([50, 3], flat) && L.inPoly([50, 8], flat) && !L.inPoly([50, 14], flat));
assert.ok(L.isLoop(jitter(circle, 1.5)) && L.isLoop(along([[10, 10], [210, 10], [210, 120], [10, 120], [12, 14]])));
assert.ok(!L.isLoop(along([[10, 10], [200, 12], [12, 14]])) && !L.isLoop(circle.slice(0, Math.floor(circle.length / 2)))); // hin und zurück, halber Kreis
assert.equal(L.recognize([[0, 0], [3, 3], [5, 5], [6, 6], [7, 7], [8, 8]]), null); // zu klein

// Lasso
const sq = [[0, 0], [10, 0], [10, 10], [0, 10]];
assert.ok(L.inPoly([5, 5], sq));
assert.ok(!L.inPoly([15, 5], sq));

// ZIP mit einer gespeicherten und einer gepackten Folie
async function deflate(u8) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); }
async function makeZip(files) {
  const enc = new TextEncoder(), parts = [], dir = [];
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), raw = enc.encode(f.text), data = f.deflate ? await deflate(raw) : raw;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(8, f.deflate ? 8 : 0, true); h.setUint32(18, data.length, true); h.setUint32(22, raw.length, true); h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(10, f.deflate ? 8 : 0, true); c.setUint32(20, data.length, true); c.setUint32(24, raw.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    dir.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const dirLen = dir.reduce((s, d) => s + d.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, dirLen, true); e.setUint32(16, off, true);
  return new Uint8Array(await new Blob([...parts, ...dir, new Uint8Array(e.buffer)]).arrayBuffer());
}
const slide = (...ps) => `<p:sld><p:cSld>${ps.map(p => `<a:p><a:r><a:t>${p}</a:t></a:r></a:p>`).join('')}</p:cSld></p:sld>`;
const zip = await makeZip([
  { name: 'ppt/slides/slide10.xml', text: slide('Zehn'), deflate: true },
  { name: 'ppt/slides/slide2.xml', text: slide('Huffman', 'Häufige Zeichen &amp; kurze Codes'), deflate: true },
  { name: 'ppt/slides/slide1.xml', text: slide('Start'), deflate: false },
  { name: '[Content_Types].xml', text: '<x/>', deflate: false }
]);
const slides = await L.pptxSlides(zip.buffer);
assert.deepEqual(slides.map(s => s.n), [1, 2, 10]);
assert.deepEqual(slides[1].lines, ['Huffman', 'Häufige Zeichen & kurze Codes']);
assert.match(L.slidesToMd(slides, 'Vorlesung'), /^# Vorlesung\n\n## Start\n\n\n\n## Huffman\n\n- Häufige Zeichen & kurze Codes/);

// Seite als Markdown
// Stichpunkte in einem Kasten (Lernziele) überstehen Lesen und Schreiben
const goals = '## T\n\n> **Lernziele:** \n> - eins\n> - zwei';
assert.equal(L.mdToPages(goals)[0].blocks[0].text, '- eins\n- zwei');
assert.deepEqual(L.mdToPages(L.pageToMd(L.mdToPages(goals)[0]))[0].blocks[0].text, '- eins\n- zwei');
const md = L.pageToMd({ title: 'T', blocks: [{ type: 'callout', title: 'Merke', text: 'x' }, { type: 'exercise', text: 'Rechne', lines: 5 }, { type: 'table', head: ['a', 'b'], rows: [['1', '2']] }] });
assert.equal(md, '## T\n\n> **Merke:** x\n\nÜbung (5): Rechne\n\n| a | b |\n| --- | --- |\n| 1 | 2 |');

// Mindmap als eingerückte Liste
assert.equal(L.pageToMd({ title: 'M', blocks: [{ type: 'mindmap', tree: { t: 'Codes', c: [{ t: 'Huffman', c: [{ t: 'verlustfrei' }] }, { t: 'RLE' }] } }] }),
  '## M\n\n- Codes\n  - Huffman\n    - verlustfrei\n  - RLE');

// Stifte: Füller und Pinsel werden mit dem Druck breiter, die Spitze läuft zu; der Radierer nimmt nur Teile weg
const line = p => Array.from({ length: 41 }, (_, i) => [i * 5, 50, p]);
const mid = W => W[20];
assert.ok(mid(L.penWidths(line(.9), 4, { pen: 'fueller', sens: 1 })) > mid(L.penWidths(line(.2), 4, { pen: 'fueller', sens: 1 })) * 2, 'Füller: mehr Druck, breiter');
assert.equal(mid(L.penWidths(line(.9), 4, { pen: 'fueller', sens: 0 })), 4, 'Füller ohne Druckempfindlichkeit: gleich breit');
assert.ok(mid(L.penWidths(line(.9), 4, { pen: 'pinsel' })) > 6.5, 'Pinsel: stark druckempfindlich');
const tipW = L.penWidths(line(.5), 4, { pen: 'fueller', tip: 1 });
assert.ok(tipW[0] < 1 && tipW[40] < 1 && mid(tipW) === 4, 'Spitze: Anfang und Ende laufen zu');
assert.ok(L.penWidths(line(.5), 4, { pen: 'fueller', tip: 0 }).every(w => w === 4), 'ohne Spitze gleich breit');
assert.ok(L.penWidths(line('x'), 4, { pen: 'fueller', sens: 'kaputt' }).every(Number.isFinite), 'kaputte Werte geben keine NaN');
const d = L.strokeOutline(line(.5), 4, { pen: 'pinsel' });
assert.match(d, /^M[\d.\- ]+.*A.*A.*Z$/);
assert.ok(!/NaN/.test(d));
assert.match(L.strokeOutline([[10, 10, .5]], 4, { pen: 'fueller' }), /^M8 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z$/, 'Punkt wird ein Kreis');
const cut = L.eraseSplit([[0, 0, .5], [100, 0, .5]], [50, 0], 5); // nur zwei Punkte: der Radierer schneidet trotzdem in der Mitte
assert.equal(cut.length, 2);
assert.ok(cut[0].at(-1)[0] <= 45 && cut[1][0][0] >= 55 && cut[0][0][0] === 0 && cut[1].at(-1)[0] === 100);
assert.equal(L.eraseSplit([[0, 0], [100, 0]], [50, 30], 5), null, 'nicht getroffen');
assert.equal(L.eraseSplit([[0, 0], [100, 0]], [0, 0], 5).length, 1, 'am Anfang: ein Stück bleibt');
assert.deepEqual(L.eraseSplit([[0, 0], [4, 0]], [2, 0], 10), [], 'ganz im Kreis: alles weg');

assert.notEqual(L.hash('abc'), L.hash('abd'));
console.log('lib.js: alle Prüfungen bestanden');
