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
const md = L.pageToMd({ title: 'T', blocks: [{ type: 'callout', title: 'Merke', text: 'x' }, { type: 'exercise', text: 'Rechne', lines: 5 }, { type: 'table', head: ['a', 'b'], rows: [['1', '2']] }] });
assert.equal(md, '## T\n\n> **Merke:** x\n\nÜbung (5): Rechne\n\n| a | b |\n| --- | --- |\n| 1 | 2 |');

// Mindmap als eingerückte Liste
assert.equal(L.pageToMd({ title: 'M', blocks: [{ type: 'mindmap', tree: { t: 'Codes', c: [{ t: 'Huffman', c: [{ t: 'verlustfrei' }] }, { t: 'RLE' }] } }] }),
  '## M\n\n- Codes\n  - Huffman\n    - verlustfrei\n  - RLE');

assert.notEqual(L.hash('abc'), L.hash('abd'));
console.log('lib.js: alle Prüfungen bestanden');
