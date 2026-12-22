/* xnotes – KI-Funktionen über xbu („powered by xbu“) und Import von PDF, Folien, Fotos und Text.
   xbu läuft über den xbubekir-Server (Supabase-Funktion „gemini“) mit dem gemeinsamen Konto, der Schlüssel bleibt dort.
   Ohne Konto gehen Text, Markdown, JSON und Folien (nur als Text) trotzdem. */
'use strict';

// Erst Gemini Helium. Ist es überlastet (503) oder sein Kontingent aufgebraucht (429), springt Flash-Lite ein.
// Beide Modelle lässt die Supabase-Funktion „gemini“ zu.
const XBU_MODELS = ['gemini-helium', 'gemini-3.5-flash-lite'];
// Helium denkt ohne Angabe sehr gründlich („high“) und schon auf „medium“ spürbar länger als früher 3.8 Flash.
// „low“ hält Gestalten und Antworten flott; Flash-Lite versteht dieselbe Stufe.
const THINK = { thinkingLevel: 'LOW' };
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

// Anfrage an Gemini mit Wiederholung bei Überlastung, dann das nächste Modell der Liste. Gibt die erste Antwort (candidate) zurück.
// onWait(text) meldet, dass xbu wartet oder auf Flash-Lite wechselt. Fehler tragen den HTTP-Status (status).
async function xbuRaw(models, body, onWait) {
  if (session && !navigator.onLine) throw new Error('Keine Verbindung zu xbu. Bist du online?');
  const token = await accessToken(); // konto.js
  if (!token) { needAccount('xbu läuft über dein Konto. Melde dich an, dann kann xbu für dich gestalten und antworten.'); throw new Error(''); }
  let r;
  for (let i = 0; i < models.length; i++) {
    r = await xbuCall(models[i], token, body);
    if (overloaded(r) && r.status !== 429) { // überlastet: kurz warten, ein zweiter Versuch klappt oft schon
      onWait?.('Gemini ist gerade überlastet. xbu versucht es gleich noch einmal …');
      await new Promise(ok => setTimeout(ok, 1500 + Math.random() * 1000));
      r = await xbuCall(models[i], token, body);
    }
    if (!overloaded(r) || i === models.length - 1) break;
    onWait?.('Gemini Helium ist gerade überlastet. xbu antwortet mit Flash-Lite …');
  }
  const j = r.j;
  if (r.status === 403) throw new Error('Dein Konto ist für xbu noch nicht freigeschaltet.');
  if (r.status === 429 && overloaded(r)) throw new Error('Das Gratis-Kontingent von Gemini ist gerade aufgebraucht. Meist reicht eine Minute Pause. Ist das Tageslimit erreicht, geht es morgens um 8 oder 9 Uhr weiter.');
  if (overloaded(r)) throw new Error('Gemini ist gerade überlastet. Das geht meist schnell vorbei. Versuch es in ein paar Minuten noch einmal.');
  if (!r.ok) throw Object.assign(new Error(j.error?.message || `xbu antwortet gerade nicht (Fehler ${r.status}).`), { status: r.status });
  return j.candidates?.[0];
}
// json: Antwort als JSON
async function xbu(system, parts, temperature = 0.4, onWait, json) {
  const body = JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { temperature, thinkingConfig: THINK, ...(json && { responseMimeType: 'application/json' }) } });
  const c = await xbuRaw(XBU_MODELS, body, onWait);
  const text = (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
  if (!text) throw new Error(c?.finishReason === 'SAFETY' ? 'xbu hat die Antwort zurückgehalten.' : 'xbu hat nichts zurückgegeben. Versuch es noch einmal.');
  return text;
}
const unfence = s => s.replace(/^\s*```(?:markdown|md|json)?\s*\n/i, '').replace(/\n```\s*$/, '').trim();
async function xbuJSON(system, parts, onWait) {
  const a = await xbu(system, parts, 0.4, onWait, true);
  try { return JSON.parse(unfence(a)); } catch (e) { throw new Error('xbu hat keine lesbare Antwort geschickt. Versuch es noch einmal.'); }
}
// Seiten mit [S. n] und Quellen mit [Qn]: daraus antwortet, fragt und zeichnet xbu
function nbParts(n) {
  const ctx = n.pages.map((p, i) => `[S. ${i + 1}]\n` + XLib.pageToMd(p)).join('\n\n---\n\n');
  const sctx = n.sources.map((s, i) => `[Q${i + 1}] „${s.title}“\n\n${s.text}`).join('\n\n---\n\n');
  return [{ text: `Notizbuch „${n.title}“:\n\n${ctx}` }, ...(sctx ? [{ text: 'Quellen:\n\n' + sctx }] : [])];
}
const hasContent = n => n.sources.length > 0 || n.pages.some(p => p.blocks.length || p.texts.length);
// Knopf zeigt, was xbu gerade tut, und ist so lange gesperrt; Fehler erscheinen als Hinweis
async function busyBtn(btn, label, run) {
  if (btn.disabled) return;
  const s = $('b', btn), old = s.textContent;
  btn.disabled = true; s.textContent = label;
  try { await run(t => { s.textContent = t; }); }
  catch (e) { if (e.message) toast(e.message, true); }
  finally { btn.disabled = false; s.textContent = old; }
}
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
// Beispiele zur Auswahl: echte Seiten im jeweiligen Aussehen (XLib.STYLES), verkleinert
const EXAMPLES = {
  skript: ['wie ein gedrucktes Lehrbuch', `# 1 Kostenrechnung
## 1 Kostenrechnung
> **Lernziele:**
> - fixe und variable Kosten unterscheiden
> - den Deckungsbeitrag berechnen
> - die Gewinnschwelle bestimmen
### 1.1 Fixe und variable Kosten
**Fixkosten.** Sie fallen immer an, auch wenn nichts produziert wird. Dazu zählen Miete, Gehälter und Abschreibungen.

**Variable Kosten.** Sie steigen mit jedem Stück, etwa Material und Energie.
> **Definition:** Der **Deckungsbeitrag** ist der Preis minus die variablen Kosten je Stück.
### 1.2 Vergleich der Kostenarten
| Kostenart | Beispiel | Verhalten |
| --- | --- | --- |
| fix | Miete | bleibt gleich |
| variabel | Material | steigt mit der Menge |
| gemischt | Strom | Grundpreis plus Verbrauch |

Erst wenn alle Deckungsbeiträge zusammen die Fixkosten übersteigen, macht der Betrieb Gewinn.`],
  notiz: ['links Inhalt, rechts Linien', `# Kostenrechnung
## Fixe und variable Kosten
**Fixkosten** fallen immer an:
- Miete
- Gehälter
- Abschreibungen

**Variable Kosten** steigen mit jedem Stück:
- Material
- Energie
> **Merke:** Deckungsbeitrag = Preis minus variable Kosten je Stück.
### Beispiel
| Je Stück | Euro |
| --- | --- |
| Preis | 20 |
| variable Kosten | 12 |
| Deckungsbeitrag | 8 |`],
  buch: ['bunt, kurz, mit Übung', `# Kostenrechnung
## Fixe und variable Kosten
==Fixkosten== fallen immer an, ==variable Kosten== steigen mit jedem Stück.
> **Merke:** Deckungsbeitrag = Preis minus variable Kosten je Stück.

| Kostenart | Beispiel |
| --- | --- |
| fix | Miete |
| variabel | Material |

Übung (5): Der Preis ist 20 €, die variablen Kosten sind 12 €. Wie hoch ist der Deckungsbeitrag?`]
};
let xbuStyle = 'skript';
function setXbuStyle(s) { xbuStyle = s; $(`#xbuStyles [value="${s}"]`).checked = true; }
function showStyles() {
  if ($('#xbuStyles label')) return;
  $('#xbuStyles').insertAdjacentHTML('beforeend', Object.entries(EXAMPLES).map(([k, [hint, md]]) => {
    const p = normPage({ ...XLib.mdToPages(md)[0], layout: k });
    return `<label><input class="sr" type="radio" name="xbuStyle" value="${k}"><span class="pgt-box" aria-hidden="true">${pageHTML(p, 0).replace(/ id="[^"]*"/, '')}</span><b>${XLib.STYLES[k].name}</b><small>${hint}</small></label>`;
  }).join(''));
  $('#xbuStyles').onchange = e => { xbuStyle = e.target.value; };
}
// Das gewählte Aussehen auf fertige Seiten legen. Was nicht auf eine Seite passt, kommt auf eine Fortsetzung.
// shortcut: ein einzelner Block, der höher als eine Seite ist, wird weiter abgeschnitten; dann Tabellen und Listen teilen.
function styled(res) {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-9999px;top:0;width:768px;container-type:inline-size;visibility:hidden';
  document.body.append(host);
  try {
    for (let i = 0; i < res.pages.length; i++) {
      const p = res.pages[i];
      p.layout = xbuStyle;
      host.innerHTML = pageHTML(p, 0);
      const el = host.firstElementChild;
      el.style.contentVisibility = 'visible';
      const r = el.getBoundingClientRect(), end = r.top + r.width * 1.36; // A4 ist 1,414-mal so hoch wie breit, unten bleibt ein Rand
      let cut = $$('.blk:not([data-b="_t"])', el).findIndex(b => b.getBoundingClientRect().bottom > end);
      if (cut < 0 || p.blocks.length < 2) continue;
      while (cut > 1 && p.blocks[cut - 1].type === 'heading') cut--; // eine Überschrift bleibt bei ihrem Text
      const more = ' (Fortsetzung)';
      res.pages.splice(i + 1, 0, normPage({ chapter: p.chapter, title: p.title.replace(more, '') + more, blocks: p.blocks.splice(Math.max(1, cut)) }));
    }
  } finally { host.remove(); }
  return res;
}
function setXbuTarget(t) { xbuTarget = t; $$('[data-target]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.target === t))); }
function openXbu(file) {
  closeDrawers(); closeMenu();
  const fromLib = libOpen(); // aus der Bibliothek entsteht immer ein neues Notizbuch
  $('#xbuForm [role="radiogroup"]').hidden = fromLib;
  if (fromLib) setXbuTarget('new');
  const n = nb(), src = fromLib || file ? [] : n.sources; // ohne Datei: aus den Quellen, die schon im Notizbuch liegen
  if (src.length) {
    file = new File([src.map(q => `„${q.title}“\n\n${q.text}`).join('\n\n---\n\n')], src.length > 1 ? `Alle ${src.length} Quellen.txt` : src[0].title + '.txt', { type: 'text/plain' });
    setXbuTarget('add');
  }
  setXbuFile(file || null);
  showStyles();
  const now = !fromLib && n.pages.findLast(p => p.blocks.length)?.layout; // im selben Notizbuch zuerst das Aussehen, das es schon hat
  setXbuStyle(EXAMPLES[now] ? now : xbuStyle);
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
    const md = await xbu(`${LAYOUT}\n\n${XLib.STYLES[xbuStyle].prompt}`.trim(), await xbuParts(), 0.4, t => xbuNote(t));
    const title = xbuFile ? baseName(xbuFile) : 'Von xbu';
    const res = parseInput(unfence(md), title);
    if (!res || !res.pages.length) throw new Error('xbu hat keine Seiten im richtigen Format geschickt. Versuch es noch einmal.');
    closeDlg($('#xbuDlg'));
    res.title = res.title.replace(/^\d+(\.\d+)*[.:]?\s+(?=\D)/, ''); // „1 Kostenrechnung“ ist ein Kapitel, das Notizbuch heißt ohne Nummer
    insertPages(styled(res), xbuTarget === 'new', true);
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
    insertPages(styled(res), xbuTarget === 'new', false);
    setXbuFile(null);
  } catch (e) { xbuNote('Die Folien ließen sich nicht lesen: ' + e.message, true); }
}

/* ---------- Seite mit xbu verbessern: gleiche Seite, Handschrift wandert mit ---------- */
async function improvePage() {
  const p = pageById(ui.currentPage), btn = $('#improveBtn');
  if (!p || !p.blocks.length) { toast('Auf dieser Seite steht noch nichts, was xbu verbessern könnte.'); return; }
  if (btn.disabled) return;
  btn.disabled = true; $('b', btn).textContent = 'xbu verbessert die Seite …';
  try {
    const md = await xbu(LAYOUT + `\n\nAufgabe: Verbessere genau diese eine Seite. Mach sie verständlicher und besser gegliedert, markiere Fachbegriffe, mit mindestens einem Merke-Kasten und einer Übung. Der Inhalt bleibt derselbe, erfinde nichts dazu. Behalte den Seitentitel exakt bei: „## ${p.title || 'Notizen'}“. Gib nur diese eine Seite zurück, ohne #-Kapitelzeile.`, [{ text: XLib.pageToMd({ ...p, texts: [] }) }], 0.4, () => { $('b', btn).textContent = 'xbu versucht es noch einmal …'; });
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
    btn.disabled = false; $('b', btn).textContent = 'Seite verbessern';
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
// Treffer der Suche im Text der Quelle markieren (höchstens 200) und den ersten zurückgeben. Ein Treffer kann über mehrere
// Elemente gehen („==Fach==begriff“); Formeln bleiben, wie sie sind.
function markHits(root, q) {
  const nodes = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, n => n.parentElement.closest('.tex, math') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
  let text = '', first = null;
  while (walk.nextNode()) { nodes.push([walk.currentNode, text.length]); text += walk.currentNode.data; }
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'), 'gi');
  const hits = [];
  for (const m of text.matchAll(re)) { hits.push([m.index, m.index + m[0].length]); if (hits.length === 200) break; }
  let k = nodes.length - 1;
  for (const [a, b] of hits.reverse()) { // von hinten, dann stimmen die Stellen davor noch
    while (nodes[k][1] >= b) k--;
    for (; ; k--) {
      const [node, at] = nodes[k], r = document.createRange();
      r.setStart(node, Math.max(0, a - at)); r.setEnd(node, Math.min(node.data.length, b - at));
      first = document.createElement('mark'); first.className = 'hit';
      r.surroundContents(first);
      if (at <= a) break;
    }
  }
  return first;
}
function openSource(id, find) { // find: Suchbegriff, zu dem der Text springt
  const q = nb().sources.find(x => x.id === id);
  if (!q) { toast('Diese Quelle gibt es nicht mehr.', true); return; }
  srcOpen = q.id;
  closeDrawers();
  $('#srcTitle').textContent = q.title;
  $('#srcMeta').textContent = `${SOURCE_KINDS[q.kind]} · hinzugefügt am ${new Date(q.added).toLocaleDateString('de-DE')}`;
  $('#srcText').innerHTML = srcHTML(q.text);
  const box = $('#srcText'), hit = find && markHits(box, find);
  openDlg($('#srcDlg'));
  box.scrollTop = 0;
  if (hit) box.scrollTop = hit.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 3;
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
// Antworten gehören zu ihrem Notizbuch: „S. 2“ führt sonst ins Leere
function renderAnswers() { for (const a of $('#askOut').children) a.hidden = a.dataset.nb !== nb().id; }
async function askNotebook(q) {
  const n = nb(), out = $('#askOut'), go = $('#askGo');
  const item = document.createElement('div');
  item.className = 'answer';
  item.dataset.nb = n.id;
  item.innerHTML = `<p class="q">${esc(q)}</p><p class="a muted wait">xbu liest dein Notizbuch …</p>`;
  out.prepend(item);
  rise(item, 300);
  go.disabled = true;
  try {
    const pages = n.pages, srcs = n.sources;
    const a = await xbu('Du bist xbu und hilfst beim Lernen in der App xnotes. Antworte auf Deutsch, kurz und klar, nur aus dem Notizbuch und seinen Quellen unten. Steht die Antwort dort nicht, sag das ehrlich; einen allgemeinen Hinweis darfst du dann kurz und gekennzeichnet ergänzen. Nenne Fundstellen im Format [S. 3] für Seiten und [Q1] für Quellen. Formatierung nur mit **fett**. Formeln schreibst du in LaTeX, im Satz zwischen $…$, abgesetzt zwischen $$…$$, dann erscheinen sie als echte Formeln.',
      [...nbParts(n), { text: 'Frage: ' + q }], 0.3, t => { const a = $('.a', item); if (a) a.textContent = t; });
    const html = refLinks(a.split(/\n{2,}/).map(par => '<p>' + inline(par).replace(/\n/g, '<br>') + '</p>').join(''), pages, srcs);
    $('.a', item).outerHTML = `<div class="a">${html}</div>`;
  } catch (e) {
    const a = $('.a', item);
    if (e.message) { a.textContent = e.message; a.classList.remove('wait'); } else item.remove();
  } finally { go.disabled = false; }
}

/* ---------- Mindmap und Quiz, wie das Studio in Gemini Notebook ---------- */
const MM_PROMPT = 'Du bist xbu in der Lern-App xnotes. Erstelle aus dem Notizbuch und seinen Quellen eine Mindmap als JSON: {"t":"Hauptthema","c":[{"t":"Ast","c":[{"t":"Unterpunkt"}]}]}. Höchstens 6 Äste mit je höchstens 5 Unterpunkten, keine tieferen Ebenen. Beschriftungen kurz (1 bis 5 Wörter), Fachbegriffe aus dem Material, nichts erfinden. Sprache wie das Material.';
// Die Mindmap wird eine Seite im Querformat hinter der aktuellen: gespeichert, abgeglichen und zum Draufschreiben
async function makeMindmap() {
  const n = nb();
  if (!hasContent(n)) { toast('Füge erst Seiten oder Quellen hinzu, dann baut xbu daraus eine Mindmap.'); return; }
  await busyBtn($('#mmBtn'), 'xbu baut die Mindmap …', async wait => {
    const tree = normTree(await xbuJSON(MM_PROMPT, nbParts(n), wait));
    if (!tree.c) throw new Error('xbu hat keine brauchbare Mindmap geschickt. Versuch es noch einmal.');
    const p = normPage({ chapter: 'Mindmap', title: tree.t, landscape: true, blocks: [{ type: 'mindmap', tree }] });
    const i = n.pages.findIndex(x => x.id === ui.currentPage);
    n.pages.splice(i < 0 ? n.pages.length : i + 1, 0, p);
    save(p);
    if (nb() === n) { renderBook(); requestAnimationFrame(() => scrollToPage(p.id)); }
    toast('Die Mindmap ist jetzt eine Seite. Du kannst direkt darauf schreiben.');
  });
}

const QUIZ_PROMPT = 'Du bist xbu in der Lern-App xnotes. Erstelle aus dem Notizbuch und seinen Quellen ein Quiz mit 10 Fragen als JSON: {"fragen":[{"frage":"…","antworten":["…","…","…","…"],"richtig":0,"warum":"…"}]}. Je vier Antworten, genau eine richtig (richtig ist ihr Index), die falschen plausibel. Unter „warum“ erklärst du in ein bis zwei Sätzen, warum die richtige Antwort stimmt, mit Fundstelle im Format [S. 3] oder [Q1]. Frag nach Verständnis, nicht nur nach Auswendiggelerntem. Nichts erfinden, Sprache wie das Material, Formeln in LaTeX zwischen $…$.';
const shuffled = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Nur vollständige Fragen; die Antworten werden gemischt, weil Gemini die richtige gern nach vorne stellt
function normQuiz(j) {
  return (Array.isArray(j?.fragen) ? j.fragen : []).map(f => {
    const opts = Array.isArray(f?.antworten) ? f.antworten.map(x => String(x ?? '').trim()) : [], k = Number(f?.richtig);
    if (!String(f?.frage ?? '').trim() || opts.length < 2 || opts.some(x => !x) || !Number.isInteger(k) || k < 0 || k >= opts.length) return null;
    const order = shuffled(opts.map((_, i) => i));
    return { q: String(f.frage), opts: order.map(i => opts[i]), right: order.indexOf(k), why: String(f.warum ?? '') };
  }).filter(Boolean);
}
let quiz = null; // { items, i, score, answered, missed, pages, srcs }
async function makeQuiz() {
  const n = nb();
  if (!hasContent(n)) { toast('Füge erst Seiten oder Quellen hinzu, dann stellt dir xbu Fragen dazu.'); return; }
  await busyBtn($('#quizBtn'), 'xbu stellt Fragen zusammen …', async wait => {
    const items = normQuiz(await xbuJSON(QUIZ_PROMPT, nbParts(n), wait));
    if (!items.length) throw new Error('xbu hat kein brauchbares Quiz geschickt. Versuch es noch einmal.');
    quiz = { items, i: 0, score: 0, answered: false, missed: [], pages: n.pages, srcs: n.sources };
    showQuiz();
    openDlg($('#quizDlg'));
  });
}
function showQuiz() {
  const z = quiz, done = z.i >= z.items.length, it = z.items[z.i], refs = s => refLinks(inline(s), z.pages, z.srcs);
  $('#quizStep').textContent = done ? 'Auswertung' : `Frage ${z.i + 1} von ${z.items.length}`;
  $('#quizQ').innerHTML = done ? `${z.score} von ${z.items.length} richtig` : inline(it.q);
  const verdict = z.score === z.items.length ? 'Alles richtig. Stark!'
    : z.score >= z.items.length * 0.7 ? 'Gut. Hier noch einmal, was daneben ging:' : 'Lies die Stellen zu diesen Fragen noch einmal und versuch es dann erneut:';
  $('#quizOpts').innerHTML = done
    ? `<p class="quiz-sum">${verdict}</p>` + z.missed.map(m => `<div class="quiz-miss"><b>${inline(m.q)}</b><span>Richtig: ${inline(m.opts[m.right])}</span>${m.why ? `<small>${refs(m.why)}</small>` : ''}</div>`).join('')
    : it.opts.map((o, k) => `<button type="button" class="quiz-opt" data-opt="${k}">${inline(o)}</button>`).join('');
  $('#quizWhy').innerHTML = '';
  $('#quizNext').textContent = done ? 'Neues Quiz' : z.i === z.items.length - 1 ? 'Auswertung' : 'Weiter';
  $('#quizNext').disabled = !done;
  $('#quizClose').textContent = done ? 'Schließen' : 'Beenden';
}
function answerQuiz(k) {
  const z = quiz, it = z.items[z.i];
  if (z.answered) return;
  z.answered = true;
  if (k === it.right) z.score++; else z.missed.push(it);
  $$('#quizOpts .quiz-opt').forEach((b, j) => { b.disabled = true; b.classList.toggle('right', j === it.right); b.classList.toggle('wrong', j === k && k !== it.right); });
  $('#quizWhy').innerHTML = `<b>${k === it.right ? 'Richtig.' : 'Leider falsch.'}</b> ` + refLinks(inline(it.why), z.pages, z.srcs);
  $('#quizNext').disabled = false;
  $('#quizNext').focus();
}

/* ---------- Audio-Zusammenfassung: zwei Stimmen sprechen über das Notizbuch ---------- */
// Erst schreibt xbu das Gespräch, dann spricht das Sprachmodell es in einem Rutsch ein (bis etwa 10 Minuten Ton).
// shortcut: der Ton bleibt nur auf diesem Gerät (IndexedDB), für localStorage und den Abgleich ist er zu groß; Speicher in Supabase, wenn er überall da sein soll
const TTS_MODEL = 'gemini-3.8-flash-lite-tts', VOICES = { Mia: 'Kore', Ben: 'Puck' }, TTS_MAX = 7000; // Zeichen: das Modell nimmt 8192 Token
const AUDIO_PROMPT = 'Du bist xbu in der Lern-App xnotes. Schreib aus dem Notizbuch und seinen Quellen ein lockeres Gespräch zum Anhören, wie ein Lern-Podcast, etwa 4 Minuten lang (550 bis 650 Wörter). Zwei Stimmen: Mia erklärt, Ben fragt nach, bringt Beispiele und fasst zusammen. Sie begrüßen kurz, gehen die wichtigsten Punkte in sinnvoller Reihenfolge durch, nennen die Fachbegriffe und enden mit den drei wichtigsten Merksätzen. Nichts erfinden. Kurze Sätze, gesprochene Sprache. Formeln und Zeichen sprichst du in Worten aus, ohne $, Sternchen oder Listen. Sprache wie das Material. Antworte als JSON: {"titel":"…","dialog":[{"s":"Mia","t":"…","stil":"neugierig"}]}. „stil“ ist ein kurzer Hinweis, wie der Satz klingt.';
// Nur Mia und Ben (sonst abwechselnd), ohne Markdown-Zeichen, die das Modell mitsprechen würde, und nicht mehr Text, als es nimmt
function normDialog(j) {
  let left = TTS_MAX;
  return (Array.isArray(j?.dialog) ? j.dialog : []).map((d, i) => ({ s: d?.s in VOICES ? d.s : i % 2 ? 'Ben' : 'Mia', t: String(d?.t ?? '').replace(/[$*_#`=]/g, '').replace(/\s+/g, ' ').trim(), style: String(d?.stil ?? '').trim().slice(0, 40) }))
    .filter(d => d.t && (left -= d.t.length) >= 0);
}
function wavOf(pcm, rate) { // 16-Bit-PCM mono als WAV-Datei, wie in xbu
  const h = new DataView(new ArrayBuffer(44)), s = (o, t) => [...t].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); h.setUint32(4, 36 + pcm.length, true); s(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true);
  h.setUint32(24, rate, true); h.setUint32(28, rate * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); s(36, 'data'); h.setUint32(40, pcm.length, true);
  return new Blob([h, pcm], { type: 'audio/wav' });
}
async function speak(turns, onWait) {
  const voice = v => ({ prebuiltVoiceConfig: { voiceName: v } });
  const body = multi => JSON.stringify({
    contents: [{ role: 'user', parts: turns.map(d => ({ text: d.t, ...(multi && { speechMetadata: { speaker: d.s, ...(d.style && { style: d.style }) } }) })) }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: multi ? { multiSpeakerVoiceConfig: { speakerVoiceConfigs: Object.entries(VOICES).map(([speaker, v]) => ({ speaker, voiceConfig: voice(v) })) } } : { voiceConfig: voice(VOICES.Mia) } }
  });
  let c;
  try { c = await xbuRaw([TTS_MODEL], body(true), onWait); }
  catch (e) { if (e.status !== 400) throw e; c = await xbuRaw([TTS_MODEL], body(false), onWait); } // kann das Modell keine zwei Stimmen, liest eine alles
  const d = c?.content?.parts?.find(p => p.inlineData)?.inlineData;
  if (!d?.data) throw new Error('Die Stimmen haben keinen Ton geschickt. Versuch es noch einmal.');
  const bin = atob(d.data), raw = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
  return /wav/i.test(d.mimeType) ? new Blob([raw], { type: 'audio/wav' }) : wavOf(raw, +(/rate=(\d+)/.exec(d.mimeType)?.[1]) || 24000); // 3.8 schickt WAV, ältere Modelle rohes PCM
}
// Speicher je Konto und Notizbuch; klappt IndexedDB nicht (privates Fenster), bleibt der Ton bis zum Neuladen im Speicher
const audioKey = id => KEY + ':' + id, audioMem = {};
function audioStore(mode, f) {
  return new Promise((ok, no) => {
    const o = indexedDB.open('xnotes-audio', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('audio');
    o.onerror = () => no(o.error);
    o.onsuccess = () => {
      try { const t = o.result.transaction('audio', mode), q = f(t.objectStore('audio')); t.oncomplete = () => { o.result.close(); ok(q.result); }; t.onerror = () => no(t.error); }
      catch (e) { o.result.close(); no(e); } // etwa DataCloneError: sonst bliebe das Versprechen für immer offen
    };
  });
}
async function makeAudio() {
  const n = nb();
  if (!hasContent(n)) { toast('Füge erst Seiten oder Quellen hinzu, dann sprechen zwei Stimmen darüber.'); return; }
  await busyBtn($('#audioBtn'), 'xbu schreibt das Gespräch …', async wait => {
    const j = await xbuJSON(AUDIO_PROMPT, nbParts(n), wait), turns = normDialog(j);
    if (turns.length < 2) throw new Error('xbu hat kein brauchbares Gespräch geschickt. Versuch es noch einmal.');
    wait('Zwei Stimmen sprechen es ein, das dauert bis zu zwei Minuten …');
    // als ArrayBuffer: WebKit legt Blobs nicht überall in IndexedDB ab
    const rec = { wav: await (await speak(turns, wait)).arrayBuffer(), title: String(j.titel || n.title).slice(0, 80), turns, created: Date.now() }, key = audioKey(n.id);
    audioMem[key] = rec;
    await audioStore('readwrite', s => s.put(rec, key)).then(() => delete audioMem[key], e => console.warn('xnotes: Audio nicht gespeichert', e));
    if (nb() === n) renderAudio(true);
    toast('Die Audio-Zusammenfassung ist fertig.', false, nb() === n ? { label: 'Abspielen', run: () => $('#audioEl').play() } : null);
  });
}
// Player unter dem Knopf, für das offene Notizbuch. Lädt nur neu, wenn ein anderes Notizbuch offen ist oder es neuen Ton gibt.
let audioShown = null;
async function renderAudio(force) {
  const id = nb().id, key = audioKey(id), el = $('#audioEl');
  if (!force && audioShown === key) return;
  audioShown = key;
  const rec = audioMem[key] || (id ? await audioStore('readonly', s => s.get(key)).catch(() => null) : null);
  if (audioShown !== key) return; // inzwischen ein anderes Notizbuch
  if (el.src) { el.pause(); URL.revokeObjectURL(el.src); el.removeAttribute('src'); el.load(); }
  $('#audioBox').hidden = !rec;
  if (!rec) return;
  el.src = URL.createObjectURL(new Blob([rec.wav], { type: 'audio/wav' }));
  $('#audioDl').href = el.src;
  $('#audioDl').download = rec.title + '.wav';
  $('#audioMeta').textContent = `${rec.title} · ${new Date(rec.created).toLocaleDateString('de-DE')}`;
  $('#audioText').innerHTML = rec.turns.map(d => `<p><b>${esc(d.s)}</b> ${esc(d.t)}</p>`).join('');
}

/* ---------- Bedienung ---------- */
$('#audioBtn').onclick = makeAudio;
$('#mmBtn').onclick = makeMindmap;
$('#quizBtn').onclick = makeQuiz;
$('#quizOpts').onclick = e => { const b = e.target.closest('[data-opt]'); if (b) answerQuiz(+b.dataset.opt); };
$('#quizClose').onclick = () => closeDlg($('#quizDlg'));
$('#quizNext').onclick = () => {
  if (quiz.i >= quiz.items.length) { closeDlg($('#quizDlg')); makeQuiz(); return; }
  quiz.i++; quiz.answered = false; showQuiz();
  $('#quizOpts button, #quizNext:not(:disabled)')?.focus(); // „Weiter“ ist jetzt gesperrt: Fokus auf die erste Antwort
  rise($('#quizQ'), 220);
};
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
