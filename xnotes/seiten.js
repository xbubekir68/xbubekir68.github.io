/* xnotes – Seitenübersicht: alle Seiten des Notizbuchs als Miniaturen
   Liegt über dem Notizbuch (kein Dialog), damit Rückgängig, Menü und Hinweise wie gewohnt darüber funktionieren.
   Jede Miniatur ist die echte Seite (pageHTML, drawInk aus app.js) in klein: Der Inhalt skaliert mit der Seitenbreite. */
'use strict';

const pg = { sel: false, picked: new Set(), from: null }; // Auswahl; from: Lage der losgelassenen Miniatur, von dort gleitet sie an ihren Platz
const pgs = $('#pgs'), pgGrid = $('#pgsGrid'), pgMain = $('#pgsMain');
const pagesOpen = () => !pgs.hidden;
const tileOf = id => $(`.pgt[data-p="${CSS.escape(id)}"]`, pgGrid);
const countPages = k => k === 1 ? '1 Seite' : k + ' Seiten';

function openPages() {
  if (pagesOpen() || nb() === NONE) return;
  if (editing) finishText();
  clearSel(); closeMenu(); closeDrawers();
  pgs.hidden = false; book.inert = true;
  document.body.classList.add('pages-on');
  renderPages();
  const cur = tileOf(ui.currentPage);
  if (cur) { cur.scrollIntoView({ block: 'center' }); $('.pgt-open', cur).focus({ preventScroll: true }); }
  play(pgs, [{ opacity: 0 }, { opacity: 1 }], 180);
  play(pgGrid, [{ transform: 'scale(1.03)' }, { transform: 'none' }], 300);
}
function closePages() {
  if (!pagesOpen()) return;
  dropDrag(); closeMenu(true);
  const inside = pgs.contains(document.activeElement);
  pgs.hidden = true; book.inert = false;
  document.body.classList.remove('pages-on');
  pg.sel = false; pg.picked.clear();
  pgWatch.disconnect(); pgTodo.length = 0; pgGrid.replaceChildren(); // die Miniaturen großer Notizbücher nicht im Speicher halten
  if (inside) $('#pageBtn').focus({ preventScroll: true });
}
// Seite aus der Übersicht öffnen: ohne Scrollweg, sie ist sofort da
function goPage(id) {
  closePages();
  const el = $(`.page[data-p="${CSS.escape(id)}"]`, book);
  if (!el) return;
  el.scrollIntoView({ block: 'start' });
  setCurrentPage(id);
  play(book, [{ opacity: .3, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }], 240);
}

/* ---------- Miniaturen ----------
   Gezeichnet wird, was in Sichtweite kommt, höchstens ein paar Millisekunden je Bild. Unveränderte Kacheln bleiben beim Neuaufbau stehen. */
const pgTodo = [];
let pgRaf = 0;
const pgWatch = new IntersectionObserver(es => {
  for (const e of es) { e.target._near = e.isIntersecting; if (e.isIntersecting) needThumb(e.target); }
}, { root: pgMain, rootMargin: '400px 0px' });
function needThumb(el) {
  if (el._drawn === el._sig || pgTodo.includes(el)) return;
  pgTodo.push(el);
  pgRaf ||= requestAnimationFrame(drawThumbs);
}
function drawThumbs() {
  pgRaf = 0;
  const t0 = performance.now();
  while (pgTodo.length && performance.now() - t0 < 10) {
    const el = pgTodo.shift(), p = pageById(el.dataset.p);
    if (!p || !el.isConnected) continue;
    const box = $('.pgt-box', el);
    box.innerHTML = pageHTML(p, 0);
    box.firstElementChild.removeAttribute('id'); // die id gehört der Seite im Notizbuch
    drawInk([box.firstElementChild]);
    el._drawn = el._sig;
  }
  if (pgTodo.length) pgRaf = requestAnimationFrame(drawThumbs);
}
function newTile(p) {
  const el = document.createElement('div');
  el.className = 'pgt'; el.dataset.p = p.id; el.setAttribute('role', 'listitem');
  el.innerHTML = `<button type="button" class="pgt-open"><span class="pgt-box" aria-hidden="true"></span><span class="pick" aria-hidden="true"></span></button>
    <div class="pgt-cap"><b></b><span></span><button type="button" class="pgt-more" aria-haspopup="menu" aria-expanded="false" title="Mehr"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h.01M12 12h.01M18 12h.01"/></svg></button></div>`;
  return el;
}
function renderPages() {
  if (!pagesOpen()) return;
  const n = nb(), had = document.activeElement, focus = had?.closest('.pgt') && [had.closest('.pgt').dataset.p, had.className];
  const old = new Map([...pgGrid.children].map(el => [el.dataset.p, el])), was = new Map();
  for (const [id, el] of old) was.set(id, el.getBoundingClientRect());
  const top = pgMain.scrollTop;
  for (const id of pg.picked) if (!n.pages.some(p => p.id === id)) pg.picked.delete(id);
  const quer = n.pages.every(p => p.landscape);
  pgGrid.classList.toggle('quer', quer);
  pgGrid.classList.toggle('selecting', pg.sel);
  n.pages.forEach((p, i) => {
    let el = old.get(p.id);
    if (el) old.delete(p.id); else { el = newTile(p); pgWatch.observe(el); }
    el._sig = pageJSON(p);
    if (el._near) needThumb(el);
    if (pgGrid.children[i] !== el) pgGrid.insertBefore(el, pgGrid.children[i] || null);
    const picked = pg.picked.has(p.id), title = hasTitle(p) ? plain(p.title) : '', name = `Seite ${i + 1}${title ? ': ' + title : ''}`;
    el.classList.toggle('picked', picked);
    el.classList.toggle('land', !!p.landscape && !quer);
    const [no, tx] = $('.pgt-cap', el).children, open = $('.pgt-open', el);
    no.textContent = i + 1; tx.textContent = title;
    open.setAttribute('aria-label', pg.sel ? name : name + ' öffnen');
    if (pg.sel) open.setAttribute('aria-pressed', String(picked)); else open.removeAttribute('aria-pressed');
    $('.pgt-more', el).setAttribute('aria-label', name + ', Menü');
  });
  for (const el of old.values()) { pgWatch.unobserve(el); el.remove(); }
  pgMain.scrollTop = top;
  markPage();
  // Kacheln gleiten an ihren neuen Platz, neue blenden ein
  if (was.size) for (const el of pgGrid.children) {
    const a = pg.from?.id === el.dataset.p ? pg.from.r : was.get(el.dataset.p), b = el.getBoundingClientRect();
    if (!a) play(el, [{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], 260);
    else if (Math.abs(a.left - b.left) + Math.abs(a.top - b.top) > 1) play(el, [{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], 300);
  }
  pg.from = null;
  if (focus && !had.isConnected || focus && document.activeElement !== had) $('.' + focus[1].split(' ')[0], tileOf(focus[0]) || pgGrid)?.focus({ preventScroll: true });
  renderPgsBar();
}
function markPage() { for (const el of pgGrid.children) $('.pgt-open', el).setAttribute('aria-current', String(el.dataset.p === ui.currentPage)); }
function renderPgsBar() {
  const k = pg.picked.size, all = nb().pages.length, bar = $('#pgsBar'), was = bar.hidden;
  $('#pgsCount').textContent = all;
  $('#pgsSel').hidden = $('#pgsClose').hidden = pg.sel;
  $('#pgsAll').hidden = $('#pgsDone').hidden = !pg.sel;
  $('#pgsAll').textContent = k === all ? 'Keine' : 'Alle';
  bar.hidden = !pg.sel;
  $('#pgsPicked').textContent = k ? `${k} ausgewählt` : 'Tippe auf Seiten';
  $$('[data-pg-do]', bar).forEach(b => { b.disabled = !k; });
  if (was && pg.sel) play(bar, [{ opacity: 0, transform: 'translate(-50%, 12px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], 300);
}
function pickMode(on) {
  pg.sel = on; pg.picked.clear();
  renderPages();
  $(on ? '#pgsDone' : '#pgsSel').focus({ preventScroll: true });
}

/* ---------- Aktionen: jede ist ein Schritt im Verlauf (pageStep in app.js) ---------- */
const pickedPages = () => nb().pages.filter(p => pg.picked.has(p.id));
const doneWith = () => { if (pagesOpen() && pg.sel) pickMode(false); };
function dupPages(list) {
  const n = nb(), to = n.pages.slice();
  to.splice(n.pages.indexOf(list.at(-1)) + 1, 0, ...list.map(p => ({ ...clone(p), id: uid() })));
  const e = pageStep([[n, to]]);
  doneWith();
  stepToast(countPages(list.length) + ' dupliziert.', e);
}
// Seiten vor die Seite mit der Nummer at setzen (at zählt in der bisherigen Reihenfolge)
function reorderPages(ids, at) {
  const n = nb(), move = n.pages.filter(p => ids.includes(p.id)), rest = p => !ids.includes(p.id);
  const to = [...n.pages.slice(0, at).filter(rest), ...move, ...n.pages.slice(at).filter(rest)];
  if (to.every((p, i) => p === n.pages[i])) return false;
  pageStep([[n, to]]);
  return true;
}
function shiftPage(id, by) {
  const i = nb().pages.findIndex(p => p.id === id);
  reorderPages([id], by < 0 ? Math.max(0, i - 1) : i + 2);
  tileOf(id)?.scrollIntoView({ block: 'nearest' });
}
const NEW_NB = '+neu';
function openPageMove(list) {
  closeMenu();
  const cur = nb(), nbs = store.notebooks.filter(n => n !== cur && !n.trashed).sort((a, b) => b.changed - a.changed);
  const what = list.length === 1 ? `Seite ${cur.pages.indexOf(list[0]) + 1}` : `${list.length} Seiten`;
  showMove(what + ' ans Ende eines anderen Notizbuchs verschieben.', [
    `<button type="button" role="radio" data-to="${NEW_NB}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Neues Notizbuch</button>`,
    ...nbs.map(n => { const f = n.folder && store.folders.find(x => x.id === n.folder); return `<button type="button" role="radio" data-to="${esc(n.id)}"><span class="mini-cover" style="--c:${esc(n.color)}" aria-hidden="true"></span><span class="tree-t">${esc(n.title)}${f ? `<small>${esc(f.title)}</small>` : ''}</span></button>`; })
  ], nbs[0]?.id || NEW_NB, to => movePages(list, to));
}
function movePages(list, to) {
  const n = nb(); let t = to === NEW_NB ? null : nbById(to);
  list = list.filter(p => n.pages.includes(p)); // während das Fenster offen war, kann ein Abgleich Seiten entfernt haben
  if (!list.length || !t && to !== NEW_NB) return;
  const made = !t;
  if (made) {
    t = normNotebook({ id: uid(), title: list.length === 1 && hasTitle(list[0]) ? plain(list[0].title) : 'Neues Notizbuch', tpl: n.tpl, folder: n.folder });
    t.pages = [];
  }
  const e = pageStep([[n, n.pages.filter(p => !list.includes(p))], [t, [...t.pages, ...list.map(p => ({ ...clone(p), id: uid() }))], made]]);
  doneWith();
  stepToast(`${list.length === 1 ? 'Seite' : countPages(list.length)} nach „${t.title}“ verschoben.`, e);
}

/* ---------- Bedienung ---------- */
function tileMenu(id, anchor, at) {
  const n = nb(), p = pageById(id), i = n.pages.indexOf(p);
  if (!p) return;
  if (menuFor && menuFor.id === 'pg:' + id) { closeMenu(); return; }
  openMenu(anchor, [
    { head: hasTitle(p) ? plain(p.title) : 'Seite ' + (i + 1) },
    { label: 'Öffnen', run: () => goPage(id) },
    { label: 'Duplizieren', run: () => dupPages([p]) },
    { label: 'In ein anderes Notizbuch …', run: () => openPageMove([p]) },
    { label: 'Als PDF', run: () => exportPdf(n, [p]) },
    ...(i ? [{ label: 'Eine Seite nach vorn', run: () => shiftPage(id, -1) }] : []),
    ...(i < n.pages.length - 1 ? [{ label: 'Eine Seite nach hinten', run: () => shiftPage(id, 1) }] : []),
    { sep: true },
    { label: 'Löschen', danger: true, run: () => deletePages([p]) }
  ], at, 'pg:' + id);
}
pgGrid.addEventListener('click', e => {
  const el = e.target.closest('.pgt');
  if (!el || dragged) return;
  const id = el.dataset.p;
  if (e.target.closest('.pgt-more')) tileMenu(id, e.target.closest('.pgt-more'));
  else if (!e.target.closest('.pgt-open')) return;
  else if (pg.sel) { pg.picked.has(id) ? pg.picked.delete(id) : pg.picked.add(id); renderPages(); }
  else goPage(id);
});
pgGrid.addEventListener('contextmenu', e => {
  const el = e.target.closest('.pgt');
  if (!el) return;
  e.preventDefault();
  if (!pd && !pg.sel) tileMenu(el.dataset.p, $('.pgt-more', el), e.clientX ? { x: e.clientX, y: e.clientY } : null); // beim Halten mit dem Finger öffnet dropPages das Menü
});
$('#pageBtn').onclick = openPages;
$('#sidePages').onclick = openPages;
$('#pgsClose').onclick = closePages;
$('#pgsSel').onclick = () => pickMode(true);
$('#pgsDone').onclick = () => pickMode(false);
$('#pgsAll').onclick = () => { const all = nb().pages; if (pg.picked.size === all.length) pg.picked.clear(); else all.forEach(p => pg.picked.add(p.id)); renderPages(); };
$('#pgsBar').addEventListener('click', e => {
  const a = e.target.closest('[data-pg-do]')?.dataset.pgDo, list = pickedPages();
  if (!a || !list.length) return;
  if (a === 'dup') dupPages(list);
  else if (a === 'move') openPageMove(list);
  else if (a === 'pdf') exportPdf(nb(), list);
  else if (deletePages(list)) doneWith();
});
pgMain.addEventListener('scroll', () => closeMenu(), { passive: true });
// Tasten in der Übersicht (aus dem Handler in app.js): Pfeile wandern, Alt+Pfeil verschiebt, Entf löscht, Esc geht einen Schritt zurück
function pagesKey(e) {
  const el = document.activeElement?.closest('.pgt'), list = [...pgGrid.children], i = list.indexOf(el);
  if (e.key === 'Escape') { if (e.defaultPrevented) return; if (pd?.on) dropDrag(); else if (pg.sel) pickMode(false); else closePages(); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    const some = pg.sel ? pickedPages() : el ? [pageById(el.dataset.p)] : [];
    if (some.length) { e.preventDefault(); if (deletePages(some)) { doneWith(); $('.pgt-open', pgGrid.children[Math.min(Math.max(i, 0), pgGrid.children.length - 1)])?.focus(); } }
    return;
  }
  if (!e.key.startsWith('Arrow')) return;
  const cols = getComputedStyle(pgGrid).gridTemplateColumns.split(' ').length;
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
  e.preventDefault();
  if (i < 0) $('.pgt-open', pgGrid)?.focus();
  else if (e.altKey) { if (Math.abs(by) === 1) shiftPage(el.dataset.p, by); }
  else if (list[i + by]) $('.pgt-open', list[i + by]).focus();
}

/* ---------- Ziehen: Maus sofort, Finger und Stift nach kurzem Halten (sonst scrollen sie) ----------
   Unter dem Zeiger hängt eine Kopie der Miniatur, ein Strich zeigt, wohin die Seite kommt. Halten ohne Ziehen öffnet das Menü. */
let pd = null, dragged = false; // pd: { id, el, x, y, on, moved, ids, ghost, dx, dy, at }
pgGrid.addEventListener('pointerdown', e => {
  const el = e.target.closest('.pgt');
  if (!el || pd?.on || e.button > 0 || e.target.closest('.pgt-more')) return;
  dropDrag();
  pd = { id: e.pointerId, el, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, mouse: e.pointerType === 'mouse' };
  if (!pd.mouse) pd.timer = setTimeout(liftPages, 350);
});
pgGrid.addEventListener('pointermove', e => {
  if (!pd || e.pointerId !== pd.id) return;
  pd.cx = e.clientX; pd.cy = e.clientY;
  const far = Math.hypot(e.clientX - pd.x, e.clientY - pd.y) > 6;
  if (!pd.on) { if (!far) return; if (pd.mouse) liftPages(); else { dropDrag(); return; } }
  if (far) pd.moved = true;
  if (pd.moved) pd.raf ||= requestAnimationFrame(moveDrag);
});
pgGrid.addEventListener('pointerup', e => { if (pd && e.pointerId === pd.id) dropPages(); });
pgGrid.addEventListener('pointercancel', e => { if (pd && e.pointerId === pd.id) dropDrag(); });
pgGrid.addEventListener('touchmove', e => { if (pd?.on) e.preventDefault(); }, { passive: false }); // nach dem Halten zieht der Finger, statt zu scrollen
pgGrid.addEventListener('dragstart', e => e.preventDefault());
function liftPages() {
  const { el } = pd, box = $('.pgt-box', el), r = box.getBoundingClientRect(), id = el.dataset.p;
  closeMenu(true);
  pd.on = true;
  pd.ids = pg.picked.has(id) ? nb().pages.filter(p => pg.picked.has(p.id)).map(p => p.id) : [id];
  try { pgGrid.setPointerCapture(pd.id); } catch (x) { /* der Finger ist gerade weg */ }
  const gh = pd.ghost = document.createElement('div');
  gh.className = 'pg-ghost'; gh.setAttribute('aria-hidden', 'true');
  gh.append(box.cloneNode(true));
  if (pd.ids.length > 1) gh.insertAdjacentHTML('beforeend', `<b>${pd.ids.length}</b>`);
  pd.dx = r.left - pd.x; pd.dy = r.top - pd.y;
  Object.assign(gh.style, { width: r.width + 'px', height: r.height + 'px' });
  document.body.append(gh);
  pd.ids.forEach(x => tileOf(x).classList.add('dragging'));
  if (!pd.mouse) navigator.vibrate?.(8);
  moveDrag();
}
function moveDrag() {
  if (!pd?.on) return;
  pd.raf = 0;
  const { cx, cy } = pd;
  pd.ghost.style.transform = `translate(${cx + pd.dx}px, ${cy + pd.dy}px)`;
  if (!pd.moved) return;
  // nächste Kachel, die Zeile zählt mehr als die Spalte
  let best = null, bd = Infinity;
  [...pgGrid.children].forEach((el, i) => {
    const r = el.getBoundingClientRect(), d = Math.max(r.top - cy, 0, cy - r.bottom) * 4 + Math.max(r.left - cx, 0, cx - r.right);
    if (d < bd) { bd = d; best = { el, i, r }; }
  });
  const after = cx > best.r.left + best.r.width / 2, line = $('#pgsLine'), box = $('.pgt-box', best.el).getBoundingClientRect(), m = pgMain.getBoundingClientRect();
  pd.at = best.i + (after ? 1 : 0);
  line.hidden = false;
  Object.assign(line.style, { left: (after ? best.r.right + 8 : best.r.left - 10) - m.left + 'px', top: box.top - m.top + pgMain.scrollTop + 'px', height: box.height + 'px' });
  // am Rand scrollt die Übersicht mit
  const up = m.top + 56 - cy, down = cy - (m.bottom - 56), by = up > 0 ? -Math.min(16, up / 3) : down > 0 ? Math.min(16, down / 3) : 0, before = pgMain.scrollTop;
  if (by) { pgMain.scrollTop += by; if (pgMain.scrollTop !== before) pd.raf ||= requestAnimationFrame(moveDrag); }
}
function dropPages() {
  const d = pd;
  if (!d.on) { dropDrag(); return; } // nur angetippt: der Klick folgt
  if (d.moved) { cancelAnimationFrame(d.raf); moveDrag(); }
  const r = $('.pgt-box', d.ghost).getBoundingClientRect();
  dropDrag();
  dragged = true; setTimeout(() => { dragged = false; }); // der Klick nach dem Loslassen öffnet nichts
  if (d.moved) { pg.from = { id: d.el.dataset.p, r }; if (!reorderPages(d.ids, d.at)) pg.from = null; }
  else if (!pg.sel) tileMenu(d.el.dataset.p, $('.pgt-more', d.el));
}
function dropDrag() {
  if (!pd) return;
  clearTimeout(pd.timer); cancelAnimationFrame(pd.raf);
  pd.ghost?.remove(); $('#pgsLine').hidden = true;
  $$('.dragging', pgGrid).forEach(el => el.classList.remove('dragging'));
  pd = null;
}
