/* xnotes – Prototyp der ersten Version
   Ablauf: Skript (Markdown von Claude) einfügen → gestaltete Seiten → mit dem Stift darauf schreiben.
   Grundentscheidungen aus dem Konzept:
   1. Seiten bleiben editierbar: Sie sind Blöcke (Text, Kasten, Tabelle …), kein Bild.
   2. Handschrift hängt am Inhalt: Jeder Strich ist an einem Block verankert, gemessen in Blockbreiten.
      Wird die Seite neu gestaltet, wandert er mit seinem Block. */
'use strict';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const KEY = 'xnotes:v1';
const COLORS = ['#1F1D24', '#1F4FBF', '#C62828', '#5B2A6E', '#2E7D4F'];
const MARKERS = ['#FFD640', '#7FE0A0', '#FF9EC4', '#8EC9FF', '#FFB36B'];
const BLOCK_TYPES = ['text', 'heading', 'callout', 'list', 'table', 'code', 'exercise'];

/* ---------- Zustand ---------- */
const ui = {
  mode: 'schreiben',
  tool: 'pen',
  pen: 'fueller',
  size: 1,
  color: COLORS[0],
  marker: MARKERS[0],
  penOnly: true, // Stift und Maus zeichnen, Finger scrollen; umschaltbar
  zoom: 1,
  currentPage: null,
  cardIdx: 0,
  cardBack: false
};
let store = load();
const undoStack = [];
const redoStack = [];

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.notebooks) && s.notebooks.length) {
      s.notebooks.forEach(normNotebook);
      Object.assign(ui, s.ui || {});
      return s;
    }
  } catch (e) { /* neu anfangen */ }
  const nb = normNotebook(window.XNOTES_SAMPLE());
  return { notebooks: [nb], current: nb.id };
}
let saveTimer;
function save() {
  setStatus('Speichert …');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const { penOnly, pen, size, zoom, mode } = ui;
      store.ui = { penOnly, pen, size, zoom, mode };
      localStorage.setItem(KEY, JSON.stringify(store));
      setStatus('Lokal gespeichert');
    } catch (e) {
      setStatus('Nicht gespeichert');
      toast('Speichern fehlgeschlagen. Ist der Speicher voll? Exportiere das Notizbuch.', true);
    }
  }, 350);
}
const nb = () => store.notebooks.find(n => n.id === store.current) || store.notebooks[0];
const pageById = id => nb().pages.find(p => p.id === id);

/* ---------- Format prüfen und ergänzen ---------- */
function normNotebook(n) {
  n.id = n.id || uid();
  n.title = String(n.title || 'Notizbuch');
  n.pages = (Array.isArray(n.pages) ? n.pages : []).map(normPage);
  if (!n.pages.length) n.pages.push(blankPage());
  return n;
}
function normPage(p) {
  p = p || {};
  const blocks = (Array.isArray(p.blocks) ? p.blocks : []).map(normBlock).filter(Boolean);
  return {
    id: p.id || uid(),
    chapter: String(p.chapter || ''),
    title: String(p.title || 'Ohne Titel'),
    layout: p.layout === 'zettel' ? 'zettel' : 'buch',
    blank: !!p.blank || !blocks.length,
    blocks,
    ink: (Array.isArray(p.ink) ? p.ink : []).filter(s => s && Array.isArray(s.pts) && s.pts.length),
    tapes: (Array.isArray(p.tapes) ? p.tapes : []).filter(t => t && t.w > 0 && t.h > 0)
  };
}
function normBlock(b) {
  if (!b || typeof b !== 'object') return null;
  const type = BLOCK_TYPES.includes(b.type) ? b.type : 'text';
  const o = { id: String(b.id || uid()), type };
  if (type === 'list') { o.items = (b.items || []).map(String); o.ordered = !!b.ordered; }
  else if (type === 'table') { o.head = (b.head || []).map(String); o.rows = (b.rows || []).map(r => (r || []).map(String)); }
  else {
    o.text = String(b.text ?? '');
    if (type === 'heading') o.level = b.level === 2 ? 2 : 3;
    if (type === 'callout') o.title = String(b.title || 'Merke');
    if (type === 'exercise') o.lines = Math.max(1, Math.min(12, +b.lines || 3));
  }
  return o;
}
function blankPage(title = 'Leere Seite') {
  return { id: uid(), chapter: '', title, layout: 'buch', blank: true, blocks: [], ink: [], tapes: [] };
}

/* ---------- Seiten darstellen ---------- */
function inline(s) {
  const codes = [];
  let h = esc(s).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/==([^=]+)==/g, '<mark>$1</mark>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return h.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}
function blockHTML(b) {
  const a = `class="blk %" data-b="${esc(b.id)}"`;
  switch (b.type) {
    case 'heading': return `<div ${a.replace('%', 'h h' + b.level)} role="heading" aria-level="${b.level}">${inline(b.text)}</div>`;
    case 'callout': return `<div ${a.replace('%', 'callout')}><div class="ct">${inline(b.title)}</div><div>${inline(b.text)}</div></div>`;
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul';
      return `<${tag} ${a.replace('%', 'lst')}>${b.items.map(i => `<li>${inline(i)}</li>`).join('')}</${tag}>`;
    }
    case 'table': return `<table ${a.replace('%', 'tbl')}>${b.head.length ? `<thead><tr>${b.head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead>` : ''}<tbody>${b.rows.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    case 'code': return `<pre ${a.replace('%', 'code')}>${esc(b.text)}</pre>`;
    case 'exercise': return `<div ${a.replace('%', 'ex')}><p class="ex-q"><b>Übung</b> ${inline(b.text)}</p><div class="ex-lines" style="--n:${b.lines}"></div></div>`;
    default: return `<p ${a.replace('%', 'txt')}>${inline(b.text)}</p>`;
  }
}
function pageHTML(p, i) {
  const head = `${p.chapter ? `<div class="pchap">${inline(p.chapter)}</div>` : ''}<h1 class="blk" data-b="_t">${inline(p.title)}</h1>`;
  return `<section class="page" data-p="${esc(p.id)}" id="page-${esc(p.id)}" aria-label="Seite ${i + 1}: ${esc(p.title)}">
    ${p.blank ? '<div class="blank-lines"></div>' : ''}
    <div class="page-body ${p.layout}">${head}${p.blocks.map(blockHTML).join('')}</div>
    <div class="tapes"></div>
    <svg class="ink" aria-hidden="true"><g class="mk"></g><g class="pn"></g><g class="lv"></g></svg>
    <div class="pnum">${i + 1}</div>
  </section>`;
}

const book = $('#book');
const ro = new ResizeObserver(entries => entries.forEach(e => renderOverlay(e.target)));
function renderBook() {
  ro.disconnect();
  book.innerHTML = nb().pages.map(pageHTML).join('');
  $$('.page', book).forEach(el => { ro.observe(el); renderOverlay(el); });
  renderSide();
  updateCrumb();
  trackPage();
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
function strokeEl(s, absPts, widthPx) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  el.setAttribute('d', strokeD(absPts));
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', s.color);
  el.setAttribute('stroke-width', Math.max(0.6, widthPx).toFixed(2));
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('stroke-linecap', s.tool === 'marker' ? 'butt' : 'round');
  if (s.tool === 'marker') el.setAttribute('stroke-opacity', '0.45');
  return el;
}

function renderOverlay(pageEl) {
  const p = pageById(pageEl.dataset.p);
  if (!p) return;
  const rects = blockRects(pageEl);
  const W = rects._page.w, H = rects._page.h;
  const svg = $('svg.ink', pageEl);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const mk = $('.mk', svg), pn = $('.pn', svg);
  mk.replaceChildren(); pn.replaceChildren();
  pageEl._abs = [];
  for (const s of p.ink) {
    const r = rectFor(rects, s.b);
    const abs = s.pts.map(([x, y]) => [r.x + x * r.w, r.y + y * r.w]);
    pageEl._abs.push({ id: s.id, pts: abs, w: s.w * r.w });
    (s.tool === 'marker' ? mk : pn).appendChild(strokeEl(s, abs, s.w * r.w));
  }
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
  undoStack.push({ nb: store.current, pid, before, after });
  if (undoStack.length > 150) undoStack.shift();
  redoStack.length = 0;
  updateUndo();
  save();
}
function applySnap(entry, which) {
  if (store.current !== entry.nb) { store.current = entry.nb; renderBook(); }
  const n = nb();
  const i = n.pages.findIndex(p => p.id === entry.pid);
  if (i < 0) return;
  n.pages[i] = JSON.parse(entry[which]);
  renderPage(entry.pid);
  if (entry.pid === ui.currentPage) syncPageControls();
  save();
}
function undo() { const e = undoStack.pop(); if (!e) return; redoStack.push(e); applySnap(e, 'before'); updateUndo(); }
function redo() { const e = redoStack.pop(); if (!e) return; undoStack.push(e); applySnap(e, 'after'); updateUndo(); }
function updateUndo() { $('#undo').disabled = !undoStack.length; $('#redo').disabled = !redoStack.length; }

/* ---------- Zeichnen ---------- */
let g = null; // laufende Geste

function localPt(pageEl, e) {
  const r = pageEl.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top, e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5];
}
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
  if (!pageEl || e.button > 0) return;
  if (e.pointerType === 'touch' && ui.penOnly) return; // Finger scrollt
  e.preventDefault();
  pageEl.setPointerCapture(e.pointerId);
  const pid = pageEl.dataset.p;
  const pt = localPt(pageEl, e);
  g = { pageEl, pid, id: e.pointerId, pts: [pt], start: pt, moved: false, before: snapshot(pid), tool: ui.tool, tapeHit: tapeAt(pageEl, pt[0], pt[1]), t0: performance.now() };
  setCurrentPage(pid);
  if (g.tool === 'eraser') eraseAt(g, pt);
  if (g.tool === 'tape') {
    g.rect = document.createElement('div');
    g.rect.className = 'tape';
    $('.tapes', pageEl).appendChild(g.rect);
  }
});

book.addEventListener('pointermove', e => {
  if (!g || e.pointerId !== g.id) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of evs.length ? evs : [e]) {
    const pt = localPt(g.pageEl, ev);
    const last = g.pts[g.pts.length - 1];
    if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 0.8) continue;
    g.pts.push(pt);
    if (!g.moved && Math.hypot(pt[0] - g.start[0], pt[1] - g.start[1]) > 6) g.moved = true;
    if (g.tool === 'eraser') eraseAt(g, pt);
  }
  if (g.tool === 'pen' || g.tool === 'marker') drawLive();
  if (g.tool === 'tape') {
    const b = bbox([g.start, g.pts[g.pts.length - 1]]);
    Object.assign(g.rect.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
  }
});

function endGesture(e, cancelled) {
  if (!g || e.pointerId !== g.id) return;
  const { pageEl, pid, tool } = g;
  const p = pageById(pid);
  $('.lv', pageEl).replaceChildren();
  const isTap = !g.moved && performance.now() - g.t0 < 400;
  if (!cancelled && p) {
    if (isTap && g.tapeHit && tool !== 'eraser') {
      const t = p.tapes.find(t => t.id === g.tapeHit);
      if (t) { t.open = !t.open; renderOverlay(pageEl); save(); }
      g.skipCommit = true; // Aufdecken ist kein Rückgängig-Schritt
    } else if (tool === 'pen' || tool === 'marker') {
      addStroke(p, pageEl, g.pts, tool);
    } else if (tool === 'tape') {
      const b = bbox([g.start, g.pts[g.pts.length - 1]]);
      if (b.w > 10 && b.h > 6) addTape(p, pageEl, b);
    }
    if (!g.skipCommit && (tool !== 'eraser' || g.erased)) commit(pid, g.before);
  }
  if (g.rect) g.rect.remove();
  if (tool === 'tape' || tool === 'eraser') renderOverlay(pageEl);
  g = null;
}
book.addEventListener('pointerup', e => endGesture(e, false));
book.addEventListener('pointercancel', e => endGesture(e, true));

// Safari: Apple Pencil soll nicht scrollen, wenn Finger scrollen dürfen
book.addEventListener('touchstart', e => {
  if ([...e.touches].some(t => t.touchType === 'stylus') && e.target.closest('.page')) e.preventDefault();
}, { passive: false });

function penWidthPx() {
  const base = ui.tool === 'marker' ? 16 : 2.4;
  return base * ui.size;
}
function liveWidth(pts) {
  if (ui.tool === 'marker' || ui.pen === 'kuli') return penWidthPx();
  const avg = pts.reduce((s, p) => s + p[2], 0) / pts.length;
  return penWidthPx() * (0.55 + avg * 0.9);
}
function drawLive() {
  const lv = $('.lv', g.pageEl);
  const s = { tool: g.tool, color: g.tool === 'marker' ? ui.marker : ui.color };
  const pageW = g.pageEl.getBoundingClientRect().width;
  const el = strokeEl(s, g.pts, liveWidth(g.pts) * pageW / 760);
  if (g.tool === 'marker') el.style.mixBlendMode = 'multiply';
  lv.replaceChildren(el);
}
function addStroke(p, pageEl, pts, tool) {
  const rects = blockRects(pageEl);
  const b = anchorFor(p, rects, bbox(pts));
  const r = rectFor(rects, b);
  const pageW = rects._page.w;
  const wPx = liveWidth(pts) * pageW / 760;
  p.ink.push({
    id: uid(), b, tool,
    color: tool === 'marker' ? ui.marker : ui.color,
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
function eraseAt(gs, [x, y]) {
  const p = pageById(gs.pid);
  const R = 9;
  const hit = new Set();
  for (const s of gs.pageEl._abs || []) {
    const P = s.pts;
    for (let i = 0; i < P.length; i++) {
      const d = i ? segDist(x, y, P[i - 1], P[i]) : Math.hypot(x - P[0][0], y - P[0][1]);
      if (d < R + s.w / 2) { hit.add(s.id); break; }
    }
  }
  const tape = tapeAt(gs.pageEl, x, y);
  if (!hit.size && !tape) return;
  p.ink = p.ink.filter(s => !hit.has(s.id));
  if (tape) p.tapes = p.tapes.filter(t => t.id !== tape);
  gs.erased = true;
  renderOverlay(gs.pageEl);
}

/* ---------- Gestalten: Seite umbauen, Handschrift bleibt ---------- */
function blockText(b) {
  if (!b) return '';
  if (b.type === 'list') return b.items.join(' ');
  if (b.type === 'table') return [b.head, ...b.rows].flat().join(' ');
  if (b.type === 'callout') return b.title + ' ' + b.text;
  return b.text || '';
}
const plain = s => String(s).replace(/[`*=]/g, '').replace(/\s+/g, ' ').trim();

/* Ersetzt eine Seite durch eine neu gestaltete Fassung. Striche und Klebeband wandern zum ähnlichsten neuen Block. */
function replacePage(oldP, newP) {
  const map = {};
  oldP.blocks.forEach((ob, oi) => {
    let best = '_t', score = -1;
    newP.blocks.forEach((nbk, ni) => {
      const a = plain(blockText(ob)).toLowerCase(), c = plain(blockText(nbk)).toLowerCase();
      let s = 1 / (1 + Math.abs(oi - ni));
      if (ob.type === nbk.type) s += 2;
      if (a && c && a.slice(0, 40) === c.slice(0, 40)) s += 4;
      else if (a && c && (c.includes(a.slice(0, 24)) || a.includes(c.slice(0, 24)))) s += 2;
      if (s > score) { score = s; best = nbk.id; }
    });
    map[ob.id] = best;
  });
  const move = o => ({ ...o, b: o.b === '_t' || o.b === '_page' ? o.b : (map[o.b] || '_t') });
  newP.id = oldP.id;
  newP.ink = [...oldP.ink.map(move), ...newP.ink];
  newP.tapes = [...oldP.tapes.map(move), ...newP.tapes];
  newP.blank = !newP.blocks.length;
  return newP;
}

function setLayout(layout) {
  const p = pageById(ui.currentPage);
  if (!p || p.layout === layout) return;
  const before = snapshot(p.id);
  p.layout = layout;
  renderPage(p.id);
  commit(p.id, before);
  syncPageControls();
  toast(layout === 'zettel' ? 'Als Lernzettel gestaltet. Deine Notizen sind mitgewandert.' : 'Als Lernbuch gestaltet.');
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
  p.blank = false;
  renderPage(p.id);
  commit(p.id, before);
  renderSide();
  toast('Kasten eingefügt. Die Notizen darunter sind mitgerückt.');
}

/* ---------- Markdown → Seiten ---------- */
function mdToPages(md, fallbackTitle) {
  const L = md.replace(/\r\n?/g, '\n').split('\n');
  const pages = [];
  let page = null, chapter = '';
  const para = [];
  // Inhalt vor der ersten ##-Überschrift bekommt eine eigene Seite mit dem Kapitel als Titel
  const ensure = () => { if (!page) { page = { id: uid(), chapter: '', title: chapter || fallbackTitle || 'Ohne Titel', layout: 'buch', blocks: [], ink: [], tapes: [] }; pages.push(page); } };
  const push = b => { ensure(); b.id = uid(); page.blocks.push(b); };
  const flush = () => { if (para.length) { push({ type: 'text', text: para.join(' ') }); para.length = 0; } };
  let i = 0, m;
  while (i < L.length) {
    const l = L[i];
    if (/^\s*$/.test(l)) { flush(); i++; continue; }
    if ((m = l.match(/^#\s+(.+)/))) { flush(); chapter = m[1].trim(); page = null; i++; continue; }
    if ((m = l.match(/^##\s+(.+)/))) { flush(); page = { id: uid(), chapter, title: m[1].trim(), layout: 'buch', blocks: [], ink: [], tapes: [] }; pages.push(page); i++; continue; }
    if ((m = l.match(/^#{3,6}\s+(.+)/))) { flush(); push({ type: 'heading', level: 3, text: m[1].trim() }); i++; continue; }
    if (/^\s*```/.test(l)) {
      flush(); const buf = []; i++;
      while (i < L.length && !/^\s*```/.test(L[i])) buf.push(L[i++]);
      i++; push({ type: 'code', text: buf.join('\n') }); continue;
    }
    if (/^\s*>/.test(l)) {
      flush(); const buf = [];
      while (i < L.length && /^\s*>/.test(L[i])) buf.push(L[i++].replace(/^\s*>\s?/, ''));
      let text = buf.join(' ').trim(), title = 'Merke';
      const t = text.match(/^\*\*([^*]+?):?\*\*:?\s*(.*)$/);
      if (t) { title = t[1].replace(/:$/, ''); text = t[2]; }
      push({ type: 'callout', title, text }); continue;
    }
    if (/^\s*\|/.test(l)) {
      flush(); const rows = [];
      while (i < L.length && /^\s*\|/.test(L[i])) {
        const row = L[i++].trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
        if (row.every(c => /^:?-{2,}:?$/.test(c))) continue;
        rows.push(row);
      }
      push({ type: 'table', head: rows.shift() || [], rows }); continue;
    }
    if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
      flush(); const items = []; const ordered = /^\s*\d/.test(l);
      while (i < L.length && /^\s*([-*+]|\d+[.)])\s+/.test(L[i])) items.push(L[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, ''));
      push({ type: 'list', ordered, items }); continue;
    }
    if ((m = l.match(/^\s*(Übung|Aufgabe)\s*(?:\((\d+)\))?\s*:\s*(.+)/i))) {
      flush(); push({ type: 'exercise', text: m[3].trim(), lines: m[2] ? +m[2] : 4 }); i++; continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { flush(); i++; continue; }
    para.push(l.trim()); i++;
  }
  flush();
  return pages.map(normPage);
}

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
  if (asNew) {
    const n = normNotebook({ id: uid(), title: res.title || 'Neues Notizbuch', pages: res.pages });
    store.notebooks.push(n);
    store.current = n.id;
    undoStack.length = redoStack.length = 0; updateUndo();
    renderBook(); save();
    toast(`Notizbuch „${n.title}“ mit ${n.pages.length} Seiten angelegt.`);
    return;
  }
  const n = nb();
  let added = 0, replaced = 0, firstId = null;
  // Eine leere Startseite ohne Notizen wird ersetzt statt stehen zu bleiben
  if (n.pages.length === 1 && n.pages[0].blank && !n.pages[0].ink.length) n.pages = [];
  for (const np of res.pages) {
    const idx = replaceSame ? n.pages.findIndex(p => plain(p.title).toLowerCase() === plain(np.title).toLowerCase()) : -1;
    if (idx >= 0) {
      const before = JSON.stringify(n.pages[idx]);
      n.pages[idx] = replacePage(n.pages[idx], np);
      undoStack.push({ nb: n.id, pid: n.pages[idx].id, before, after: JSON.stringify(n.pages[idx]) });
      replaced++; firstId = firstId || n.pages[idx].id;
    } else { n.pages.push(np); added++; firstId = firstId || np.id; }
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

Regeln: Folien zu zusammenhängenden Erklärungen umbauen, nichts erfinden, Fachbegriffe markieren, pro Seite mindestens einen Merke-Kasten und eine Übung. Wenn ich eine bestehende Seite verbessern lasse, behalte den Seitentitel exakt bei, dann ersetzt xnotes die Seite und meine Handschrift bleibt erhalten.

Hier ist mein Skript:
`;

/* ---------- Seitenleiste, Suche, Karteikarten ---------- */
function renderSide() {
  const n = nb();
  $('#nbList').innerHTML = store.notebooks.map(x => `<button data-nb="${esc(x.id)}" aria-current="${x.id === n.id}">${esc(x.title)}</button>`).join('');
  let chap = null, html = '';
  n.pages.forEach((p, i) => {
    if (p.chapter && p.chapter !== chap) { html += `<div class="chap">${esc(plain(p.chapter))}</div>`; }
    chap = p.chapter;
    html += `<a href="#page-${esc(p.id)}" data-goto="${esc(p.id)}" aria-current="${p.id === ui.currentPage}"><span>${esc(plain(p.title))}</span><span>${i + 1}</span></a>`;
  });
  $('#toc').innerHTML = html;
  renderCards();
}
function updateCrumb() { $('#crumb').textContent = nb().title + ' · ' + nb().pages.length + ' Seiten'; }

function scrollToPage(pid, blockId) {
  const el = $(`.page[data-p="${CSS.escape(pid)}"]`, book);
  if (!el) return;
  const target = blockId ? $(`.blk[data-b="${CSS.escape(blockId)}"]`, el) : el;
  target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: blockId ? 'center' : 'start' });
  if (blockId) { target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash'); }
  setCurrentPage(pid);
  closeDrawers();
}

function search(q) {
  const out = $('#searchOut');
  q = q.trim().toLowerCase();
  if (q.length < 2) { out.innerHTML = ''; return; }
  const hits = [];
  nb().pages.forEach(p => {
    if (plain(p.title).toLowerCase().includes(q)) hits.push({ p, b: null, text: plain(p.title) });
    p.blocks.forEach(b => { const t = plain(blockText(b)); if (t.toLowerCase().includes(q)) hits.push({ p, b: b.id, text: t }); });
  });
  if (!hits.length) { out.innerHTML = '<p class="muted small">Nichts gefunden.</p>'; return; }
  out.innerHTML = hits.slice(0, 30).map(h => {
    const i = h.text.toLowerCase().indexOf(q);
    const s = Math.max(0, i - 40);
    const snip = (s ? '…' : '') + esc(h.text.slice(s, i)) + '<mark>' + esc(h.text.slice(i, i + q.length)) + '</mark>' + esc(h.text.slice(i + q.length, i + q.length + 60)) + '…';
    return `<button data-goto="${esc(h.p.id)}" data-block="${esc(h.b || '')}"><b>${esc(plain(h.p.title))}</b><span>${snip}</span></button>`;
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
  if (!cards.length) { box.innerHTML = '<p class="muted small">Noch keine Merke-Kästen in diesem Notizbuch.</p>'; return; }
  ui.cardIdx = ((ui.cardIdx % cards.length) + cards.length) % cards.length;
  const c = cards[ui.cardIdx];
  box.innerHTML = `<button class="flashcard ${ui.cardBack ? 'back' : ''}" id="flip" aria-label="Karte umdrehen">
      ${ui.cardBack ? `<small>${esc(plain(c.b.title))}</small><span>${inline(c.b.text)}</span>` : `<small>${esc(plain(c.p.chapter || 'Frage'))}</small><strong>${esc(plain(c.p.title))}: Was musst du dir merken?</strong>`}
    </button>
    <div class="card-nav"><button class="chip" data-card="-1" aria-label="Vorherige Karte">←</button><span>${ui.cardIdx + 1} / ${cards.length}</span><button class="chip" data-card="1" aria-label="Nächste Karte">→</button></div>`;
}

/* ---------- aktuelle Seite ---------- */
function setCurrentPage(pid) {
  if (ui.currentPage === pid) return;
  ui.currentPage = pid;
  syncPageControls();
  $$('#toc a').forEach(a => a.setAttribute('aria-current', String(a.dataset.goto === pid)));
}
function syncPageControls() {
  const p = pageById(ui.currentPage);
  const pages = nb().pages;
  $('#pageNo').textContent = p ? `S. ${pages.indexOf(p) + 1} / ${pages.length}` : '–';
  $$('[data-layout]').forEach(b => b.setAttribute('aria-pressed', String(!!p && p.layout === b.dataset.layout)));
  const auto = p && p.tapes.some(t => t.auto);
  $('#autoTape strong').textContent = auto ? 'Abfrage beenden' : 'Abfrage vorbereiten';
  $('#autoTape span').textContent = auto ? 'Klebeband der Abfrage entfernen' : 'Klebeband über alle Fachbegriffe';
}
let trackRaf;
function trackPage() {
  cancelAnimationFrame(trackRaf);
  trackRaf = requestAnimationFrame(() => {
    const mid = book.getBoundingClientRect().top + book.clientHeight * 0.35;
    let cur = null;
    for (const el of $$('.page', book)) { if (el.getBoundingClientRect().top <= mid) cur = el; else break; }
    cur = cur || $('.page', book);
    if (cur) setCurrentPage(cur.dataset.p);
  });
}
book.addEventListener('scroll', trackPage, { passive: true });

/* ---------- Bedienung ---------- */
function setTool(t) {
  ui.tool = t;
  document.body.className = document.body.className.replace(/\bt-\w+/g, '').trim() + ' t-' + t;
  applyTouchMode();
  $$('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
  renderSwatches();
}
function applyTouchMode() { document.body.classList.toggle('finger-draw', !ui.penOnly); }
function renderSwatches() {
  const list = ui.tool === 'marker' ? MARKERS : COLORS;
  const cur = ui.tool === 'marker' ? ui.marker : ui.color;
  $('#swatches').innerHTML = list.map(c => `<button class="sw" style="--c:${c}" data-color="${c}" aria-pressed="${c === cur}" aria-label="Farbe ${c}"></button>`).join('');
}
function setMode(m) {
  const narrow = matchMedia('(max-width: 900px)').matches;
  if (narrow && ui.mode === m && $('#panel').classList.contains('open')) { closeDrawers(); return; }
  ui.mode = m;
  $$('.modes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  $$('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== m; });
  if (narrow) { $('#panel').classList.add('open'); $('#scrim').classList.add('on'); }
  save();
}
function closeDrawers() {
  $('#side').classList.remove('open'); $('#panel').classList.remove('open'); $('#scrim').classList.remove('on');
  $('#navBtn').setAttribute('aria-expanded', 'false');
}
function setZoom(z) {
  ui.zoom = Math.max(0.6, Math.min(2, Math.round(z * 10) / 10));
  document.documentElement.style.setProperty('--zoom', ui.zoom);
  save();
}
function setStatus(t) { $('#statusText').textContent = t; }
let toastTimer;
function toast(msg, warn) {
  const t = $('#toast');
  t.textContent = msg; t.classList.toggle('warn', !!warn); t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
}
function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function openPaste() { closeDrawers(); $('#pasteDlg').showModal(); $('#pasteText').focus(); }

document.addEventListener('click', e => {
  const t = e.target.closest('button, a');
  if (!t) return;
  if (t.dataset.tool) setTool(t.dataset.tool);
  else if (t.dataset.color) { if (ui.tool === 'marker') ui.marker = t.dataset.color; else { ui.color = t.dataset.color; if (ui.tool !== 'pen') setTool('pen'); } renderSwatches(); }
  else if (t.dataset.mode) setMode(t.dataset.mode);
  else if (t.dataset.nb) { store.current = t.dataset.nb; ui.currentPage = null; undoStack.length = redoStack.length = 0; updateUndo(); renderBook(); book.scrollTop = 0; save(); closeDrawers(); }
  else if (t.dataset.goto) { e.preventDefault(); scrollToPage(t.dataset.goto, t.dataset.block || null); }
  else if (t.dataset.layout) setLayout(t.dataset.layout);
  else if (t.dataset.pen) { ui.pen = t.dataset.pen; $$('[data-pen]').forEach(b => b.setAttribute('aria-pressed', String(b === t))); save(); }
  else if (t.dataset.size) { ui.size = +t.dataset.size; $$('[data-size]').forEach(b => b.setAttribute('aria-pressed', String(b === t))); save(); }
  else if (t.dataset.card) { ui.cardIdx += +t.dataset.card; ui.cardBack = false; renderCards(); }
  else if (t.id === 'flip') { ui.cardBack = !ui.cardBack; renderCards(); }
});
$('#undo').onclick = undo;
$('#redo').onclick = redo;
$('#zoomIn').onclick = () => setZoom(ui.zoom + 0.1);
$('#zoomOut').onclick = () => setZoom(ui.zoom - 0.1);
$('#navBtn').onclick = () => { const o = !$('#side').classList.contains('open'); closeDrawers(); if (o) { $('#side').classList.add('open'); $('#scrim').classList.add('on'); $('#navBtn').setAttribute('aria-expanded', 'true'); } };
$('#scrim').onclick = closeDrawers;
$('#penOnly').onchange = e => { ui.penOnly = e.target.checked; applyTouchMode(); save(); };
$('#searchIn').oninput = e => search(e.target.value);
$('#autoTape').onclick = autoTape;
$('#addBox').onclick = addBox;
$('#pasteBtn').onclick = openPaste;
$('#pasteBtn2').onclick = openPaste;
$('#copyPrompt').onclick = async () => {
  try { await navigator.clipboard.writeText(CLAUDE_PROMPT); toast('Kopiert. In Claude einfügen und dein Skript anhängen.'); }
  catch (e) { $('#pasteText').value = CLAUDE_PROMPT; openPaste(); toast('Kopieren nicht erlaubt: Der Text steht im Feld zum Markieren.', true); }
};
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
$('#fileIn').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const res = parseInput(await f.text(), f.name.replace(/\.[^.]+$/, ''));
  if (res) insertPages(res, true, false);
};
$('#importIn').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  const res = parseInput(await f.text(), f.name.replace(/\.[^.]+$/, ''));
  if (res) insertPages(res, true, false);
};
$('#exportBtn').onclick = () => {
  const n = nb();
  download(n.title.replace(/[^\wäöüÄÖÜß-]+/g, '_') + '.xnotes.json', JSON.stringify({ format: 'xnotes', version: 1, ...n }, null, 1));
};
$('#newNb').onclick = () => {
  const title = prompt('Name des Notizbuchs:', 'Neues Notizbuch');
  if (!title) return;
  const n = normNotebook({ id: uid(), title: title.trim(), pages: [blankPage('Erste Seite')] });
  store.notebooks.push(n); store.current = n.id;
  undoStack.length = redoStack.length = 0; updateUndo();
  renderBook(); save(); closeDrawers();
  toast('Leeres Notizbuch angelegt. Füge Seiten von Claude ein oder schreib los.');
};
$('#addBlank').onclick = () => {
  const n = nb();
  const p = blankPage('Notizen');
  const i = n.pages.findIndex(x => x.id === ui.currentPage);
  n.pages.splice(i + 1, 0, p);
  renderBook(); save();
  requestAnimationFrame(() => scrollToPage(p.id));
};
$('#delPage').onclick = () => {
  const n = nb();
  const p = pageById(ui.currentPage);
  if (!p || !confirm(`Seite „${plain(p.title)}“ samt Handschrift löschen?`)) return;
  n.pages = n.pages.filter(x => x.id !== p.id);
  if (!n.pages.length) {
    if (store.notebooks.length > 1 && confirm('Das Notizbuch ist jetzt leer. Ganz löschen?')) {
      store.notebooks = store.notebooks.filter(x => x.id !== n.id); store.current = store.notebooks[0].id;
    } else n.pages.push(blankPage());
  }
  ui.currentPage = null;
  undoStack.splice(0, undoStack.length, ...undoStack.filter(u => u.pid !== p.id));
  redoStack.length = 0; updateUndo();
  renderBook(); save();
};
$('#clearInk').onclick = () => {
  const p = pageById(ui.currentPage);
  if (!p || (!p.ink.length && !p.tapes.length)) return;
  const before = snapshot(p.id);
  p.ink = []; p.tapes = [];
  renderPage(p.id); commit(p.id, before);
  toast('Handschrift gelöscht. Rückgängig ist möglich.');
};
document.addEventListener('keydown', e => {
  if (e.target.closest('input, textarea')) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if (!mod && !e.altKey) {
    const k = { p: 'pen', m: 'marker', e: 'eraser', k: 'tape' }[e.key.toLowerCase()];
    if (k) setTool(k);
    if (e.key === 'Escape') closeDrawers();
  }
});

/* ---------- Start ---------- */
$('#penOnly').checked = ui.penOnly;
$$('[data-pen]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pen === ui.pen)));
$$('[data-size]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.size === ui.size)));
setZoom(ui.zoom);
setTool('pen');
setMode(ui.mode || 'schreiben');
closeDrawers();
renderBook();
updateUndo();
document.fonts && document.fonts.ready.then(() => $$('.page', book).forEach(renderOverlay));
