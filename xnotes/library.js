/* xnotes – Bibliothek: Notizbücher und Ordner wählen, aufgebaut wie die Dokumente-Ansicht von Goodnotes.
   Bereiche: Dokumente (Ordner, auch verschachtelt), Favoriten, Papierkorb. Dazu Neu, Sortieren, Auswählen und Suchen.
   Daten: store.folders = [{ id, title, color, parent, fav, changed }]; am Notizbuch color, folder, fav, trashed, changed.
   Ordner gehen als Zeilen „fd:<id>“ in die Cloud (konto.js), die Felder am Notizbuch stehen in seiner Zeile „nb:<id>“. */
'use strict';

const lib = { view: 'docs', folder: '', select: false, picked: new Set(), q: '', next: '' }; // next: Bereich, den showLibrary öffnet (Konto aus dem Notizbuch)
const libOpen = () => !$('#lib').hidden;
const folderById = id => id ? store.folders.find(f => f.id === id) || null : null;
const nbById = id => store.notebooks.find(n => n.id === id) || null;
const isFolder = x => !Array.isArray(x.pages);
const keyOf = x => (isFolder(x) ? 'fd:' : 'nb:') + x.id;
const byKey = k => k.startsWith('fd:') ? folderById(k.slice(3)) : nbById(k.slice(3));
const CHEV = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>';
const STAR = '<svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6l2.5 5.1 5.6.8-4 3.9 1 5.6-5.1-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z"/></svg>';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Ordnerbaum ---------- */
// Elternordner, der wirklich existiert. Fehlt er oder steckt der Ordner in einer Schleife (zwei Geräte verschieben gleichzeitig), liegt er oben.
function liveParent(f) {
  if (!f.parent || !folderById(f.parent)) return '';
  const seen = new Set();
  for (let p = f.parent; p;) {
    if (p === f.id) return '';
    if (seen.has(p)) break; // Schleife weiter oben, nicht durch diesen Ordner
    seen.add(p);
    const pf = folderById(p);
    if (!pf) break;
    p = pf.parent;
  }
  return f.parent;
}
const nbFolder = n => folderById(n.folder) ? n.folder : '';
function subtree(id) { // der Ordner und alle darin, beliebig tief
  const out = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const f of store.folders) if (!out.has(f.id) && out.has(liveParent(f))) { out.add(f.id); grew = true; }
  }
  return out;
}
function pathOf(id) { // Ordner von oben bis einschließlich id
  const out = [];
  for (let f = folderById(id); f && out.length < 50; f = folderById(liveParent(f))) out.unshift(f);
  return out;
}
const childFolders = id => store.folders.filter(f => liveParent(f) === id);
const childNotebooks = id => store.notebooks.filter(n => !n.trashed && nbFolder(n) === id);
function folderDate(f) { // jüngste Änderung im Ordner und allem darin
  const ids = subtree(f.id);
  let t = 0;
  for (const x of store.folders) if (ids.has(x.id)) t = Math.max(t, x.changed);
  for (const n of store.notebooks) if (!n.trashed && ids.has(nbFolder(n))) t = Math.max(t, n.changed);
  return t;
}
const dateOf = x => isFolder(x) ? folderDate(x) : lib.view === 'trash' && !lib.q ? x.trashed : x.changed;
function fmtDate(t, dayOnly) { // als HTML: die Uhrzeit fällt auf schmalen Bildschirmen weg
  if (!t) return '';
  const d = new Date(t), day = d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
  return dayOnly ? day : day + `<span class="d-time"> um ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span>`;
}
const whereOf = x => { const id = isFolder(x) ? liveParent(x) : nbFolder(x); return 'in ' + (id ? pathOf(id).map(f => f.title).join(' › ') : 'Dokumente'); };
function sortItems(list) {
  const byName = (a, b) => a.title.localeCompare(b.title, 'de', { numeric: true, sensitivity: 'base' });
  const cmp = ui.sort === 'name' ? byName : (a, b) => dateOf(b) - dateOf(a) || byName(a, b);
  return [...list.filter(isFolder).sort(cmp), ...list.filter(x => !isFolder(x)).sort(cmp)]; // Ordner zuerst, wie in Goodnotes
}

/* ---------- Darstellung ---------- */
function folderArt() {
  return `<svg class="fd-art" viewBox="0 0 120 96" aria-hidden="true"><path class="fd-back" d="M6 16a8 8 0 0 1 8-8h25.5a8 8 0 0 1 6.3 3.1L51.5 18H106a8 8 0 0 1 8 8v56a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8z"/><rect class="fd-front" x="6" y="25" width="108" height="65" rx="8"/><path class="fd-hl" d="M14 25.8h92"/></svg>`;
}
const coverArt = n => `<span class="cov cov-${esc(n.cover || 'etikett')}"><span class="cov-label">${esc(n.title)}</span></span>`;
function itemHTML(x) {
  const fd = isFolder(x), key = keyOf(x), picked = lib.picked.has(key), trash = !fd && x.trashed;
  const count = fd ? childFolders(x.id).length + childNotebooks(x.id).length : x.pages.length;
  const what = fd ? `Ordner ${x.title}, ${count} ${count === 1 ? 'Objekt' : 'Objekte'}` : `Notizbuch ${x.title}, ${count} ${count === 1 ? 'Seite' : 'Seiten'}`;
  const sub = lib.q ? esc(whereOf(x)) : trash ? 'Gelöscht am ' + fmtDate(x.trashed, true) : fmtDate(dateOf(x));
  const drag = !trash && !lib.select && matchMedia('(pointer: fine)').matches ? ' draggable="true"' : '';
  return `<div class="item ${fd ? 'is-fd' : 'is-nb'}${picked ? ' picked' : ''}" role="listitem" data-key="${esc(key)}"${drag}>
    <button type="button" class="thumb" data-open="${esc(key)}" style="--c:${esc(x.color)}" aria-label="${esc(what)}"${lib.select ? ` aria-pressed="${picked}"` : ''}>
      <span class="art">${fd ? folderArt() : coverArt(x)}${x.fav && !trash ? STAR : ''}${lib.select ? '<span class="pick" aria-hidden="true"></span>' : ''}</span>
    </button>
    <button type="button" class="iname" data-menu="${esc(key)}" aria-haspopup="menu" aria-label="${esc(x.title)}: Optionen"><span>${esc(x.title)}</span>${CHEV}</button>
    <div class="idate">${sub}</div>
  </div>`;
}
function renderLib() {
  renderTabs(); // Name, Farbe und Papierkorb wirken auch auf offene Tabs
  if (lib.folder && !folderById(lib.folder)) lib.folder = '';
  for (const k of [...lib.picked]) if (!byKey(k)) lib.picked.delete(k);
  const q = lib.q.trim().toLowerCase(), trashed = store.notebooks.filter(n => n.trashed);
  let title, items, empty;
  if (q) {
    title = 'Suche';
    items = [...store.folders, ...store.notebooks.filter(n => !n.trashed)].filter(x => x.title.toLowerCase().includes(q));
    empty = `<p>Nichts gefunden für „${esc(lib.q.trim())}“.</p>`;
  } else if (lib.view === 'fav') {
    title = 'Favoriten';
    items = [...store.folders.filter(f => f.fav), ...store.notebooks.filter(n => n.fav && !n.trashed)];
    empty = '<p><b>Noch keine Favoriten.</b> Tipp auf den Namen eines Notizbuchs oder Ordners und wähle „Zu Favoriten“.</p>';
  } else if (lib.view === 'acct') { // Konto: eigener Bereich wie die anderen, statt eines Fensters
    title = 'Konto';
    items = [];
    empty = '';
  } else if (lib.view === 'trash') {
    title = 'Papierkorb';
    items = trashed;
    empty = '<p><b>Der Papierkorb ist leer.</b> Gelöschte Notizbücher bleiben hier, bis du sie endgültig löschst.</p>';
  } else {
    title = lib.folder ? folderById(lib.folder).title : 'Dokumente';
    items = [...childFolders(lib.folder), ...childNotebooks(lib.folder)];
    empty = lib.folder
      ? '<p><b>Dieser Ordner ist leer.</b></p><div class="row-btns"><button type="button" class="chip primary" data-do="newNb">Neues Notizbuch</button><button type="button" class="chip" data-do="newFd">Neuer Ordner</button></div>'
      : '<p><b>Noch keine Notizbücher.</b> Leg ein Notizbuch oder einen Ordner an, oder lass xbu aus deinem Skript Lernseiten gestalten.</p><div class="row-btns"><button type="button" class="chip primary" data-do="newNb">Neues Notizbuch</button><button type="button" class="chip" data-do="xbu">Mit xbu gestalten</button></div>';
  }
  items = sortItems(items);
  $$('[data-libview]').forEach(b => { if (b.dataset.libview === lib.view && !q) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $('#trashCount').textContent = trashed.length || '';
  $('#libTitle').textContent = title;
  const crumbs = !q && lib.view === 'docs' && lib.folder ? [{ id: '', title: 'Dokumente' }, ...pathOf(lib.folder).slice(0, -1)] : [];
  $('#libCrumbs').innerHTML = crumbs.map(f => `<button type="button" data-crumb="${esc(f.id)}">${esc(f.title)}</button><span aria-hidden="true">›</span>`).join('');
  $('#libCrumbs').hidden = !crumbs.length;
  $('#libNew').hidden = !!q || lib.view !== 'docs';
  $('#libEmptyTrash').hidden = !!q || lib.view !== 'trash' || !trashed.length;
  $('#libSortText').textContent = ui.sort === 'name' ? 'Name' : 'Datum';
  const acct = !q && lib.view === 'acct';
  $('#libSort').hidden = acct;
  $('#libSelect').hidden = acct || !items.length && !lib.select;
  $('#libSelect').setAttribute('aria-pressed', String(lib.select));
  $('#libGrid').innerHTML = items.map(itemHTML).join('');
  $('#libGrid').classList.toggle('selecting', lib.select);
  $('#libEmpty').innerHTML = empty;
  $('#libEmpty').hidden = !!items.length || acct;
  $('#libGrid').hidden = acct;
  $('#libAcctPage').hidden = !acct;
  if (acct) renderAcctPage(); else $('#libAcctPage').innerHTML = '';
  renderSelBar();
}

/* ---------- Bibliothek und Notizbuch wechseln ---------- */
function applyView() {
  const on = ui.view !== 'nb' || nb() === NONE || !!nb().trashed;
  if (on) ui.view = 'lib';
  $('#lib').hidden = !on;
  document.body.classList.toggle('in-lib', on);
  for (const el of [$('.tools-row'), $('.layout')]) el.inert = on; // das Notizbuch dahinter ist nicht erreichbar, die Tabs darüber schon
  if (on) $('#homeBtn').setAttribute('aria-current', 'page'); else $('#homeBtn').removeAttribute('aria-current');
  if (on) { closePages(); renderLib(); } else { closeMenu(); endSelect(); }
}
function openNotebook(id, fromHistory) {
  const n = nbById(id);
  if (!n || n.trashed) return;
  if (editing) finishText();
  clearSel(); closeMenu(); endSelect(); closePages();
  if (ui.view === 'nb' && store.current !== id && ui.currentPage) ui.pos[store.current] = ui.currentPage; // Tabwechsel: Leseposition merken
  if (store.current !== id || !$('.page', book)) {
    store.current = id; ui.currentPage = null;
    undoStack.length = redoStack.length = 0; updateUndo();
    renderBook();
  }
  ui.view = 'nb';
  renderTabs();
  applyView();
  // Weiterlesen, wo man aufgehört hat
  const pid = ui.pos[id], el = pid && $(`.page[data-p="${CSS.escape(pid)}"]`, book);
  if (el) el.scrollIntoView({ block: 'start' }); else book.scrollTop = 0;
  inkNear(); // die Seite an der Leseposition sofort mit Handschrift zeigen, nicht erst ein Bild später
  trackPage(); syncPageControls();
  // Zwischen Tabs wechseln ersetzt den Eintrag, damit Zurück und das Haus in die Bibliothek führen
  if (!fromHistory) history[history.state?.xnotes === 'nb' ? 'replaceState' : 'pushState']({ xnotes: 'nb', id }, '');
  saveUI(); // nur die Ansicht: kein Notizbuch hat sich geändert
}
/* Bibliothek ↔ Notizbuch: Das Cover wächst zur Seite und beim Zurückgehen wieder zum Cover (View Transitions, nur das,
   was sich bewegt, bekommt einen Namen). Ohne diese Schnittstelle blendet die neue Ansicht kurz ein, bei „Bewegung reduzieren“ gar nichts. */
const inView = el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; };
function morphView(from, update, findTo, fallback) {
  if (calm.matches) { update(); return; }
  if (!document.startViewTransition) { update(); play(fallback(), [{ opacity: 0 }, { opacity: 1 }], 220); return; }
  let to = null;
  if (from) from.style.viewTransitionName = 'nb-zoom';
  const vt = document.startViewTransition(() => {
    if (from) from.style.viewTransitionName = '';
    update();
    to = findTo();
    if (to) to.style.viewTransitionName = 'nb-zoom';
  });
  vt.finished.catch(() => {}).finally(() => { if (to) to.style.viewTransitionName = ''; });
}
const pageEl = pid => pid ? $(`.page[data-p="${CSS.escape(pid)}"]`, book) : null;
function zoomOpen(thumb, id) {
  morphView($('.art > :first-child', thumb), () => openNotebook(id), () => pageEl(ui.pos[id]) || $('.page', book), () => $('.layout'));
}
function zoomHome() {
  const n = nb();
  morphView(pageEl(ui.currentPage), showLibrary, () => {
    const c = n !== NONE && $(`.item[data-key="nb:${CSS.escape(n.id)}"] .art > :first-child`, $('#libGrid'));
    return c && inView(c) ? c : null;
  }, () => $('#lib'));
}
function showLibrary() {
  if (editing) finishText();
  clearSel(); closeDrawers();
  const n = nb();
  if (ui.view === 'nb' && n !== NONE) { // zurück in den Ordner, aus dem das Notizbuch kam
    if (ui.currentPage) ui.pos[n.id] = ui.currentPage;
    lib.view = 'docs'; lib.folder = nbFolder(n); lib.q = '';
    $('#libSearch').value = ''; $('#libSearchBox').hidden = true; $('#libSearchBtn').setAttribute('aria-expanded', 'false');
  }
  if (lib.next) { lib.view = lib.next; lib.next = ''; } // z. B. Konto aus dem Notizbuch heraus
  ui.view = 'lib';
  applyView();
  saveUI();
}
/* ---------- Tabs: offene Notizbücher wie bei Goodnotes ---------- */
const XICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
const MAX_TABS = 12;
function renderTabs() {
  ui.tabs = ui.tabs.filter((id, i, a) => a.indexOf(id) === i && nbById(id) && !nbById(id).trashed);
  const cur = nb();
  if (ui.view === 'nb' && cur !== NONE && !cur.trashed && !ui.tabs.includes(cur.id)) {
    ui.tabs.push(cur.id);
    while (ui.tabs.length > MAX_TABS) ui.tabs.splice(ui.tabs.findIndex(id => id !== cur.id), 1); // der älteste Tab geht
  }
  $('#tabs').innerHTML = ui.tabs.map(id => {
    const n = nbById(id), on = ui.view === 'nb' && id === store.current; // in der Bibliothek ist das Haus der aktive Tab
    return `<div class="tab${on ? ' on' : ''}" data-tab="${esc(id)}">
      <button type="button" class="tab-main" data-tabopen="${esc(id)}"${on ? ' aria-current="page" aria-haspopup="menu" aria-expanded="false"' : ''} title="${esc(n.title)}"><span class="tab-cover" style="--c:${esc(n.color || COVERS[0][0])}" aria-hidden="true"></span><span class="tab-name">${esc(n.title)}</span>${on ? CHEV : ''}</button>
      <button type="button" class="tab-x" data-tabclose="${esc(id)}" aria-label="${esc(n.title)} schließen" title="Schließen">${XICON}</button>
    </div>`;
  }).join('');
  const box = $('#tabs'), on = $('.tab.on', box); // aktiven Tab sichtbar halten, ohne sonst etwas zu scrollen
  if (on) {
    const l = on.offsetLeft - 10, r = on.offsetLeft + on.offsetWidth + 10;
    if (l < box.scrollLeft) box.scrollLeft = l; else if (r > box.scrollLeft + box.clientWidth) box.scrollLeft = r - box.clientWidth;
  }
}
function closeTab(id) {
  const i = ui.tabs.indexOf(id);
  if (i < 0) return;
  ui.tabs.splice(i, 1);
  if (id === store.current && ui.view === 'nb') {
    const next = ui.tabs[i] || ui.tabs[i - 1];
    if (next) openNotebook(next);
    else { if (ui.currentPage) ui.pos[id] = ui.currentPage; goHome(); } // letzter Tab zu: zurück in die Bibliothek
  } else renderTabs();
  saveUI();
}
$('#tabs').addEventListener('click', e => {
  const x = e.target.closest('[data-tabclose]'), b = e.target.closest('[data-tabopen]');
  if (x) closeTab(x.dataset.tabclose);
  else if (b) { if (ui.view === 'nb' && b.dataset.tabopen === store.current) itemMenu('nb:' + store.current, b, null, true); else openNotebook(b.dataset.tabopen); }
});
// Mittlere Maustaste schließt einen Tab, wie im Browser
$('#tabs').addEventListener('auxclick', e => { const t = e.target.closest('[data-tab]'); if (t && e.button === 1) { e.preventDefault(); closeTab(t.dataset.tab); } });
function tabAddMenu() {
  if (menuFor && menuFor.id === 'tabadd') { closeMenu(); return; }
  openMenu($('#tabAdd'), [
    { label: 'Notizbuch öffnen …', run: goHome },
    { label: 'Neues Notizbuch', run: newNotebook },
    { sep: true },
    { label: 'Mit xbu gestalten …', run: () => openXbu() },
    { label: 'Datei importieren …', run: () => $('#libFile').click() }
  ], null, 'tabadd');
}
$('#tabAdd').onclick = tabAddMenu;

function goHome() { if (history.state?.xnotes === 'nb') history.back(); else zoomHome(); }
addEventListener('popstate', e => {
  const st = e.state, n = st?.xnotes === 'nb' ? nbById(st.id) : null;
  if (n && !n.trashed) { if (ui.view !== 'nb' || store.current !== n.id) openNotebook(n.id, true); }
  else if (ui.view === 'nb') { if (e.hasUAVisualTransition) showLibrary(); else zoomHome(); } // Wischgeste: Der Browser zeigt schon seine eigene Bewegung
});
// Ordner für ein neues Notizbuch: der offene Ordner der Bibliothek, sonst der Ordner des offenen Notizbuchs
function targetFolder() {
  if (libOpen()) return lib.view === 'docs' && !lib.q.trim() ? lib.folder : '';
  return nbFolder(nb());
}
function goFolder(id) {
  lib.view = 'docs'; lib.folder = id; endSelect(false); clearSearch(false);
  renderLib();
  $('#libMain').scrollTop = 0;
  rise($('#libGrid'), 260);
}

/* ---------- Anlegen, ändern, verschieben, löschen ---------- */
function newNotebook() { openNbDlg('new'); }
function newFolder() {
  askName({ title: 'Neuer Ordner', value: 'Neuer Ordner', color: COVERS[1][0], kind: 'fd', go: 'Erstellen' }, (title, color) => {
    store.folders.push(normFolder({ id: uid(), title, color, parent: targetFolder() }));
    save(); renderLib();
  });
}
function renameItem(x) {
  const fd = isFolder(x);
  askName({ title: fd ? 'Ordner bearbeiten' : 'Notizbuch bearbeiten', value: x.title, color: x.color, kind: fd ? 'fd' : 'nb', go: 'Speichern' }, (title, color) => {
    if (title !== x.title) x.changed = Date.now();
    x.title = title; x.color = color;
    afterChange(x);
  });
}
function afterChange(x) {
  save();
  if (libOpen()) renderLib();
  if (!isFolder(x) && x.id === store.current) { renderSide(); updateCrumb(); }
}
function setColor(x, c) { x.color = c; afterChange(x); }
function toggleFav(list) {
  const on = !list.every(x => x.fav);
  list.forEach(x => { x.fav = on; });
  save(); renderLib();
  toast(on ? (list.length === 1 ? `„${list[0].title}“ ist jetzt ein Favorit.` : `${list.length} Favoriten hinzugefügt.`) : 'Aus den Favoriten entfernt.');
}
function duplicate(n) {
  const c = normNotebook({ ...clone(n), id: uid(), title: n.title + ' (Kopie)', fav: false, trashed: 0, changed: Date.now() });
  c.pages.forEach(p => { p.id = uid(); });
  store.notebooks.splice(store.notebooks.indexOf(n) + 1, 0, c);
  save(); renderLib();
  toast(`„${c.title}“ angelegt.`);
}
function exportNb(n) {
  download(n.title.replace(/[^\wäöüÄÖÜß-]+/g, '_') + '.xnotes.json', JSON.stringify({ format: 'xnotes', version: 1, ...n }, null, 1));
}
function moveItems(list, target) {
  let n = 0;
  for (const x of list) {
    if (isFolder(x)) { if (subtree(x.id).has(target) || x.parent === target) continue; x.parent = target; n++; }
    else if (nbFolder(x) !== target) { x.folder = target; n++; }
  }
  if (!n) return;
  save(); endSelect(false); renderLib();
  toast(`${list.length === 1 ? `„${list[0].title}“` : n + ' Objekte'} verschoben nach „${target ? folderById(target).title : 'Dokumente'}“.`);
}
// Notizbücher in den Papierkorb; ein gelöschter Ordner nimmt alle Notizbücher darin mit, mit „Rückgängig“
function trashItems(list) {
  const now = Date.now(), nbs = new Set(), fds = new Set();
  for (const x of list) { if (isFolder(x)) subtree(x.id).forEach(id => fds.add(id)); else if (!x.trashed) nbs.add(x); }
  for (const n of store.notebooks) if (!n.trashed && fds.has(nbFolder(n))) nbs.add(n);
  if (!nbs.size && !fds.size) return;
  const before = { folders: clone(store.folders), nbs: [...nbs].map(n => [n, n.folder]) };
  if (ui.view === 'nb' && nbs.has(nb())) showLibrary();
  nbs.forEach(n => { n.trashed = now; });
  store.folders = store.folders.filter(f => !fds.has(f.id));
  save(); endSelect(false);
  if (libOpen()) renderLib();
  const one = list.length === 1 ? list[0] : null, inTrash = nbs.size === 1 ? '1 Notizbuch' : nbs.size + ' Notizbücher';
  const msg = one && !isFolder(one) ? `„${one.title}“ liegt im Papierkorb.`
    : !fds.size ? `${inTrash} im Papierkorb.`
      : (one ? `Ordner „${one.title}“` : `${list.length} Objekte`) + ` gelöscht${nbs.size ? `, ${inTrash} im Papierkorb` : ''}.`;
  toast(msg, false, {
    label: 'Rückgängig', run: () => {
      store.folders = before.folders.map(normFolder);
      for (const [n, folder] of before.nbs) { n.trashed = 0; n.folder = folder; }
      save(); if (libOpen()) renderLib();
    }
  });
}
function restoreItems(list) {
  for (const n of list) { n.trashed = 0; if (!folderById(n.folder)) n.folder = ''; }
  save(); endSelect(false); renderLib();
  toast(list.length === 1 ? `„${list[0].title}“ ist wieder da.` : `${list.length} Notizbücher wiederhergestellt.`);
}
function deleteForever(list, asked) {
  if (!list.length) return;
  if (!asked && !confirm(list.length === 1
    ? `„${list[0].title}“ endgültig löschen? Das gilt auf allen Geräten und lässt sich nicht rückgängig machen.`
    : `${list.length} Notizbücher endgültig löschen? Das gilt auf allen Geräten und lässt sich nicht rückgängig machen.`)) return;
  const gone = new Set(list.map(n => n.id));
  store.notebooks = store.notebooks.filter(n => !gone.has(n.id));
  gone.forEach(id => delete ui.pos[id]);
  if (gone.has(store.current)) { store.current = null; renderBook(); }
  save(); endSelect(false); renderLib();
  toast(list.length === 1 ? 'Endgültig gelöscht.' : `${list.length} Notizbücher endgültig gelöscht.`);
}

/* ---------- Menüs ---------- */
let menuFor = null, menuOut = null;
// items: { label, run, danger, check, radio, keep } · { sep: true } · { head } · { colors, list, current, run } · { html }
//        · { label, range: [min, max, step], value, fmt, run(v) } · { label, custom: '#rrggbb', run(farbe) }
// keep: das Menü bleibt offen, run() gibt den neuen Haken zurück. Mit Reglern oder Farbwähler ist es ein kleiner Dialog.
function openMenu(anchor, items, at, id) {
  const again = id && menuFor?.id === id; // dasselbe Menü neu aufgebaut: ohne Einblenden
  closeMenu(true);
  const m = $('#menu');
  m.innerHTML = items.map((it, i) => it.sep ? '<div class="m-sep" role="separator"></div>'
    : it.head ? `<div class="m-head">${esc(it.head)}</div>`
      : it.html ? it.html
        : it.range ? `<label class="m-range"><span>${esc(it.label)}<output>${esc(it.fmt(it.value))}</output></span><input type="range" min="${it.range[0]}" max="${it.range[1]}" step="${it.range[2]}" value="${it.value}" data-mi="${i}"></label>`
          : it.custom ? `<label class="m-custom"><input type="color" value="${esc(it.custom)}" data-mi="${i}"><span>${esc(it.label)}</span><output>${esc(it.custom.toUpperCase())}</output></label>`
            : it.colors ? `<div class="m-colors${it.list ? ' m-palette' : ''}" role="group" aria-label="Farbe">${(it.list || COVERS).map(([c, name]) => `<button type="button" role="menuitemradio" aria-checked="${c === it.current}" aria-label="${name}" style="--c:${c}" data-mi="${i}" data-cover="${c}"></button>`).join('')}</div>`
              : `<button type="button" role="${it.check != null ? it.radio ? 'menuitemradio' : 'menuitemcheckbox' : 'menuitem'}"${it.check != null ? ` aria-checked="${!!it.check}"` : ''} class="${it.danger ? 'danger' : ''}" data-mi="${i}">${esc(it.label)}</button>`).join('');
  m._items = items;
  m.setAttribute('role', items.some(it => it.range || it.custom) ? 'dialog' : 'menu');
  m.setAttribute('aria-label', items.find(it => it.head)?.head || '');
  m.hidden = false;
  const r = anchor.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight, vw = innerWidth, vh = innerHeight;
  let x = at ? at.x : r.left + r.width / 2 - mw / 2, y = at ? at.y : r.bottom + 6;
  if (!at && y + mh > vh - 10) y = r.top - mh - 6;
  x = Math.max(10, Math.min(x, vw - mw - 10));
  y = Math.max(10, Math.min(y, vh - mh - 10));
  Object.assign(m.style, { left: x + 'px', top: y + 'px' });
  // klappt vom Anker aus auf: oben oder unten, waagrecht auf seiner Mitte
  m.style.transformOrigin = at ? `${at.x - x}px ${at.y - y}px` : `${Math.round(r.left + r.width / 2 - x)}px ${y < r.top ? '100%' : '0'}`;
  if (!again) play(m, [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], 180);
  menuFor = { anchor, id };
  anchor.setAttribute('aria-expanded', 'true');
  ($('[data-mi]', m) || m).focus({ preventScroll: true });
}
// now: ohne Ausblenden, etwa wenn gleich ein anderes Menü an seine Stelle tritt
function closeMenu(now) {
  const m = $('#menu');
  if (!m || m.hidden) return;
  if (menuFor) { menuFor.anchor.setAttribute('aria-expanded', 'false'); }
  menuFor = null;
  const gone = () => { menuOut?.cancel(); menuOut = null; m.hidden = true; m.style.pointerEvents = ''; };
  if (menuOut) { if (now) gone(); return; } // blendet schon aus
  const a = !now && play(m, [{ opacity: 1 }, { opacity: 0, transform: 'scale(.98)' }], 120, { easing: EASE_IN, fill: 'forwards' });
  if (!a) { gone(); return; }
  menuOut = a; m.style.pointerEvents = 'none';
  a.onfinish = () => { if (menuOut === a) gone(); };
}
$('#menu').addEventListener('click', e => {
  const b = e.target.closest('[data-mi]');
  if (!b) return;
  const it = $('#menu')._items[+b.dataset.mi];
  if (it.range || it.custom) return; // Regler und Farbwähler melden sich über „input“
  if (it.colors) { it.run(b.dataset.cover); $$('[data-cover]', $('#menu')).forEach(x => x.setAttribute('aria-checked', String(x === b))); return; }
  if (it.keep) { const v = it.run(); if (b.isConnected) b.setAttribute('aria-checked', String(!!v)); return; }
  const anchor = menuFor?.anchor;
  closeMenu();
  if (anchor && document.contains(anchor)) anchor.focus({ preventScroll: true });
  it.run();
});
$('#menu').addEventListener('input', e => {
  const el = e.target.closest('[data-mi]'), it = el && $('#menu')._items[+el.dataset.mi];
  if (!it || !(it.range || it.custom)) return;
  const v = it.range ? +el.value : el.value, out = el.closest('label').querySelector('output');
  it.run(v);
  out.textContent = it.range ? it.fmt(v) : v.toUpperCase();
});
$('#menu').addEventListener('keydown', e => {
  const list = $$('[data-mi]', $('#menu')), i = list.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus(); }
  else if (e.key === 'Escape' || e.key === 'Tab') { const a = menuFor?.anchor; closeMenu(); if (e.key === 'Escape' && a) { e.preventDefault(); a.focus(); } }
});
document.addEventListener('pointerdown', e => { if (menuFor && !e.target.closest('#menu') && !menuFor.anchor.contains(e.target)) closeMenu(); }, true);
addEventListener('resize', closeMenu);
$('#libMain').addEventListener('scroll', closeMenu, { passive: true });

function itemMenu(key, anchor, at, inTab) {
  const x = byKey(key);
  if (!x) return;
  if (menuFor && menuFor.id === key) { closeMenu(); return; }
  const fd = isFolder(x);
  let items;
  if (!fd && x.trashed) {
    items = [{ head: x.title }, { label: 'Wiederherstellen', run: () => restoreItems([x]) }, { sep: true }, { label: 'Endgültig löschen', danger: true, run: () => deleteForever([x]) }];
  } else {
    items = [
      { head: x.title },
      { label: 'Öffnen', run: () => fd ? goFolder(x.id) : openNotebook(x.id) },
      { label: 'Umbenennen', run: () => renameItem(x) },
      ...(fd ? [] : [{ label: 'Umschlag und Papier …', run: () => openNbDlg('edit', x) }]),
      { colors: true, current: x.color, run: c => setColor(x, c) },
      { label: x.fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten', run: () => toggleFav([x]) },
      { label: 'Verschieben …', run: () => openMove([x]) },
      ...(fd ? [] : [{ label: 'Duplizieren', run: () => { duplicate(x); if (inTab) openNotebook(store.notebooks[store.notebooks.indexOf(x) + 1].id); } }, { label: 'Als PDF', run: () => exportPdf(x, x.pages) }, { label: 'Sicherungsdatei', run: () => exportNb(x) }]),
      { sep: true },
      { label: fd ? 'Ordner löschen' : 'In den Papierkorb', danger: true, run: () => trashItems([x]) }
    ];
  }
  if (inTab) items = items.filter(it => it.label !== 'Öffnen');
  openMenu(anchor, items, at, key);
}
function newMenu() {
  if (menuFor && menuFor.id === 'new') { closeMenu(); return; }
  openMenu($('#libNew'), [
    { label: 'Notizbuch', run: newNotebook },
    { label: 'Ordner', run: newFolder },
    { sep: true },
    { label: 'Mit xbu gestalten …', run: () => openXbu() },
    { label: 'Datei importieren …', run: () => $('#libFile').click() },
    { label: 'Mit Claude/ChatGPT verbinden …', run: () => openConnect() }
  ], null, 'new');
}
function sortMenu() {
  if (menuFor && menuFor.id === 'sort') { closeMenu(); return; }
  const set = s => { ui.sort = s; saveUI(); renderLib(); };
  openMenu($('#libSort'), [
    { head: 'Sortieren nach' },
    { label: 'Datum', check: ui.sort !== 'name', run: () => set('date') },
    { label: 'Name', check: ui.sort === 'name', run: () => set('name') }
  ], null, 'sort');
}

/* ---------- Dialog: Name und Farbe ---------- */
let nameCb = null, nameColor = '', nameKind = '';
function askName(o, cb) {
  closeMenu();
  nameCb = cb; nameColor = o.color; nameKind = o.kind;
  $('#nameTitle').textContent = o.title;
  $('#nameGo').textContent = o.go;
  $('#nameIn').value = o.value;
  $('#nameSw').innerHTML = COVERS.map(([c, name]) => `<button type="button" role="radio" aria-checked="${c === o.color}" aria-label="${name}" style="--c:${c}" data-swatch="${c}"></button>`).join('');
  namePreview();
  openDlg($('#nameDlg'));
  $('#nameIn').focus(); $('#nameIn').select();
}
function namePreview() {
  const title = $('#nameIn').value.trim() || ' ';
  $('#namePrev').innerHTML = `<span class="art ${nameKind === 'fd' ? 'is-fd' : 'is-nb'}" style="--c:${esc(nameColor)}">${nameKind === 'fd' ? folderArt() : coverArt({ title })}</span>`;
}
$('#nameIn').addEventListener('input', () => { if (nameKind === 'nb') namePreview(); });
$('#nameSw').addEventListener('click', e => {
  const b = e.target.closest('[data-swatch]');
  if (!b) return;
  nameColor = b.dataset.swatch;
  $$('[data-swatch]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
  namePreview();
});
$('#nameSw').addEventListener('keydown', e => { // Pfeiltasten wie in einer Radiogruppe
  const list = $$('[data-swatch]'), i = list.indexOf(document.activeElement);
  if (i < 0 || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
  e.preventDefault();
  const n = list[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length];
  n.focus(); n.click();
});
$('#nameForm').onsubmit = e => {
  e.preventDefault();
  const title = $('#nameIn').value.trim();
  if (!title) { $('#nameIn').focus(); return; }
  closeDlg($('#nameDlg'));
  const cb = nameCb; nameCb = null;
  if (cb) cb(title, nameColor);
};
$('#nameCancel').onclick = () => { nameCb = null; closeDlg($('#nameDlg')); };

/* ---------- Dialog: Notizbuch anlegen, Umschlag und Papier (wie in Goodnotes) ---------- */
// mode: 'new' = neues Notizbuch, 'edit' = Titel, Umschlag und Papier eines Notizbuchs, 'page' = Papier der aktuellen Seite,
// 'add' = Seite hinzufügen: nur die Papierliste unter dem Knopf, Antippen fügt die Seite ein
const nbd = { mode: 'new', nb: null, page: null, pane: 'paper', color: '', cover: 'etikett', tpl: normTpl(), closed: new Set() };
const sheetMini = t => `<span class="sheet-mini${t.landscape ? ' quer' : ''}${t.tint !== 'weiss' ? ' tint-' + t.tint : ''}">${paperHTML(t.paper, t.landscape)}</span>`;
const coverName = c => (COVER_STYLES.find(x => x[0] === c) || COVER_STYLES[0])[1];
function openNbDlg(mode, n) {
  closeMenu();
  const page = mode === 'page' ? pageById(ui.currentPage) : null, add = mode === 'add', dlg = $('#nbDlg');
  if (mode === 'page' && !page) return;
  Object.assign(nbd, { mode, nb: n || null, page, pane: 'paper' });
  if (mode === 'new') Object.assign(nbd, { color: COVERS[0][0], cover: 'etikett', tpl: normTpl(ui.tpl) });
  else {
    // Vorschlag beim Hinzufügen: gleiches Papier wie die aktuelle leere Seite, sonst das des Notizbuchs
    const like = page || (add && n.pages.find(x => x.id === ui.currentPage && x.blank));
    Object.assign(nbd, { color: n.color, cover: n.cover, tpl: normTpl(like ? paperTpl(like) : n.tpl) });
  }
  $('#nbTitle').textContent = { new: 'Neues Notizbuch', edit: 'Notizbuch bearbeiten', page: 'Papier ändern', add: 'Seite hinzufügen' }[mode];
  $('#nbWhere').textContent = add ? 'hinter Seite ' + (n.pages.findIndex(x => x.id === ui.currentPage) + 1) : '';
  $('#nbName').value = mode === 'new' ? '' : n.title;
  $('#nbNameWrap').hidden = $('#nbCovCard').hidden = !!page || add;
  $('#nbAllWrap').hidden = mode !== 'edit';
  $('#nbAll').checked = false;
  $('#nbAllPages').hidden = mode !== 'page';
  $('#nbGo').hidden = add;
  $('#nbGo').textContent = { new: 'Notizbuch erstellen', edit: 'Speichern', page: 'Für diese Seite', add: '' }[mode];
  dlg.classList.toggle('page-mode', mode === 'page');
  dlg.classList.toggle('add-mode', add);
  if (add) {
    const r = $('#addPageBtn').getBoundingClientRect(); // am Handy ausgeblendet, dort füllt das Fenster den Bildschirm
    dlg.style.setProperty('--top', r.bottom + 8 + 'px');
    dlg.style.setProperty('--right', innerWidth - r.right + 'px');
  }
  renderNbDlg();
  $('#nbPane').scrollTop = 0;
  openDlg(dlg);
  // auf Touchgeräten nicht gleich die Tastatur öffnen: sie würde die Vorlagen verdecken
  const sel = $('#nbPane [aria-checked="true"], #nbPane [aria-current]');
  if (!page && !add && !matchMedia('(pointer: coarse)').matches) $('#nbName').focus();
  else if (sel) sel.focus({ preventScroll: true });
  if (sel) sel.scrollIntoView({ block: 'nearest' });
}
function nbdTitle() { return $('#nbName').value.trim() || (nbd.mode === 'new' ? 'Unbenanntes Notizbuch' : nbd.nb.title); }
function renderNbSide() {
  const t = nbd.tpl;
  $('#nbCovPrev').innerHTML = `<span class="art is-nb" style="--c:${esc(nbd.color)}">${coverArt({ title: nbdTitle(), cover: nbd.cover })}</span>`;
  $('#nbCovName').textContent = coverName(nbd.cover);
  $('#nbPapPrev').innerHTML = sheetMini(t);
  $('#nbPapName').textContent = paperLabel(t);
}
// Die Ausrichtung wechseln nur leere Seiten (applyPaper); beim Papier einer beschriebenen Seite ist sie deshalb gesperrt
const orientLocked = () => nbd.mode === 'page' && !pageEmpty(nbd.page);
function renderNbDlg() {
  const t = nbd.tpl, paperPane = nbd.pane === 'paper', add = nbd.mode === 'add';
  renderNbSide();
  $$('#nbDlg [data-pane]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pane === nbd.pane)));
  $('#nbPaperOpts').hidden = !paperPane;
  $('#nbCoverOpts').hidden = paperPane;
  $('#nbTint').innerHTML = TINTS.map(([id, name]) => `<button type="button" data-tint="${id}" aria-pressed="${id === t.tint}"><i class="tint-dot tint-${id}"></i>${name}</button>`).join('');
  $$('#nbOrient [data-orient]').forEach(b => {
    b.setAttribute('aria-pressed', String((b.dataset.orient === 'quer') === t.landscape));
    b.disabled = orientLocked();
  });
  $('#nbColors').innerHTML = COVERS.map(([c, name]) => `<button type="button" role="radio" aria-checked="${c === nbd.color}" aria-label="${name}" title="${name}" style="--c:${c}" data-ncolor="${c}"></button>`).join('');
  const pane = $('#nbPane'), top = pane.scrollTop;
  if (paperPane) {
    const groups = [...new Set(PAPERS.map(x => x[2]))];
    pane.innerHTML = groups.map(g => `<details class="nbd-group" data-group="${esc(g)}"${nbd.closed.has(g) ? '' : ' open'}><summary>${esc(g)}</summary>
      <div class="tpl-grid${t.landscape ? ' quer' : ''}" role="${add ? 'group' : 'radiogroup'}" aria-label="${esc(g)}">${PAPERS.filter(x => x[2] === g).map(([id, name]) =>
        `<button type="button" class="tpl" data-tpl="${id}" ${add ? (id === t.paper ? 'aria-current="true"' : '') : `role="radio" aria-checked="${id === t.paper}"`}>${sheetMini({ ...t, paper: id })}<span>${name}</span></button>`).join('')}</div></details>`).join('');
  } else {
    pane.innerHTML = `<div class="nbd-group"><h3>Umschlag</h3><div class="tpl-grid covs" role="radiogroup" aria-label="Umschlag">${COVER_STYLES.map(([id, name]) =>
      `<button type="button" class="tpl" role="radio" data-cov="${id}" aria-checked="${id === nbd.cover}"><span class="art is-nb" style="--c:${esc(nbd.color)}">${coverArt({ title: nbdTitle(), cover: id })}</span><span>${name}</span></button>`).join('')}</div></div>`;
  }
  pane.scrollTop = top;
  let note = '';
  if (orientLocked()) note = 'Die Seite ist beschrieben und bleibt im ' + (nbd.page.landscape ? 'Querformat.' : 'Hochformat.');
  else if (nbd.mode === 'edit') note = 'Neue Seiten bekommen dieses Papier.';
  $('#nbNote').textContent = note;
}
$('#nbName').addEventListener('input', renderNbSide);
$('#nbPane').addEventListener('toggle', e => {
  const d = e.target.closest('details[data-group]');
  if (!d) return;
  if (d.open) nbd.closed.delete(d.dataset.group);
  else nbd.closed.add(d.dataset.group);
}, true);
const NBD_KEYS = ['tpl', 'cov', 'ncolor', 'tint', 'orient', 'pane'];
$('#nbDlg').addEventListener('click', e => {
  if (nbd.mode === 'add' && e.target === e.currentTarget) { closeDlg(e.currentTarget); return; } // neben die Liste getippt
  const b = e.target.closest('button');
  if (!b || b.disabled || !nbd.mode) return;
  const key = NBD_KEYS.find(k => b.dataset[k]);
  if (!key) return;
  const v = b.dataset[key];
  if (key === 'pane') nbd.pane = v;
  else if (key === 'tpl') nbd.tpl.paper = v;
  else if (key === 'tint') nbd.tpl.tint = v;
  else if (key === 'orient') nbd.tpl.landscape = v === 'quer';
  else if (key === 'ncolor') nbd.color = v;
  else nbd.cover = v;
  if (key === 'tpl' && nbd.mode === 'add') { applyNbDlg(false); return; }
  renderNbDlg();
  const again = $(`#nbDlg [data-${key}="${v}"]`); // Fokus bleibt nach dem Neuzeichnen
  if (again) again.focus({ preventScroll: true });
});
$('#nbDlg').addEventListener('dblclick', e => { // Doppeltipp auf eine Vorlage: gleich übernehmen
  if (nbd.mode && e.target.closest('[data-tpl], [data-cov]')) $('#nbForm').requestSubmit();
});
$('#nbDlg').addEventListener('keydown', e => { // Pfeiltasten in Vorlagen und Farben wie in einer Radiogruppe
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
  const group = document.activeElement && document.activeElement.closest('[role="radiogroup"], .tpl-grid');
  if (!group) return;
  const list = $$('button', group), i = list.indexOf(document.activeElement);
  if (i < 0) return;
  e.preventDefault();
  const next = list[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length];
  if (nbd.mode === 'add') next.focus(); else next.click(); // beim Hinzufügen fügt erst Enter die Seite ein
});
$('#nbCancel').onclick = () => closeDlg($('#nbDlg'));
$('#nbAllPages').onclick = () => applyNbDlg(true);
$('#nbForm').onsubmit = e => { e.preventDefault(); applyNbDlg(false); };
function applyNbDlg(allPages) {
  const t = { ...nbd.tpl }, n = nbd.nb;
  const title = nbdTitle();
  closeDlg($('#nbDlg'));
  if (nbd.mode === 'new') {
    ui.tpl = t; // das nächste Notizbuch beginnt mit demselben Papier
    const nn = normNotebook({ id: uid(), title, color: nbd.color, cover: nbd.cover, tpl: t, folder: targetFolder(), pages: [blankPage('', t)] });
    store.notebooks.push(nn);
    openNotebook(nn.id);
    return;
  }
  if (!store.notebooks.includes(n)) return; // inzwischen gelöscht, etwa durch den Abgleich
  if (nbd.mode === 'add') {
    nbd.mode = ''; // ein Doppeltipp fügt nur eine Seite ein
    if (n.id === store.current) addPage(t);
    return;
  }
  const undoAction = n.id === store.current ? { label: 'Rückgängig', run: undo } : null;
  if (nbd.mode === 'edit') {
    if (title !== n.title) n.changed = Date.now();
    Object.assign(n, { title, color: nbd.color, cover: nbd.cover, tpl: t });
    const count = $('#nbAll').checked ? applyPaper(n, n.pages, t, true) : 0;
    afterChange(n);
    if (count) toast(count === 1 ? 'Papier auf 1 Seite geändert.' : `Papier auf ${count} Seiten geändert.`, false, undoAction);
    return;
  }
  // Papier ändern: diese Seite oder alle Seiten (dann auch für neue Seiten)
  if (allPages) n.tpl = t;
  const count = applyPaper(n, allPages ? n.pages : [nbd.page], t, true);
  save();
  syncPageControls();
  if (count) toast(allPages ? `Papier auf ${count === 1 ? '1 Seite' : count + ' Seiten'} geändert.` : 'Papier der Seite geändert.', false, undoAction);
}

/* ---------- Dialog: Verschieben ---------- */
let moveTarget = '', moveRun = null;
// rows: Zeilen mit data-to; target ist anfangs gewählt, done(to) läuft nach „Hierher verschieben“
function showMove(text, rows, target, done) {
  moveTarget = target; moveRun = done;
  $('#moveSub').textContent = text;
  $('#moveTree').innerHTML = rows.join('');
  markMove();
  openDlg($('#moveDlg'));
  ($(`[data-to="${CSS.escape(moveTarget)}"]`, $('#moveTree')) || $('[data-to]', $('#moveTree'))).focus();
}
function openMove(list) {
  closeMenu();
  const blocked = new Set();
  list.filter(isFolder).forEach(f => subtree(f.id).forEach(id => blocked.add(id)));
  const first = list[0];
  const target = list.length === 1 ? (isFolder(first) ? liveParent(first) : nbFolder(first)) : (lib.view === 'docs' ? lib.folder : '');
  const byName = (a, b) => a.title.localeCompare(b.title, 'de', { numeric: true });
  const rows = [`<button type="button" role="radio" data-to="" style="--d:0"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10.5L12 4l8 6.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/></svg>Dokumente</button>`];
  const walk = (pid, d) => childFolders(pid).sort(byName).forEach(f => {
    if (blocked.has(f.id)) return;
    rows.push(`<button type="button" role="radio" data-to="${esc(f.id)}" style="--d:${d};--c:${esc(f.color)}"><span class="tree-fd" aria-hidden="true"></span>${esc(f.title)}</button>`);
    walk(f.id, d + 1);
  });
  walk('', 1);
  showMove(list.length === 1 ? `„${first.title}“ in einen Ordner verschieben.` : `${list.length} Objekte in einen Ordner verschieben.`, rows, target, to => moveItems(list, to));
}
function markMove() { $$('[data-to]', $('#moveTree')).forEach(b => b.setAttribute('aria-checked', String(b.dataset.to === moveTarget))); }
$('#moveTree').addEventListener('click', e => { const b = e.target.closest('[data-to]'); if (b) { moveTarget = b.dataset.to; markMove(); } });
$('#moveTree').addEventListener('dblclick', e => { if (e.target.closest('[data-to]')) $('#moveForm').requestSubmit(); });
$('#moveForm').onsubmit = e => { e.preventDefault(); closeDlg($('#moveDlg')); moveRun(moveTarget); };
$('#moveCancel').onclick = () => closeDlg($('#moveDlg'));

/* ---------- Auswählen ---------- */
function startSelect() { lib.select = true; lib.picked.clear(); closeMenu(); renderLib(); }
function endSelect(render = true) {
  if (!lib.select && !lib.picked.size) return;
  lib.select = false; lib.picked.clear();
  if (render && libOpen()) renderLib();
}
const pickedItems = () => [...lib.picked].map(byKey).filter(Boolean);
function renderSelBar() {
  const bar = $('#libSelBar'), was = bar.hidden;
  bar.hidden = !lib.select;
  if (was && lib.select) play(bar, [{ opacity: 0, transform: 'translate(-50%, 12px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], 300);
  $('#lib').classList.toggle('has-selbar', lib.select);
  if (!lib.select) return;
  const n = lib.picked.size, trash = lib.view === 'trash' && !lib.q.trim();
  $('#libSelCount').textContent = n ? `${n} ausgewählt` : 'Tippe auf Objekte';
  $('#libSelBtns').innerHTML = (trash
    ? [['restore', 'Wiederherstellen'], ['forever', 'Endgültig löschen', 'danger']]
    : [['move', 'Verschieben'], ['fav', 'Favorit'], ['trash', 'Löschen', 'danger']])
    .map(([a, l, c]) => `<button type="button" class="chip ${c || ''}" data-sel-do="${a}"${n ? '' : ' disabled'}>${l}</button>`).join('');
}
$('#libSelBar').addEventListener('click', e => {
  const b = e.target.closest('[data-sel-do]');
  if (!b) return;
  const list = pickedItems(), a = b.dataset.selDo;
  if (a === 'move') openMove(list);
  else if (a === 'fav') { toggleFav(list); }
  else if (a === 'trash') trashItems(list);
  else if (a === 'restore') restoreItems(list);
  else if (a === 'forever') deleteForever(list);
});
$('#libSelDone').onclick = () => endSelect();

/* ---------- Suchen ---------- */
function clearSearch(render = true) {
  lib.q = ''; $('#libSearch').value = '';
  $('#libSearchBox').hidden = true; $('#libSearchBtn').setAttribute('aria-expanded', 'false');
  if (render) renderLib();
}
$('#libSearchBtn').onclick = () => {
  if (!$('#libSearchBox').hidden) { clearSearch(); $('#libSearchBtn').focus(); return; }
  $('#libSearchBox').hidden = false; $('#libSearchBtn').setAttribute('aria-expanded', 'true');
  $('#libSearch').focus();
};
$('#libSearch').addEventListener('input', e => { lib.q = e.target.value; renderLib(); });
$('#libSearch').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); clearSearch(); $('#libSearchBtn').focus(); } });

/* ---------- Bedienung ---------- */
const grid = $('#libGrid');
let pressFired = false;
$('#lib').addEventListener('click', e => {
  if (pressFired) { pressFired = false; e.preventDefault(); return; } // nach langem Drücken kein Öffnen
  const t = e.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  if (d.open) {
    if (lib.select) { lib.picked.has(d.open) ? lib.picked.delete(d.open) : lib.picked.add(d.open); renderLib(); $(`[data-open="${CSS.escape(d.open)}"]`, grid)?.focus(); return; }
    const x = byKey(d.open);
    if (!x) return;
    if (isFolder(x)) goFolder(x.id);
    else if (x.trashed) itemMenu(d.open, t);
    else zoomOpen(t, x.id);
  }
  else if (d.menu) itemMenu(d.menu, t);
  else if (d.crumb != null) goFolder(d.crumb);
  else if (d.libview) { lib.view = d.libview; lib.folder = ''; endSelect(false); clearSearch(false); renderLib(); $('#libMain').scrollTop = 0; rise(lib.view === 'acct' ? $('#libAcctPage') : $('#libGrid'), 260); }
  else if (d.do === 'newNb') newNotebook();
  else if (d.do === 'newFd') newFolder();
  else if (d.do === 'xbu') openXbu();
});
// Rechtsklick und langes Drücken öffnen das Menü des Objekts
grid.addEventListener('contextmenu', e => {
  const it = e.target.closest('.item');
  if (!it || lib.select) return;
  e.preventDefault();
  itemMenu(it.dataset.key, $('.iname', it), e.pointerType === 'touch' || !e.clientX ? null : { x: e.clientX, y: e.clientY });
});
let press = null;
grid.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch' || lib.select) return;
  const it = e.target.closest('.item');
  if (!it) return;
  press = { x: e.clientX, y: e.clientY, t: setTimeout(() => { press = null; pressFired = true; itemMenu(it.dataset.key, $('.iname', it)); }, 520) };
});
const endPress = () => { if (press) { clearTimeout(press.t); press = null; } };
grid.addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) endPress(); });
grid.addEventListener('pointerup', endPress);
grid.addEventListener('pointercancel', endPress);
// Ziehen und Ablegen am Rechner: auf einen Ordner, auf den Pfad oben oder auf „Dokumente“
let dragKeys = null;
grid.addEventListener('dragstart', e => {
  const it = e.target.closest('.item');
  if (!it) return;
  dragKeys = lib.picked.has(it.dataset.key) ? [...lib.picked] : [it.dataset.key];
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', byKey(it.dataset.key)?.title || '');
  it.classList.add('dragging');
});
grid.addEventListener('dragend', () => { dragKeys = null; $$('.dragging, .drop-on').forEach(x => x.classList.remove('dragging', 'drop-on')); });
function dropTarget(e) {
  if (!dragKeys) return null;
  const fdItem = e.target.closest('.item.is-fd'), crumb = e.target.closest('[data-crumb]'), docs = e.target.closest('[data-libview="docs"]');
  const el = fdItem || crumb || docs;
  if (!el) return null;
  const id = fdItem ? fdItem.dataset.key.slice(3) : crumb ? crumb.dataset.crumb : '';
  const list = dragKeys.map(byKey).filter(Boolean);
  if (list.some(x => isFolder(x) && subtree(x.id).has(id))) return null; // nicht in sich selbst
  return { el, id, list };
}
$('#lib').addEventListener('dragover', e => {
  const t = dropTarget(e);
  $$('.drop-on').forEach(x => { if (!t || x !== t.el) x.classList.remove('drop-on'); });
  if (!t) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  t.el.classList.add('drop-on');
});
$('#lib').addEventListener('drop', e => {
  const t = dropTarget(e);
  if (!t) return;
  e.preventDefault();
  t.el.classList.remove('drop-on');
  moveItems(t.list, t.id);
});
$('#lib').addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.target.closest('#menu, #libSearch')) return;
  if (lib.select) { e.preventDefault(); endSelect(); }
});

$('#libNew').onclick = newMenu;
$('#libSort').onclick = sortMenu;
$('#libSelect').onclick = () => lib.select ? endSelect() : startSelect();
$('#libEmptyTrash').onclick = () => {
  const list = store.notebooks.filter(n => n.trashed);
  if (list.length && confirm(`Alle ${list.length} ${list.length === 1 ? 'Notizbuch' : 'Notizbücher'} im Papierkorb endgültig löschen? Das gilt auf allen Geräten und lässt sich nicht rückgängig machen.`)) deleteForever(list, true);
};
$('#libFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); };
$('#homeBtn').onclick = () => libOpen() ? $('.lib-nav [data-libview="docs"]').click() : goHome(); // schon da: zurück zu allen Dokumenten
$('#sideHome').onclick = goHome;
