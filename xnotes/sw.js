/* xnotes – Service Worker: startet die App auch ohne Netz (Schule, Zug). Notizbücher liegen ohnehin auf dem Gerät.
   Immer erst das Netz, damit Updates sofort ankommen; ohne Netz oder nach 4 Sekunden Warten die letzte vollständige Fassung.
   Alles zu Konto, Abgleich und xbu geht an andere Adressen und kommt hier nie in den Speicher. */
'use strict';
const NAME = 'xnotes-shell'; // nicht mit „xb-“ oder „mfr-“ anfangen: xbu und Mufradaat räumen diese Speicher auf
const EXTRA = ['manifest.webmanifest', 'brand/wortmarke.webp', 'icons/favicon-64.png', 'icons/icon-180.png', 'icons/icon-192.png',
  '../xbubekir/vendor/supabase.js', '../xbubekir/vendor/temml.js'];
const abs = u => new URL(u, self.registration.scope).href;

// index.html erst ablegen, wenn alle Skripte und Stile da sind, auf die sie zeigt: So passt offline immer alles zusammen
async function keep(res) {
  const html = await res.clone().text(), cache = await caches.open(NAME);
  const files = [...html.matchAll(/\b(?:src|href)="(\.\/[\w.-]+\.(?:js|css)\?v=\w+)"/g)].map(m => abs(m[1]));
  if (!files.length) return; // keine index.html von xnotes
  for (const u of [...files, ...EXTRA.map(abs)]) if (!await cache.match(u)) await cache.add(u);
  await cache.put(abs('./'), res);
  for (const r of await cache.keys()) if (r.url.includes('?v=') && !files.includes(r.url)) await cache.delete(r); // alte Versionen
}
async function answer(e, r, key) {
  const cache = await caches.open(NAME), old = await cache.match(key);
  const net = fetch(r.mode === 'navigate' ? new Request(r, { cache: 'no-cache' }) : r).then(res => {
    if (res.ok) e.waitUntil((r.mode === 'navigate' ? keep(res.clone()) : cache.put(key, res.clone())).catch(() => {}));
    return res;
  });
  if (!old) return net;
  net.catch(() => {}); // kommt sie erst nach der Antwort aus dem Speicher zurück, ist ein Fehler egal
  const late = new Promise((_, no) => setTimeout(no, 4000));
  return Promise.race([net, late]).then(res => res.ok || res.type === 'opaqueredirect' ? res : old, () => old);
}

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(fetch(abs('./'), { cache: 'no-cache' }).then(keep));
});
self.addEventListener('fetch', e => {
  const r = e.request, url = r.url.split('#')[0];
  if (r.method !== 'GET' || new URL(url).origin !== self.location.origin) return;
  if (r.mode === 'navigate') e.respondWith(answer(e, r, abs('./')));
  else if (url.includes('?v=') || EXTRA.some(u => abs(u) === url)) e.respondWith(answer(e, r, url));
  // alles andere, auch die Nachfrage von update.js nach index.html, geht direkt ans Netz
});
