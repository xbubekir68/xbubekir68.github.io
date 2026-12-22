// Browser-Test (WebKit) für den Abgleich (konto.js, syncRun und applyRows) mit einer nachgestellten Tabelle xnotes, ohne echtes Konto.
// Aufruf wie bei quellen.browser.mjs: Server im Repo-Ordner (py -m http.server 8765 --bind 127.0.0.1), dann
//   PW_DIR=<Ordner mit playwright@1.49.1> node xnotes/tests/abgleich.browser.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { webkit } = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/' : import.meta.url)('playwright');

const browser = await webkit.launch();
const page = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
await page.addInitScript(() => localStorage.setItem('xnotes:guest', '1'));
await page.goto('http://127.0.0.1:8765/xnotes/');
await page.waitForSelector('#lib:not([hidden])');

await page.evaluate(() => {
  // Tabelle wie auf dem Server: Serverzeit als Stempel, eine ältere Fassung überschreibt nie eine neuere (private.chats_stamp),
  // jsonb sortiert die Schlüssel um
  const jsonb = v => Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, jsonb(v[k])])) : v;
  const db = window.db = new Map();
  window.put = r => { const old = db.get(r.id); if (!old || r.updated >= old.updated) db.set(r.id, { ...r, data: jsonb(JSON.parse(JSON.stringify(r.data))), synced_at: new Date().toISOString() }); };
  sb = {
    auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) },
    from: () => {
      let from = '';
      const q = {
        select: () => q, eq: () => q, order: () => q, gte: (_, v) => { from = v; return q; },
        limit: async n => ({ data: structuredClone([...db.values()].filter(r => r.synced_at >= from).sort((a, b) => a.synced_at < b.synced_at ? -1 : a.synced_at > b.synced_at ? 1 : 0).slice(0, n)), error: null }),
        upsert: async rows => { rows.forEach(put); return { error: null }; }
      };
      return q;
    }
  };
  session = { user: { id: 'u1', email: 'test@example.com' } };
  switchStore('u1');
  store.notebooks = [normNotebook({ id: 'n', title: 'Abgleich', pages: ['a', 'b', 'c'].map(x => ({ id: x, title: 'Seite ' + x, blocks: [{ id: 'b' + x, type: 'text', text: 'Text ' + x }] })) })];
  openNotebook('n');
  window.edit = (pid, title) => { const s = snapshot(pid); pageById(pid).title = title; renderPage(pid); commit(pid, s); };
  // ein anderes Gerät ändert eine Zeile
  window.other = (id, change, at = Date.now()) => { const r = structuredClone(db.get(id)); change(r.data); put({ ...r, updated: at }); };
});
const sync = () => page.evaluate(async () => { await sync(); if (syncState !== 'idle') throw new Error('Abgleich: ' + syncState + ' ' + syncErr); });
const title = pid => page.evaluate(id => pageById(id).title, pid);
const steps = () => page.evaluate(() => [undoStack.length, redoStack.length]);
const tick = () => page.waitForTimeout(5); // damit jede Änderung ihre eigene Uhrzeit hat

/* Eigene Änderungen kommen beim nächsten Abholen zurück (30 s Puffer), sind aber nicht neu */
await sync();
await page.evaluate(() => { edit('a', 'Neu'); edit('a', 'Neuer'); });
await sync();
await page.evaluate(() => { document.querySelector('.page[data-p="a"]').dataset.test = 'steht'; sel = { pid: 'a', ids: [] }; });
await sync(); await sync();
assert.deepEqual(await steps(), [2, 0], 'der Verlauf übersteht den Abgleich');
assert.ok(await page.evaluate(() => !!document.querySelector('.page[data-test="steht"]') && !!sel), 'nichts neu gezeichnet, Auswahl bleibt');
await page.evaluate(() => { sel = null; });
await page.click('#undo');
assert.equal(await title('a'), 'Neu');
await sync(); await sync();
assert.deepEqual(await steps(), [1, 1], 'auch Wiederholen bleibt');
assert.equal(await page.evaluate(() => db.get('pg:n:a').data.title), 'Neu', 'der Rückgängig-Schritt ist in der Cloud');
await page.click('#redo');
assert.equal(await title('a'), 'Neuer');
await sync();

/* Ändert ein anderes Gerät eine Seite, gehen nur deren Schritte verloren: Rückgängig darf Fremdes nicht überschreiben */
await page.evaluate(() => edit('b', 'B neu'));
await sync(); await tick();
await page.evaluate(() => other('pg:n:a', d => { d.title = 'Vom iPad'; }));
await sync();
assert.equal(await title('a'), 'Vom iPad');
assert.deepEqual(await page.evaluate(() => undoStack.map(u => u.pid)), ['b']);
// ein eigener Schritt danach bleibt wieder
await page.evaluate(() => edit('a', 'Danach'));
await sync(); await sync();
assert.deepEqual(await page.evaluate(() => undoStack.map(u => u.pid)), ['b', 'a']);
// ein Schritt über mehrere Seiten (Papier für alle) geht mit, sobald eine davon fremd geändert ist
await page.evaluate(() => {
  const list = ['b', 'c'].map(pid => ({ pid, before: snapshot(pid) }));
  list.forEach(m => { pageById(m.pid).title += '!'; m.after = snapshot(m.pid); });
  undoStack.push({ nb: 'n', multi: list }); save(null);
});
await sync(); await sync();
assert.equal((await steps())[0], 3);
await tick();
await page.evaluate(() => other('pg:n:c', d => { d.title = 'C vom iPad'; }));
await sync();
assert.deepEqual(await page.evaluate(() => undoStack.map(u => u.pid || 'mehrere')), ['b', 'a']);

/* Die Reihenfolge der Seiten stimmt weiter: eigene bleibt, fremde kommt an */
const order = () => page.evaluate(() => nb().pages.map(p => p.id).join());
await page.evaluate(() => { nb().pages.reverse(); renderBook(); save(); });
await sync(); await sync(); await tick();
await page.evaluate(() => other('pg:n:b', d => { d.title = 'B vom iPad'; }));
await sync();
assert.equal(await order(), 'c,b,a', 'eigene Reihenfolge');
await tick();
await page.evaluate(() => other('nb:n', d => { d.pages = ['b', 'a', 'c']; }));
await sync();
assert.equal(await order(), 'b,a,c', 'Reihenfolge vom anderen Gerät');

// Noch nicht hochgeladen: Die eigene Reihenfolge übersteht eine fremde Seite, und eine eigene neue Seite bleibt an ihrem Platz
await tick();
await page.evaluate(() => { reorderPages(['c'], 0); other('pg:n:a', d => { d.title = 'A vom iPad'; }); });
await sync();
assert.equal(await order(), 'c,b,a'); await sync();
assert.equal(await page.evaluate(() => db.get('nb:n').data.pages.join()), 'c,b,a', 'auch in der Cloud');
await tick();
await page.evaluate(() => { const p = blankPage(); p.id = 'neu'; pageStep([[nb(), [nb().pages[0], p, ...nb().pages.slice(1)]]]); other('pg:n:b', d => { d.title = 'B noch mal'; }); });
await sync();
assert.equal(await order(), 'c,neu,b,a'); await sync();
await page.click('#undo'); assert.equal(await order(), 'c,b,a'); await sync(); await sync();
// Das andere Gerät sortiert um, hier entsteht danach nur ein Strich: Beides bleibt
await tick();
await page.evaluate(() => { other('nb:n', d => { d.pages = ['b', 'a', 'c']; }); edit('c', 'Strich danach'); });
await tick(); await page.evaluate(() => edit('c', 'Noch einer'));
await sync(); await sync();
assert.deepEqual([await order(), await title('c'), await page.evaluate(() => db.get('nb:n').data.pages.join())], ['b,a,c', 'Noch einer', 'b,a,c']);

/* Gelöschte Seite: Rückgängig nach dem Abgleich holt sie auch in der Cloud zurück */
await page.evaluate(() => { window.confirm = () => true; ui.currentPage = 'a'; deletePage(); });
await sync(); await sync();
assert.equal(await page.evaluate(() => db.get('pg:n:a').deleted), true);
await tick();
await page.click('#undo');
await sync(); await sync();
assert.equal(await order(), 'b,a,c');
assert.deepEqual(await page.evaluate(() => [db.get('pg:n:a').deleted, db.get('pg:n:a').data.title]), [false, 'A vom iPad']);

/* Geht die Uhr des anderen Geräts vor, gilt wie bisher dessen Fassung, hier und in der Cloud */
await page.evaluate(() => other('pg:n:c', d => { d.title = 'Zukunft'; }, Date.now() + 60000));
await sync();
await page.evaluate(() => edit('c', 'Zu spät'));
await sync();
assert.deepEqual([await title('c'), await page.evaluate(() => db.get('pg:n:c').data.title)], ['Zukunft', 'Zukunft']);

/* Anderes Konto auf demselben Gerät: Es zählt nur, was dort schon da ist */
await page.evaluate(() => switchStore('u2'));
assert.equal(await page.evaluate(() => store.notebooks.some(n => n.id === 'n')), false);
await sync();
assert.equal(await page.evaluate(() => nbById('n')?.pages.map(p => p.id).join()), 'b,a,c');

assert.deepEqual(errors, []);
await browser.close();
console.log('abgleich.browser: alle Prüfungen bestanden');
