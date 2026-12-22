/* xnotes – Editor: Seiten, Handschrift, Werkzeuge
   Ablauf: Skript (PDF, Folien, Text) → xbu gestaltet Seiten → mit dem Stift darauf schreiben.
   Grundentscheidungen aus dem Konzept:
   1. Seiten bleiben editierbar: Sie sind Blöcke (Text, Kasten, Tabelle …), kein Bild.
   2. Handschrift hängt am Inhalt: Jeder Strich ist an einem Block verankert, gemessen in Blockbreiten.
      Wird die Seite neu gestaltet, wandert er mit seinem Block.
   Dateien: lib.js (reine Helfer), app.js (Editor), library.js (Bibliothek), seiten.js (Seitenübersicht), xbu.js (KI und Import), konto.js (Konto, Startseite, Abgleich, Start). */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const { uid, plain, blockText, defPaper, paperOf } = XLib;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- Bewegung: dieselben Kurven und Dauern wie xbu (siehe xbubekir/DESIGN.md) ----------
   Nur transform und opacity, damit nichts das Layout neu berechnet. Bei „Bewegung reduzieren“ springt alles sofort an den Platz. */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.22,1,.36,1)', EASE_IN = 'cubic-bezier(.4,0,1,1)';
function play(el, frames, ms, o) { return el && !calm.matches && el.animate ? el.animate(frames, { duration: ms, easing: EASE, ...o }) : null; }
const rise = (el, ms = 280, o) => play(el, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], ms, o);

// Dialoge öffnen wie gewohnt und blenden beim Schließen kurz aus. closeDlg(d, v) setzt v wie close(v) als returnValue.
function openDlg(d) {
  $$('dialog.out').forEach(x => { if (x !== d) x._end(); }); // ein anderes, noch ausblendendes Fenster sofort schließen
  if (d._end) d._end(false); // dieses Fenster blendet gerade aus: bleibt offen
  if (!d.open) { d.returnValue = ''; d.showModal(); }
}
function closeDlg(d, v) {
  if (!d.open || d._end) return;
  const shut = () => (v == null ? d.close() : d.close(v));
  if (calm.matches) { shut(); return; }
  let timer;
  const onEnd = e => { if (e.target === d && e.animationName === 'dlg-out') d._end(); };
  d._end = (close = true) => {
    clearTimeout(timer); d.removeEventListener('animationend', onEnd);
    d._end = null; d.classList.remove('out');
    if (close) shut();
  };
  d.addEventListener('animationend', onEnd);
  timer = setTimeout(() => d._end?.(), 260); // falls kein animationend kommt (etwa im Hintergrund-Tab)
  d.classList.add('out');
}
// Esc schließt jedes Fenster mit derselben Bewegung. Läuft nach den Handlern der anderen Skripte, damit deren preventDefault zählt (etwa xbu beim Gestalten).
addEventListener('DOMContentLoaded', () => {
  $$('dialog').forEach(d => d.addEventListener('cancel', e => {
    if (e.defaultPrevented || !e.cancelable) return;
    e.preventDefault(); closeDlg(d);
  }));
  segThumbs();
});

/* Gleitende Markierung in Segment-Schaltern und der Werkzeugleiste: ein Element wandert zur gedrückten Taste, statt dass sie umspringt */
function segThumb(seg) {
  const on = seg.querySelector(':scope > [aria-pressed="true"]');
  let th = seg.querySelector(':scope > .thumb');
  if (!on || !on.offsetWidth) { if (th) th.style.opacity = '0'; return; }
  if (!th) { th = document.createElement('span'); th.className = 'thumb'; th.setAttribute('aria-hidden', 'true'); seg.prepend(th); seg.classList.add('slide'); }
  const jump = th.style.opacity !== '1'; // erstes Zeigen: ohne Bewegung an den Platz
  if (jump) th.style.transition = 'none';
  Object.assign(th.style, { width: on.offsetWidth + 'px', height: on.offsetHeight + 'px', transform: `translate(${on.offsetLeft}px, ${on.offsetTop}px)`, opacity: '1' });
  if (jump) { th.offsetWidth; th.style.transition = ''; }
}
function segThumbs(root = document) {
  const due = new Set(); let raf = 0;
  const later = seg => { due.add(seg); raf ||= requestAnimationFrame(() => { raf = 0; due.forEach(segThumb); due.clear(); }); };
  const mo = new MutationObserver(ms => ms.forEach(m => { const g = m.target.closest?.('.seg, .tg-tools'); if (g) later(g); }));
  const ro = window.ResizeObserver && new ResizeObserver(es => es.forEach(e => later(e.target)));
  for (const seg of $$('.seg, .tg-tools', root)) { mo.observe(seg, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed'] }); ro?.observe(seg); later(seg); }
}
// Ein Speicher je Konto, damit auf einem geteilten Gerät nichts zwischen Konten wandert; ohne Konto der Gast-Speicher (der alte Schlüssel)
// Supabase-Projekt von xbubekir: gemeinsames Konto, Cloud-Tabelle xnotes, xbu über die Funktion „gemini“
const SB_REF = 'ydasoikczdjjdtdarrpx', SB_URL = `https://${SB_REF}.supabase.co`, SB_KEY = 'sb_publishable_hsk2OROaXkk_cJAR0sxkhA_2EdjhIiN', SB_FN = SB_URL + '/functions/v1/gemini';
const GUEST_KEY = 'xnotes:v1';
const keyFor = id => id ? 'xnotes:u:' + id : GUEST_KEY;
const AUTH_KEY = `sb-${SB_REF}-auth-token`;
function peekSession() { // Anmeldung von xbu/xnotes (gleiche Adresse, gleicher Speicher), ohne Supabase zu laden
  try { const s = JSON.parse(localStorage.getItem(AUTH_KEY)); return s?.user?.id ? s : null; } catch (e) { return null; }
}
const peekUser = () => peekSession()?.user.id || null;
let KEY = keyFor(peekUser());
// Aussehen einer Seite: Klasse an .page-body und der Hinweis nach dem Umschalten
const LAYOUTS = { buch: 'Als einfache Lernseite gestaltet.', skript: 'Als professionelles Skriptum gestaltet.', notiz: 'Mit Notizplatz gestaltet.', zettel: 'Als Lernzettel gestaltet.' };
const COLORS = ['#1F1D24', '#1F4FBF', '#C62828', '#7c3aed', '#2E7D4F'];
const MARKERS = ['#FFD640', '#7FE0A0', '#FF9EC4', '#8EC9FF', '#FFB36B'];
// Auswahl, wenn man eine Farbe der Leiste noch einmal antippt (wie bei Goodnotes), dazu eine eigene Farbe
const PEN_PALETTE = [['#1F1D24', 'Schwarz'], ['#5B5866', 'Grau'], ['#9A97A3', 'Hellgrau'], ['#FFFFFF', 'Weiß'], ['#795548', 'Braun'], ['#C62828', 'Rot'], ['#E8590C', 'Orange'], ['#B7791F', 'Ocker'],
  ['#689F38', 'Olivgrün'], ['#2E7D4F', 'Grün'], ['#0F766E', 'Petrol'], ['#0288D1', 'Hellblau'], ['#1F4FBF', 'Blau'], ['#0B2E6B', 'Dunkelblau'], ['#7c3aed', 'Violett'], ['#C2185B', 'Pink']];
const MARKER_PALETTE = [['#FFD640', 'Gelb'], ['#FFF176', 'Hellgelb'], ['#FFB36B', 'Orange'], ['#FFCC80', 'Apricot'], ['#FF8A80', 'Lachs'], ['#FF9EC4', 'Rosa'], ['#F48FB1', 'Pink'], ['#CE93D8', 'Lila'],
  ['#B39DDB', 'Lavendel'], ['#8EC9FF', 'Blau'], ['#90CAF9', 'Himmelblau'], ['#80DEEA', 'Türkis'], ['#7FE0A0', 'Grün'], ['#A5D6A7', 'Mint'], ['#C5F27A', 'Limette'], ['#BDBDBD', 'Grau']];
// Drei Stärken je Werkzeug, jede anpassbar; Faktor auf die Grundbreite (Stift 2,4 px, Pinsel 3,4 px, Textmarker 16 px, Radierer 9 px Radius)
const WIDTHS = { pen: [0.6, 1, 1.8], marker: [0.6, 1, 1.8], eraser: [0.6, 1, 2] };
const W_RANGE = { pen: [0.2, 4], marker: [0.3, 2.5], eraser: [0.3, 3] };
const BLOCK_TYPES = ['text', 'heading', 'callout', 'list', 'table', 'code', 'exercise', 'mindmap'];
const SAMPLE_ID = 'nb-informatik';
// Farben für Cover und Ordner in der Bibliothek
const COVERS = [['#8b5cf6', 'Violett'], ['#b4a0e5', 'Lavendel'], ['#3b82f6', 'Blau'], ['#14b8a6', 'Türkis'], ['#2fc27a', 'Grün'], ['#f59e0b', 'Orange'], ['#ef4444', 'Rot'], ['#ec4899', 'Pink'], ['#4b4a52', 'Graphit']];
const NONE = { id: '', title: '', pages: [], sources: [], folder: '' }; // kein Notizbuch offen
const COVER_STYLES = [['etikett', 'Etikett'], ['einfach', 'Einfach'], ['band', 'Gummiband'], ['leinen', 'Leinen']];
const SOURCE_KINDS = { pdf: 'PDF', folien: 'Folien', bild: 'Foto', text: 'Text' };
const MM_COLORS = [0, 2, 3, 4, 5, 7].map(i => COVERS[i][0]); // Äste der Mindmap: Violett, Blau, Türkis, Grün, Orange, Pink
// Papier wie in Goodnotes: Vorlage, Farbe und Ausrichtung je Seite. Das Notizbuch merkt sich in tpl, womit neue Seiten anfangen.
const PAPERS = [
  ['leer', 'Leer', 'Herkömmlich'], ['punkte', 'Gepunktet', 'Herkömmlich'], ['liniert-schmal', 'Liniert schmal', 'Herkömmlich'],
  ['liniert', 'Liniert breit', 'Herkömmlich'], ['kariert', 'Kariert', 'Herkömmlich'], ['millimeter', 'Millimeterpapier', 'Herkömmlich'],
  ['cornell', 'Cornell', 'Schreibpapier'], ['notizblock', 'Notizblock', 'Schreibpapier'], ['spalten', 'Zwei Spalten', 'Schreibpapier'], ['noten', 'Notenlinien', 'Schreibpapier'],
  ['todo', 'To-do-Liste', 'Planung'], ['woche', 'Wochenplan', 'Planung'], ['stunden', 'Stundenplan', 'Planung']
];
const TINTS = [['weiss', 'Weiß'], ['gelb', 'Gelb'], ['dunkel', 'Dunkel']];
const paperName = id => (PAPERS.find(x => x[0] === id) || PAPERS[0])[1];
const tintName = id => (TINTS.find(x => x[0] === id) || TINTS[0])[1];
// Papier einer Seite setzen. Gespeichert wird nur, was vom Standard abweicht: alte Seiten bleiben Zeichen für Zeichen gleich
function setPaper(p, t) {
  delete p.paper; delete p.tint; delete p.landscape;
  if (PAPERS.some(x => x[0] === t.paper) && t.paper !== defPaper(p)) p.paper = t.paper;
  if (TINTS.some(x => x[0] === t.tint) && t.tint !== 'weiss') p.tint = t.tint;
  if (t.landscape) p.landscape = true;
  return p;
}
const paperLabel = t => paperName(t.paper) + (t.tint !== 'weiss' ? ' · ' + tintName(t.tint) : '') + (t.landscape ? ' · quer' : '');
const paperTpl = p => ({ paper: paperOf(p), tint: p.tint || 'weiss', landscape: !!p.landscape });
function normTpl(t) {
  t = t || {};
  return { paper: PAPERS.some(x => x[0] === t.paper) ? t.paper : 'liniert-schmal', tint: TINTS.some(x => x[0] === t.tint) ? t.tint : 'weiss', landscape: !!t.landscape };
}
// Hintergrund einer Vorlage; Maße in Millimetern (--mm), damit er auf der Seite und in der Vorschau gleich aussieht
function paperHTML(id, landscape) {
  if (!id || id === 'leer') return '';
  let inner = '';
  if (id === 'spalten') inner = '<div></div><div></div>';
  else if (id === 'cornell') inner = '<div class="cn-cue"><span>Stichworte</span></div><div class="cn-notes"><span>Notizen</span></div><div class="cn-sum"><span>Zusammenfassung</span></div>';
  else if (id === 'todo') inner = '<i></i>'.repeat(landscape ? 18 : 28);
  else if (id === 'woche') inner = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag', 'Notizen'].map(d => `<div><span>${d}</span></div>`).join('');
  else if (id === 'stunden') inner = '<b></b>' + ['Mo', 'Di', 'Mi', 'Do', 'Fr'].map(d => `<b>${d}</b>`).join('') + Array.from({ length: 10 }, (_, i) => `<b>${i + 1}.</b>` + '<i></i>'.repeat(5)).join('');
  return `<div class="paper p-${id}" aria-hidden="true"><div class="pz">${inner}</div></div>`;
}
const pageBase = el => el.classList.contains('quer') ? 1075 : 760; // Seitenbreite, auf die sich Stift- und Schriftgrößen beziehen

/* ---------- Zustand ---------- */
const ui = {
  panel: '', // rechte Leiste: '' (zu), 'suchen', 'verstehen', 'gestalten' oder 'schreiben'
  side: true, // Seitenleiste mit dem Inhalt (breite Bildschirme)
  tabs: [], // offene Notizbücher als Tabs, wie bei Goodnotes (nur auf diesem Gerät)
  tool: 'pen',
  pen: 'fueller', // 'fueller', 'kuli' oder 'pinsel'
  color: COLORS[0],
  marker: MARKERS[0],
  colors: COLORS.slice(), markers: MARKERS.slice(), // die fünf Farben der Leiste, jede änderbar
  widths: clone(WIDTHS), wi: { pen: 1, marker: 1, eraser: 1 }, // gewählte Stärke je Werkzeug
  sens: 0.5, tip: 0.5, // Druckempfindlichkeit (Füller) und Spitze (Füller, Pinsel), 0 bis 1
  straight: false, // Textmarker zieht gerade Linien
  eraseWhole: true, eraseMarker: false, eraseBack: false, // Radierer: ganze Striche, nur Textmarker, danach zurück zum Werkzeug davor
  penOnly: true, // Stift und Maus zeichnen, Finger scrollen; umschaltbar
  shapes: true, // Stift am Ende kurz halten: Form wird gerade gezogen
  circle: true, // etwas einkreisen und halten: wählt es aus wie das Lasso
  scribble: true, // über Handschrift kritzeln löscht sie
  zoom: 1,
  currentPage: null,
  cardIdx: 0,
  cardBack: false,
  view: 'lib', // 'lib' = Bibliothek, 'nb' = Notizbuch offen
  sort: 'date', // Bibliothek: 'date' oder 'name'
  pos: {}, // zuletzt gelesene Seite je Notizbuch (nur auf diesem Gerät)
  tpl: null // zuletzt gewähltes Papier für neue Notizbücher
};
/* Seiten als JSON, gemerkt bis zur nächsten Änderung: Große Notizbücher sind schnell einige MB Text, und Speichern, Prüfsummen
   und Abgleich brauchen ihn mehrmals. Jede Änderung an einer Seite läuft über commit() (merkt den neuen Text gleich mit) oder
   save(): save(p) vergisst nur Seite p, save() ohne Angabe alles. Neue Seitenobjekte (Rückgängig, Abgleich, Import) fehlen im
   Speicher von selbst. */
let pjc = new WeakMap();
const pageRow = p => { let c = pjc.get(p); if (!c) { c = { t: JSON.stringify(p), h: null }; pjc.set(p, c); } return c; };
const pageJSON = p => pageRow(p).t;
const pageHash = p => { const c = pageRow(p); return c.h ??= XLib.hash(c.t); };
let store = load();
const undoStack = [];
const redoStack = [];

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.notebooks) && (s.notebooks.length || Array.isArray(s.folders))) {
      s.notebooks.forEach(normNotebook);
      s.folders = (Array.isArray(s.folders) ? s.folders : []).map(normFolder);
      const rd = k => { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch (e) { return null; } };
      const { current, ...view } = rd(':ui') || {}, sy = rd(':sync');
      Object.assign(ui, s.ui || {}, view);
      normPenUI();
      if (current && s.notebooks.some(n => n.id === current)) s.current = current;
      if (sy && typeof sy === 'object' && sy.sig && sy.dirty) s.sync = sy;
      ui.view = 'lib'; // die App startet immer in der Bibliothek, nicht im zuletzt offenen Notizbuch
      ui.pos = ui.pos && typeof ui.pos === 'object' ? ui.pos : {};
      ui.tabs = Array.isArray(ui.tabs) ? ui.tabs.filter(id => typeof id === 'string') : [];
      s.sync = s.sync || { sig: {}, dirty: {}, pull: null };
      return s;
    }
  } catch (e) { /* neu anfangen */ }
  const nb = normNotebook(window.XNOTES_SAMPLE());
  const s = { notebooks: [nb], folders: [], current: nb.id, sync: { sig: {}, dirty: {}, pull: null } };
  s.sync.sig = sigs(s); // das Beispiel geht erst in die Cloud, wenn man es ändert
  return s;
}
const isSample = n => n.id === SAMPLE_ID && JSON.stringify(n.pages) === JSON.stringify(normNotebook(window.XNOTES_SAMPLE()).pages);

/* Zeilen für die Cloud: Notizbuch (Titel, Seitenreihenfolge, Platz in der Bibliothek), jede Seite einzeln und jeder Ordner */
// Umschlag und Papier nur, wenn sie vom Standard abweichen: sonst ändert sich die Zeile jedes alten Notizbuchs (neues Datum, neuer Upload)
function nbRow(n) {
  const tpl = n.tpl && JSON.stringify(n.tpl) !== JSON.stringify(normTpl()) ? n.tpl : undefined;
  return JSON.stringify({ id: n.id, title: n.title, pages: n.pages.map(p => p.id), color: n.color, folder: n.folder, fav: n.fav, trashed: n.trashed, changed: n.changed, cover: n.cover !== 'etikett' ? n.cover : undefined, tpl });
}
function rowsOf(s) {
  const out = {};
  for (const n of s.notebooks) {
    out['nb:' + n.id] = nbRow(n);
    for (const p of n.pages) out['pg:' + n.id + ':' + p.id] = pageJSON(p);
    for (const q of n.sources) out['sq:' + n.id + ':' + q.id] = pageJSON(q); // Quellen einzeln: ihr Text ist groß und ändert sich nie
  }
  for (const f of s.folders || []) out['fd:' + f.id] = JSON.stringify(f);
  return out;
}
function sigs(s) { // wie XLib.hash über rowsOf, die Prüfsummen der Seiten aber aus dem Speicher
  const o = {};
  for (const n of s.notebooks) {
    o['nb:' + n.id] = XLib.hash(nbRow(n));
    for (const p of n.pages) o['pg:' + n.id + ':' + p.id] = pageHash(p);
    for (const q of n.sources) o['sq:' + n.id + ':' + q.id] = pageHash(q);
  }
  for (const f of s.folders || []) o['fd:' + f.id] = XLib.hash(JSON.stringify(f));
  return o;
}
// Geänderte und gelöschte Zeilen merken; konto.js lädt sie hoch
function markDirty() {
  const S = store.sync, now = Date.now(), cur = sigs(store), touched = new Set();
  // Eine geänderte, neue oder gelöschte Seite oder Quelle zählt als Änderung des Notizbuchs (Datum in der Bibliothek)
  const inNb = k => k.startsWith('pg:') || k.startsWith('sq:');
  for (const k in cur) if (inNb(k) && S.sig[k] !== cur[k]) touched.add(k.split(':')[1]);
  for (const k in S.sig) if (inNb(k) && !(k in cur)) touched.add(k.split(':')[1]);
  for (const id of touched) { // nur bekannte Notizbücher; neue (angelegt, importiert, aus dem Gastmodus) haben ihr Datum schon
    const n = store.notebooks.find(x => x.id === id);
    if (n && ('nb:' + id) in S.sig && n.changed < now) { n.changed = now; cur['nb:' + id] = XLib.hash(nbRow(n)); }
  }
  for (const k in cur) if (S.sig[k] !== cur[k]) { S.sig[k] = cur[k]; S.dirty[k] = now; }
  for (const k in S.sig) if (!(k in cur)) { delete S.sig[k]; S.dirty[k] = now; }
}
/* Speichern ohne Ruckeln. Neben dem großen Eintrag (KEY) gibt es zwei kleine: KEY:ui für die Ansicht (Zoom, Leisten, Tabs,
   Leseposition, offenes Notizbuch) und KEY:sync für den Stand des Abgleichs. Umschalten und Hochladen schreiben nur diese,
   nicht mehr alle Notizbücher. Beim Laden gelten sie vor dem, was im großen Eintrag steht.
   Nach einer Änderung entsteht das JSON der Seiten in Leerlaufpausen des Browsers, nie mitten in einem Strich; ändert sich
   zwischendurch etwas, beginnt ein neuer Durchgang. Beim Verlassen der Seite speichert konto.js Offenes sofort (leave). */
let saveTimer, saveEpoch = 0, savedEpoch = 0, uiTimer;
const idle = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 1500 }) : f => setTimeout(() => f({ timeRemaining: () => 6, didTimeout: false }), 30);
const uiState = () => {
  const { penOnly, pen, zoom, shapes, circle, scribble, view, sort, pos, side, tabs, tpl, color, marker, colors, markers, widths, wi, sens, tip, straight, eraseWhole, eraseMarker, eraseBack } = ui;
  return { penOnly, pen, zoom, shapes, circle, scribble, view, sort, pos, side, tabs, tpl, color, marker, colors, markers, widths, wi, sens, tip, straight, eraseWhole, eraseMarker, eraseBack };
};
// Gespeicherte Stifteinstellungen prüfen: ältere Versionen kennen sie noch nicht, kaputte Werte fallen auf den Standard zurück
function normPenUI() {
  const hex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c), unit = (v, d) => typeof v === 'number' && v >= 0 && v <= 1 ? v : d;
  const five = (a, d) => Array.isArray(a) && a.length === 5 && a.every(hex) ? a : d.slice();
  ui.colors = five(ui.colors, COLORS); ui.markers = five(ui.markers, MARKERS);
  if (!hex(ui.color)) ui.color = ui.colors[0];
  if (!hex(ui.marker)) ui.marker = ui.markers[0];
  const w = ui.widths && typeof ui.widths === 'object' ? ui.widths : {}, i = ui.wi && typeof ui.wi === 'object' ? ui.wi : {};
  ui.widths = {}; ui.wi = {};
  for (const t in WIDTHS) {
    const [lo, hi] = W_RANGE[t];
    ui.widths[t] = Array.isArray(w[t]) && w[t].length === 3 && w[t].every(v => typeof v === 'number' && v >= lo && v <= hi) ? w[t] : WIDTHS[t].slice();
    ui.wi[t] = [0, 1, 2].includes(i[t]) ? i[t] : 1;
  }
  if (!['fueller', 'kuli', 'pinsel'].includes(ui.pen)) ui.pen = 'fueller';
  ui.sens = unit(ui.sens, .5); ui.tip = unit(ui.tip, .5);
  for (const k of ['straight', 'eraseWhole', 'eraseMarker', 'eraseBack', 'penOnly', 'shapes', 'circle', 'scribble']) ui[k] = !!ui[k];
  delete ui.size; // frühere Stärke für alle Werkzeuge
}
function save(p) {
  if (p === undefined) pjc = new WeakMap(); else if (p) pjc.delete(p);
  setStatus('Speichert …');
  saveEpoch++;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistSoon, 350);
}
function persistSoon() {
  const epoch = saveEpoch, pages = store.notebooks.flatMap(n => n.pages);
  let i = 0;
  const step = dl => {
    if (epoch !== saveEpoch || savedEpoch === saveEpoch) return; // geändert (ein neuer Durchgang übernimmt) oder schon gespeichert
    if (g) { idle(step); return; } // nicht während der Stift schreibt
    while (i < pages.length) { pageHash(pages[i++]); if (dl.timeRemaining() < 2) break; }
    if (i < pages.length) idle(step); else persist(false);
  };
  idle(step);
}
// Der gespeicherte Text ist zeichengleich mit JSON.stringify(store); die Seiten kommen als fertige Stücke hinein
function storeJSON() {
  const parts = [];
  const shell = { ...store, notebooks: store.notebooks.map(n => ({ ...n, pages: n.pages.map(p => { parts.push(pageJSON(p)); return '\u0001pg' + (parts.length - 1); }) })) };
  return JSON.stringify(shell).replace(/"\\u0001pg(\d+)"/g, (m, k) => parts[k]);
}
// Nur die Ansicht hat sich geändert: kurz sammeln, dann den kleinen Eintrag schreiben
function saveUI() { clearTimeout(uiTimer); uiTimer = setTimeout(writeUI, 300); }
function writeUI() {
  clearTimeout(uiTimer);
  try { localStorage.setItem(KEY + ':ui', JSON.stringify({ ...uiState(), current: store.current })); } catch (e) { /* die Ansicht ist entbehrlich */ }
}
function writeSync() { localStorage.setItem(KEY + ':sync', JSON.stringify(store.sync)); }
const dropStore = key => ['', ':ui', ':sync'].forEach(s => localStorage.removeItem(key + s));
function persist(quiet) { // quiet: beim Abgleich selbst, damit er sich nicht neu anstößt
  clearTimeout(saveTimer);
  try {
    store.ui = uiState();
    markDirty();
    localStorage.setItem(KEY, storeJSON());
    writeSync(); writeUI(); // nach dem großen Eintrag: der kleine ist nie älter
    savedEpoch = saveEpoch;
    setStatus(typeof syncLabel === 'function' ? syncLabel() : 'Gespeichert');
    if (!quiet && typeof onSaved === 'function') onSaved();
  } catch (e) {
    setStatus('Nicht gespeichert');
    toast('Speichern fehlgeschlagen. Ist der Speicher voll? Exportiere das Notizbuch.', true);
  }
}
const nb = () => store.notebooks.find(n => n.id === store.current) || NONE;
const pageById = id => nb().pages.find(p => p.id === id);

/* ---------- Format prüfen und ergänzen ---------- */
function cleanId(id) { return id ? String(id).replace(/:/g, '-') : uid(); } // „:“ trennt in den Cloud-Zeilen Notizbuch und Seite
function normNotebook(n) {
  n.id = cleanId(n.id);
  n.title = String(n.title || 'Notizbuch');
  n.tpl = normTpl(n.tpl); // Papier für neue Seiten
  n.pages = (Array.isArray(n.pages) ? n.pages : []).map(normPage);
  if (!n.pages.length) n.pages.push(blankPage('', n.tpl));
  n.sources = (Array.isArray(n.sources) ? n.sources : []).map(normSource);
  n.color = coverColor(n.color, n.id);
  n.cover = COVER_STYLES.some(x => x[0] === n.cover) ? n.cover : 'etikett';
  n.folder = n.folder ? cleanId(n.folder) : ''; // Ordner in der Bibliothek, '' = oberste Ebene
  n.fav = !!n.fav;
  n.trashed = +n.trashed || 0; // Zeitpunkt, an dem es in den Papierkorb kam
  n.changed = +n.changed || Date.now();
  return n;
}
// Platz in der Bibliothek aus einer Cloud-Zeile übernehmen; fehlt ein Feld (ältere App), bleibt der Wert
function applyMeta(n, d) {
  if ('color' in d) n.color = coverColor(d.color, n.id);
  if ('folder' in d) n.folder = d.folder ? cleanId(d.folder) : '';
  if ('fav' in d) n.fav = !!d.fav;
  if ('trashed' in d) n.trashed = +d.trashed || 0;
  if ('changed' in d) n.changed = +d.changed || n.changed;
  n.cover = COVER_STYLES.some(x => x[0] === d.cover) ? d.cover : 'etikett'; // fehlt in der Zeile = Standard
  n.tpl = normTpl(d.tpl);
  return n;
}
// Quelle wie in Gemini Notebook: das Material als Text, aus dem xbu antwortet und gestaltet
function normSource(q) {
  q = q || {};
  return { id: cleanId(q.id), title: String(q.title || 'Quelle'), kind: q.kind in SOURCE_KINDS ? q.kind : 'text', text: String(q.text || ''), added: +q.added || Date.now() };
}
function normFolder(f) {
  f = f || {};
  const id = cleanId(f.id);
  return { id, title: String(f.title || 'Ordner'), color: coverColor(f.color, id), parent: f.parent ? cleanId(f.parent) : '', fav: !!f.fav, changed: +f.changed || Date.now() };
}
// Ohne gültige Farbe bekommt jedes Notizbuch eine feste aus der Palette, auf allen Geräten dieselbe
function coverColor(c, id) {
  if (/^#[0-9a-f]{6}$/i.test(c || '')) return c;
  let h = 7;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COVERS[h % COVERS.length][0];
}
function normPage(p) {
  p = p || {};
  const blocks = (Array.isArray(p.blocks) ? p.blocks : []).map(normBlock).filter(Boolean);
  return setPaper({
    id: cleanId(p.id),
    chapter: String(p.chapter || ''),
    title: String(p.title || ''),
    layout: LAYOUTS[p.layout] ? p.layout : 'buch',
    blank: !!p.blank || !blocks.length,
    blocks,
    ink: (Array.isArray(p.ink) ? p.ink : []).filter(s => s && Array.isArray(s.pts) && s.pts.length),
    tapes: (Array.isArray(p.tapes) ? p.tapes : []).filter(t => t && t.w > 0 && t.h > 0),
    texts: (Array.isArray(p.texts) ? p.texts : []).filter(t => t && String(t.text || '').trim()) // Textfelder: { id, b, x, y, fs, color, text }
  }, p);
}
function normBlock(b) {
  if (!b || typeof b !== 'object') return null;
  const type = BLOCK_TYPES.includes(b.type) ? b.type : 'text';
  const o = { id: String(b.id || uid()), type };
  if (type === 'list') { o.items = (b.items || []).map(String); o.ordered = !!b.ordered; }
  else if (type === 'table') { o.head = (b.head || []).map(String); o.rows = (b.rows || []).map(r => (r || []).map(String)); }
  else if (type === 'mindmap') {
    o.tree = normTree(b.tree);
    o.text = XLib.treeMd(o.tree); // ältere App-Versionen kennen keine Mindmap: sie behalten sie so wenigstens als Text
  }
  else {
    o.text = String(b.text ?? '');
    if (type === 'heading') o.level = b.level === 2 ? 2 : 3;
    if (type === 'callout') o.title = String(b.title || 'Merke');
    if (type === 'exercise') o.lines = Math.max(1, Math.min(12, +b.lines || 3));
  }
  return o;
}
// Mindmap: Thema, darunter Äste mit Unterpunkten. Mehr Ebenen passen nicht lesbar auf eine Seite.
function normTree(t, d = 0) {
  const o = { t: String(t?.t ?? '').trim().slice(0, 60) || 'Thema' };
  const kids = d < 2 && Array.isArray(t?.c) ? t.c.filter(c => String(c?.t ?? '').trim()).slice(0, d ? 5 : 6).map(c => normTree(c, d + 1)) : [];
  if (kids.length) o.c = kids;
  return o;
}
// Leere Seiten sind nur Papier, ohne Überschrift wie in Goodnotes
function blankPage(title = '', tpl) {
  return setPaper({ id: uid(), chapter: '', title, layout: 'buch', blank: true, blocks: [], ink: [], tapes: [], texts: [] }, tpl || {});
}

/* ---------- Seiten darstellen ---------- */
/* Formeln (LaTeX) wie in xbu: temml macht daraus MathML, dieselbe Datei wie in xbu. Sie lädt im Hintergrund;
   bis dahin steht die Formel als Text da und wird danach auf allen Seiten ersetzt. Scheitert das Laden, bleibt der Text. */
let TM = null;
import('../xbubekir/vendor/temml.js').then(m => { TM = m.default; $$('.tex[data-tex]').forEach(upgradeTex); }, () => {});
// $$…$$ und \[…\] abgesetzt, \(…\) und $…$ im Satz; $5 und $10 bleibt Geld (kein Leerzeichen innen am Rand, keine Ziffer nach dem schließenden $)
const MATH = XLib.MATH;
function tex(t, block) {
  try {
    const h = TM.renderToString(t, { displayMode: block, throwOnError: true });
    return block ? `<span class="mblk">${h}</span>` : h;
  } catch (e) { return null; } // kaputte Formel bleibt Text
}
function texHTML(src, t, block) {
  const h = TM && tex(t, block);
  if (h) return h;
  if (TM) return esc(src);
  return `<span class="tex" data-tex="${esc(t.replace(/\s+/g, ' '))}"${block ? ' data-block' : ''}>${esc(src)}</span>`;
}
function upgradeTex(el) {
  const h = tex(el.dataset.tex, 'block' in el.dataset);
  if (h) el.outerHTML = h; else el.removeAttribute('data-tex');
}
function inline(s) {
  const keep = [], put = h => `\u0000${keep.push(h) - 1}\u0000`;
  const t = String(s ?? '').replace(/`([^`]+)`/g, (_, c) => put(`<code>${esc(c)}</code>`))
    .replace(MATH, (m, a, b, c, d) => put(texHTML(m, a ?? b ?? c ?? d, a != null || b != null)));
  const h = esc(t).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/==([^=]+)==/g, '<mark>$1</mark>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return h.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i]);
}
function blockHTML(b) {
  const a = `class="blk %" data-b="${esc(b.id)}"`;
  switch (b.type) {
    case 'heading': return `<div ${a.replace('%', 'h h' + b.level)} role="heading" aria-level="${b.level}">${inline(b.text)}</div>`;
    case 'callout': {
      const pts = b.text.split('\n').filter(l => /^\s*[-*+]\s/.test(l)), text = pts.length ? b.text.split('\n').filter(l => !pts.includes(l)).join(' ') : b.text;
      return `<div ${a.replace('%', 'callout')} data-kind="${esc(b.title.toLowerCase())}"><div class="ct">${inline(b.title)}</div>${text.trim() || !pts.length ? `<div>${inline(text)}</div>` : ''}${pts.length ? `<ul>${pts.map(l => `<li>${inline(l.replace(/^\s*[-*+]\s+/, ''))}</li>`).join('')}</ul>` : ''}</div>`;
    }
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul';
      return `<${tag} ${a.replace('%', 'lst')}>${b.items.map(i => `<li>${inline(i)}</li>`).join('')}</${tag}>`;
    }
    case 'table': return `<table ${a.replace('%', 'tbl')}>${b.head.length ? `<thead><tr>${b.head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead>` : ''}<tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    case 'code': return `<pre ${a.replace('%', 'code')}>${esc(b.text)}</pre>`;
    case 'exercise': return `<div ${a.replace('%', 'ex')}><p class="ex-q"><b>Übung</b> ${inline(b.text)}</p><div class="ex-lines" style="--n:${b.lines}"></div></div>`;
    case 'mindmap': { // jeder Ast in einer eigenen Farbe; viele Unterpunkte machen die Schrift kleiner (--k), damit alles auf die Seite passt
      const node = (t, cls, c) => `<div class="mm-node ${cls}"${c ? ` style="--c:${c}"` : ''}>${inline(t.t)}</div>`;
      const kids = (list, f) => list ? `<div class="mm-kids">${list.map(f).join('')}</div>` : '';
      const br = (t, i) => { const c = MM_COLORS[i % MM_COLORS.length]; return `<div class="mm-br">${node(t, 'mm-b', c)}${kids(t.c, x => `<div class="mm-br">${node(x, 'mm-l', c)}</div>`)}</div>`; };
      const leaves = (b.tree.c || []).reduce((s, x) => s + Math.max(1, (x.c || []).length), 0);
      return `<div ${a.replace('%', 'mm')} style="--k:${Math.min(1, 16 / Math.max(1, leaves)).toFixed(2)}">${node(b.tree, 'mm-root')}${kids(b.tree.c, br)}</div>`;
    }
    default: return `<p ${a.replace('%', 'txt')}>${inline(b.text)}</p>`;
  }
}
const hasTitle = p => !p.blank && !!p.title;
const pageName = (p, i) => hasTitle(p) ? plain(p.title) : 'Seite ' + (i + 1); // für Inhaltsverzeichnis und Rückfragen
function pageHTML(p, i) {
  // Überschrift nur auf Inhaltsseiten; leere Seiten zeigen auch alte Titel wie „Erste Seite“ nicht mehr
  const open = p.layout === 'skript' && !p.blank && !!p.title && p.title === p.chapter; // Kapitelanfang im Skriptum: großer Titel statt Kopfzeile
  const head = p.blank ? '' : `${p.chapter && !open ? `<div class="pchap">${inline(p.chapter)}</div>` : ''}${p.title ? `<h1 class="blk" data-b="_t">${inline(p.title)}</h1>` : ''}`;
  return `<section class="page${p.landscape ? ' quer' : ''}${p.tint ? ' tint-' + p.tint : ''}" data-p="${esc(p.id)}" id="page-${esc(p.id)}" aria-label="${esc(hasTitle(p) ? `Seite ${i + 1}: ${plain(p.title)}` : `Seite ${i + 1}`)}">
    ${paperHTML(paperOf(p), p.landscape)}
    <div class="page-body ${p.layout}${open ? ' opener' : ''}">${head}${p.blocks.map(blockHTML).join('')}</div>
    <div class="tapes"></div>
    <svg class="ink" aria-hidden="true"><g class="mk"></g><g class="pn"></g></svg>
    <svg class="ink ink-live" aria-hidden="true"><g class="lv"></g></svg>
    <div class="texts"></div>
    <div class="pnum">${i + 1}</div>
  </section>`;
}

const book = $('#book');
/* Handschrift, Texte und Klebeband zeichnet xnotes nur für Seiten in Sichtweite (eine Bildschirmhöhe Vorlauf).
   Weiter entfernte Seiten gelten als veraltet und werden beim Herankommen gezeichnet, eine pro Durchgang. Ändert sich nur die
   Breite, skaliert die vorhandene Zeichnung mit (paintOverlay, scaledBy), statt neu gebaut zu werden.
   So bleiben Öffnen, Zoomen und das Ein- und Ausblenden der Leisten auch bei langen Notizbüchern flüssig.
   Zusammen mit content-visibility (app.css) rechnet der Browser für ferne Seiten weder Stil noch Layout. */
const stale = el => el._w == null;
const ro = new ResizeObserver(entries => {
  for (const e of entries) { const el = e.target; if (el._w != null && Math.abs(e.contentRect.width - el._w) > .5) el._w = null; }
  inkNear();
});
let inkLater = 0;
function inkNear() {
  clearTimeout(inkLater); inkLater = 0;
  const b = book.getBoundingClientRect(), m = b.height || innerHeight;
  if (!b.width) return;
  const now = [], ahead = [];
  for (const el of book.children) {
    if (!stale(el) || !el.classList.contains('page')) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom > b.top && r.top < b.bottom) now.push(el); // sichtbar: sofort, noch vor dem nächsten Bild
    else if (r.bottom > b.top - m && r.top < b.bottom + m) ahead.push(el);
  }
  drawInk(now.concat(ahead.slice(0, 1)));
  if (ahead.length > 1) inkLater = setTimeout(inkNear, 16); // den Rest nach und nach, damit kein Bild ausfällt
  else inkIdle();
}
// Alle übrigen Seiten in Leerlaufpausen vorbereiten, die nächstgelegenen zuerst: Beim Scrollen ist ihre Handschrift dann schon da
let inkIdleOn = false;
function inkIdle() {
  if (inkIdleOn) return;
  inkIdleOn = true;
  idle(dl => {
    inkIdleOn = false;
    if (g) { inkIdle(); return; }
    const b = book.getBoundingClientRect(), mid = b.top + b.height / 2;
    // Nur Seiten, die noch nie gezeichnet wurden. Eine schon gezeichnete skaliert mit (viewBox) und wird angepasst, wenn sie in die Nähe kommt
    const rest = [...book.children].filter(el => stale(el) && !el._ink && el.classList.contains('page'));
    if (!rest.length || !b.width) return;
    const dist = el => { const r = el.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - mid); };
    rest.sort((x, y) => dist(x) - dist(y));
    let n = 0;
    do drawInk([rest[n++]]); while (n < rest.length && dl.timeRemaining() > 6);
    if (n < rest.length) inkIdle();
  });
}
function inkAll() { for (const el of book.children) el._w = null; inkNear(); } // etwa wenn die Schrift fertig geladen ist
function renderBook() {
  ro.disconnect();
  book.innerHTML = nb().pages.map(pageHTML).join('');
  $$('.page', book).forEach(el => ro.observe(el));
  inkNear();
  renderSide();
  updateCrumb();
  trackPage();
  renderPages(); // seiten.js, nur wenn die Übersicht offen ist
}
function renderPage(pid) {
  const old = $(`.page[data-p="${CSS.escape(pid)}"]`, book);
  const p = pageById(pid);
  if (!old || !p) return renderBook();
  const i = nb().pages.indexOf(p);
  const tmp = document.createElement('div');
  tmp.innerHTML = pageHTML(p, i);
  const el = tmp.firstElementChild;
  ro.unobserve(old);
  old.replaceWith(el);
  ro.observe(el);
  renderOverlay(el);
  if (old.classList.contains('inking')) el.classList.add('inking');
  renderPages();
}

/* Rechtecke der Blöcke relativ zur Seite: Grundlage für die Verankerung */
function blockRects(pageEl) {
  const pr = pageEl.getBoundingClientRect();
  const map = { _page: { x: 0, y: 0, w: pr.width, h: pr.height } };
  $$('.blk', pageEl).forEach(el => {
    const r = el.getBoundingClientRect();
    map[el.dataset.b] = { x: r.left - pr.left, y: r.top - pr.top, w: r.width, h: r.height };
  });
  return map;
}
const rectFor = (rects, b) => rects[b] || rects._t || rects._page;

function strokeD(P) {
  const f = n => Math.round(n * 10) / 10;
  if (P.length === 1) return `M${f(P[0][0])} ${f(P[0][1])}l0.1 0`;
  let d = `M${f(P[0][0])} ${f(P[0][1])}`;
  for (let i = 1; i < P.length - 1; i++) {
    const mx = (P[i][0] + P[i + 1][0]) / 2, my = (P[i][1] + P[i + 1][1]) / 2;
    d += `Q${f(P[i][0])} ${f(P[i][1])} ${f(mx)} ${f(my)}`;
  }
  const L = P[P.length - 1];
  return d + `L${f(L[0])} ${f(L[1])}`;
}
// Füller und Pinsel (s.pen) sind gefüllte Umrisse mit Druckbreite; Kugelschreiber, Textmarker und ältere Striche eine Linie gleicher Breite
const isOutline = s => s.pen === 'fueller' || s.pen === 'pinsel';
function strokeEl(s, absPts, widthPx) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  if (isOutline(s)) {
    el.setAttribute('d', XLib.strokeOutline(absPts, widthPx, s));
    el.setAttribute('fill', s.color);
    if (s.color === COLORS[0]) el.style.fill = 'var(--ink)';
    return el;
  }
  el.setAttribute('d', strokeD(absPts));
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', s.color);
  if (s.color === COLORS[0]) el.style.stroke = 'var(--ink)'; // Tinte passt sich dem Papier an: auf dunklem Papier hell
  el.setAttribute('stroke-width', Math.max(0.6, widthPx).toFixed(2));
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('stroke-linecap', s.tool === 'marker' ? 'butt' : 'round');
  if (s.tool === 'marker') el.setAttribute('stroke-opacity', '0.45');
  return el;
}

function renderOverlay(pageEl) { drawInk([pageEl]); }
// Erst alle Maße lesen, dann alles schreiben: so rechnet der Browser das Layout nur einmal, egal wie viele Seiten
function drawInk(list) {
  if (!list.length) return;
  const rects = list.map(blockRects);
  const done = list.filter((el, i) => paintOverlay(el, rects[i]));
  for (const el of done) {
    if (sel && sel.pid === el.dataset.p) drawSel(el);
  }
}
// Lage der Textfelder, jedes Mal frisch gemessen, wenn man die Seite berührt: In Seiten, die der Browser gerade überspringt (content-visibility), misst Safari Nullen
const textBoxes = el => [...$('.texts', el).children].map(d => ({ id: d.dataset.id, x: d.offsetLeft, y: d.offsetTop, w: d.offsetWidth, h: d.offsetHeight }));
function paintOverlay(pageEl, rects) {
  const p = pageEl._page || pageById(pageEl.dataset.p); // _page: Seite aus einem Notizbuch, das nicht offen ist (pdf.js)
  if (!p) return false;
  const W = rects._page.w, H = rects._page.h, drawn = pageEl._ink;
  pageEl._w = W;
  $('svg.ink-live', pageEl).setAttribute('viewBox', `0 0 ${W} ${H}`);
  const k = drawn && drawn.ink === p.ink && drawn.n === p.ink.length ? scaledBy(drawn, rects) : 0;
  if (k) {
    // Nur die Breite hat sich geändert (Zoom, Leisten, Drehen): Der Seiteninhalt wächst mit (cqw), also auch jeder Strich.
    // Die Zeichnung bleibt, wie sie ist, und skaliert über ihre viewBox mit; neu gerechnet werden nur die Trefferpunkte.
    for (const a of pageEl._abs) { a.pts = a.pts.map(([x, y]) => [x * k, y * k]); a.w *= k; }
    drawn.rects = rects; drawn.W = W;
  } else {
    const svg = $('svg.ink', pageEl), mk = $('.mk', svg), pn = $('.pn', svg);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    mk.replaceChildren(); pn.replaceChildren();
    pageEl._abs = [];
    for (const s of p.ink) {
      const r = rectFor(rects, s.b);
      const abs = s.pts.map(([x, y]) => [r.x + x * r.w, r.y + y * r.w]);
      pageEl._abs.push({ id: s.id, pts: abs, w: s.w * r.w, mk: s.tool === 'marker' });
      const el = strokeEl(s, abs, s.w * r.w);
      el.dataset.id = s.id;
      (s.tool === 'marker' ? mk : pn).appendChild(el);
    }
    pageEl._ink = { ink: p.ink, n: p.ink.length, rects, W, vw: W }; // vw: Breite, in der gezeichnet wurde (Einheit der viewBox)
  }
  const tl = $('.texts', pageEl);
  tl.replaceChildren();
  for (const t of p.texts) {
    const r = rectFor(rects, t.b);
    const d = document.createElement('div');
    d.className = 'tx';
    d.dataset.id = t.id;
    d.textContent = t.text;
    Object.assign(d.style, { left: r.x + t.x * r.w + 'px', top: r.y + t.y * r.w + 'px', fontSize: t.fs * r.w + 'px', color: t.color === COLORS[0] ? 'var(--ink)' : t.color, maxWidth: Math.max(60, W - (r.x + t.x * r.w) - 8) + 'px' });
    tl.appendChild(d);
  }
  // Maße der Texte (für Treffer beim Antippen, Radieren und Lasso) liest drawInk, wenn alle Seiten geschrieben sind
  const layer = $('.tapes', pageEl);
  layer.replaceChildren();
  pageEl._tapes = [];
  for (const t of p.tapes) {
    const r = rectFor(rects, t.b);
    const box = { id: t.id, x: r.x + t.x * r.w, y: r.y + t.y * r.w, w: t.w * r.w, h: t.h * r.w };
    pageEl._tapes.push(box);
    const d = document.createElement('div');
    d.className = 'tape' + (t.open ? ' open' : '');
    Object.assign(d.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' });
    layer.appendChild(d);
  }
  return true;
}

// Liegt jeder Block genau dort, wo er bei gleichmäßiger Skalierung läge? Dann den Faktor, sonst 0 (neu zeichnen)
function scaledBy(drawn, rects) {
  const k = rects._page.w / drawn.W, old = drawn.rects, tol = .5;
  if (Math.abs(k - 1) < 1e-4) return 0;
  const ids = Object.keys(old);
  if (ids.length !== Object.keys(rects).length) return 0;
  for (const id of ids) {
    const a = old[id], b = rects[id];
    if (!b || Math.abs(b.x - a.x * k) > tol || Math.abs(b.y - a.y * k) > tol || Math.abs(b.w - a.w * k) > tol) return 0;
  }
  return k;
}
/* Block, an dem ein neuer Strich hängen soll: der Block unter seiner Mitte, sonst der nächste */
function anchorFor(p, rects, bx) {
  if (p.blank) return '_page';
  const cx = bx.x + bx.w / 2, cy = bx.y + bx.h / 2;
  let best = '_t', bestD = Infinity;
  for (const [id, r] of Object.entries(rects)) {
    if (id === '_page') continue;
    const dx = Math.max(r.x - cx, 0, cx - (r.x + r.w));
    const dy = Math.max(r.y - cy, 0, cy - (r.y + r.h));
    const d = dy * 3 + dx; // vertikale Nähe zählt mehr: Randnotizen gehören zur Zeile daneben
    if (d < bestD) { bestD = d; best = id; }
  }
  return best;
}
function bbox(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/* ---------- Rückgängig ---------- */
function snapshot(pid) { return JSON.stringify(pageById(pid)); }
function commit(pid, before) {
  const after = snapshot(pid);
  if (after === before) return;
  pjc.set(pageById(pid), { t: after, h: null });
  undoStack.push({ nb: store.current, pid, before, after });
  if (undoStack.length > 150) undoStack.shift();
  redoStack.length = 0;
  updateUndo();
  save(null);
}
function applySnap(entry, which) {
  if (store.current !== entry.nb) { store.current = entry.nb; renderBook(); }
  const n = nb();
  for (const e of entry.multi || (entry.lists ? [] : [entry])) { // multi: mehrere Seiten auf einmal (z. B. Papier für alle Seiten)
    const i = n.pages.findIndex(p => p.id === e.pid);
    if (i < 0) continue;
    n.pages[i] = JSON.parse(e[which]);
    pjc.set(n.pages[i], { t: e[which], h: null }); // JSON.stringify ergibt wieder genau diesen Text
    if (!entry.lists) renderPage(e.pid);
  }
  if (entry.lists) { runPages(entry, which === 'before'); return; } // zeichnet das ganze Notizbuch neu
  syncPageControls();
  save(null);
}
/* Seiten löschen, einfügen, umsortieren oder in ein anderes Notizbuch legen, als ein Schritt im Verlauf.
   changes: [[Notizbuch, neue Seitenliste, neu angelegt?], …], das offene Notizbuch zuerst. Der Schritt merkt sich je Notizbuch die ids
   davor und danach und die Seiten, die dabei gehen oder kommen. Er rechnet mit dem, was jetzt im Notizbuch steht: Seiten, die er nicht
   kennt (etwa vom Abgleich), bleiben an ihrem Platz. Kein pid im Verlauf, damit der Abgleich ihn nicht verwirft (konto.js, applyRows). */
function pageStep(changes) {
  const e = { nb: changes[0][0].id, home: changes[0][0], pages: new Map(), added: new Map(), lists: [], fill: false };
  for (let [n, to, made] of changes) {
    if (!to.length) { to = [blankPage('', n.tpl)]; e.fill = true; } // ein leer gewordenes Notizbuch bekommt eine leere Seite
    for (const p of to) if (!n.pages.includes(p)) { e.pages.set(p.id, p); e.added.set(p.id, JSON.stringify(p)); }
    e.lists.push({ id: n.id, made: made ? n : null, from: n.pages.map(p => p.id), to: to.map(p => p.id) });
  }
  runPages(e);
  undoStack.push(e);
  if (undoStack.length > 150) undoStack.shift();
  redoStack.length = 0; updateUndo();
  return e;
}
// Seiten in die Reihenfolge der ids bringen. Seiten, die dort nicht stehen, behalten ihren Platz; verloren geht keine
function orderLike(pages, ids) {
  const rank = new Map(ids.map((id, i) => [id, i]));
  const known = pages.filter(p => rank.has(p.id)).sort((a, b) => rank.get(a.id) - rank.get(b.id));
  let i = 0;
  return pages.map(p => rank.has(p.id) ? known[i++] : p);
}
function runPages(e, back) {
  let fresh = null; // erste Seite, die im offenen Notizbuch dazukommt
  for (const l of e.lists) {
    let n = store.notebooks.find(x => x.id === l.id);
    if (!n && l.made && !back) store.notebooks.push(n = l.made);
    if (!n) continue;
    const [from, to] = back ? [l.to, l.from] : [l.from, l.to], was = new Set(from), will = new Set(to);
    n.pages = n.pages.filter(p => {
      if (!was.has(p.id) || will.has(p.id)) return true;
      if (back && e.added.get(p.id) !== JSON.stringify(p)) return true; // inzwischen beschrieben: bleibt
      e.pages.set(p.id, p); // der Stand von jetzt: er kann neuer sein als der im Schritt
      return false;
    });
    if (from.filter(id => will.has(id)).join() !== to.filter(id => was.has(id)).join()) n.pages = orderLike(n.pages, to);
    to.forEach((id, i) => {
      if (was.has(id) || n.pages.some(p => p.id === id)) return; // stand schon da oder ist wieder da, etwa von einem anderen Gerät
      const prev = to.slice(0, i).reverse().find(x => n.pages.some(p => p.id === x));
      n.pages.splice(n.pages.findIndex(p => p.id === prev) + 1, 0, e.pages.get(id));
      if (n === nb()) fresh ||= id;
    });
    if (l.made && back && !n.pages.length) store.notebooks = store.notebooks.filter(x => x !== n);
    else if (!n.pages.length) n.pages.push(blankPage('', n.tpl));
  }
  if (e.lists.some(l => l.id === store.current)) {
    clearSel();
    const at = () => $(`.page[data-p="${CSS.escape(ui.currentPage || '')}"]`, book)?.getBoundingClientRect().top, y = at();
    if (!pageById(ui.currentPage)) ui.currentPage = null;
    renderBook(); syncPageControls();
    if (ui.currentPage && y != null) book.scrollTop += at() - y; // die Seite, die man liest, bleibt im Blick
    if (fresh && !e.multi) requestAnimationFrame(() => pagesOpen() ? tileOf(fresh)?.scrollIntoView({ block: 'nearest' }) : scrollToPage(fresh));
  }
  save(null);
}
// Papier auf mehrere Seiten anwenden, als ein Schritt rückgängig zu machen. Die Ausrichtung wechseln nur Seiten ohne Inhalt,
// damit nichts Geschriebenes unten abgeschnitten wird
const pageEmpty = p => p.blank && !p.ink.length && !p.texts.length && !p.tapes.length;
function applyPaper(n, pages, t, orient) {
  const multi = [];
  for (const p of pages) {
    const before = JSON.stringify(p);
    setPaper(p, { ...t, landscape: orient && pageEmpty(p) ? t.landscape : !!p.landscape });
    const after = JSON.stringify(p);
    if (after !== before) multi.push({ pid: p.id, before, after });
  }
  if (!multi.length) return 0;
  if (n.id === store.current) {
    multi.forEach(m => renderPage(m.pid));
    undoStack.push({ nb: n.id, multi });
    if (undoStack.length > 150) undoStack.shift();
    redoStack.length = 0;
    updateUndo();
  }
  return multi.length;
}
function undo() { const e = undoStack.pop(); if (!e) return; redoStack.push(e); applySnap(e, 'before'); updateUndo(); }
function redo() { const e = redoStack.pop(); if (!e) return; undoStack.push(e); applySnap(e, 'after'); updateUndo(); }
function updateUndo() { $('#undo').disabled = !undoStack.length; $('#redo').disabled = !redoStack.length; }

/* ---------- Zeichnen ---------- */
let g = null; // laufende Geste

// Die Lage der Seite wird pro Geste einmal gemessen (und nach dem Scrollen neu), nicht bei jedem Punkt: das spart ein Layout pro Ereignis
function localPt(pageEl, e) {
  const r = g && g.pageEl === pageEl ? (g.r ||= pageEl.getBoundingClientRect()) : pageEl.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top, e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5];
}
book.addEventListener('scroll', () => { if (g) g.r = null; }, { passive: true });
addEventListener('resize', () => { if (g) g.r = null; });
function tapeAt(pageEl, x, y) {
  const list = pageEl._tapes || [];
  for (let i = list.length - 1; i >= 0; i--) {
    const t = list[i];
    if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) return t.id;
  }
  return null;
}

book.addEventListener('pointerdown', e => {
  const pageEl = e.target.closest('.page');
  if (!pageEl || e.button > 0 || e.target.closest('.tx-edit, .sel-bar')) return;
  if (e.pointerType === 'touch' && ui.penOnly) return; // Finger scrollt
  e.preventDefault();
  if (editing) finishText();
  pageEl.setPointerCapture(e.pointerId);
  const pid = pageEl.dataset.p;
  const pt = localPt(pageEl, e);
  g = { pageEl, pid, id: e.pointerId, pts: [pt], start: pt, moved: false, before: snapshot(pid), tool: ui.tool, tapeHit: tapeAt(pageEl, pt[0], pt[1]), t0: performance.now(), pred: [] };
  g.sim = g.tool === 'pen' && e.pointerType !== 'pen'; // Finger und Maus haben keinen Druck: er kommt aus dem Tempo
  pt[3] = g.t0;
  // Der laufende Strich liegt auf einer eigenen Ebene der Seite: Neu gemalt wird dann nur er, nicht alles darunter
  if (!pageEl.classList.contains('inking')) { $$('.page.inking', book).forEach(x => x.classList.toggle('inking', false)); pageEl.classList.add('inking'); }
  setCurrentPage(pid);
  if ((g.tool === 'lasso' || sel?.pen) && sel && sel.pid === pid && inBox(sel.box, pt)) { g.tool = 'move'; sel.keep = null; } // Auswahl verschieben
  else if (sel) { g.dismiss = sel.pen; clearSel(); }
  if (g.tool === 'eraser') { eraseAt(g, pt); drawEraser(); }
  if (g.tool === 'tape') {
    g.rect = document.createElement('div');
    g.rect.className = 'tape';
    $('.tapes', pageEl).appendChild(g.rect);
  }
  if (g.tool === 'pen') armShape(pt);
});

book.addEventListener('pointermove', e => {
  if (!g || e.pointerId !== g.id) return;
  if (g.shaped) return; // gerade gezogene Form bleibt, bis der Stift abhebt
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of evs.length ? evs : [e]) {
    const pt = localPt(g.pageEl, ev);
    const last = g.pts[g.pts.length - 1];
    const step = Math.hypot(pt[0] - last[0], pt[1] - last[1]);
    if (step < 0.8) continue;
    pt[3] = performance.now();
    if (g.sim) pt[2] = last[2] + (Math.min(.8, Math.max(.25, .8 - step / Math.max(4, pt[3] - last[3]) * .3)) - last[2]) * .3; // schnell: dünner
    if (g.tool === 'marker' && ui.straight) g.pts = [g.start]; // gerade Linie vom Anfang zum Stift
    g.pts.push(pt);
    if (!g.moved && Math.hypot(pt[0] - g.start[0], pt[1] - g.start[1]) > 6) g.moved = true;
    if (g.tool === 'eraser') eraseAt(g, pt);
    if (g.tool === 'pen' && Math.hypot(pt[0] - g.armAt[0], pt[1] - g.armAt[1]) > 3) armShape(pt);
  }
  // Vorhergesagte Punkte (Chrome, Edge): Der Strich folgt dem Stift ohne sichtbaren Abstand. Sie werden nur gezeigt, nie gespeichert.
  if (g.tool === 'pen' || g.tool === 'marker') {
    const pr = e.getPredictedEvents ? e.getPredictedEvents() : [];
    g.pred = pr.length && !(g.tool === 'marker' && ui.straight) ? pr.slice(0, 3).map(ev => localPt(g.pageEl, ev)) : [];
  }
  // Gezeichnet wird einmal pro Bild, egal wie viele Ereignisse kommen (iPad-Stifte melden bis zu 240 pro Sekunde)
  g.raf ||= requestAnimationFrame(liveFrame);
});
function liveFrame() {
  if (!g) return;
  g.raf = 0;
  if (g.circled) return; // die Schleife steht schon da
  if (g.tool === 'pen' || g.tool === 'marker') drawLive();
  else if (g.tool === 'laser') drawLaser();
  else if (g.tool === 'lasso') drawLasso();
  else if (g.tool === 'move') moveSel();
  else if (g.tool === 'eraser') drawEraser();
  else if (g.tool === 'tape') {
    const b = bbox([g.start, g.pts[g.pts.length - 1]]);
    Object.assign(g.rect.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
  }
}

function endGesture(e, cancelled) {
  if (!g || e.pointerId !== g.id) return;
  const { pageEl, pid, tool } = g;
  const p = pageById(pid);
  clearTimeout(g.hold); cancelAnimationFrame(g.raf);
  if (tool === 'move' && !cancelled) moveSel(); // letzte Lage, falls das Bild dafür noch aussteht
  if (tool === 'laser') fadeLaser(pageEl); else $('.lv', pageEl).replaceChildren();
  const isTap = !g.moved && performance.now() - g.t0 < 400;
  let skip = tool === 'laser' || tool === 'lasso'; // kein Rückgängig-Schritt
  if (!cancelled && p) {
    if (isTap && g.tapeHit && !['eraser', 'text', 'lasso'].includes(tool)) {
      const t = p.tapes.find(t => t.id === g.tapeHit);
      if (t) { t.open = !t.open; renderOverlay(pageEl); save(p); }
      skip = true; // Aufdecken ist kein Rückgängig-Schritt
    } else if (g.circled) { // eingekreist und gehalten: wie mit dem Lasso ausgewählt. keep: die Schleife, falls doch ein Kreis gemeint war
      skip = true;
      sel = { pid, ...g.circled, dx: 0, dy: 0, pen: true, keep: g.pts, keepW: pageEl.getBoundingClientRect().width };
      drawSel(pageEl);
    } else if (isTap && g.dismiss) {
      skip = true; // der Tipp daneben hebt nur die Auswahl auf
    } else if (tool === 'pen' && !g.shaped && scribbleOut(p, pageEl, g.pts)) {
      // weggekritzelt: der Strich selbst kommt nicht auf die Seite
    } else if (tool === 'pen' || tool === 'marker') {
      addStroke(p, pageEl, g.pts, tool);
    } else if (tool === 'tape') {
      const b = bbox([g.start, g.pts[g.pts.length - 1]]);
      if (b.w > 10 && b.h > 6) addTape(p, pageEl, b);
    } else if (tool === 'text') {
      skip = true; // das Textfeld macht seinen Schritt beim Schließen
      if (isTap) editText(pageEl, p, g.start);
    } else if (tool === 'lasso') {
      selectIn(pageEl, p, g.pts);
    } else if (tool === 'move') {
      if (g.moved) dropSel(pageEl, p); else skip = true;
    }
    if (!skip && (tool !== 'eraser' || g.erased)) commit(pid, g.before);
  }
  if (g.rect) g.rect.remove();
  if (tool === 'tape' || tool === 'eraser' || (tool === 'move' && cancelled)) renderOverlay(pageEl);
  const back = tool === 'eraser' && g.erased && !cancelled && ui.eraseBack;
  g = null;
  if (back) setTool(toolBefore); // wie „Automatisch abwählen“ bei Goodnotes
}

/* ---------- Kritzeln löscht: Was zur Hälfte unter dem Gekritzel liegt, ist weg. Textmarker und Klebeband bleiben ---------- */
let scribbleTold = false;
function scribbleOut(p, pageEl, pts) {
  const u = pageEl.getBoundingClientRect().width / pageBase(pageEl), area = ui.scribble && XLib.scribble(pts, 14 * u, 4 * u);
  if (!area) return false;
  const covered = P => P.filter(q => XLib.inPoly(q, area)).length >= P.length * .5;
  const ids = new Set((pageEl._abs || []).filter(s => !s.mk && covered(s.pts)).map(s => s.id));
  const tids = new Set(textBoxes(pageEl).filter(t => covered([.1, .3, .5, .7, .9].map(k => [t.x + t.w * k, t.y + t.h / 2]))).map(t => t.id));
  if (!ids.size && !tids.size) return false; // nichts darunter: dann ist es eine Zeichnung
  p.ink = p.ink.filter(s => !ids.has(s.id));
  p.texts = p.texts.filter(t => !tids.has(t.id));
  renderOverlay(pageEl);
  if (!scribbleTold) { scribbleTold = true; toast('Weggekritzelt.', false, { label: 'Rückgängig', run: undo }); }
  return true;
}

/* ---------- Formerkennung: Stift am Ende eines Strichs kurz still halten ---------- */
function armShape(pt) {
  clearTimeout(g.hold);
  g.armAt = pt;
  if (!ui.shapes && !ui.circle) return;
  const gs = g;
  g.hold = setTimeout(() => {
    if (g !== gs || gs.pts.length < 6) return;
    const s = XLib.recognize(gs.pts);
    // Eine runde Schleife um Geschriebenes wählt aus. Eckige Rahmen bleiben Formen, etwa der Kasten um ein Ergebnis
    const hit = ui.circle && (!s || s.kind === 'ellipse') && XLib.isLoop(gs.pts) && insideOf(gs.pageEl, gs.pts);
    if (hit && (hit.ids.size || hit.tids.size)) {
      if (s) gs.pts = s.pts;
      gs.shaped = true; gs.circled = hit; gs.pred = [];
      drawLasso();
      if (navigator.vibrate) navigator.vibrate(8);
      return;
    }
    if (!s || !ui.shapes) return;
    gs.pts = s.pts; gs.shaped = true;
    gs.pred = []; gs.dh = null; // der Pfad beginnt neu mit der Form
    drawLive();
    if (navigator.vibrate) navigator.vibrate(8);
  }, 550);
}

// Kreis, der zeigt, wo und wie groß der Radierer ist
function drawEraser() {
  const [x, y] = g.pts[g.pts.length - 1];
  if (!g.ring) {
    g.ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    g.ring.setAttribute('class', 'eraser-ring');
    g.ring.setAttribute('r', (g.er ||= eraserR(g.pageEl)).toFixed(1));
    $('.lv', g.pageEl).replaceChildren(g.ring);
  }
  g.ring.setAttribute('cx', x.toFixed(1)); g.ring.setAttribute('cy', y.toFixed(1));
}

/* ---------- Laserpointer: leuchtende Spur, die verblasst und nicht gespeichert wird ---------- */
function drawLaser() {
  const now = performance.now();
  const P = g.pts.filter(p => !p[3] || now - p[3] < 700).slice(-60);
  const el = strokeEl({ tool: 'pen', color: '#ff3b5c' }, P.length ? P : g.pts.slice(-1), 4);
  el.classList.add('laser');
  $('.lv', g.pageEl).replaceChildren(el);
}
function fadeLaser(pageEl) {
  const lv = $('.lv', pageEl), el = lv.firstChild;
  if (!el) return;
  el.classList.add('fade');
  setTimeout(() => { if (lv.firstChild === el) lv.replaceChildren(); }, 600);
}

/* ---------- Textfeld: Antippen setzt oder öffnet Text, er hängt wie Striche an einem Block ---------- */
let editing = null; // { pageEl, pid, id, ta, before }
function textAt(pageEl, x, y) {
  const t = textBoxes(pageEl).find(t => x >= t.x - 4 && x <= t.x + t.w + 4 && y >= t.y - 4 && y <= t.y + t.h + 4);
  return t ? t.id : null;
}
function editText(pageEl, p, [x, y]) {
  const hit = textAt(pageEl, x, y);
  const rects = blockRects(pageEl), pageW = rects._page.w;
  let t = hit && p.texts.find(t => t.id === hit);
  const before = snapshot(p.id);
  if (!t) {
    const b = anchorFor(p, rects, { x, y, w: 1, h: 1 }), r = rectFor(rects, b);
    const u = pageW / pageBase(pageEl);
    t = { id: uid(), b, x: (x - r.x) / r.w, y: (y - 10 * u - r.y) / r.w, fs: 15 * u / r.w, color: ui.color, text: '' };
    p.texts.push(t);
  }
  const r = rectFor(rects, t.b);
  const ta = document.createElement('textarea');
  ta.className = 'tx-edit';
  ta.value = t.text;
  ta.setAttribute('aria-label', 'Text auf der Seite');
  Object.assign(ta.style, { left: r.x + t.x * r.w + 'px', top: r.y + t.y * r.w + 'px', fontSize: t.fs * r.w + 'px', color: t.color === COLORS[0] ? 'var(--ink)' : t.color, width: Math.max(120, pageW - (r.x + t.x * r.w) - 12) + 'px' });
  const old = $(`.tx[data-id="${CSS.escape(t.id)}"]`, pageEl);
  if (old) old.style.visibility = 'hidden';
  pageEl.appendChild(ta);
  pageEl.classList.add('hot'); // das Textfeld darf über den Seitenrand
  const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  ta.addEventListener('input', fit);
  ta.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey))) { ev.preventDefault(); finishText(); }
  });
  ta.addEventListener('blur', () => setTimeout(() => { if (editing && editing.ta === ta) finishText(); }, 0));
  editing = { pageEl, pid: p.id, id: t.id, ta, before };
  ta.focus(); // noch in der Geste, sonst zeigt das iPad keine Tastatur
  requestAnimationFrame(fit);
}
function finishText() {
  const ed = editing;
  if (!ed) return;
  editing = null;
  const p = pageById(ed.pid);
  ed.ta.remove();
  if (!sel || sel.pid !== ed.pid) ed.pageEl.classList.toggle('hot', false);
  if (!p) return;
  const t = p.texts.find(t => t.id === ed.id);
  const v = ed.ta.value.replace(/\s+$/, '');
  if (t) { if (v.trim()) t.text = v; else p.texts = p.texts.filter(x => x !== t); }
  renderOverlay(ed.pageEl);
  commit(p.id, ed.before);
}

/* ---------- Lasso: Striche und Texte einkreisen, dann verschieben, umfärben oder löschen ---------- */
let sel = null; // { pid, ids: Set, tids: Set, box, dx, dy }
const inBox = (b, [x, y]) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
function drawLasso() {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  el.setAttribute('d', 'M' + g.pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z');
  el.setAttribute('class', 'lasso');
  $('.lv', g.pageEl).replaceChildren(el);
}
// Was in einer Schleife liegt: Striche zu mehr als der Hälfte, Texte mit ihrer Mitte
function insideOf(pageEl, poly) {
  const ids = new Set(), tids = new Set();
  for (const s of pageEl._abs || []) {
    const inside = s.pts.filter(pt => XLib.inPoly(pt, poly)).length;
    if (inside >= s.pts.length * 0.6) ids.add(s.id);
  }
  for (const t of textBoxes(pageEl)) if (XLib.inPoly([t.x + t.w / 2, t.y + t.h / 2], poly)) tids.add(t.id);
  return { ids, tids };
}
function selectIn(pageEl, p, poly) {
  if (poly.length < 3) return;
  const { ids, tids } = insideOf(pageEl, poly);
  if (!ids.size && !tids.size) { toast('Nichts eingekreist. Kreise Striche oder Text ganz ein.'); return; }
  sel = { pid: p.id, ids, tids, dx: 0, dy: 0 };
  drawSel(pageEl);
}
function selBox(pageEl) {
  const pts = (pageEl._abs || []).filter(s => sel.ids.has(s.id)).flatMap(s => s.pts);
  for (const t of textBoxes(pageEl)) if (sel.tids.has(t.id)) pts.push([t.x, t.y], [t.x + t.w, t.y + t.h]);
  if (!pts.length) return null;
  const b = bbox(pts), pad = 8;
  return { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
}
function drawSel(pageEl) {
  $$('.sel, .sel-bar', pageEl).forEach(el => el.remove());
  sel.box = selBox(pageEl);
  if (!sel.box) { sel = null; return; }
  const d = document.createElement('div');
  d.className = 'sel';
  Object.assign(d.style, { left: sel.box.x + 'px', top: sel.box.y + 'px', width: sel.box.w + 'px', height: sel.box.h + 'px' });
  const bar = document.createElement('div');
  bar.className = 'sel-bar';
  bar.innerHTML = '<button type="button" data-sel="color">Farbe übernehmen</button><button type="button" data-sel="copy">Kopie</button><button type="button" data-sel="del">Löschen</button>' + (sel.keep ? '<button type="button" data-sel="keep">Als Kreis</button>' : '');
  Object.assign(bar.style, { left: Math.max(4, sel.box.x) + 'px' });
  pageEl.append(d, bar);
  bar.style.top = Math.max(4, sel.box.y - bar.offsetHeight - 4) + 'px';
  pageEl.classList.add('hot');
  const maxL = pageEl.clientWidth - bar.offsetWidth - 4; // die Leiste bleibt auf der Seite
  if (sel.box.x > maxL) bar.style.left = Math.max(4, maxL) + 'px';
}
function clearSel() {
  $$('.sel, .sel-bar', book).forEach(el => el.remove());
  $$('.page.hot', book).forEach(el => { if (!editing || editing.pageEl !== el) el.classList.toggle('hot', false); });
  sel = null;
}
function moveSel() {
  const L = g.pts[g.pts.length - 1];
  sel.dx = L[0] - g.start[0]; sel.dy = L[1] - g.start[1];
  const tr = `translate(${sel.dx}px, ${sel.dy}px)`, u = g.pageEl._ink ? g.pageEl._ink.vw / g.pageEl._ink.W : 1; // Pfade: in Einheiten der viewBox
  const trU = `translate(${sel.dx * u}px, ${sel.dy * u}px)`;
  $$('svg.ink path[data-id]', g.pageEl).forEach(el => { if (sel.ids.has(el.dataset.id)) el.style.transform = trU; });
  $$('.tx', g.pageEl).forEach(el => { if (sel.tids.has(el.dataset.id)) el.style.transform = tr; });
  $$('.sel, .sel-bar', g.pageEl).forEach(el => { el.style.transform = tr; });
}
// Verschobenes neu verankern: am Block, über dem es jetzt liegt
function dropSel(pageEl, p) {
  const rects = blockRects(pageEl), { dx, dy } = sel;
  for (const s of p.ink) {
    if (!sel.ids.has(s.id)) continue;
    const abs = (pageEl._abs.find(a => a.id === s.id) || {}).pts;
    if (!abs) continue;
    const r0 = rectFor(rects, s.b), wPx = s.w * r0.w;
    const moved = abs.map(([x, y], i) => [x + dx, y + dy, s.pts[i][2]]);
    const b = anchorFor(p, rects, bbox(moved)), r = rectFor(rects, b);
    s.b = b; s.w = +(wPx / r.w).toFixed(5);
    s.pts = moved.map(([x, y, pr]) => [+((x - r.x) / r.w).toFixed(4), +((y - r.y) / r.w).toFixed(4), pr]);
  }
  for (const t of p.texts) {
    if (!sel.tids.has(t.id)) continue;
    const r0 = rectFor(rects, t.b), x = r0.x + t.x * r0.w + dx, y = r0.y + t.y * r0.w + dy, fsPx = t.fs * r0.w;
    const b = anchorFor(p, rects, { x, y, w: 1, h: 1 }), r = rectFor(rects, b);
    Object.assign(t, { b, x: (x - r.x) / r.w, y: (y - r.y) / r.w, fs: fsPx / r.w });
  }
  sel.dx = sel.dy = 0;
  renderOverlay(pageEl);
}
function selAction(kind) {
  const pageEl = sel && $(`.page[data-p="${CSS.escape(sel.pid)}"]`, book), p = sel && pageById(sel.pid);
  if (!pageEl || !p) return;
  const before = snapshot(p.id), keep = sel.keep;
  sel.keep = null;
  if (kind === 'keep') { // doch ein Kreis: als Strich auf die Seite
    const k = pageEl.getBoundingClientRect().width / sel.keepW;
    clearSel();
    addStroke(p, pageEl, keep.map(([x, y, pr]) => [x * k, y * k, pr]), 'pen');
  } else if (kind === 'del') {
    p.ink = p.ink.filter(s => !sel.ids.has(s.id));
    p.texts = p.texts.filter(t => !sel.tids.has(t.id));
    clearSel();
  } else if (kind === 'color') {
    for (const s of p.ink) if (sel.ids.has(s.id) && s.tool !== 'marker') s.color = ui.color;
    for (const t of p.texts) if (sel.tids.has(t.id)) t.color = ui.color;
  } else if (kind === 'copy') { // Kopie leicht versetzt, die Kopie ist danach ausgewählt
    const off = 0.03, ids = new Set(), tids = new Set();
    for (const s of p.ink.filter(s => sel.ids.has(s.id))) { const c = { ...clone(s), id: uid() }; c.pts = c.pts.map(([x, y, pr]) => [x + off, y + off, pr]); p.ink.push(c); ids.add(c.id); }
    for (const t of p.texts.filter(t => sel.tids.has(t.id))) { const c = { ...clone(t), id: uid(), x: t.x + off, y: t.y + off }; p.texts.push(c); tids.add(c.id); }
    sel.ids = ids; sel.tids = tids;
  }
  renderOverlay(pageEl);
  commit(p.id, before);
}
book.addEventListener('pointerup', e => endGesture(e, false));
book.addEventListener('pointercancel', e => endGesture(e, true));

// Safari: Apple Pencil soll nicht scrollen, wenn Finger scrollen dürfen
book.addEventListener('touchstart', e => {
  if ([...e.touches].some(t => t.touchType === 'stylus') && e.target.closest('.page')) e.preventDefault();
}, { passive: false });

// Breite bei Seitenbreite pageBase; Füller und Pinsel bei mittlerem Druck
const penBase = t => t === 'marker' ? 16 : t === 'eraser' ? 9 : ui.pen === 'pinsel' ? 3.4 : 2.4;
const toolWidth = t => penBase(t) * ui.widths[t][ui.wi[t]];
const penWidthPx = () => toolWidth(ui.tool === 'marker' ? 'marker' : 'pen');
// Was für einen Strich der Stift gerade macht: Füller und Pinsel speichern Typ und Einstellungen mit, damit er so bleibt
const strokeStyle = tool => ({ tool, color: tool === 'marker' ? ui.marker : ui.color, ...(tool === 'pen' && ui.pen !== 'kuli' && { pen: ui.pen, tip: ui.tip, ...(ui.pen === 'fueller' && { sens: ui.sens }) }) });
// Der laufende Strich ist ein einziger Pfad. Fertige Abschnitte bleiben als Text stehen (g.dh), pro Bild kommen nur die neuen dazu,
// dazu das Ende und die vorhergesagten Punkte. Die Form ist dieselbe wie bei strokeD, damit beim Loslassen nichts springt.
function drawLive() {
  const P = g.pts, f = n => Math.round(n * 10) / 10;
  if (!g.live) {
    g.style = strokeStyle(g.tool);
    g.live = strokeEl(g.style, P, 1);
    $('.ink-live', g.pageEl).style.mixBlendMode = g.tool === 'marker' ? (g.pageEl.classList.contains('tint-dunkel') ? 'screen' : 'multiply') : '';
    $('.lv', g.pageEl).replaceChildren(g.live);
    g.pw = g.pageEl.getBoundingClientRect().width;
  }
  const w = penWidthPx() * g.pw / pageBase(g.pageEl);
  if (isOutline(g.style)) { // der Umriss hängt an allen Punkten (Glätten, Spitze): jedes Bild neu, das sind nur ein paar hundert Punkte
    const L = P[P.length - 1];
    g.live.setAttribute('d', XLib.strokeOutline(g.pred.length ? P.concat(g.pred.map(q => [q[0], q[1], L[2]])) : P, w, g.style));
    return;
  }
  if (g.dh == null) { g.dh = `M${f(P[0][0])} ${f(P[0][1])}`; g.di = 1; }
  for (; g.di < P.length - 1; g.di++) {
    const a = P[g.di], b = P[g.di + 1];
    g.dh += `Q${f(a[0])} ${f(a[1])} ${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`;
  }
  const L = P[P.length - 1];
  let d = P.length === 1 ? g.dh + 'l0.1 0' : g.dh + `L${f(L[0])} ${f(L[1])}`;
  for (const q of g.pred) d += `L${f(q[0])} ${f(q[1])}`;
  g.live.setAttribute('d', d);
  g.live.setAttribute('stroke-width', Math.max(0.6, w).toFixed(2));
}
function addStroke(p, pageEl, pts, tool) {
  const rects = blockRects(pageEl);
  const b = anchorFor(p, rects, bbox(pts));
  const r = rectFor(rects, b);
  const pageW = rects._page.w;
  const wPx = penWidthPx() * pageW / pageBase(pageEl);
  p.ink.push({
    id: uid(), b, ...(g?.style || strokeStyle(tool)),
    w: +(wPx / r.w).toFixed(5),
    pts: pts.map(([x, y, pr]) => [+((x - r.x) / r.w).toFixed(4), +((y - r.y) / r.w).toFixed(4), +pr.toFixed(2)])
  });
  renderOverlay(pageEl);
}
function addTape(p, pageEl, box) {
  const rects = blockRects(pageEl);
  const b = anchorFor(p, rects, box);
  const r = rectFor(rects, b);
  p.tapes.push({ id: uid(), b, x: (box.x - r.x) / r.w, y: (box.y - r.y) / r.w, w: box.w / r.w, h: box.h / r.w, open: false });
}
function segDist(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l)) : 0;
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}
// Radius des Radierers in Pixeln der Seite; wächst wie die Striche mit der Seitenbreite
const eraserR = pageEl => toolWidth('eraser') * pageEl.getBoundingClientRect().width / pageBase(pageEl);
function eraseAt(gs, [x, y]) {
  const p = pageById(gs.pid);
  const R = gs.er ||= eraserR(gs.pageEl);
  const hit = new Set();
  for (const s of gs.pageEl._abs || []) {
    if (ui.eraseMarker && !s.mk) continue;
    const P = s.pts;
    for (let i = 0; i < P.length; i++) {
      const d = i ? segDist(x, y, P[i - 1], P[i]) : Math.hypot(x - P[0][0], y - P[0][1]);
      if (d < R + s.w / 2) { hit.add(s.id); break; }
    }
  }
  const tape = !ui.eraseMarker && tapeAt(gs.pageEl, x, y), txt = !ui.eraseMarker && textAt(gs.pageEl, x, y);
  if (!hit.size && !tape && !txt) return;
  if (ui.eraseWhole) p.ink = p.ink.filter(s => !hit.has(s.id));
  else { // nur den Teil unter dem Radierer: der Strich zerfällt in Stücke (in den Maßen seines Blocks gerechnet)
    const rects = gs.pageEl._ink.rects, r4 = v => +v.toFixed(4);
    p.ink = p.ink.flatMap(s => {
      if (!hit.has(s.id)) return [s];
      const r = rectFor(rects, s.b), parts = XLib.eraseSplit(s.pts, [(x - r.x) / r.w, (y - r.y) / r.w], R / r.w + s.w / 2);
      return parts ? parts.map(P => ({ ...s, id: uid(), pts: P.map(([a, b, pr]) => [r4(a), r4(b), +(pr ?? .5).toFixed(2)]) })) : [s];
    });
  }
  if (tape) p.tapes = p.tapes.filter(t => t.id !== tape);
  if (txt) p.texts = p.texts.filter(t => t.id !== txt);
  gs.erased = true;
  renderOverlay(gs.pageEl);
}

/* ---------- Gestalten: Seite umbauen, Handschrift bleibt ---------- */
// Seite neu gestalten (lib.js), das Papier der alten Seite bleibt
const replacePage = (oldP, newP) => setPaper(XLib.replacePage(oldP, newP), paperTpl(oldP));

const MORE = ' (Fortsetzung)';
const styleable = p => p.blocks.some(b => b.type !== 'mindmap'); // leere Seiten und Mindmaps haben kein Aussehen
// Fortsetzung von a, auf der nichts frei auf der Seite klebt: lässt sich ohne Verlust wieder anhängen
const follows = (a, b) => b.chapter === a.chapter && b.title === a.title.replace(MORE, '') + MORE && [...b.ink, ...b.texts, ...b.tapes].every(x => b.blocks.some(k => k.id === x.b));
// Aussehen auf Seiten legen. Was nicht auf eine Seite passt, kommt auf eine Fortsetzung, Handschrift und Klebeband gehen mit ihrem Block mit.
// shortcut: ein einzelner Block, der höher als eine Seite ist, macht die Seite länger; stört das, Tabellen und Listen teilen.
function layPages(pages, layout) {
  const host = document.createElement('div'), out = [...pages];
  host.style.cssText = 'position:fixed;left:-9999px;top:0;width:1100px;container-type:inline-size;visibility:hidden';
  document.body.append(host);
  try {
    for (let i = 0; i < out.length; i++) {
      const p = out[i];
      if (!styleable(p)) continue;
      p.layout = layout;
      host.innerHTML = pageHTML(p, 0);
      const el = host.firstElementChild, els = $$('.blk:not([data-b="_t"])', el);
      el.style.contentVisibility = 'visible';
      const tall = () => { const r = el.getBoundingClientRect(); return r.height > r.width * (p.landscape ? .7072 : 1.414) + 1; }; // eine zu volle Seite wächst
      let cut = els.length;
      while (cut > 1 && tall()) els[--cut].style.display = 'none';
      if (cut === els.length) continue;
      while (cut > 1 && p.blocks[cut - 1].type === 'heading') cut--; // eine Überschrift bleibt bei ihrem Text
      const blocks = p.blocks.splice(cut), ids = new Set(blocks.map(b => b.id)), rest = { chapter: p.chapter, title: p.title.replace(MORE, '') + MORE, layout, blocks };
      for (const k of ['ink', 'texts', 'tapes']) { rest[k] = p[k].filter(x => ids.has(x.b)); p[k] = p[k].filter(x => !ids.has(x.b)); }
      out.splice(i + 1, 0, setPaper(normPage(rest), paperTpl(p)));
    }
  } finally { host.remove(); }
  return out;
}
let layoutAll = false; // Aussehen für das ganze Notizbuch statt nur für diese Seite
function setLayout(layout) {
  const n = nb(), at = n.pages.findIndex(p => p.id === ui.currentPage);
  if (at < 0) return;
  let end = at + 1;
  while (end < n.pages.length && follows(n.pages[at], n.pages[end])) end++; // eine Seite wird mit ihren Fortsetzungen umgestellt
  const todo = new Set((layoutAll ? n.pages : n.pages.slice(at, end)).filter(styleable));
  if (!todo.size) { toast(layoutAll ? 'In diesem Notizbuch gibt es noch keine Lernseiten.' : 'Auf dieser Seite steht noch kein Text zum Gestalten.'); return; }
  if ([...todo].every(p => p.layout === layout)) return;
  const was = new Map(n.pages.map(p => [p.id, JSON.stringify(p)])), next = [];
  let prev = null;
  for (const p of n.pages) {
    if (todo.has(p) && prev && follows(prev, p)) { // Fortsetzung zuerst wieder anhängen, neu verteilt wird danach
      for (const k of ['blocks', 'ink', 'texts', 'tapes']) prev[k].push(...clone(p[k]));
      if (ui.currentPage === p.id) ui.currentPage = prev.id;
      continue;
    }
    prev = todo.has(p) ? JSON.parse(was.get(p.id)) : null;
    next.push(prev || p);
  }
  const pages = next.flatMap(p => n.pages.includes(p) ? [p] : layPages([p], layout)), ids = list => list.map(p => p.id);
  const fresh = pages.filter(p => !was.has(p.id));
  const multi = pages.filter(p => was.has(p.id)).map(p => ({ pid: p.id, before: was.get(p.id), after: JSON.stringify(p) })).filter(m => m.before !== m.after);
  const e = { nb: n.id, multi }; // ein Schritt im Verlauf; mit lists, wenn Fortsetzungen dazukommen oder wegfallen (pageStep)
  if (ids(pages).join() !== ids(n.pages).join()) {
    Object.assign(e, { home: n, fill: false, pages: new Map(fresh.map(p => [p.id, p])), added: new Map(fresh.map(p => [p.id, JSON.stringify(p)])), lists: [{ id: n.id, made: null, from: ids(n.pages), to: ids(pages) }] });
  }
  clearSel();
  applySnap(e, 'after');
  undoStack.push(e);
  if (undoStack.length > 150) undoStack.shift();
  redoStack.length = 0; updateUndo();
  toast(LAYOUTS[layout] + (layoutAll ? ' Das gilt für das ganze Notizbuch.' : ' Deine Notizen sind mitgewandert.'), false, { label: 'Rückgängig', run: undo });
}

function autoTape() {
  const p = pageById(ui.currentPage);
  const pageEl = p && $(`.page[data-p="${CSS.escape(p.id)}"]`, book);
  if (!pageEl) return;
  const before = snapshot(p.id);
  const hadAuto = p.tapes.some(t => t.auto);
  p.tapes = p.tapes.filter(t => !t.auto);
  if (!hadAuto) {
    const rects = blockRects(pageEl);
    const pr = pageEl.getBoundingClientRect();
    let n = 0;
    $$('.blk mark, .blk strong', pageEl).forEach(m => {
      const bid = m.closest('.blk').dataset.b;
      const r = rects[bid];
      for (const cr of m.getClientRects()) {
        const pad = 2;
        p.tapes.push({ id: uid(), b: bid, auto: true, open: false, x: (cr.left - pr.left - r.x - pad) / r.w, y: (cr.top - pr.top - r.y - pad) / r.w, w: (cr.width + pad * 2) / r.w, h: (cr.height + pad * 2) / r.w });
        n++;
      }
    });
    toast(n ? `${n}× Klebeband über Fachbegriffe. Antippen deckt auf.` : 'Keine markierten Fachbegriffe auf dieser Seite.');
  } else toast('Klebeband der Abfrage entfernt.');
  renderOverlay(pageEl);
  commit(p.id, before);
  syncPageControls();
}

function addBox() {
  const p = pageById(ui.currentPage);
  if (!p) return;
  const text = prompt('Text für den Merke-Kasten:');
  if (!text || !text.trim()) return;
  const before = snapshot(p.id);
  p.blocks.unshift({ id: uid(), type: 'callout', title: 'Merke', text: text.trim() });
  const tpl = paperTpl(p);
  if (p.blank) p.title = ''; // eine leere Seite bekommt mit dem Kasten keine Überschrift wie „Erste Seite“
  p.blank = false;
  setPaper(p, tpl); // Linien oder Karos bleiben unter dem Kasten
  closeDrawers(); // am Handy läge die Leiste über dem neuen Kasten
  renderPage(p.id);
  commit(p.id, before);
  renderSide();
  toast('Kasten eingefügt. Die Notizen darunter sind mitgerückt.');
}

/* ---------- Markdown → Seiten (lib.js) ---------- */
const mdToPages = (md, fallbackTitle) => XLib.mdToPages(md, fallbackTitle).map(normPage);

function parseInput(text, name) {
  const t = text.trim();
  if (!t) return null;
  if (t[0] === '{' || t[0] === '[') {
    try {
      const j = JSON.parse(t);
      if (Array.isArray(j)) return { title: name, pages: j.map(normPage) };
      if (Array.isArray(j.notebooks)) return { title: j.notebooks[0]?.title || name, pages: (j.notebooks[0]?.pages || []).map(normPage) };
      if (Array.isArray(j.pages)) return { title: j.title || name, pages: j.pages.map(normPage) };
      if (Array.isArray(j.blocks)) return { title: name, pages: [normPage(j)] };
    } catch (e) { toast('Das JSON ließ sich nicht lesen.', true); return null; }
  }
  const title = (t.match(/^#\s+(.+)/m) || [])[1] || name;
  return { title, pages: mdToPages(t, name) };
}

function insertPages(res, asNew, replaceSame) {
  if (!res || !res.pages.length) { toast('Keine Seiten gefunden.', true); return; }
  if (asNew || nb() === NONE) {
    // Neues Notizbuch kommt in den Ordner, der gerade offen ist (Bibliothek) oder in dem das aktuelle liegt
    const n = normNotebook({ id: uid(), title: res.title || 'Neues Notizbuch', pages: res.pages, folder: targetFolder() });
    store.notebooks.push(n);
    openNotebook(n.id);
    toast(`Notizbuch „${n.title}“ mit ${n.pages.length} ${n.pages.length === 1 ? 'Seite' : 'Seiten'} angelegt.`);
    return;
  }
  const n = nb();
  let added = 0, replaced = 0, firstId = null, last = null;
  const placed = new Set(); // zwei neue Seiten mit gleichem Titel dürfen einander nicht ersetzen
  // Eine leere Startseite ohne Notizen wird ersetzt statt stehen zu bleiben
  if (n.pages.length === 1 && n.pages[0].blank && !n.pages[0].ink.length) n.pages = [];
  for (const np of res.pages) {
    const idx = replaceSame ? n.pages.findIndex(p => !placed.has(p) && plain(p.title).toLowerCase() === plain(np.title).toLowerCase()) : -1;
    if (idx >= 0) {
      const before = JSON.stringify(n.pages[idx]);
      n.pages[idx] = replacePage(n.pages[idx], np);
      undoStack.push({ nb: n.id, pid: n.pages[idx].id, before, after: JSON.stringify(n.pages[idx]) });
      replaced++; firstId = firstId || n.pages[idx].id;
      last = n.pages[idx];
    } else { n.pages.splice(last ? n.pages.indexOf(last) + 1 : n.pages.length, 0, np); added++; firstId = firstId || np.id; last = np; } // eine Fortsetzung folgt auf ihre Seite
    placed.add(last);
  }
  redoStack.length = 0; updateUndo();
  renderBook(); save();
  toast([added && `${added} Seite${added > 1 ? 'n' : ''} eingefügt`, replaced && `${replaced} ersetzt, Handschrift übernommen`].filter(Boolean).join(' · '));
  if (firstId) requestAnimationFrame(() => scrollToPage(firstId));
}

const CLAUDE_PROMPT = `Gestalte mein Skript als Lernbuch für die App xnotes. Antworte nur mit Markdown in diesem Format:

# Kapitelname            → Kapitel (steht über den Seiten)
## Seitentitel           → jede ## beginnt eine neue Seite, ca. eine A4-Seite Inhalt
### Zwischenüberschrift
Normale Absätze, kurz und verständlich.
==Fachbegriff==          → markierter Begriff (bekommt beim Abfragen Klebeband)
**fett**, \`Code\`
> **Merke:** Kernaussage → farbiger Kasten (Titel frei wählbar, z. B. **Beispiel:**)
| Tabelle | mit | Kopfzeile |
- Aufzählung / 1. nummerierte Liste
\`\`\`
Codeblock
\`\`\`
Übung: Aufgabentext     → Schreibfläche für den Stift, Übung (6): Aufgabe → 6 Linien
$f(x) = x^2$             → Formel im Satz, in LaTeX
$$\\int x^n\\,dx = \\frac{x^{n+1}}{n+1} + C$$   → abgesetzte Formel, in einer eigenen Zeile

Regeln: Folien zu zusammenhängenden Erklärungen umbauen, nichts erfinden, Fachbegriffe markieren, Formeln immer in LaTeX zwischen $ oder $$ (nicht als Code), pro Seite mindestens einen Merke-Kasten und eine Übung. Wenn ich eine bestehende Seite verbessern lasse, behalte den Seitentitel exakt bei, dann ersetzt xnotes die Seite und meine Handschrift bleibt erhalten.

Hier ist mein Skript:
`;

/* ---------- Seitenleiste, Suche, Karteikarten ---------- */
function renderSide() {
  const n = nb();
  $('#sideTitle').textContent = n.title;
  $('#sideCover').style.setProperty('--c', n.color || COVERS[0][0]);
  let chap = null, html = '';
  n.pages.forEach((p, i) => {
    if (p.chapter && p.chapter !== chap) { html += `<div class="chap">${esc(plain(p.chapter))}</div>`; }
    chap = p.chapter;
    html += `<a href="#page-${esc(p.id)}" data-goto="${esc(p.id)}" aria-current="${p.id === ui.currentPage}"><span>${esc(pageName(p, i))}</span><span>${i + 1}</span></a>`;
  });
  $('#toc').innerHTML = html;
  if (typeof renderSources === 'function') { renderSources(); renderAudio(); renderAnswers(); } // xbu.js
  renderCards();
}
function updateCrumb() { if (typeof renderTabs === 'function') renderTabs(); } // Titel und Farbe stehen im Tab (library.js)

function scrollToPage(pid, blockId, textId) {
  const el = $(`.page[data-p="${CSS.escape(pid)}"]`, book);
  if (!el) return;
  closePages();
  if (textId) renderOverlay(el); // Textfelder weit entfernter Seiten sind noch nicht gezeichnet
  const target = (textId && $(`.tx[data-id="${CSS.escape(textId)}"]`, el)) || (blockId && $(`.blk[data-b="${CSS.escape(blockId)}"]`, el)) || el;
  void target.offsetWidth; // Safari springt sonst nicht zu einem Textfeld, das eben erst in eine übersprungene Seite kam
  target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: target === el ? 'start' : 'center' });
  if (target !== el) { target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash'); }
  setCurrentPage(pid);
  closeDrawers();
}

function search(q) {
  const out = $('#searchOut');
  q = q.trim().toLowerCase();
  if (q.length < 2) { out.innerHTML = ''; return; }
  const hits = [], srcs = [], n = nb();
  const find = (list, name, to, raw) => { const text = plain(raw); if (text.toLowerCase().includes(q)) list.push({ name, to, text }); };
  n.pages.forEach((p, i) => {
    const name = pageName(p, i), to = `data-goto="${esc(p.id)}"`;
    if (hasTitle(p)) find(hits, name, to, p.title);
    p.blocks.forEach(b => find(hits, name, `${to} data-block="${esc(b.id)}"`, blockText(b)));
    p.texts.forEach(t => find(hits, name, `${to} data-text="${esc(t.id)}"`, t.text));
  });
  n.sources.forEach(s => find(srcs, 'Quelle: ' + s.title, `data-src="${esc(s.id)}" data-q="${esc(q)}"`, s.text));
  if (!hits.length && !srcs.length) { out.innerHTML = '<p class="muted small">Nichts gefunden.</p>'; return; }
  out.innerHTML = [...hits.slice(0, 30), ...srcs].map(h => { // Quellen immer, auch wenn die Seiten viele Treffer haben
    const i = h.text.toLowerCase().indexOf(q);
    const s = Math.max(0, i - 40);
    const snip = (s ? '…' : '') + esc(h.text.slice(s, i)) + '<mark>' + esc(h.text.slice(i, i + q.length)) + '</mark>' + esc(h.text.slice(i + q.length, i + q.length + 60)) + '…';
    return `<button type="button" ${h.to}><b>${esc(h.name)}</b><span>${snip}</span></button>`;
  }).join('');
}

function cardsOf() {
  const cards = [];
  nb().pages.forEach(p => p.blocks.forEach(b => { if (b.type === 'callout') cards.push({ p, b }); }));
  return cards;
}
function renderCards() {
  const cards = cardsOf();
  const box = $('#cards');
  if (!cards.length) { box.innerHTML = '<p class="muted small">Noch keine da. Merke-Kästen fügst du unter „Gestalten“ ein.</p>'; return; }
  ui.cardIdx = ((ui.cardIdx % cards.length) + cards.length) % cards.length;
  const c = cards[ui.cardIdx];
  // Beide Seiten liegen übereinander; Umdrehen dreht nur die Karte, statt sie neu zu bauen. Vorgelesen wird die sichtbare Seite.
  box.innerHTML = `<button type="button" class="flashcard${ui.cardBack ? ' back' : ''}" id="flip">
      <span class="fc-face fc-front" aria-hidden="${ui.cardBack}"><small>${esc(plain(c.p.chapter || 'Frage'))}</small><strong>${esc(plain(c.p.title))}: Was musst du dir merken?</strong><small class="fc-tip">Antippen dreht die Karte</small></span>
      <span class="fc-face fc-back" aria-hidden="${!ui.cardBack}"><small>${esc(plain(c.b.title))}</small><span>${inline(c.b.text)}</span></span>
    </button>
    ${cards.length > 1 ? `<div class="card-nav"><button type="button" class="chip" data-card="-1" aria-label="Vorherige Karte">←</button><span>${ui.cardIdx + 1} / ${cards.length}</span><button type="button" class="chip" data-card="1" aria-label="Nächste Karte">→</button></div>` : ''}`;
}
function flipCard(card) {
  ui.cardBack = !ui.cardBack;
  card.classList.toggle('back', ui.cardBack);
  $('.fc-front', card).setAttribute('aria-hidden', String(ui.cardBack));
  $('.fc-back', card).setAttribute('aria-hidden', String(!ui.cardBack));
}

/* ---------- aktuelle Seite ---------- */
function setCurrentPage(pid) {
  if (ui.currentPage === pid) return;
  ui.currentPage = pid;
  if (ui.view === 'nb' && pid && store.current) ui.pos[store.current] = pid; // Leseposition: beim nächsten Öffnen geht es hier weiter
  syncPageControls();
  $$('#toc a').forEach(a => a.setAttribute('aria-current', String(a.dataset.goto === pid)));
  markPage();
}
function syncPageControls() {
  const p = pageById(ui.currentPage);
  const pages = nb().pages;
  $('#pageNo').textContent = p ? `S. ${pages.indexOf(p) + 1} / ${pages.length}` : '–';
  const looks = (layoutAll ? pages : p ? [p] : []).filter(styleable);
  $$('[data-layout]').forEach(b => b.setAttribute('aria-pressed', String(looks.length > 0 && looks.every(x => x.layout === b.dataset.layout))));
  $('#pageFor').textContent = p ? `S. ${pages.indexOf(p) + 1}` : '';
  $('#paperNow').textContent = p ? 'Jetzt: ' + paperLabel(paperTpl(p)) : '';
  $('#autoTape').checked = !!p && p.tapes.some(t => t.auto);
  if ((!!p && p.tint === 'dunkel') !== swDark) renderSwatches();
}
let trackRaf;
function trackPage() {
  cancelAnimationFrame(trackRaf);
  trackRaf = requestAnimationFrame(() => {
    inkNear(); // Seiten, die gleich ins Bild kommen, bekommen ihre Handschrift
    const mid = book.getBoundingClientRect().top + book.clientHeight * 0.35;
    let cur = null;
    for (const el of $$('.page', book)) { if (el.getBoundingClientRect().top <= mid) cur = el; else break; }
    cur = cur || $('.page', book);
    if (cur) setCurrentPage(cur.dataset.p);
  });
}
book.addEventListener('scroll', trackPage, { passive: true });

/* ---------- Bedienung ---------- */
let toolBefore = 'pen'; // Werkzeug vor dem Radierer, für „Danach zurück“
function setTool(t) {
  if (editing) finishText();
  if (sel && t !== 'lasso') clearSel();
  if (t === 'eraser' && ui.tool !== 'eraser') toolBefore = ui.tool;
  ui.tool = t;
  document.body.className = document.body.className.replace(/\bt-\w+/g, '').trim() + ' t-' + t;
  applyTouchMode();
  $$('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
  closeMenu(true);
  renderSubbar();
}
function applyTouchMode() { document.body.classList.toggle('finger-draw', !ui.penOnly); }

/* Optionen des Werkzeugs, wie die schwebende Leiste bei Goodnotes: Einstellungen, drei Stärken, fünf Farben.
   Eine gewählte Stärke oder Farbe noch einmal antippen passt sie an. */
const PEN_ICON = {
  fueller: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 4h7l1.5 6-5 10.5L7 10z"/><path d="M12 13v7.5"/><circle cx="12" cy="11" r="1.3"/></svg>',
  kuli: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 3.5h5v11L12 20.5l-2.5-6z"/><path d="M9.5 7.5h5M9.5 14.5h5"/></svg>',
  pinsel: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 3.5l5 5-8 8-5-5z"/><path d="M7.5 11.5L5 14c-1.6 1.6-1.4 4.2-1.5 6.5 2.3-.1 4.9.1 6.5-1.5l2.5-2.5"/></svg>'
};
const TOOL_ICON = {
  marker: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14l-4 4v2h5l3-3M9 14l6.5-9.5a1.6 1.6 0 0 1 2.3-.3l2 1.6a1.6 1.6 0 0 1 .2 2.3L12 15z"/></svg>',
  eraser: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 20h13M5.5 15.5l9-9a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L12 19H8z"/></svg>'
};
const PEN_NAME = { fueller: 'Füller', kuli: 'Kugelschreiber', pinsel: 'Pinselstift' };
const TOOL_NAME = { marker: 'Textmarker', eraser: 'Radierer' };
const WIDTH_NAME = ['Fein', 'Mittel', 'Dick'];
const TOOL_HINT = {
  lasso: 'Einkreisen, dann verschieben, umfärben, kopieren oder löschen',
  tape: 'Ziehen deckt ab, antippen deckt auf',
  laser: 'Zeigt etwas, ohne zu schreiben'
};
// Stärke als Linie in ihrer Breite, beim Radierer als Kreis in seiner Größe
const widthIcon = (t, v) => t === 'eraser' ? `<circle cx="12" cy="12" r="${Math.min(10, 2 + 3 * v).toFixed(1)}" stroke-width="1.6"/>`
  : `<path d="M5 12h14" stroke-width="${Math.min(t === 'marker' ? 14 : 9, Math.max(.8, v * (t === 'marker' ? 4.2 : penBase('pen')))).toFixed(1)}"${t === 'marker' ? ' stroke-linecap="butt"' : ''}/>`;
const colorName = c => ([...PEN_PALETTE, ...MARKER_PALETTE].find(x => x[0].toLowerCase() === c.toLowerCase()) || [, 'Eigene Farbe'])[1];
const swColor = c => c === COLORS[0] && swDark ? '#ECEAF0' : c;
const swLabel = (c, on) => colorName(c) + (on ? ', noch einmal tippen ändert die Farbe' : '');
let swDark = false;
function renderSubbar() {
  const t = ui.tool, bar = $('#subbar'), p = pageById(ui.currentPage);
  swDark = !!p && p.tint === 'dunkel'; // Standardtinte ist auf dunklem Papier hell
  if (!bar) return;
  if (TOOL_HINT[t]) { bar.innerHTML = `<span class="sub-hint">${TOOL_HINT[t]}</span>`; return; }
  const mk = t === 'marker', list = mk ? ui.markers : ui.colors, on = list.indexOf(mk ? ui.marker : ui.color);
  const swatches = `<div class="swatches" id="swatches">${list.map((c, i) => `<button class="sw" type="button" style="--c:${swColor(c)}" data-color="${c}" data-slot="${i}" aria-pressed="${i === on}" aria-label="${swLabel(c, i === on)}"></button>`).join('')}</div>`;
  if (t === 'text') { bar.innerHTML = `<span class="sub-hint">Antippen setzt Text</span><span class="sep"></span>${swatches}`; return; }
  const name = t === 'pen' ? PEN_NAME[ui.pen] : TOOL_NAME[t];
  const opts = `<button class="pentype" type="button" id="toolOpts" aria-haspopup="dialog" aria-expanded="false" aria-label="${name}, Einstellungen" title="${name}">${t === 'pen' ? PEN_ICON[ui.pen] : TOOL_ICON[t]}${CHEV}</button><span class="sep"></span>`;
  const sizes = ui.widths[t].map((v, i) => `<button class="wbtn" type="button" data-wi="${i}" aria-pressed="${i === ui.wi[t]}" aria-label="${t === 'eraser' ? 'Größe' : 'Stärke'} ${WIDTH_NAME[i]}${i === ui.wi[t] ? ', noch einmal tippen passt sie an' : ''}" title="${WIDTH_NAME[i]}"><svg viewBox="0 0 24 24" aria-hidden="true">${widthIcon(t, v)}</svg></button>`).join('');
  bar.innerHTML = opts + sizes + (t === 'eraser' ? '' : '<span class="sep"></span>' + swatches);
}
const renderSwatches = renderSubbar;
function syncPanel() { // die Leiste „Schreiben“
  $$('[data-pen]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pen === ui.pen)));
  $('#penOnly').checked = ui.penOnly;
  for (const k of ['shapes', 'circle', 'scribble']) $(`#${k}On`).checked = ui[k];
}
function syncPenSettings() { syncPanel(); renderSubbar(); }

function pickColor(b) {
  const mk = ui.tool === 'marker';
  if (b.closest('#subbar') && b.getAttribute('aria-pressed') === 'true') { if (menuFor?.id === 'color') closeMenu(); else colorMenu(b, mk, +b.dataset.slot); return; }
  if (mk) ui.marker = b.dataset.color;
  else { ui.color = b.dataset.color; if (!['pen', 'text', 'lasso'].includes(ui.tool)) setTool('pen'); }
  closeMenu(true); renderSubbar(); saveUI();
}
function colorMenu(b, mk, slot) {
  const key = mk ? 'markers' : 'colors';
  const set = c => {
    ui[key][slot] = c;
    if (mk) ui.marker = c; else ui.color = c;
    b.dataset.color = c; b.style.setProperty('--c', swColor(c)); b.setAttribute('aria-label', swLabel(c, true)); // in der Leiste: das Menü bleibt an ihr hängen
    saveUI();
  };
  openMenu(b, [
    { head: mk ? 'Farbe des Textmarkers' : 'Farbe des Stifts' },
    { colors: true, list: mk ? MARKER_PALETTE : PEN_PALETTE, current: ui[key][slot], run: set },
    { custom: ui[key][slot], label: 'Eigene Farbe', run: set }
  ], null, 'color');
}
const mm = (t, v) => (toolWidth(t) / ui.widths[t][ui.wi[t]] * v * (t === 'eraser' ? 2 : 1) * 210 / 760).toFixed(t === 'pen' ? 2 : 1).replace('.', ',') + ' mm'; // Seite = 210 mm
function pickWidth(b) {
  const t = WIDTHS[ui.tool] ? ui.tool : 'pen', i = +b.dataset.wi;
  if (ui.wi[t] !== i) { ui.wi[t] = i; closeMenu(true); renderSubbar(); saveUI(); return; }
  if (menuFor?.id === 'width') { closeMenu(); return; }
  const [lo, hi] = W_RANGE[t];
  openMenu(b, [
    { head: `${t === 'eraser' ? 'Größe' : 'Stärke'} „${WIDTH_NAME[i]}“` },
    { label: t === 'eraser' ? 'Durchmesser' : 'Breite', range: [lo, hi, .05], value: ui.widths[t][i], fmt: v => mm(t, v), run: v => { ui.widths[t][i] = v; $('svg', b).innerHTML = widthIcon(t, v); saveUI(); } }
  ], null, 'width');
}
// Probestrich in den Einstellungen: zeigt Stifttyp, Stärke, Spitze und Druck, wie bei Goodnotes
function penPreview() {
  const P = Array.from({ length: 41 }, (_, i) => [14 + i * 4.8, 22 - Math.sin(i / 20 * Math.PI) * 10, .2 + .7 * Math.sin(i / 40 * Math.PI)]);
  const s = strokeStyle('pen'), w = penWidthPx() * 1.3;
  return `<svg viewBox="0 0 220 44" aria-hidden="true"><path d="${isOutline(s) ? XLib.strokeOutline(P, w, s) + `" fill="${s.color}` : strokeD(P) + `" fill="none" stroke="${s.color}" stroke-width="${w.toFixed(1)}" stroke-linecap="round`}"/></svg>`;
}
function toolMenu() {
  if (menuFor?.id === 'tool') { closeMenu(); return; }
  showToolMenu();
}
function showToolMenu() {
  const set = (k, v) => { ui[k] = v; if (k === 'penOnly') applyTouchMode(); syncPanel(); saveUI(); return v; };
  const flip = k => ({ check: ui[k], keep: true, run: () => set(k, !ui[k]) });
  const pct = v => Math.round(v * 100) + ' %', prev = () => { const el = $('#penPrev'); if (el) el.innerHTML = penPreview(); };
  const items = ui.tool === 'pen' ? [
    { head: 'Stift' },
    { html: `<div class="pen-prev" id="penPrev">${penPreview()}</div>` },
    ...Object.keys(PEN_NAME).map(k => ({ label: PEN_NAME[k], radio: true, check: ui.pen === k, keep: true, run: () => { set('pen', k); renderSubbar(); showToolMenu(); } })),
    ui.pen !== 'kuli' && { label: 'Spitze', range: [0, 1, .05], value: ui.tip, fmt: pct, run: v => { set('tip', v); prev(); } },
    ui.pen === 'fueller' && { label: 'Druckempfindlichkeit', range: [0, 1, .05], value: ui.sens, fmt: pct, run: v => { set('sens', v); prev(); } },
    { sep: true },
    { label: 'Formen: zeichnen und halten', ...flip('shapes') },
    { label: 'Einkreisen und halten wählt aus', ...flip('circle') },
    { label: 'Kritzeln löscht', ...flip('scribble') },
    { label: 'Nur Apple Pencil zeichnet', ...flip('penOnly') },
    { sep: true },
    { label: 'Stift und Werkzeuge erklärt …', run: () => showPanel('schreiben') }
  ] : ui.tool === 'marker' ? [
    { head: 'Textmarker' },
    { label: 'Gerade Linien', ...flip('straight') }
  ] : [
    { head: 'Radierer' },
    { label: 'Ganze Striche radieren', ...flip('eraseWhole') },
    { label: 'Nur Textmarker radieren', ...flip('eraseMarker') },
    { label: 'Danach zurück zum Werkzeug davor', ...flip('eraseBack') }
  ];
  openMenu($('#toolOpts'), items.filter(Boolean), null, 'tool');
}

/* Rechte Leiste und Seitenleiste: breit als Spalte zum Ein- und Ausblenden, schmal als Schublade */
const panelDrawer = () => matchMedia('(max-width: 900px)').matches;
const sideDrawer = () => matchMedia('(max-width: 1180px)').matches;
function showPanel(m) {
  const was = ui.panel;
  ui.panel = m || '';
  $$('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== ui.panel; });
  $$('[data-show-panel]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.showPanel === ui.panel)));
  document.body.classList.toggle('panel-on', !!ui.panel);
  if (panelDrawer()) {
    $('#side').classList.remove('open');
    $('#panel').classList.toggle('open', !!ui.panel);
    $('#scrim').classList.toggle('on', !!ui.panel);
    syncNav();
  }
  else if (ui.panel && ui.panel !== was) play($(`[data-panel="${ui.panel}"]`), [{ opacity: 0, transform: was ? 'translateY(6px)' : 'translateX(10px)' }, { opacity: 1, transform: 'none' }], 260); // als Spalte: der Bereich blendet ein
  if (ui.panel === 'suchen') setTimeout(() => $('#searchIn').focus({ preventScroll: true }), panelDrawer() ? 230 : 0);
}
function togglePanel(m) { showPanel(ui.panel === m ? '' : m); }
function syncNav() {
  const open = sideDrawer() ? $('#side').classList.contains('open') : ui.side;
  $('#navBtn').setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('side-off', !ui.side);
}
function toggleSide() {
  if (sideDrawer()) {
    const o = !$('#side').classList.contains('open');
    closeDrawers();
    if (o) { $('#side').classList.add('open'); $('#scrim').classList.add('on'); }
  } else {
    ui.side = !ui.side; saveUI();
    if (ui.side) play($('#side'), [{ opacity: 0, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'none' }], 260);
  }
  syncNav();
}
function closeDrawers() {
  $('#side').classList.remove('open'); $('#panel').classList.remove('open'); $('#scrim').classList.remove('on');
  if (panelDrawer() && ui.panel) showPanel(''); // die Schublade ist zu, also auch kein Bereich mehr aktiv
  syncNav();
}
// Wechsel zwischen Spalte und Schublade, z. B. beim Drehen des iPads
matchMedia('(max-width: 900px)').addEventListener('change', () => showPanel(panelDrawer() ? '' : ui.panel));
matchMedia('(max-width: 1180px)').addEventListener('change', () => { $('#side').classList.remove('open'); $('#scrim').classList.toggle('on', $('#panel').classList.contains('open')); syncNav(); });

/* Mehr-Menü rechts in der Werkzeugzeile */
function moreMenu() {
  if (menuFor && menuFor.id === 'more') { closeMenu(); return; }
  const small = matchMedia('(max-width: 600px)').matches; // dort sind Suchen, Gestalten, Seite hinzufügen und Exportieren nur hier
  openMenu($('#moreBtn'), [
    ...(small ? [
      { label: 'Im Notizbuch suchen', run: () => showPanel('suchen') },
      { label: 'Gestalten', run: () => showPanel('gestalten') },
      { label: 'Seitenübersicht', run: openPages },
      { label: 'Seite hinzufügen …', run: () => openNbDlg('add', nb()) },
      { label: 'Exportieren …', run: () => exportMenu($('#moreBtn')) }, // pdf.js
      { sep: true }
    ] : []),
    { label: 'Stift und Werkzeuge erklärt', run: () => showPanel('schreiben') },
    { label: 'Mit Claude/ChatGPT verbinden …', run: () => openConnect() }, // konto.js
    { label: 'Handschrift dieser Seite löschen', run: () => $('#clearInk').click() },
    { sep: true },
    { label: 'Konto und Einstellungen', run: () => openAccount() },
    { label: 'Seite löschen', danger: true, run: deletePage }
  ], null, 'more');
}
function setZoom(z) {
  ui.zoom = Math.max(0.6, Math.min(2, Math.round(z * 10) / 10));
  document.documentElement.style.setProperty('--zoom', ui.zoom);
  saveUI();
}
function setStatus(t) { $('#statusText').textContent = t; $('#libStatusText').textContent = t; }
let toastTimer;
// action: { label, run } zeigt einen Knopf im Hinweis, z. B. „Rückgängig“
// Beim Ausblenden bleibt der Inhalt stehen (auch der Knopf), damit nichts mitten im Ausblenden umspringt.
function toast(msg, warn, action) {
  const t = $('#toast');
  t.textContent = msg; t.classList.toggle('warn', !!warn);
  t.classList.toggle('act', !!action);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = action.label;
    b.onclick = () => { clearTimeout(toastTimer); t.classList.remove('on'); action.run(); };
    t.append(' ', b);
  }
  t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), action ? 6000 : 3200);
}
function downloadBlob(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000); // große Dateien brauchen einen Moment
}
const download = (name, text) => downloadBlob(name, new Blob([text], { type: 'application/json' }));
function openPaste() {
  closeDrawers(); closeMenu();
  const fromLib = libOpen(); // aus der Bibliothek gibt es nur „Als neues Notizbuch“
  $('#pasteDlg [value="add"]').hidden = fromLib;
  $('#pasteDlg [value="new"]').classList.toggle('primary', fromLib);
  $('#pasteReplace').closest('label').hidden = fromLib;
  $('#copyPrompt').textContent = 'Anleitung für eine andere KI kopieren';
  openDlg($('#pasteDlg')); $('#pasteText').focus();
}

document.addEventListener('click', e => {
  const t = e.target.closest('button, a');
  if (!t) return;
  if (t.dataset.tool) { closePages(); setTool(t.dataset.tool); }
  else if (t.dataset.sel) selAction(t.dataset.sel);
  else if (t.dataset.color) pickColor(t);
  else if (t.dataset.wi) pickWidth(t);
  else if (t.dataset.showPanel) togglePanel(t.dataset.showPanel); // nicht data-open: das nutzen die Notizbücher in der Bibliothek
  else if (t.dataset.goto) { e.preventDefault(); scrollToPage(t.dataset.goto, t.dataset.block, t.dataset.text); }
  else if (t.dataset.src) openSource(t.dataset.src, t.dataset.q); // xbu.js
  else if (t.dataset.layout) setLayout(t.dataset.layout);
  else if (t.dataset.scope) { layoutAll = t.dataset.scope === 'all'; $$('[data-scope]').forEach(b => b.setAttribute('aria-pressed', String(b === t))); syncPageControls(); }
  else if (t.dataset.pen) { ui.pen = t.dataset.pen; syncPenSettings(); saveUI(); }
  else if (t.id === 'toolOpts') toolMenu();
  else if (t.dataset.card) {
    const dir = +t.dataset.card;
    ui.cardIdx += dir; ui.cardBack = false; renderCards();
    play($('#flip'), [{ opacity: 0, transform: `translateX(${dir * 16}px)` }, { opacity: 1, transform: 'none' }], 260);
  }
  else if (t.id === 'flip') flipCard(t);
});
$('#undo').onclick = undo;
$('#redo').onclick = redo;
$('#zoomIn').onclick = () => setZoom(ui.zoom + 0.1);
$('#zoomOut').onclick = () => setZoom(ui.zoom - 0.1);
$('#navBtn').onclick = toggleSide;
$('#moreBtn').onclick = moreMenu;
$('#addPageBtn').onclick = () => openNbDlg('add', nb()); // Papier antippen fügt die Seite ein (library.js)
$('#scrim').onclick = closeDrawers;
$('#penOnly').onchange = e => { ui.penOnly = e.target.checked; applyTouchMode(); saveUI(); };
$('#searchIn').oninput = e => search(e.target.value);
$('#autoTape').onchange = () => { autoTape(); syncPageControls(); }; // ohne Fachbegriffe springt der Schalter zurück
$('#addBox').onclick = addBox;
$('#copyPrompt').onclick = async e => { // Rückmeldung im Knopf: Ein Hinweis läge hinter dem Fenster
  const b = e.currentTarget, t = $('#pasteText');
  try { await navigator.clipboard.writeText(CLAUDE_PROMPT); b.textContent = 'Kopiert. Jetzt in deine KI einfügen und das Skript anhängen.'; }
  catch (x) {
    if (t.value.trim() && t.value !== CLAUDE_PROMPT) { b.textContent = 'Kopieren nicht erlaubt. Leere das Feld und tippe noch einmal, dann steht der Text darin.'; return; }
    t.value = CLAUDE_PROMPT; t.focus(); t.select();
    b.textContent = 'Kopieren nicht erlaubt. Der Text ist im Feld markiert.';
  }
};
// Die Knöpfe im Formular schließen mit derselben Bewegung wie Esc; ihr value landet wie bei method="dialog" in returnValue
$('#pasteDlg form').addEventListener('submit', e => { e.preventDefault(); closeDlg($('#pasteDlg'), e.submitter?.value ?? ''); });
$('#pasteDlg').addEventListener('close', () => {
  const v = $('#pasteDlg').returnValue;
  const text = $('#pasteText').value;
  if (v !== 'add' && v !== 'new') return;
  if (text.startsWith('Gestalte mein Skript als Lernbuch')) { toast('Das ist die Anleitung für Claude, nicht seine Antwort.', true); return; }
  const res = parseInput(text, 'Eingefügt');
  if (!res) return;
  insertPages(res, v === 'new', $('#pasteReplace').checked);
  $('#pasteText').value = '';
});
$('#fileIn').onchange = e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  if (/\.(md|markdown|json)$/i.test(f.name)) importFile(f); // Formate von xnotes: werden direkt zu Seiten
  else addSource(f); // xbu.js: PDF, Folien, Fotos und Text werden Quellen
};
function addPage(tpl) { // hinter der aktuellen Seite
  const n = nb(), to = n.pages.slice();
  to.splice(n.pages.findIndex(x => x.id === ui.currentPage) + 1, 0, blankPage('', tpl));
  pageStep([[n, to]]);
}
function deletePage() {
  if (editing) finishText();
  const p = pageById(ui.currentPage);
  if (p) deletePages([p]);
}
function deletePages(list) {
  const n = nb(), p = list[0];
  const name = list.length > 1 ? list.length + ' Seiten' : hasTitle(p) ? `Seite „${plain(p.title)}“` : pageName(p, n.pages.indexOf(p));
  // Der Verlauf hält nur bis zum Neuladen, darum bei Seiten mit Inhalt weiter nachfragen
  if (!list.every(pageEmpty) && !confirm(name + ' samt Handschrift löschen?')) return false;
  const e = pageStep([[n, n.pages.filter(x => !list.includes(x))]]);
  if (e.fill && confirm('Das Notizbuch ist jetzt leer. In den Papierkorb legen?')) trashItems([n]);
  else stepToast(name + ' gelöscht.', e);
  return true;
}
// Hinweis mit „Rückgängig“ für genau diesen Schritt, auch wenn inzwischen weitergeschrieben oder ein anderes Notizbuch geöffnet wurde
function stepToast(msg, e) {
  toast(msg, false, {
    label: 'Rückgängig', run: () => {
      if (undoStack.at(-1) === e) { undo(); return; }
      if (redoStack.includes(e) || !store.notebooks.includes(e.home)) return; // schon zurückgenommen oder Konto gewechselt
      const k = undoStack.indexOf(e);
      if (k >= 0) { undoStack.splice(k, 1); updateUndo(); }
      runPages(e, true);
    }
  });
}
$('#clearInk').onclick = () => {
  const p = pageById(ui.currentPage);
  if (!p || (!p.ink.length && !p.tapes.length)) return;
  const before = snapshot(p.id);
  p.ink = []; p.tapes = [];
  renderPage(p.id); commit(p.id, before);
  toast('Handschrift gelöscht. Rückgängig ist möglich.');
};
document.addEventListener('keydown', e => {
  if (e.target.closest('input:not([type="checkbox"]), textarea')) return; // ein Schalter behält den Fokus, die Kürzel gelten trotzdem
  if (libOpen() || $('#start').hidden === false || $('dialog[open]')) return; // Kürzel gelten nur im Notizbuch (die Bibliothek hat eigene), nicht hinter einem Fenster
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if (pagesOpen()) { if (!mod && !e.defaultPrevented) pagesKey(e); } // seiten.js; im Menü gelten dessen Tasten
  else if (!mod && !e.altKey) {
    const k = { p: 'pen', m: 'marker', e: 'eraser', k: 'tape', l: 'lasso', t: 'text', r: 'laser' }[e.key.toLowerCase()];
    if (k) setTool(k);
    if (e.key === 'Escape' && !e.defaultPrevented) { closeDrawers(); clearSel(); if (ui.panel) showPanel(''); } // Esc im Menü schließt nur das Menü
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); selAction('del'); }
  }
});
for (const k of ['shapes', 'circle', 'scribble']) $(`#${k}On`).onchange = e => { ui[k] = e.target.checked; saveUI(); };
$('#paperBtn').onclick = () => { closeDrawers(); openNbDlg('page', nb()); };
$('#nbMenuBtn').onclick = e => itemMenu('nb:' + store.current, e.currentTarget, null, true); // library.js, dasselbe Menü wie am Namen im Tab

/* Alles neu zeichnen, z. B. nach dem Wechsel des Kontos oder neuen Daten aus der Cloud */
function renderAll() {
  const cur = store.notebooks.find(n => n.id === store.current);
  if (!cur || cur.trashed) store.current = null; // offenes Notizbuch gelöscht oder im Papierkorb: zurück in die Bibliothek
  syncPenSettings();
  syncNav();
  setZoom(ui.zoom);
  clearSel();
  renderBook();
  syncPageControls();
  updateUndo();
  applyView();
}
