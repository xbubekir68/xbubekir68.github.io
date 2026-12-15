/* xnotes – KI-Funktionen über xbu („powered by xbu“) und Import von PDF, Folien, Fotos und Text.
   xbu läuft über den xbubekir-Server (Supabase-Funktion „gemini“) mit dem gemeinsamen Konto, der Schlüssel bleibt dort.
   Ohne Konto gehen Text, Markdown, JSON und Folien (nur als Text) trotzdem. */
'use strict';

// Erst Gemini 3.8 Flash. Ist es überlastet (503) oder sein Kontingent aufgebraucht (429), springt Flash-Lite ein.
// Beide Modelle lässt die Supabase-Funktion „gemini“ zu.
const XBU_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];
const MAX_FILE = 15 * 1024 * 1024; // größere Dateien schafft die Anfrage an den Server nicht zuverlässig
const LAYOUT = CLAUDE_PROMPT.replace(/\n*Hier ist mein Skript:\s*$/, '') + '\n\nAntworte ausschließlich mit dem Markdown, ohne Einleitung und ohne Codeblock drumherum. Schreib auf Deutsch, außer das Material ist in einer anderen Sprache.';
// Vorübergehende Fehler von Google. Fehler des eigenen Servers (etwa ein fehlender Schlüssel) gehen nicht weg, wenn man es nochmal versucht.
const overloaded = r => [429, 500, 502, 503, 504].includes(r.status) && r.j.error?.status !== 'XBUBEKIR_SERVER';

async function xbuCall(model, token, body) {
  const res = await fetch(`${SB_FN}/v1beta/models/${model}:generateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + token }, body
  }).catch(() => { throw new Error('Keine Verbindung zu xbu. Bist du online?'); });
  return { status: res.status, ok: res.ok, j: await res.json().catch(() => ({})) };
}

// onWait(text) meldet, dass xbu wegen Überlastung wartet oder auf Flash-Lite wechselt
async function xbu(system, parts, temperature = 0.4, onWait) {
  const token = await accessToken(); // konto.js
  if (!token) { needAccount('xbu läuft über dein Konto. Melde dich an, dann kann xbu für dich gestalten und antworten.'); throw new Error(''); }
  const body = JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { temperature } });
  let r;
  for (let i = 0; i < XBU_MODELS.length; i++) {
    r = await xbuCall(XBU_MODELS[i], token, body);
    if (overloaded(r) && r.status !== 429) { // überlastet: kurz warten, ein zweiter Versuch klappt oft schon
      onWait?.('Gemini ist gerade überlastet. xbu versucht es gleich noch einmal …');
      await new Promise(ok => setTimeout(ok, 1500 + Math.random() * 1000));
      r = await xbuCall(XBU_MODELS[i], token, body);
    }
    if (!overloaded(r) || i === XBU_MODELS.length - 1) break;
    onWait?.('Gemini Flash ist gerade überlastet. xbu antwortet mit Flash-Lite …');
  }
  const j = r.j;
  if (r.status === 403) throw new Error('Dein Konto ist für xbu noch nicht freigeschaltet.');
  if (r.status === 429 && overloaded(r)) throw new Error('Das Gratis-Kontingent von Gemini ist gerade aufgebraucht. Meist reicht eine Minute Pause. Ist das Tageslimit erreicht, geht es morgens um 8 oder 9 Uhr weiter.');
  if (overloaded(r)) throw new Error('Gemini ist gerade überlastet. Das geht meist schnell vorbei. Versuch es in ein paar Minuten noch einmal.');
  if (!r.ok) throw new Error(j.error?.message || `xbu antwortet gerade nicht (Fehler ${r.status}).`);
  const c = j.candidates?.[0];
  const text = (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
  if (!text) throw new Error(c?.finishReason === 'SAFETY' ? 'xbu hat die Antwort zurückgehalten.' : 'xbu hat nichts zurückgegeben. Versuch es noch einmal.');
  return text;
}
const unfence = s => s.replace(/^\s*```(?:markdown|md)?\s*\n/i, '').replace(/\n```\s*$/, '').trim();
const b64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(f); });
const extOf = f => ((f.name.match(/\.([^.]+)$/) || [])[1] || '').toLowerCase();
const baseName = f => f.name.replace(/\.[^.]+$/, '');
const isText = f => ['md', 'markdown', 'txt', 'json'].includes(extOf(f)) || /^text\//.test(f.type);

/* ---------- Datei hochladen ---------- */
async function importFile(f) {
  if (isText(f)) { const res = parseInput(await f.text(), baseName(f)); if (res) insertPages(res, true, false); return; }
  if (extOf(f) === 'pdf' || extOf(f) === 'pptx' || /^image\//.test(f.type)) { openXbu(f); return; }
  toast('Dieses Format kann xnotes noch nicht lesen. Nimm PDF, PowerPoint (.pptx), ein Foto oder Text.', true);
}

/* ---------- Dialog „Mit xbu gestalten“ ---------- */
let xbuFile = null, xbuTarget = 'new', xbuBusy = false;
function setXbuTarget(t) { xbuTarget = t; $$('[data-target]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.target === t))); }
function openXbu(file) {
  closeDrawers(); closeMenu();
  const fromLib = libOpen(); // aus der Bibliothek entsteht immer ein neues Notizbuch
  $('#xbuForm [role="radiogroup"]').hidden = fromLib;
  if (fromLib) setXbuTarget('new');
  setXbuFile(file || null);
  $('#xbuMsg').textContent = '';
  $('#xbuMsg').className = 'status-line';
  if (!session) xbuNote('Für xbu brauchst du dein Konto. Folien kann xnotes auch ohne xbu als einfache Seiten übernehmen.');
  openDlg($('#xbuDlg'));
}
function xbuNote(t, bad) { const m = $('#xbuMsg'); m.textContent = t; m.className = 'status-line' + (bad ? ' bad' : ''); }
function setXbuFile(f) {
  if (f && f.size > MAX_FILE) { toast(`Die Datei ist zu groß (${Math.round(f.size / 1048576)} MB). Bis 15 MB geht es.`, true); f = null; }
  xbuFile = f;
  $('#xbuFileName').textContent = f ? `${f.name} · ${Math.max(1, Math.round(f.size / 1024))} KB` : 'Keine Datei gewählt';
  $('#xbuClear').hidden = !f;
  $('#xbuLocal').hidden = !(f && extOf(f) === 'pptx'); // Folien gehen auch ohne KI
}
async function xbuParts() {
  const parts = [], f = xbuFile, text = $('#xbuText').value.trim();
  if (f) {
    if (extOf(f) === 'pptx') {
      const slides = await XLib.pptxSlides(await f.arrayBuffer());
      if (!slides.some(s => s.lines.length)) throw new Error('In den Folien steht kein Text (vielleicht nur Bilder). Exportiere sie als PDF und lade das hoch.');
      parts.push({ text: `Folien aus „${f.name}“:\n\n` + slides.map(s => `Folie ${s.n}:\n${s.lines.join('\n')}`).join('\n\n') });
    } else if (isText(f)) parts.push({ text: `Skript aus „${f.name}“:\n\n${await f.text()}` });
    else parts.push({ inlineData: { mimeType: f.type || (extOf(f) === 'pdf' ? 'application/pdf' : 'image/jpeg'), data: await b64(f) } });
  }
  if (text) parts.push({ text: (f ? 'Dazu von mir: ' : 'Mein Skript:\n\n') + text });
  return parts;
}
async function runXbu() {
  if (xbuBusy) return;
  if (!xbuFile && !$('#xbuText').value.trim()) { xbuNote('Wähle eine Datei oder füge Text ein.', true); return; }
  const go = $('#xbuGo');
  xbuBusy = true; go.disabled = true; go.textContent = 'xbu gestaltet …';
  xbuNote(xbuFile && extOf(xbuFile) === 'pdf' ? 'xbu liest das PDF. Bei langen Skripten dauert das bis zu einer Minute.' : 'xbu gestaltet deine Seiten …');
  try {
    const md = await xbu(LAYOUT, await xbuParts(), 0.4, t => xbuNote(t));
    const title = xbuFile ? baseName(xbuFile) : 'Von xbu';
    const res = parseInput(unfence(md), title);
    if (!res || !res.pages.length) throw new Error('xbu hat keine Seiten im richtigen Format geschickt. Versuch es noch einmal.');
    closeDlg($('#xbuDlg'));
    insertPages(res, xbuTarget === 'new', true);
    $('#xbuText').value = ''; setXbuFile(null);
  } catch (e) {
    if (e.message) xbuNote(e.message, true);
  } finally {
    xbuBusy = false; go.disabled = false; go.textContent = 'Gestalten';
  }
}
async function localSlides() { // Folien ohne xbu: eine Seite je Folie
  try {
    const slides = await XLib.pptxSlides(await xbuFile.arrayBuffer());
    const res = parseInput(XLib.slidesToMd(slides, baseName(xbuFile)), baseName(xbuFile));
    closeDlg($('#xbuDlg'));
    insertPages(res, xbuTarget === 'new', false);
    setXbuFile(null);
  } catch (e) { xbuNote('Die Folien ließen sich nicht lesen: ' + e.message, true); }
}

/* ---------- Seite mit xbu verbessern: gleiche Seite, Handschrift wandert mit ---------- */
async function improvePage() {
  const p = pageById(ui.currentPage), btn = $('#improveBtn');
  if (!p || !p.blocks.length) { toast('Auf dieser Seite steht noch nichts, was xbu verbessern könnte.'); return; }
  if (btn.disabled) return;
  btn.disabled = true; $('strong', btn).textContent = 'xbu verbessert die Seite …';
  try {
    const md = await xbu(LAYOUT + `\n\nAufgabe: Verbessere genau diese eine Seite. Mach sie verständlicher und besser gegliedert, markiere Fachbegriffe, mit mindestens einem Merke-Kasten und einer Übung. Der Inhalt bleibt derselbe, erfinde nichts dazu. Behalte den Seitentitel exakt bei: „## ${p.title || 'Notizen'}“. Gib nur diese eine Seite zurück, ohne #-Kapitelzeile.`, [{ text: XLib.pageToMd({ ...p, texts: [] }) }], 0.4, () => { $('strong', btn).textContent = 'xbu versucht es noch einmal …'; });
    const res = parseInput(unfence(md), p.title || 'Notizen');
    const np = res && res.pages[0];
    if (!np || !np.blocks.length) throw new Error('xbu hat keine brauchbare Seite geschickt. Versuch es noch einmal.');
    const cur = pageById(p.id);
    if (!cur) return; // inzwischen gelöscht
    np.title = cur.title; np.chapter = cur.chapter; np.layout = cur.layout;
    const before = snapshot(cur.id), n = nb();
    n.pages[n.pages.indexOf(cur)] = replacePage(cur, np);
    renderPage(cur.id); renderSide(); commit(cur.id, before);
    toast('xbu hat die Seite verbessert. Deine Handschrift ist mitgewandert, rückgängig geht auch.');
  } catch (e) {
    if (e.message) toast(e.message, true);
  } finally {
    btn.disabled = false; $('strong', btn).textContent = 'Seite mit xbu verbessern';
  }
}

/* ---------- Quellen wie in Gemini Notebook ---------- */
// Das Material bleibt als Text im Notizbuch. PDFs und Fotos liest xbu einmal ab, Folien und Text gehen ohne KI.
// shortcut: sehr lange PDFs (weit über 100 Seiten) kürzt Gemini beim Ablesen; dann in Teilen hochladen oder Datei-Speicher in Supabase anbinden.
const SRC_MAX = 400000; // Zeichen: localStorage teilt sich xnotes mit xbu, ein paar Bücher sollen hineinpassen
const READ_SRC = 'Gib den Inhalt dieser Datei vollständig und wörtlich als Markdown wieder, in der Sprache des Originals. Überschriften mit #, Tabellen als Markdown-Tabellen, Formeln in LaTeX zwischen $ oder $$. Abbildungen und Diagramme beschreibst du kurz in eckigen Klammern, etwa [Abbildung: Aufbau eines Huffman-Baums]. Hat die Datei Seiten, beginnt jede mit einer eigenen Zeile „--- Seite N ---“. Nichts weglassen, nichts zusammenfassen, keine Einleitung, kein Codeblock drumherum.';
const kindOf = f => extOf(f) === 'pdf' ? 'pdf' : extOf(f) === 'pptx' ? 'folien' : /^image\//.test(f.type) ? 'bild' : 'text';
const DOC_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z"/><path d="M14 3.5V8h4M10 12h5M10 15.5h5"/></svg>';
let reading = [], srcOpen = null; // reading: Dateien, die xbu gerade liest ({ nb, title })

async function readSource(f, kind) {
  if (kind === 'text') return f.text();
  if (kind === 'folien') {
    const slides = await XLib.pptxSlides(await f.arrayBuffer());
    if (!slides.some(s => s.lines.length)) throw new Error('In den Folien steht kein Text (vielleicht nur Bilder). Exportiere sie als PDF und lade das hoch.');
    return slides.map(s => `--- Folie ${s.n} ---\n${s.lines.join('\n')}`).join('\n\n');
  }
  return unfence(await xbu(READ_SRC, [{ inlineData: { mimeType: f.type || (kind === 'pdf' ? 'application/pdf' : 'image/jpeg'), data: await b64(f) } }], 0.1));
}
async function addSource(f) {
  const n = nb(), kind = kindOf(f);
  if (n === NONE) return;
  if (kind === 'text' && !isText(f)) { toast('Dieses Format kann xnotes noch nicht lesen. Nimm PDF, PowerPoint (.pptx), ein Foto oder Text.', true); return; }
  if (f.size > MAX_FILE) { toast(`Die Datei ist zu groß (${Math.round(f.size / 1048576)} MB). Bis 15 MB geht es.`, true); return; }
  if ((kind === 'pdf' || kind === 'bild') && !session) { needAccount('PDFs und Fotos liest xbu über dein Konto. Melde dich an, dann wird daraus eine Quelle.'); return; }
  const job = { nb: n.id, title: baseName(f) };
  reading.push(job); renderSources();
  try {
    const text = (await readSource(f, kind)).trim();
    if (!text) throw new Error('In der Datei steht kein lesbarer Text.');
    const q = normSource({ id: uid(), title: job.title, kind, text: text.slice(0, SRC_MAX), added: Date.now() });
    n.sources.push(q); // n bleibt dasselbe Notizbuch, auch wenn inzwischen ein anderes offen ist
    save(q);
    toast(`„${q.title}“ ist jetzt eine Quelle. xbu antwortet auch daraus.` + (text.length > SRC_MAX ? ' Sie war sehr lang, behalten ist nur der Anfang.' : ''), false,
      nb() === n ? { label: 'Lernseiten gestalten', run: () => designFrom(q.id) } : null);
  } catch (e) { if (e.message) toast(e.message, true); }
  finally { reading = reading.filter(x => x !== job); renderSources(); }
}
function renderSources() {
  const n = nb(), words = t => { const k = t.split(/\s+/).length; return k === 1 ? '1 Wort' : k.toLocaleString('de-DE') + ' Wörter'; };
  $('#srcList').innerHTML = n.sources.map(q => `<button class="row-btn src" type="button" data-src="${esc(q.id)}">${DOC_ICON}<span><b>${esc(q.title)}</b><small>${SOURCE_KINDS[q.kind]} · ${words(q.text)}</small></span></button>`).join('')
    + reading.filter(j => j.nb === n.id).map(j => `<div class="row-btn src busy" role="status">${DOC_ICON}<span><b>${esc(j.title)}</b><small>xbu liest die Datei …</small></span></div>`).join('');
}
// Text der Quelle zum Lesen: Überschriften, Seitenmarken, Absätze mit Fachbegriffen und Formeln wie auf den Seiten
// shortcut: Tabellen und mehrzeilige $$-Formeln erscheinen als Text; reicht zum Nachlesen, sonst mdToPages nutzen
function srcHTML(t) {
  let out = '', para = [];
  const flush = () => { if (para.length) out += '<p>' + para.map(inline).join('<br>') + '</p>'; para = []; };
  for (const line of t.split('\n')) {
    const h = line.match(/^#{1,6}\s+(.+)/), pg = line.match(/^-{3}\s*((?:Seite|Folie)\s+\d+)\s*-{3}$/);
    if (h || pg || !line.trim()) flush();
    if (h) out += `<h3>${inline(h[1])}</h3>`;
    else if (pg) out += `<p class="src-pg">${esc(pg[1])}</p>`;
    else if (line.trim()) para.push(line);
  }
  flush();
  return out;
}
function openSource(id) {
  const q = nb().sources.find(x => x.id === id);
  if (!q) { toast('Diese Quelle gibt es nicht mehr.', true); return; }
  srcOpen = q.id;
  closeDrawers();
  $('#srcTitle').textContent = q.title;
  $('#srcMeta').textContent = `${SOURCE_KINDS[q.kind]} · hinzugefügt am ${new Date(q.added).toLocaleDateString('de-DE')}`;
  $('#srcText').innerHTML = srcHTML(q.text);
  openDlg($('#srcDlg'));
  $('#srcText').scrollTop = 0;
}
// Lernseiten aus einer Quelle: derselbe Dialog wie beim Hochladen, mit ihrem Text als Datei
function designFrom(id) {
  const q = nb().sources.find(x => x.id === id);
  if (!q) return;
  if ($('#srcDlg').open) closeDlg($('#srcDlg'));
  openXbu(new File([q.text], q.title + '.txt', { type: 'text/plain' }));
  setXbuTarget('add');
}
function removeSource() {
  const n = nb(), i = n.sources.findIndex(x => x.id === srcOpen);
  if (i < 0) return;
  const [q] = n.sources.splice(i, 1);
  closeDlg($('#srcDlg'));
  save(); renderSources();
  toast(`Quelle „${q.title}“ entfernt.`, false, { label: 'Rückgängig', run: () => { n.sources.splice(i, 0, q); save(); renderSources(); } });
}

/* ---------- Frag dein Notizbuch ---------- */
// [S. 3] wird zum Sprung auf die Seite, [Q1] öffnet die Quelle; auch zusammen wie [S. 2, Q1]
function refLinks(html, pages, srcs) {
  return html.replace(/\[((?:S\.\s*\d+|Q\s*\d+)(?:\s*[,;]\s*(?:S\.\s*\d+|Q\s*\d+))*)\]/g, (m, list) => list.split(/\s*[,;]\s*/).map(ref => {
    const [, kind, k] = ref.match(/^(S\.|Q)\s*(\d+)$/), x = (kind === 'Q' ? srcs : pages)[k - 1];
    if (!x) return `[${ref}]`;
    return kind === 'Q' ? `<button class="pref" type="button" data-src="${esc(x.id)}" title="Quelle öffnen: ${esc(x.title)}">${esc(x.title.length > 24 ? x.title.slice(0, 23) + '…' : x.title)}</button>`
      : `<button class="pref" type="button" data-goto="${esc(x.id)}">S. ${k}</button>`;
  }).join(' '));
}
async function askNotebook(q) {
  const n = nb(), out = $('#askOut'), go = $('#askGo');
  const item = document.createElement('div');
  item.className = 'answer';
  item.innerHTML = `<p class="q">${esc(q)}</p><p class="a muted wait">xbu liest dein Notizbuch …</p>`;
  out.prepend(item);
  rise(item, 300);
  go.disabled = true;
  try {
    const pages = n.pages, srcs = n.sources;
    const ctx = pages.map((p, i) => `[S. ${i + 1}]\n` + XLib.pageToMd(p)).join('\n\n---\n\n');
    const sctx = srcs.map((s, i) => `[Q${i + 1}] „${s.title}“\n\n${s.text}`).join('\n\n---\n\n');
    const a = await xbu('Du bist xbu und hilfst beim Lernen in der App xnotes. Antworte auf Deutsch, kurz und klar, nur aus dem Notizbuch und seinen Quellen unten. Steht die Antwort dort nicht, sag das ehrlich; einen allgemeinen Hinweis darfst du dann kurz und gekennzeichnet ergänzen. Nenne Fundstellen im Format [S. 3] für Seiten und [Q1] für Quellen. Formatierung nur mit **fett**. Formeln schreibst du in LaTeX, im Satz zwischen $…$, abgesetzt zwischen $$…$$, dann erscheinen sie als echte Formeln.',
      [{ text: `Notizbuch „${n.title}“:\n\n${ctx}` }, ...(sctx ? [{ text: 'Quellen:\n\n' + sctx }] : []), { text: 'Frage: ' + q }], 0.3, t => { const a = $('.a', item); if (a) a.textContent = t; });
    const html = refLinks(a.split(/\n{2,}/).map(par => '<p>' + inline(par).replace(/\n/g, '<br>') + '</p>').join(''), pages, srcs);
    $('.a', item).outerHTML = `<div class="a">${html}</div>`;
  } catch (e) {
    const a = $('.a', item);
    if (e.message) { a.textContent = e.message; a.classList.remove('wait'); } else item.remove();
  } finally { go.disabled = false; }
}

/* ---------- Bedienung ---------- */
$('#xbuBtn').onclick = () => openXbu();
$('#xbuBtn2').onclick = () => openXbu();
$('#improveBtn').onclick = improvePage;
$('#xbuFile').onchange = e => { setXbuFile(e.target.files[0] || null); e.target.value = ''; };
$('#xbuClear').onclick = () => setXbuFile(null);
$('#xbuCancel').onclick = () => closeDlg($('#xbuDlg'));
$('#xbuLocal').onclick = localSlides;
$('#srcClose').onclick = () => closeDlg($('#srcDlg'));
$('#srcDel').onclick = removeSource;
$('#srcMake').onclick = () => designFrom(srcOpen);
$('#xbuForm').onsubmit = e => { e.preventDefault(); runXbu(); };
$$('[data-target]').forEach(b => b.onclick = () => setXbuTarget(b.dataset.target));
$('#xbuDlg').addEventListener('cancel', e => { if (xbuBusy) e.preventDefault(); }); // nicht mitten im Gestalten schließen
// Datei auf den Dialog ziehen
const drop = $('#xbuDrop');
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) setXbuFile(e.dataTransfer.files[0]); });
$('#askForm').onsubmit = e => {
  e.preventDefault();
  const q = $('#askIn').value.trim();
  if (!q) return;
  if (!session) { needAccount('Fragen beantwortet xbu über dein Konto. Melde dich an, dann geht es los.'); return; }
  $('#askIn').value = ''; askReady();
  askNotebook(q);
};
// Der Senden-Pfeil wird erst kräftig, wenn eine Frage dasteht (wie in xbu)
const askReady = () => $('#askForm').classList.toggle('ready', !!$('#askIn').value.trim());
$('#askIn').addEventListener('input', askReady);
$('#askIn').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#askForm').requestSubmit(); } });
