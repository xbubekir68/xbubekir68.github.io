/* xnotes – Export als PDF, ohne fremde Bibliothek und ohne Druckfenster (das fehlt in der installierten App auf dem iPad)
   Jede Seite wird in Druckgröße gesetzt (pageHTML, drawInk aus app.js). Papier und Text kommen als verlustfreies Bild in die Datei,
   Handschrift als Vektoren, und unsichtbarer Text darüber macht das PDF durchsuchbar. Klebeband bleibt weg: Es würde Inhalt verdecken. */
'use strict';

const PDF_W = 1985, PDF_K = PDF_W / 794, PDF_S = 595.28 / PDF_W; // Breite in Bildpunkten (A4, 240 dpi), ihr Verhältnis zu CSS-Pixeln und zu PDF-Punkten
const num = v => String(Math.round(v * 100) / 100);

/* ---------- Datei schreiben ---------- */
const bytesOf = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255);
async function pack(u8) { // Flate; sehr alte Browser können das nicht, dann bleibt es ungepackt
  return typeof CompressionStream === 'undefined' ? null : new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
}
function pdfFile() {
  const objs = []; // Nummer = Stelle + 1
  const add = o => objs.push(o);
  return {
    add, set: (n, o) => { objs[n - 1] = o; },
    async stream(dict, u8) { const z = await pack(u8); return add([`<<${dict}${z ? '/Filter/FlateDecode' : ''}/Length ${(z || u8).length}>>stream\n`, z || u8, '\nendstream']); },
    blob(root, info) {
      const parts = [], at = [];
      let len = 0;
      const put = x => { const b = typeof x === 'string' ? bytesOf(x) : x; parts.push(b); len += b.length; };
      put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
      objs.forEach((o, i) => { at.push(len); put(`${i + 1} 0 obj\n`); [].concat(o).forEach(put); put('\nendobj\n'); });
      const x = len;
      put(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length + 1}/Root ${root} 0 R/Info ${info} 0 R>>\nstartxref\n${x}\n%%EOF`);
      return new Blob(parts, { type: 'application/pdf' });
    }
  };
}
// Schrift im PDF kennt nur die Zeichen von Windows-1252; andere (etwa Formelzeichen) sieht man im Bild, findet sie aber nicht per Suche
const CP1252 = '€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ';
function pdfText(s) {
  let out = '';
  for (const c of s) {
    const n = c.codePointAt(0), k = c === '\0' ? -1 : CP1252.indexOf(c), b = n >= 32 && n < 127 || n >= 160 && n < 256 ? n : k >= 0 ? 128 + k : 0;
    if (b) out += b.toString(16).padStart(2, '0');
  }
  return out;
}
const utf16 = s => '<FEFF' + [...Array(s.length)].map((_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join('') + '>';
const rgb = hex => [1, 3, 5].map(i => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');

/* ---------- Handschrift ---------- */
// SVG-Pfad aus strokeD und XLib.strokeOutline (M, L, l, Q, A, a, Z) als PDF-Pfad. Alle Bögen dort sind Halbkreise.
function pdfPath(d) {
  const t = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) || [], out = [];
  let i = 0, cmd = '', x = 0, y = 0;
  const n = () => +t[i++], curve = (...a) => out.push(a.map(v => Math.round(v * 10) / 10).join(' ') + ' c');
  while (i < t.length) {
    if (/[A-Za-z]/.test(t[i])) cmd = t[i++];
    if (cmd === 'Z') { out.push('h'); continue; }
    if (cmd === 'M' || cmd === 'L') { x = n(); y = n(); out.push(`${num(x)} ${num(y)} ${cmd === 'M' ? 'm' : 'l'}`); }
    else if (cmd === 'l') { x += n(); y += n(); out.push(`${num(x)} ${num(y)} l`); }
    else if (cmd === 'Q') {
      const a = n(), b = n(), X = n(), Y = n();
      curve(x + (a - x) * 2 / 3, y + (b - y) * 2 / 3, X + (a - X) * 2 / 3, Y + (b - Y) * 2 / 3, X, Y); x = X; y = Y;
    } else if (cmd === 'A' || cmd === 'a') {
      i += 5;
      const X = n() + (cmd === 'a' ? x : 0), Y = n() + (cmd === 'a' ? y : 0), cx = (x + X) / 2, cy = (y + Y) / 2, ux = x - cx, uy = y - cy, vx = uy, vy = -ux, k = .5523;
      curve(x + vx * k, y + vy * k, cx + vx + ux * k, cy + vy + uy * k, cx + vx, cy + vy);
      curve(cx + vx - ux * k, cy + vy - uy * k, X + vx * k, Y + vy * k, X, Y); x = X; y = Y;
    } else throw new Error('Unbekannter Pfad: ' + cmd);
  }
  return out.join('\n');
}
function pdfInk(paths, ink) {
  return paths.map(p => {
    const c = v => rgb(/^#[0-9a-f]{6}$/i.test(v) && v !== COLORS[0] ? v : ink), d = pdfPath(p.getAttribute('d')), fill = p.getAttribute('fill');
    if (fill !== 'none') return `${c(fill)} rg\n${d}\nf`;
    return `${c(p.getAttribute('stroke'))} RG ${num(+p.getAttribute('stroke-width'))} w ${p.getAttribute('stroke-linecap') === 'round' ? 1 : 0} J 1 j\n${d}\nS`;
  }).join('\n');
}

/* ---------- Seite ---------- */
// Dieselben Stile wie auf dem Bildschirm, Pixelmaße auf Druckgröße gebracht. Der Rest (cqw, em) wächst mit der Seitenbreite.
let pdfCss = '';
function sheetCss() {
  if (pdfCss) return pdfCss;
  const sheet = [...document.styleSheets].find(s => /\/app\.css/.test(s.href || ''));
  pdfCss = [...sheet.cssRules].filter(r => r.selectorText && !/^body\b/.test(r.selectorText))
    .map(r => r.cssText.replace(/(-?\d*\.?\d+)px\b/g, (_, v) => num(v * PDF_K) + 'px')).join('\n').replace(/:root\b/g, ':root, :host')
    + '\n.page { content-visibility: visible !important; box-shadow: none !important; border-radius: 0 !important; font-family: var(--sans); line-height: 1.55; }'; // Schrift kommt sonst vom body
  return pdfCss;
}
// Papier und Text auf ein Canvas malen: Der Browser zeichnet die Seite als Bild (SVG mit eingebettetem HTML)
async function pageImage(xml, W, H) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="${W}" height="${H}"><div xmlns="http://www.w3.org/1999/xhtml"><style>${esc(sheetCss())}</style>${xml}</div></foreignObject></svg>`;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const f = Math.min(1, Math.sqrt(16e6 / (W * H))), c = document.createElement('canvas'); // iPads erlauben höchstens 16,7 Mio. Bildpunkte
  c.width = Math.round(W * f); c.height = Math.round(H * f);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data, px = new Uint8Array(c.width * c.height * 3);
  for (let a = 0, z = 0; a < d.length; a += 4) { px[z++] = d[a]; px[z++] = d[a + 1]; px[z++] = d[a + 2]; }
  const size = `/Width ${c.width}/Height ${c.height}`;
  c.width = c.height = 0; // Speicher sofort frei, nicht erst beim Aufräumen
  return [size, px];
}
const pdfMeasure = document.createElement('canvas').getContext('2d');
// Unsichtbarer Text, Wort für Wort auf seinen Platz gestreckt
function pdfWords(el, box) {
  const out = ['BT 3 Tr'], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let t; (t = walk.nextNode());) for (const m of t.data.matchAll(/\S+/g)) {
    const hex = pdfText(m[0]);
    if (!hex) continue;
    range.setStart(t, m.index); range.setEnd(t, m.index + m[0].length);
    const r = [...range.getClientRects()].find(r => r.width); // WebKit meldet nach einem Zeilenumbruch zuerst ein leeres Rechteck
    if (!r) continue;
    const fs = r.height * .75;
    pdfMeasure.font = '100px Helvetica, Arial, sans-serif';
    out.push(`/F1 ${num(fs)} Tf ${num(r.width / (pdfMeasure.measureText(m[0]).width * fs / 100) * 100)} Tz 1 0 0 -1 ${num(r.left - box.left)} ${num(r.top - box.top + r.height * .78)} Tm <${hex}20> Tj`);
  }
  return out.join('\n') + '\n100 Tz ET';
}
// list: Seiten aus n. onStep(i) nach jeder Seite; gibt sie false zurück, bricht der Export ab (null)
async function buildPdf(n, list, onStep = () => true) {
  const host = document.createElement('div'), root = host.attachShadow({ mode: 'open' });
  host.style.cssText = `position:fixed;left:-9999px;top:0;width:${PDF_W}px;visibility:hidden;pointer-events:none`;
  host.setAttribute('aria-hidden', 'true');
  root.innerHTML = `<style>${sheetCss()}</style><div></div>`;
  document.body.append(host);
  try {
    const pdf = pdfFile(), tree = pdf.add(''), kids = [], images = new Map();
    const font = pdf.add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
    for (const [i, p] of list.entries()) {
      const W = p.landscape ? Math.round(PDF_W * 1.414) : PDF_W;
      root.lastChild.innerHTML = pageHTML(p, n.pages.indexOf(p));
      const el = root.lastChild.firstElementChild;
      el._page = p; el.style.width = W + 'px';
      drawInk([el]);
      const box = el.getBoundingClientRect(), H = Math.round(box.height), no = $('.pnum', el), nr = no.getBoundingClientRect();
      const ink = getComputedStyle(el).getPropertyValue('--ink').trim();
      const marks = $$('.mk path', el), pens = $$('.pn path', el);
      const words = pdfWords($('.page-body', el), box) + '\n' + pdfWords($('.texts', el), box);
      const pageNo = `BT /F1 ${num(nr.height * .72)} Tf .6 g 1 0 0 -1 ${num(nr.left - box.left)} ${num(nr.top - box.top + nr.height * .76)} Tm (${no.textContent}) Tj ET`;
      // Bild ohne alles, was als Vektor kommt. Gleiche Bilder (leere Seiten mit demselben Papier) stehen nur einmal in der Datei
      $$('svg.ink, .tapes, .pnum', el).forEach(x => x.remove());
      ['id', 'data-p', 'aria-label'].forEach(a => el.removeAttribute(a));
      const xml = new XMLSerializer().serializeToString(el);
      if (!images.has(xml)) {
        const [size, px] = await pageImage(xml, W, H);
        images.set(xml, await pdf.stream(`/Type/XObject/Subtype/Image${size}/ColorSpace/DeviceRGB/BitsPerComponent 8`, px));
      }
      // Textmarker als Gruppe, damit er wie auf der Seite mit Papier und Text verschmilzt (auf dunklem Papier aufhellend)
      const mk = marks.length ? await pdf.stream(`/Type/XObject/Subtype/Form/BBox[0 0 ${W} ${H}]/Group<</S/Transparency/I true>>/Resources<</ExtGState<</A<</CA .45>>>>>>`, bytesOf('/A gs\n' + pdfInk(marks, ink))) : 0;
      const body = await pdf.stream('', bytesOf(`${PDF_S.toFixed(6)} 0 0 -${PDF_S.toFixed(6)} 0 ${num(H * PDF_S)} cm\nq ${W} 0 0 -${H} 0 ${H} cm /Im Do Q\n${mk ? 'q /M gs /Mk Do Q\n' : ''}q\n${pdfInk(pens, ink)}\nQ\n${pageNo}\n${words}`));
      kids.push(pdf.add(`<</Type/Page/Parent ${tree} 0 R/MediaBox[0 0 ${num(W * PDF_S)} ${num(H * PDF_S)}]/Group<</S/Transparency/CS/DeviceRGB>>/Contents ${body} 0 R/Resources<</Font<</F1 ${font} 0 R>>/ExtGState<</M<</BM/${p.tint === 'dunkel' ? 'Screen' : 'Multiply'}>>>>/XObject<</Im ${images.get(xml)} 0 R${mk ? `/Mk ${mk} 0 R` : ''}>>>>>>`));
      if (onStep(i + 1) === false) return null;
      await new Promise(ok => setTimeout(ok)); // Fortschritt zeigen und „Abbrechen“ annehmen
    }
    pdf.set(tree, `<</Type/Pages/Count ${kids.length}/Kids[${kids.map(k => k + ' 0 R').join(' ')}]>>`);
    return pdf.blob(pdf.add(`<</Type/Catalog/Pages ${tree} 0 R/Lang(de)/ViewerPreferences<</DisplayDocTitle true>>>>`), pdf.add(`<</Title${utf16(n.title)}/Producer(xnotes)>>`));
  } finally { host.remove(); }
}

/* ---------- Fenster und Menü ---------- */
let pdfRun = null; // laufender Export; wechselt er, bricht der alte ab
const canShareFile = f => matchMedia('(pointer: coarse)').matches && !!navigator.canShare?.({ files: [f] });
async function exportPdf(n, list) {
  if (editing) finishText();
  clearSel();
  const run = pdfRun = {}, d = $('#pdfDlg'), bar = $('#pdfBar'), go = $('#pdfGo'), info = $('#pdfInfo');
  const name = (n.title + (list.length === 1 && n.pages.length > 1 ? ' Seite ' + (n.pages.indexOf(list[0]) + 1) : '')).replace(/[\\/:*?"<>|\s\u0000-\u001f]+/g, ' ').trim() || 'Notizbuch';
  const step = i => { info.textContent = `Seite ${Math.min(i + 1, list.length)} von ${list.length}`; bar.style.transform = `scaleX(${i / list.length})`; };
  $('#pdfTitle').textContent = 'PDF wird erstellt'; $('#pdfCancel').textContent = 'Abbrechen';
  go.hidden = true; bar.parentElement.hidden = false; info.classList.remove('bad');
  step(0); openDlg(d);
  let blob;
  try { blob = await buildPdf(n, list, i => { if (pdfRun !== run) return false; step(i); }); } catch (e) {
    if (pdfRun !== run) return;
    console.error(e);
    $('#pdfTitle').textContent = 'Das hat nicht geklappt'; info.textContent = 'Das PDF ließ sich nicht erstellen. Versuch es mit weniger Seiten auf einmal.'; info.classList.add('bad');
    bar.parentElement.hidden = true; $('#pdfCancel').textContent = 'Schließen';
    return;
  }
  if (!blob || pdfRun !== run) return;
  const file = new File([blob], name + '.pdf', { type: 'application/pdf' });
  if (!canShareFile(file)) { save(); closeDlg(d); toast(`„${file.name}“ ist gespeichert.`); return; }
  // Teilen geht nur direkt nach einem Tippen, deshalb ein eigener Knopf, sobald die Datei fertig ist
  const mb = blob.size / 1048576;
  $('#pdfTitle').textContent = 'PDF ist fertig';
  info.textContent = `${file.name} · ${countPages(list.length)} · ${mb < 1 ? Math.max(1, Math.round(mb * 1024)) + ' KB' : mb.toFixed(1).replace('.', ',') + ' MB'}`;
  bar.parentElement.hidden = true; $('#pdfCancel').textContent = 'Schließen'; go.hidden = false; go.focus();
  go.onclick = async () => {
    try { await navigator.share({ files: [file] }); closeDlg(d); } catch (e) { if (e.name !== 'AbortError') { save(); closeDlg(d); } } // Teilen verweigert: dann als Download
  };
  function save() { downloadBlob(file.name, file); }
}
$('#pdfDlg').addEventListener('close', () => { pdfRun = null; });
$('#pdfCancel').onclick = () => { pdfRun = null; closeDlg($('#pdfDlg')); };

function exportMenu(anchor) {
  if (menuFor && menuFor.id === 'export') { closeMenu(); return; }
  const n = nb(), p = pageById(ui.currentPage) || n.pages[0];
  openMenu(anchor, [
    { head: 'Als PDF, mit Handschrift' },
    { label: n.pages.length > 1 ? `Ganzes Notizbuch (${countPages(n.pages.length)})` : 'Diese Seite', run: () => exportPdf(n, n.pages) },
    ...(n.pages.length > 1 ? [
      { label: `Nur Seite ${n.pages.indexOf(p) + 1}`, run: () => exportPdf(n, [p]) },
      { label: 'Seiten auswählen …', run: () => { openPages(); pickMode(true); } }
    ] : []),
    { sep: true },
    { label: 'Sicherungsdatei für xnotes', run: () => exportNb(n) }
  ], null, 'export');
}
$('#shareBtn').onclick = () => exportMenu($('#shareBtn'));
