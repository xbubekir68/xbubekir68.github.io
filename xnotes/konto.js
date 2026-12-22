/* xnotes – Konto (dasselbe wie in xbu), Startseite, Abgleich mit der Cloud und Start der App.
   Gemeinsames Konto: xnotes nutzt dasselbe Supabase-Projekt und denselben Anmeldespeicher wie xbu.
   Beide Apps liegen unter derselben Adresse, also ist man nach der Anmeldung in einer App auch in der anderen angemeldet. */
'use strict';

let sb = null, session = null;
let grantId = new URLSearchParams(location.search).get('authorization_id'); // Claude oder ChatGPT bittet um Zugriff (askGrant)
// Rückkehr aus einer Mail (Bestätigung oder „Passwort vergessen“): vor dem Laden von Supabase merken, Supabase räumt die Adresse auf
const H0 = new URLSearchParams(location.hash.slice(1));
let recovery = H0.get('type') === 'recovery';
const linkErr = H0.get('error_description') || '';
const GUEST_FLAG = 'xnotes:guest';

async function auth() {
  if (!sb) {
    const { createClient } = await import('../xbubekir/vendor/supabase.js');
    sb = createClient(SB_URL, SB_KEY);
    sb.auth.onAuthStateChange((e, s) => {
      // Ohne Netz lässt sich eine abgelaufene Anmeldung nicht erneuern. Supabase meldet dann „keine Sitzung“, behält sie aber im
      // Speicher: Das ist keine Abmeldung, die Notizbücher des Kontos bleiben offen. Erneuert wird beim nächsten Abgleich.
      if (!s && e !== 'SIGNED_OUT') s = peekSession();
      session = s;
      if (e === 'PASSWORD_RECOVERY') { recovery = true; setTimeout(() => openAuth('newpw')); }
      setTimeout(() => onSession(s)); // nicht im Rückruf auf Supabase warten, das blockiert die Anmeldung
    });
  }
  return sb.auth;
}
async function accessToken() {
  if (!session) return null;
  const { data } = await (await auth()).getSession(); // erneuert ein abgelaufenes Token
  return data.session?.access_token || null;
}

function onSession(s) {
  if (keyFor(s?.user?.id) !== KEY) switchStore(s?.user?.id || null);
  if (s) {
    $('#start').hidden = true;
    if ($('#authDlg').open && authMode !== 'newpw') closeDlg($('#authDlg'));
    sync(); askGrant();
  } else if (!localStorage.getItem(GUEST_FLAG)) showStart();
  setSync(s ? syncState === 'guest' ? 'idle' : syncState : 'guest');
}

/* Speicher wechseln: jedes Konto hat seinen eigenen, ohne Konto gibt es den Gast-Speicher */
function switchStore(id) {
  if (editing) finishText();
  clearSel();
  persist(true);
  seen.clear();
  const guest = KEY === GUEST_KEY && id ? store : null;
  KEY = keyFor(id);
  store = load();
  undoStack.length = redoStack.length = 0;
  ui.currentPage = null;
  let moved = 0;
  if (guest) { // was im Gastmodus entstanden ist, kommt mit ins Konto (das unveränderte Beispiel nicht), Ordner eingeschlossen
    const fmap = {};
    for (const f of guest.folders || []) fmap[f.id] = store.folders.some(x => x.id === f.id) ? uid() : f.id;
    for (const f of guest.folders || []) store.folders.push({ ...f, id: fmap[f.id], parent: fmap[f.parent] ?? f.parent });
    for (const n of guest.notebooks) {
      if (isSample(n)) continue;
      if (store.notebooks.some(x => x.id === n.id)) n.id = uid();
      if (n.folder in fmap) n.folder = fmap[n.folder];
      store.notebooks.push(n); moved++;
    }
    if (moved || (guest.folders || []).length) dropStore(GUEST_KEY);
  }
  renderAll();
  persist(true);
  if (moved) toast(`${moved} ${moved === 1 ? 'Notizbuch' : 'Notizbücher'} aus dem Gastmodus in dein Konto übernommen.`);
}

/* ---------- Startseite ---------- */
function showStart() {
  $('#start').hidden = false;
  $('#start').scrollTop = 0;
}
$('#guestBtn').onclick = () => {
  localStorage.setItem(GUEST_FLAG, '1');
  $('#start').hidden = true;
  setSync('guest');
  toast('Gastmodus: Deine Notizbücher bleiben auf diesem Gerät. Mit Konto sind sie überall da.');
};
$$('[data-auth]').forEach(b => b.onclick = () => openAuth(b.dataset.auth));

/* ---------- Anmelden, Konto erstellen, Passwort ---------- */
let authMode = 'in';
function openAuth(mode, note) {
  authMode = mode;
  const up = mode === 'up', np = mode === 'newpw';
  $('#authTitle').textContent = np ? 'Neues Passwort festlegen' : up ? 'Konto erstellen' : 'Anmelden';
  $('#authIntro').textContent = np ? 'Denk dir ein neues Passwort aus, mindestens 8 Zeichen. Es gilt für xbu und xnotes.'
    : up ? 'Ein Konto für xbu und xnotes. Du bekommst eine E-Mail mit einem Link zur Bestätigung.'
      : 'Mit deinem xbu-Konto. Ein Konto gilt für xbu und xnotes.';
  $('#authMail').hidden = np;
  $('#authPw2Row').hidden = !(up || np);
  $('#authPwRow label').firstChild.textContent = np ? 'Neues Passwort' : 'Passwort';
  $('#authPw').autocomplete = up || np ? 'new-password' : 'current-password';
  $('#authForgot').hidden = mode !== 'in';
  $('#authSwitch').hidden = np;
  $('#authSwitch').textContent = up ? 'Ich habe schon ein Konto' : 'Neues Konto erstellen';
  $('#authGo').textContent = np ? 'Passwort speichern' : up ? 'Konto erstellen' : 'Anmelden';
  $('#authHint').hidden = !up;
  $('#authPw').value = $('#authPw2').value = '';
  authMsg(note || '', !!note && note !== authNote);
  openDlg($('#authDlg'));
  (np ? $('#authPw') : $('#authEmail').value ? $('#authPw') : $('#authEmail')).focus();
}
const authNote = 'Melde dich an, dann geht es weiter.';
function authMsg(t, bad) { const m = $('#authMsg'); m.textContent = t; m.className = 'status-line' + (bad ? ' bad' : ''); }
function needAccount(why) { closeDrawers(); openAuth('in'); authMsg(why); }
function authError(e) {
  const m = String(e?.message || e);
  if (e?.status === 429 || /rate limit|too many/i.test(m)) return 'Zu viele Versuche. Warte ein paar Minuten.';
  if (/invalid login credentials/i.test(m)) return 'E-Mail oder Passwort stimmt nicht.';
  if (/email not confirmed/i.test(m)) return 'Bestätige zuerst deine E-Mail: Tipp auf den Link in der Mail.';
  if (/already registered|already been registered/i.test(m)) return 'Für diese E-Mail gibt es schon ein Konto. Melde dich damit an.';
  if (/failed to fetch|network/i.test(m)) return 'Keine Verbindung. Bist du online?';
  return 'Das hat nicht geklappt: ' + m;
}
async function submitAuth() {
  const mail = $('#authEmail').value.trim(), pw = $('#authPw').value, go = $('#authGo');
  if (authMode !== 'newpw' && !/^\S+@\S+\.\S+$/.test(mail)) { authMsg('Bitte gib deine E-Mail ein.', true); $('#authEmail').focus(); return; }
  if (pw.length < 8) { authMsg('Das Passwort braucht mindestens 8 Zeichen.', true); $('#authPw').focus(); return; }
  if (authMode !== 'in' && pw !== $('#authPw2').value) { authMsg('Die beiden Passwörter sind nicht gleich.', true); return; }
  go.disabled = true;
  authMsg(authMode === 'up' ? 'Lege dein Konto an …' : authMode === 'newpw' ? 'Speichere …' : 'Melde dich an …');
  try {
    const a = await auth();
    if (authMode === 'newpw') {
      const { error } = await a.updateUser({ password: pw });
      if (error) throw error;
      recovery = false; authMode = 'in';
      history.replaceState(null, '', location.pathname + location.search);
      closeDlg($('#authDlg'));
      toast('Dein neues Passwort ist gespeichert. Es gilt auch für xbu.');
      return;
    }
    const { data, error } = authMode === 'up'
      ? await a.signUp({ email: mail, password: pw, options: { emailRedirectTo: location.origin + location.pathname } })
      : await a.signInWithPassword({ email: mail, password: pw });
    if (error) throw error;
    if (!data.session) { authMsg('Fast geschafft: Du bekommst gleich eine E-Mail. Tipp auf den Link darin, dann bist du angemeldet.'); return; }
    closeDlg($('#authDlg'));
    toast('Angemeldet. Deine Notizbücher werden abgeglichen.');
  } catch (e) {
    authMsg(authError(e), true);
  } finally { go.disabled = false; }
}
async function forgot() {
  const mail = $('#authEmail').value.trim();
  if (!/^\S+@\S+\.\S+$/.test(mail)) { authMsg('Gib oben deine E-Mail ein und tipp dann noch einmal auf „Passwort vergessen?“.', true); $('#authEmail').focus(); return; }
  authMsg('Schicke dir eine E-Mail …');
  const { error } = await (await auth()).resetPasswordForEmail(mail, { redirectTo: location.origin + location.pathname });
  if (error) { authMsg(authError(error), true); return; }
  authMsg('Wenn es ein Konto mit dieser E-Mail gibt, kommt gleich eine Mail. Tipp auf den Link darin, dann legst du ein neues Passwort fest. Schau auch im Spam-Ordner nach.');
}
$('#authForm').onsubmit = e => { e.preventDefault(); submitAuth(); };
$('#authForgot').onclick = forgot;
$('#authSwitch').onclick = () => openAuth(authMode === 'up' ? 'in' : 'up');
$('#authClose').onclick = () => closeDlg($('#authDlg'));

/* ---------- Konto: Einstellungsseite der Bibliothek, wie Dokumente, Favoriten und Papierkorb ----------
   Gruppierte Zeilen wie in den Einstellungen am iPhone. Auch aus dem Notizbuch (Punkt oben rechts, Mehr-Menü) geht es hierher. */
function openAccount() {
  if (libOpen()) { showAcct(); return; }
  lib.next = 'acct'; // showLibrary öffnet dann diesen Bereich statt des Ordners
  goHome();
}
function showAcct() {
  lib.view = 'acct'; lib.folder = ''; endSelect(false); clearSearch(false);
  renderLib(); $('#libMain').scrollTop = 0; rise($('#libAcctPage'), 260);
}
$('#status').onclick = openAccount;
const PERSON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.2-3.3 3.8-5 7-5s5.8 1.7 7 5"/></svg>';
const GO = '<svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 7l5 5-5 5"/></svg>';
const setGroup = (h, rows, foot) => `<section class="set-g">${h ? `<h2 class="set-h">${h}</h2>` : ''}<div class="set-list">${rows.join('')}</div>${foot ? `<p class="set-foot">${foot}</p>` : ''}</section>`;
const setBtn = (act, label, cls = '', extra = '') => `<button type="button" class="set-row ${cls}" data-acct="${act}"${extra}><span class="set-t">${label}</span>${cls.includes('danger') || cls.includes('acc') ? '' : GO}</button>`;
const setSwitch = (pref, label, sub) => `<label class="set-row"><span class="set-t">${label}<small>${sub}</small></span><input type="checkbox" class="set-sw" role="switch" data-pref="${pref}"${ui[pref] ? ' checked' : ''}></label>`;
function renderAcctPage() {
  const el = $('#libAcctPage'), a = document.activeElement, f = el.contains(a) ? a.dataset.acct || a.dataset.pref || a.dataset.sort : ''; // Fokus bleibt beim Neuzeichnen
  const prefs = [
    setGroup('Schreiben', [
      setSwitch('penOnly', 'Nur Apple Pencil zeichnet', 'Finger scrollen und blättern'),
      setSwitch('shapes', 'Formen erkennen', 'Stift am Ende des Strichs kurz halten')
    ], 'Gilt auf diesem Gerät.'),
    setGroup('Bibliothek', [
      `<div class="set-row"><span class="set-t">Sortieren nach</span><span class="set-seg" role="group" aria-label="Sortieren nach">${[['date', 'Datum'], ['name', 'Name']].map(([k, t]) => `<button type="button" data-sort="${k}" aria-pressed="${(ui.sort === 'name') === (k === 'name')}">${t}</button>`).join('')}</span></div>`
    ])
  ];
  const who = session || peekSession(); // Supabase lädt vielleicht noch
  if (who) {
    const left = Object.keys(store.sync.dirty).length, mail = who.user.email || '';
    el.innerHTML = `<div class="set-who"><span class="set-av" aria-hidden="true">${esc((mail[0] || '?').toUpperCase())}</span><div><b>${esc(mail)}</b><span>Ein Konto für xnotes und xbu</span></div></div>`
      + setGroup('Konto', [
        `<div class="set-row"><span class="set-t">E-Mail-Adresse</span><span class="set-v">${esc(mail)}</span></div>`,
        setBtn('pw', 'Passwort ändern'),
        `<a class="set-row" href="../xbubekir/"><span class="set-t">xbu öffnen</span>${GO}</a>`
      ])
      + setGroup('Abgleich', [
        `<div class="set-row"><span class="set-t">Status</span><span class="set-v"><span class="dot ${dotClass()}"></span>${esc(syncLabel())}</span></div>`,
        setBtn('sync', 'Jetzt abgleichen', 'acc', syncState === 'busy' ? ' disabled' : '')
      ], esc(syncDetail(left)))
      + prefs.join('')
      + setGroup('', [setBtn('out', 'Abmelden', 'danger')], 'Abmelden gilt auf diesem Gerät für xnotes und xbu.')
      + setGroup('', [setBtn('del', 'Konto löschen', 'danger')], 'Löscht dein Konto mit allen Notizbüchern, Chats und dem Gedächtnis von xbu, auf allen Geräten.');
  } else {
    el.innerHTML = `<div class="set-who"><span class="set-av off">${PERSON}</span><div><b>Gastmodus</b><span>Deine Notizbücher liegen nur auf diesem Gerät.</span></div></div>`
      + setGroup('Konto', [setBtn('up', 'Konto erstellen', 'acc'), setBtn('in', 'Anmelden')],
        'Mit einem Konto sind deine Notizbücher auf allen Geräten da, und xbu kann für dich gestalten und antworten. Beim Anmelden kommen sie mit ins Konto.')
      + prefs.join('')
      + setGroup('', [setBtn('start', 'Zur Startseite')]);
  }
  if (f) $(`[data-acct="${f}"],[data-pref="${f}"],[data-sort="${f}"]`, el)?.focus();
}
$('#libAcctPage').addEventListener('click', async e => {
  const s = e.target.closest('[data-sort]');
  if (s) { ui.sort = s.dataset.sort; saveUI(); renderAcctPage(); return; }
  const b = e.target.closest('[data-acct]');
  if (!b) return;
  const a = b.dataset.acct;
  if (a === 'sync') { b.disabled = true; await sync(); if (lib.view === 'acct') renderAcctPage(); }
  else if (a === 'pw') openAuth('newpw');
  else if (a === 'out') signOut();
  else if (a === 'del') openDelete();
  else if (a === 'start') showStart();
  else openAuth(a);
});
$('#libAcctPage').addEventListener('change', e => { // Schalter: gleich wie im Stift-Menü des Notizbuchs
  const k = e.target.dataset.pref;
  if (!k) return;
  ui[k] = e.target.checked;
  if (k === 'penOnly') applyTouchMode();
  syncPenSettings(); saveUI();
});
async function signOut() {
  await sync(); // offene Änderungen noch hochladen
  const left = Object.keys(store.sync.dirty).length, old = (session || peekSession())?.user.id;
  if (left && !confirm(`${left} Änderungen sind noch nicht in der Cloud (keine Verbindung?). Trotzdem abmelden? Sie bleiben auf diesem Gerät und kommen beim nächsten Anmelden hoch.`)) return;
  localStorage.removeItem(GUEST_FLAG);
  switchStore(null);
  if (!left) { dropStore(keyFor(old)); indexedDB.deleteDatabase('xnotes-audio'); } // liegt in der Cloud, auf dem Gerät soll nichts vom Konto bleiben (auch kein Ton)
  await (await auth()).signOut({ scope: 'local' }).catch(() => {});
  localStorage.removeItem(AUTH_KEY); // ohne Netz lässt Supabase eine abgelaufene Anmeldung liegen, sie käme beim Neuladen zurück
  session = null;
  setSync('guest');
  showStart();
  toast('Abgemeldet.');
}

/* Konto löschen: public.delete_my_account() auf dem Server (server/konto-loeschen.sql) löscht das Konto und alles, was daran hängt.
   Danach räumt die App dieses Gerät auf: Speicher des Kontos in xnotes und alles von xbu (Chats, Entwurf, Einstellungen). */
let leaving = false; // während des Löschens nichts mehr hochladen
const DEL_WORD = 'löschen';
const delOk = () => $('#delIn').value.normalize('NFC').trim().toLowerCase() === DEL_WORD;
function openDelete() {
  if (!session) return;
  $('#delIn').value = ''; $('#delErr').hidden = true; $('#delErr').textContent = '';
  $('#delGo').disabled = true; $('#delGo').textContent = 'Endgültig löschen'; $('#delGo').removeAttribute('aria-busy');
  $('#delCancel').disabled = false; $('#delIn').disabled = false;
  openDlg($('#delDlg'));
}
$('#delIn').addEventListener('input', () => { $('#delGo').disabled = !delOk(); });
$('#delCancel').onclick = () => closeDlg($('#delDlg'));
$('#delDlg').addEventListener('cancel', e => { if (leaving) e.preventDefault(); }); // Esc nicht mitten im Löschen
$('#delForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!delOk() || leaving) return;
  const go = $('#delGo'), err = $('#delErr');
  err.hidden = true;
  go.disabled = $('#delCancel').disabled = $('#delIn').disabled = true;
  go.setAttribute('aria-busy', 'true'); go.textContent = 'Wird gelöscht …';
  try {
    await deleteAccount();
    closeDlg($('#delDlg'));
    toast('Dein Konto und alle Daten sind gelöscht.');
  } catch (x) {
    console.warn('xnotes: Konto löschen', x);
    err.textContent = (x.message || 'Das Löschen hat nicht geklappt.') + ' Dein Konto ist noch da.';
    err.hidden = false;
    go.removeAttribute('aria-busy'); go.textContent = 'Endgültig löschen';
    go.disabled = $('#delCancel').disabled = $('#delIn').disabled = false;
    $('#delIn').focus();
    onSaved(); // Abgleich lief während des Versuchs nicht, jetzt nachholen
  }
});
async function deleteAccount() {
  if (!navigator.onLine) throw new Error('Keine Verbindung. Konto löschen geht nur online.');
  leaving = true;
  try {
    clearTimeout(syncTimer);
    if (syncing) await syncing.catch(() => {}); // laufenden Abgleich zu Ende kommen lassen
    await auth();
    const old = session.user.id;
    const { error } = await sb.rpc('delete_my_account');
    if (error) throw new Error(/fetch|network/i.test(error.message || '') ? 'Keine Verbindung zum Server.' : 'Der Server hat das Löschen abgelehnt (' + (error.message || error.code || 'Fehler') + ').');
    // Ab hier gibt es das Konto nicht mehr: dieses Gerät aufräumen. Ein Fehler dabei darf nicht nach „Konto ist noch da“ aussehen.
    const tidy = f => { try { f(); } catch (x) { console.warn('xnotes: Aufräumen nach dem Löschen', x); } };
    tidy(() => localStorage.removeItem(GUEST_FLAG));
    tidy(() => switchStore(null));
    tidy(() => dropStore(keyFor(old)));
    tidy(() => ['xb.settings', 'xb.draft', 'xb.sync', 'xb.welcome'].forEach(k => localStorage.removeItem(k)));
    tidy(() => indexedDB.deleteDatabase('xbubekir')); // Chats von xbu; ist xbu gerade offen, löscht der Browser, sobald es zu ist
    tidy(() => indexedDB.deleteDatabase('xnotes-audio')); // Audio-Zusammenfassungen
    await (await auth()).signOut({ scope: 'local' }).catch(() => {});
    session = null;
    setSync('guest');
    showStart();
  } finally { leaving = false; }
}

/* ---------- Mit Claude und ChatGPT verbinden (Connector, Server: server/xnotes-mcp) ----------
   Ablauf: Die KI bekommt die Adresse MCP_URL, findet dort den OAuth-Server von Supabase und schickt den Nutzer zur Freigabe.
   Supabase leitet auf ../xbubekir/verbinden/?authorization_id=… (hängt an der Site URL des Projekts), von dort geht es hierher. */
const MCP_URL = SB_URL + '/functions/v1/xnotes-mcp';
// Beim OAuth-Server kann sich jeder als „Claude“ eintragen. Erlauben lässt sich nur, was wirklich zu diesen Adressen zurückführt.
const AI_ORIGINS = { 'https://claude.ai': 'Claude', 'https://claude.com': 'Claude', 'https://chatgpt.com': 'ChatGPT' };
function openConnect() {
  closeDrawers(); closeMenu();
  const on = !!(session || peekSession());
  $('#connOn').hidden = !on;
  $('#connOff').hidden = $('#connLogin').hidden = on;
  $('#connUrl').value = MCP_URL;
  $('#connClaude').href = 'https://claude.ai/customize/connectors?' + new URLSearchParams({ modal: 'add-custom-connector', connectorName: 'xnotes', connectorUrl: MCP_URL });
  $('#connCopy').textContent = 'Adresse kopieren';
  $('#connList').innerHTML = '';
  openDlg($('#connDlg'));
  if (on) listGrants();
}
async function listGrants() { // was schon verbunden ist; ohne Netz bleibt die Liste leer
  const { data } = await auth().then(a => a.oauth.listGrants()).catch(() => ({}));
  $('#connList').innerHTML = (data || []).map(g => `<div class="set-row"><span class="set-t">${esc(g.client.name)}<small>verbunden seit ${new Date(g.granted_at).toLocaleDateString('de-DE')}</small></span><button type="button" class="chip" data-revoke="${esc(g.client.id)}">Trennen</button></div>`).join('');
}
$('#connCopy').onclick = async e => {
  const b = e.currentTarget;
  try { await navigator.clipboard.writeText(MCP_URL); b.textContent = 'Kopiert'; }
  catch (x) { $('#connUrl').select(); b.textContent = 'Kopieren nicht erlaubt. Die Adresse ist markiert.'; }
};
$$('[data-ai]').forEach(b => b.onclick = () => {
  $$('[data-ai]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  $$('[data-steps]').forEach(o => { o.hidden = o.dataset.steps !== b.dataset.ai; });
});
$('#connList').onclick = async e => {
  const b = e.target.closest('[data-revoke]');
  if (!b) return;
  b.disabled = true;
  const { error } = await sb.auth.oauth.revokeGrant({ clientId: b.dataset.revoke });
  if (!error) { listGrants(); return; }
  b.disabled = false; b.textContent = 'Nicht getrennt, noch einmal';
};
$('#connClose').onclick = () => closeDlg($('#connDlg'));
$('#connPaste').onclick = () => { closeDlg($('#connDlg')); openPaste(); };
$('#connLogin').onclick = () => { closeDlg($('#connDlg')); openAuth('in'); };

/* Auftrag aus der Leiste „Gestalten“: öffnet Claude oder ChatGPT mit fertigem Text, die KI schreibt über den Connector zurück.
   Der Link mit ?q= ist bei beiden nicht dokumentiert, deshalb liegt der Text auch in der Zwischenablage. */
const AI_LINKS = { claude: 'https://claude.ai/new?q=', chatgpt: 'https://chatgpt.com/?q=' };
const uploaded = () => savedEpoch === saveEpoch && !syncing && !Object.keys(store.sync.dirty).length;
function aiPrompt(wish) {
  const n = nb(), p = n.pages.find(x => x.id === ui.currentPage) || n.pages[0];
  return `${wish}\n\nNutze dafür den Connector von xnotes. Offen ist gerade das Notizbuch „${n.title}“ (nb:${n.id})`
    + (p ? `, darin Seite ${n.pages.indexOf(p) + 1}${p.title ? ` „${p.title}“` : ''} (pg:${n.id}:${p.id}). Lies sie zuerst mit fetch. „Diese Seite“ gestaltest du mit replace_page neu, neue Seiten` : '. Neue Seiten')
    + ' legst du mit add_pages in diesem Notizbuch an.';
}
$('#aiConn').onclick = () => openConnect();
$('#aiForm').onsubmit = async e => {
  e.preventDefault();
  const wish = $('#aiIn').value.trim(), link = AI_LINKS[e.submitter?.value || 'claude'];
  if (!wish) return;
  if (!session && !peekSession()) { openConnect(); return; }
  const text = aiPrompt(wish), url = link + encodeURIComponent(text);
  navigator.clipboard?.writeText(text).catch(() => {});
  // Die KI liest aus der Cloud: Was gerade erst geschrieben wurde, muss vorher hoch, sonst arbeitet sie mit der alten Seite.
  // Das Fenster öffnet sich trotzdem sofort, nach dem Warten würde der Browser es sperren.
  const w = window.open(uploaded() ? url : '', '_blank');
  if (!w) { toast('Der Browser hat das Fenster gesperrt. Dein Auftrag ist kopiert, füge ihn in Claude oder ChatGPT ein.', true); return; }
  if (!uploaded()) {
    for (let i = 0; i < 3 && !uploaded(); i++) await sync();
    if (!uploaded()) { w.close(); toast('Deine Seiten sind noch nicht in der Cloud. Versuch es noch einmal, sobald sie abgeglichen sind.', true); return; }
    w.location.replace(url);
  }
  w.opener = null;
};

async function askGrant() {
  if (!grantId) return;
  const id = grantId, o = sb.auth.oauth;
  grantId = null;
  history.replaceState(history.state, '', location.pathname); // Neuladen fragt nicht noch einmal
  const { data, error } = await o.getAuthorizationDetails(id);
  if (error) { toast('Diese Anfrage gilt nicht mehr. Starte das Verbinden in Claude oder ChatGPT noch einmal.', true); return; }
  if (data.redirect_url) { location.assign(data.redirect_url); return; } // schon früher erlaubt
  const to = new URL(data.redirect_uri), ai = AI_ORIGINS[to.origin];
  $('#grantTitle').textContent = ai ? `${ai} mit xnotes verbinden?` : 'Unbekannte App';
  $('#grantText').textContent = ai
    ? `${ai} kann dann alle deine Notizbücher samt Handschrift und deine Quellen lesen, Seiten anlegen und Seiten neu gestalten. Löschen kann ${ai} nichts, und deine Chats mit xbu bleiben verborgen.`
    : `„${data.client.name}“ möchte auf deine Notizbücher zugreifen und führt zu ${to.host}. xnotes lässt nur Claude und ChatGPT zu.`;
  $('#grantWho').textContent = `Konto: ${data.user.email}. Danach geht es zurück zu ${to.host}. Trennen kannst du die Verbindung jederzeit in xnotes.`;
  $('#grantWho').hidden = $('#grantYes').hidden = !ai;
  $('#grantErr').textContent = ''; $('#grantYes').disabled = $('#grantNo').disabled = false;
  const decide = async run => { // bei Erfolg leitet Supabase selbst zurück zur KI
    $('#grantYes').disabled = $('#grantNo').disabled = true;
    const { error } = await run;
    if (!error) return;
    $('#grantYes').disabled = $('#grantNo').disabled = false;
    $('#grantErr').textContent = 'Das hat nicht geklappt. Starte das Verbinden in der KI noch einmal.';
  };
  $('#grantYes').onclick = () => decide(o.approveAuthorization(id));
  $('#grantNo').onclick = () => { if (ai) decide(o.denyAuthorization(id)); else closeDlg($('#grantDlg')); };
  openDlg($('#grantDlg'));
}

/* ---------- Abgleich mit der Cloud (Tabelle xnotes, eine Zeile je Notizbuch und je Seite) ---------- */
let syncing = null, syncAgain = false, syncState = !peekUser() ? 'guest' : navigator.onLine ? 'busy' : 'offline', syncErr = '', lastSync = 0, syncTimer = 0;
// Zeile → updated der Fassung, die hier schon steht (selbst hochgeladen oder übernommen). Das Abholen bringt sie durch den Puffer von
// 30 s noch einmal mit; ohne diese Liste sähe die eigene Seite wie eine fremde Änderung aus und ihr Rückgängig-Verlauf wäre weg.
const seen = new Map();
const sleep = ms => new Promise(r => setTimeout(r, ms));
function syncLabel() {
  const left = Object.keys(store.sync.dirty).length;
  return { guest: 'Nur auf diesem Gerät', busy: 'Gleicht ab …', offline: 'Offline', locked: 'Nicht freigeschaltet', error: 'Abgleich fehlgeschlagen' }[syncState]
    || (left ? 'Gespeichert' : 'Synchron');
}
function syncDetail(left) {
  if (syncState === 'locked') return 'Dein Konto ist noch nicht freigeschaltet. Bis dahin speichert xnotes nur auf diesem Gerät.';
  if (syncState === 'offline') return 'Keine Verbindung. ' + (left ? `${left === 1 ? '1 Änderung ist auf diesem Gerät gespeichert und geht' : left + ' Änderungen sind auf diesem Gerät gespeichert und gehen'} hoch, sobald du online bist.` : 'Alles ist auf diesem Gerät gespeichert.');
  if (syncState === 'error') return 'Der letzte Abgleich hat nicht geklappt: ' + syncErr;
  if (syncState === 'busy') return 'Gleicht gerade ab …';
  return left ? `${left} Änderungen warten auf den nächsten Abgleich.` : 'Alles ist abgeglichen' + (lastSync ? ', zuletzt um ' + new Date(lastSync).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr.' : '.');
}
const dotClass = () => ({ guest: 'off', busy: 'busy', offline: 'off', locked: 'bad', error: 'bad' }[syncState] || '');
function setSync(state) {
  syncState = state;
  $('#dot').className = $('#libDot').className = 'dot ' + dotClass();
  setStatus(syncLabel());
  if (lib.view === 'acct' && libOpen() && !lib.q.trim()) renderAcctPage(); // Konto-Seite zeigt den Abgleich live
}
function onSaved() { // nach jedem Speichern: kurz warten, dann hochladen
  if (!session || !Object.keys(store.sync.dirty).length) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, 1500);
}
function sync() {
  if (!session || leaving) return Promise.resolve();
  if (syncing) { syncAgain = true; return syncing; }
  if (!navigator.onLine) { setSync('offline'); return Promise.resolve(); }
  setSync('busy');
  syncing = syncRun()
    .then(() => { lastSync = Date.now(); setSync('idle'); })
    .catch(e => {
      console.warn('xnotes: Abgleich', e);
      syncErr = e?.message || String(e);
      setSync(e?.code === '42501' || /row-level security/i.test(syncErr) ? 'locked' : navigator.onLine ? 'error' : 'offline');
    })
    .finally(() => { syncing = null; if (syncAgain) { syncAgain = false; sync(); } });
  return syncing;
}
async function syncRun() {
  await auth();
  if (!await accessToken()) throw new Error('Die Anmeldung ließ sich nicht erneuern.'); // sonst fragte Supabase ohne Konto an
  const uidNow = session.user.id, myKey = KEY, S = store.sync, t = () => sb.from('xnotes');
  if (savedEpoch !== saveEpoch) persist(true); // offene Änderungen als „geändert“ markieren
  // 1. Abholen. 30 s Puffer vor dem letzten Stand, falls ein Schreibvorgang mit früherer Serverzeit erst später fertig wurde
  const got = [];
  for (;;) {
    const from = S.pull;
    let q = t().select('id,updated,deleted,data,synced_at').eq('user_id', uidNow);
    if (from) q = q.gte('synced_at', new Date(Date.parse(from) - 30e3).toISOString());
    const { data: rows, error } = await q.order('synced_at').limit(200);
    if (error) throw error;
    if (KEY !== myKey) return; // inzwischen anderes Konto
    got.push(...rows);
    if (rows.length) S.pull = rows.at(-1).synced_at;
    if (rows.length < 200 || S.pull === from) break;
  }
  for (let i = 0; (g || editing) && i < 40; i++) await sleep(300); // nicht mitten in einen Strich hinein
  if (KEY !== myKey) return;
  markDirty(); // was während des Abholens geschrieben wurde, gilt als eigene Änderung
  applyRows(got);
  if (got.length) persist(true);
  // 2. Hochladen: Notizbücher zuerst, Seiten in Paketen bis etwa 1 MB
  const cur = rowsOf(store);
  const ids = Object.keys(S.dirty).sort((a, b) => (a[0] === 'n' ? 0 : 1) - (b[0] === 'n' ? 0 : 1));
  let batch = [], size = 0;
  const flush = async () => {
    if (!batch.length) return;
    const { error } = await t().upsert(batch, { onConflict: 'user_id,id' });
    if (error) throw error;
    if (KEY !== myKey) return;
    for (const r of batch) {
      seen.set(r.id, r.updated);
      if (r.id.startsWith('nb:') && r.data) S.order[r.id.slice(3)] = r.data.pages; // die Reihenfolge auf dem Server ist jetzt unsere
      if (S.dirty[r.id] === r.updated) delete S.dirty[r.id]; // inzwischen wieder geändert: bleibt für die nächste Runde
    }
    writeSync(); // nur der Stand des Abgleichs, nicht alle Notizbücher
    batch = []; size = 0;
  };
  for (const id of ids) {
    const row = cur[id] ? { user_id: uidNow, id, updated: S.dirty[id], deleted: false, data: JSON.parse(cur[id]) } : { user_id: uidNow, id, updated: S.dirty[id], deleted: true, data: null };
    size += cur[id] ? cur[id].length : 0;
    batch.push(row);
    if (batch.length >= 25 || size > 9e5) await flush();
  }
  await flush();
}
// Zeilen vom Server übernehmen. Die neuere Fassung gewinnt (updated); was hier neuer ist, geht danach hoch.
function applyRows(rows) {
  const S = store.sync, applied = new Set(), touchedNb = new Set(), changedPages = new Set(), gone = new Set();
  let touchedFd = false;
  S.order = S.order || {};
  // Notizbücher, deren Seiten hier umsortiert wurden, ohne dass es schon in der Cloud steht: ihre Reihenfolge gilt
  const sorted = new Set(store.notebooks.filter(n => S.dirty['nb:' + n.id] && S.order[n.id] && orderLike(n.pages, S.order[n.id]).some((p, i) => p !== n.pages[i])).map(n => n.id));
  for (const r of rows) {
    if (S.dirty[r.id] ? S.dirty[r.id] >= r.updated : seen.get(r.id) === r.updated) { // hier neuer oder schon da
      // Ein Strich hier macht auch die Zeile des Notizbuchs neuer (Datum). Hat das andere Gerät umsortiert, übernehmen wir das trotzdem
      const id = r.id.slice(3);
      if (S.dirty[r.id] && r.id.startsWith('nb:') && !sorted.has(id) && Array.isArray(r.data?.pages)) { S.order[id] = r.data.pages; touchedNb.add(id); }
      continue;
    }
    seen.set(r.id, r.updated);
    if (r.id.startsWith('fd:')) { // Ordner der Bibliothek
      const fid = r.id.slice(3), i = store.folders.findIndex(f => f.id === fid);
      if (r.deleted) { if (i >= 0) store.folders.splice(i, 1); }
      else if (r.data) { const f = normFolder({ ...r.data, id: fid }); if (i >= 0) store.folders[i] = f; else store.folders.push(f); }
      delete S.dirty[r.id];
      applied.add(r.id); touchedFd = true;
      continue;
    }
    const isNb = r.id.startsWith('nb:'), isPg = r.id.startsWith('pg:'), isSq = r.id.startsWith('sq:');
    if (!isNb && !isPg && !isSq) continue;
    const rest = r.id.slice(3), k = rest.indexOf(':');
    const nbId = isNb ? rest : rest.slice(0, k), pgId = isPg ? rest.slice(k + 1) : null;
    let n = store.notebooks.find(x => x.id === nbId);
    if (isSq) { // Quelle: ersetzen oder entfernen, in der Reihenfolge des Hinzufügens
      const qid = rest.slice(k + 1);
      if (!n && r.deleted) { delete S.dirty[r.id]; applied.add(r.id); continue; }
      if (!n) { n = emptyNb(nbId, 'Notizbuch'); store.notebooks.push(n); }
      n.sources = n.sources.filter(q => q.id !== qid);
      if (!r.deleted && r.data) n.sources.push(normSource({ ...r.data, id: qid }));
      n.sources.sort((a, b) => a.added - b.added);
    } else if (isNb && r.deleted) {
      if (n) { store.notebooks = store.notebooks.filter(x => x !== n); gone.add(nbId); }
    } else if (isNb && r.data) {
      if (!n) { n = emptyNb(nbId, ''); store.notebooks.push(n); }
      n.title = String(r.data.title || 'Notizbuch');
      applyMeta(n, r.data);
      S.order[nbId] = Array.isArray(r.data.pages) ? r.data.pages : [];
      sorted.delete(nbId);
    } else if (isPg && r.deleted) {
      if (n) n.pages = n.pages.filter(p => p.id !== pgId);
    } else if (isPg && r.data) {
      if (!n) { n = emptyNb(nbId, 'Notizbuch'); store.notebooks.push(n); }
      const p = normPage({ ...r.data, id: pgId }), i = n.pages.findIndex(x => x.id === pgId);
      if (i >= 0) n.pages[i] = p; else n.pages.push(p);
    }
    delete S.dirty[r.id];
    applied.add(r.id); touchedNb.add(nbId); if (pgId) changedPages.add(pgId);
  }
  for (const id of touchedNb) { // Seitenreihenfolge wie auf dem Server; eigene Seiten, die er noch nicht kennt, behalten ihren Platz
    const n = store.notebooks.find(x => x.id === id);
    if (n && S.order[id] && !sorted.has(id)) n.pages = orderLike(n.pages, S.order[id]);
  }
  // Erster Abgleich: Hat das Konto schon Notizbücher, verschwindet das unveränderte Beispiel
  if (!S.first) {
    S.first = true;
    const sample = store.notebooks.find(n => isSample(n));
    if (sample && rows.some(r => r.id.startsWith('nb:') && !r.deleted && r.id !== 'nb:' + SAMPLE_ID)) {
      store.notebooks = store.notebooks.filter(n => n !== sample);
      gone.add(SAMPLE_ID); touchedNb.add(SAMPLE_ID);
    }
  }
  if (!touchedNb.size && !touchedFd) return;
  // Übernommenes als bekannt merken, damit es nicht als eigene Änderung zurückgeht
  const cur = rowsOf(store);
  const known = id => { if (S.dirty[id]) return; if (id in cur) S.sig[id] = XLib.hash(cur[id]); else delete S.sig[id]; };
  applied.forEach(known);
  touchedNb.forEach(id => known('nb:' + id));
  for (const k of Object.keys(S.sig)) if (gone.has(k.slice(3).split(':')[0]) && !S.dirty[k]) delete S.sig[k];
  for (const k of Object.keys(S.order)) if (gone.has(k)) delete S.order[k];
  // Neu zeichnen, die Leseposition bleibt
  const keep = u => !(u.multi || [u]).some(x => changedPages.has(x.pid)); // Rückgängig darf Fremdes nicht überschreiben
  undoStack.splice(0, undoStack.length, ...undoStack.filter(keep));
  redoStack.splice(0, redoStack.length, ...redoStack.filter(keep));
  const top = book.scrollTop, curNb = store.current;
  if (curNb && (touchedNb.has(curNb) || !store.notebooks.some(n => n.id === curNb && !n.trashed))) { renderAll(); book.scrollTop = top; }
  else { renderSide(); updateCrumb(); if (libOpen()) renderLib(); }
}
// Notizbuch, von dem erst Seiten oder nur die Kopfzeile aus der Cloud da sind
function emptyNb(id, title) { return { id, title, pages: [], sources: [], color: coverColor('', id), folder: '', fav: false, trashed: 0, changed: Date.now(), cover: 'etikett', tpl: normTpl() }; }
addEventListener('online', () => sync());
addEventListener('offline', () => { if (session) setSync('offline'); });
// Beim Verlassen: Offenes sofort speichern, sonst nur die Ansicht (Leseposition), bevor das Handy die App beendet
const leave = () => { if (savedEpoch !== saveEpoch) persist(true); else writeUI(); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); else leave(); });
setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 60000);
addEventListener('pagehide', leave);

/* ---------- Start ---------- */
setTool('pen');
showPanel(''); // die rechte Leiste ist zu, bis man Suchen, Frag xbu oder Gestalten antippt
closeDrawers();
renderAll();
if (history.state?.xnotes === 'nb') history.replaceState(null, ''); // nach dem Neuladen steht die Bibliothek offen, nicht das Notizbuch von vorher
setSync(syncState);
document.fonts && document.fonts.ready.then(inkAll); // Schrift geladen: Blöcke können sich verschoben haben
requestAnimationFrame(() => window.xnSplash?.hide()); // Ladebildschirm aus, sobald die Bibliothek oder die Startseite gezeichnet ist
if (peekUser() || recovery || linkErr || grantId ||/access_token|type=/.test(location.hash)) {
  auth().catch(e => { console.warn('xnotes: Anmeldung', e); setSync('error'); syncErr = 'Die Anmeldung ließ sich nicht laden.'; });
} else if (!localStorage.getItem(GUEST_FLAG)) showStart();
if (grantId && !peekUser()) openAuth('in', authNote); // nach dem Anmelden kommt die Freigabe
if (linkErr) openAuth('in', 'Der Link aus der E-Mail funktioniert nicht mehr (abgelaufen oder schon benutzt). Fordere unter „Passwort vergessen?“ einen neuen an.');
