/* xnotes – Update-Hinweis wie in xbu: Ist eine neue Version online, erscheint oben „Update verfügbar“ mit „Neu starten“.
   Die offene App vergleicht index.html auf dem Server mit der, mit der sie gestartet ist. Der Service Worker (sw.js) ist nur für den
   Start ohne Netz da und lässt diese Anfragen in Ruhe.
   Jede Änderung an Skripten und Stilen zählt dort ?v= hoch, also ändert sich index.html mit jeder neuen Version.
   Gefragt wird alle 2 Minuten, beim Zurückkehren und wenn das Netz wieder da ist. Meist antwortet der Server nur „unverändert“ (304).
   Braucht aus app.js: $, persist, editing, finishText; aus lib.js: XLib.hash. */
(() => {
  'use strict';
  const bar = $('#upd'), url = location.origin + location.pathname;
  if (!bar || !/^https?:/.test(location.protocol)) return;
  // Versionen der Skripte und Stile, z. B. "app.css?v=21,app.js?v=17,…": im Dokument und in einer geladenen index.html
  const files = list => list.filter(s => /^\.\/[\w.-]+\.(?:js|css)\?v=\w+$/.test(s)).sort().join(',');
  const mine = files([...document.querySelectorAll('script[src], link[rel=stylesheet][href]')].map(e => e.getAttribute('src') || e.getAttribute('href')));
  const inHtml = html => files([...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map(m => m[1]));
  const get = mode => fetch(url, { cache: mode, credentials: 'same-origin' }).then(r => r.ok ? r.text() : null).catch(() => null);

  let base = null, last = 0, shown = false;
  function show() {
    if (shown) return;
    shown = true;
    bar.hidden = false;
  }
  async function check(force) {
    if (shown || document.visibilityState !== 'visible' || !navigator.onLine) return;
    if (!force && Date.now() - last < 30e3) return;
    last = Date.now();
    if (base == null) { // die index.html, mit der diese Seite startete (meist noch im Browser-Cache)
      const h = await get('force-cache');
      if (h == null) { last = 0; return; }
      if (inHtml(h) !== mine) return show(); // schon beim Start gab es eine neuere Version
      base = XLib.hash(h);
    }
    const now = await get('no-cache'); // beim Server nachfragen, ob sich index.html geändert hat
    if (now != null && XLib.hash(now) !== base) show(); // jede Änderung zählt, auch eine nur an der Seite selbst
  }
  $('#bUpd').addEventListener('click', () => {
    try { if (editing) finishText(); persist(true); } catch (e) { /* trotzdem neu laden */ }
    location.reload();
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(true); });
  addEventListener('online', () => check(true));
  setInterval(() => check(true), 2 * 60e3);
  setTimeout(() => check(true), 5000); // kurz nach dem Start einmal, ohne den Start zu bremsen
  navigator.serviceWorker?.register('./sw.js').catch(() => {}); // ohne ihn läuft alles, nur der Start braucht dann Netz
})();
