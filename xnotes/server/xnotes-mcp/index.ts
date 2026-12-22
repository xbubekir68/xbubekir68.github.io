// xnotes als Connector für Claude und ChatGPT: MCP-Server (Supabase Edge Function „xnotes-mcp“, Projekt „xbubekir“).
// Adresse zum Eintragen: https://ydasoikczdjjdtdarrpx.supabase.co/functions/v1/xnotes-mcp
// Anmeldung: Der OAuth-Server von Supabase stellt die Tokens aus, die Freigabe fragt xnotes ab (konto.js, askGrant).
// Diese Tokens gelten nur hier: private.xb_allowed() lässt sie an keine Tabelle (xbubekir/server/chats.sql). Deshalb liest und schreibt
// die Function mit dem Service-Schlüssel, und jede Abfrage geht über own() oder put(), also nur an die Zeilen des angemeldeten Kontos.
// Löschen kann der Connector nichts. Protokoll: MCP über „Streamable HTTP“, ohne Sitzung, jede Antwort ist einfaches JSON.
// Bereitstellen: siehe README, Abschnitt „Connector“ (verify_jwt aus, die Prüfung macht der Code selbst).
// lib.js kommt beim Bereitstellen von GitHub (von der Website lädt Supabase keinen Code): erst pushen, dann bereitstellen, auch wenn sich nur lib.js ändert.
import { createClient } from "npm:@supabase/supabase-js@2";
import "https://raw.githubusercontent.com/xbubekir68/xbubekir68.github.io/main/xnotes/lib.js";
const L = (globalThis as any).XLib;

const BASE = Deno.env.get("SUPABASE_URL")!, SELF = BASE + "/functions/v1/xnotes-mcp", APP = "https://xbubekir68.github.io/xnotes/";
// Claude zeigt dieses Logo noch nicht an, sondern das der Hauptdomain (supabase.co): github.com/anthropics/claude-ai-mcp/issues/152
const ICONS = [64, 192, 512].map((n) => ({ src: APP + (n === 64 ? "icons/favicon-64.png" : `icons/icon-${n}.png`), mimeType: "image/png", sizes: [`${n}x${n}`] }));
const META = "/.well-known/oauth-protected-resource";
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"]; // die neueste zuerst
const MAX_OUT = 100_000, MAX_IN = 200_000; // Zeichen; Claude nimmt höchstens rund 150 000 je Antwort
const admin = createClient(BASE, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

class Nope extends Error {} // Fehler, den die KI lesen und dem Nutzer erklären soll

/* ---------- Daten: dieselben Zeilen wie im Abgleich der App (server/xnotes.sql) ---------- */
const own = (uid: string, cols: string) => admin.from("xnotes").select(cols).eq("user_id", uid).eq("deleted", false);
async function rows(q: any): Promise<any[]> {
  const { data, error } = await q;
  if (error) throw error;
  return data;
}
// Die neuere Fassung gewinnt. Geht die Uhr eines Geräts vor, muss die neue Zeit trotzdem über der alten liegen, sonst verfällt die Änderung.
async function put(uid: string, list: { id: string; data: any; old?: number }[]) {
  const now = Date.now();
  await rows(admin.from("xnotes").upsert(
    list.map((r) => ({ user_id: uid, id: r.id, updated: Math.max(now, (r.old ?? 0) + 1), deleted: false, data: r.data })),
    { onConflict: "user_id,id" },
  ));
}
const notebooks = async (uid: string) => (await rows(own(uid, "id,updated,data").like("id", "nb:%"))).filter((r) => r.data && !r.data.trashed);
async function notebook(uid: string, id: string) {
  const r = (await notebooks(uid)).find((n) => n.id === id);
  if (!r) throw new Nope("Dieses Notizbuch gibt es nicht (oder es liegt im Papierkorb). list_notebooks zeigt alle.");
  return r;
}
// Seite ohne Handschrift: die ist groß und für die KI nicht lesbar
const PAGE = "id,title:data->>title,chapter:data->>chapter,blocks:data->blocks,texts:data->texts,text:data->>text";
const pageMd = (p: any) => (p.chapter ? `# ${p.chapter}\n\n` : "") + L.pageToMd(p);

/* ---------- Werkzeuge ---------- */
const FORMAT = "xnotes-Markdown: „# Kapitel“, „## Seitentitel“ (jede ## beginnt eine neue Seite, etwa eine A4-Seite Inhalt), „### Zwischenüberschrift“, " +
  "kurze Absätze, **fett**, `Code`, ==Fachbegriff== (wird beim Abfragen verdeckt), „> **Merke:** Kernaussage“ als farbiger Kasten (Titel frei wählbar), " +
  "Tabellen, Listen, Codeblöcke, „Übung (5): Aufgabe“ als Schreibfläche mit 5 Linien, Formeln immer in LaTeX zwischen $ oder $$.";
const str = (description: string) => ({ type: "string", description });
const read = { readOnlyHint: true, openWorldHint: false };
const TOOLS = [
  { name: "list_notebooks", title: "Notizbücher auflisten", annotations: read,
    description: "Zeigt alle Notizbücher in xnotes mit ID, Titel, Seitenzahl und Datum der letzten Änderung.",
    inputSchema: { type: "object", properties: {} } },
  { name: "search", title: "In xnotes suchen", annotations: read,
    description: "Sucht in allen Notizbüchern nach Seiten und Quellen, in denen jedes Wort der Anfrage vorkommt. Nimm wenige, kennzeichnende Wörter. Den Inhalt liefert danach fetch.",
    inputSchema: { type: "object", properties: { query: str("Suchwörter") }, required: ["query"] } },
  { name: "fetch", title: "Lesen", annotations: read,
    description: "Liest ein Notizbuch (nb:…, mit Verzeichnis aller Seiten und Quellen), eine Seite (pg:…) oder eine Quelle (sq:…) als Markdown.",
    inputSchema: { type: "object", properties: { id: str("ID aus list_notebooks, search oder dem Verzeichnis eines Notizbuchs") }, required: ["id"] } },
  { name: "add_pages", title: "Seiten hinzufügen", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    description: "Legt gestaltete Lernseiten an: hinten in einem vorhandenen Notizbuch (notebook_id) oder ohne notebook_id in einem neuen. Ändert keine vorhandene Seite.",
    inputSchema: { type: "object", properties: { markdown: str(FORMAT), notebook_id: str("Notizbuch (nb:…). Weglassen legt ein neues an."), title: str("Titel des neuen Notizbuchs") }, required: ["markdown"] } },
  { name: "replace_page", title: "Seite neu gestalten", annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    description: "Ersetzt den Inhalt einer Seite. Handschrift, Klebeband, eigene Notizen und Papier bleiben. Lies die Seite vorher mit fetch und lass nichts weg, was der Nutzer behalten will. " +
      "Zeilen „(Eigene Notiz: …)“ nicht übernehmen, sie bleiben von selbst. Die Antwort enthält die alte Fassung, falls der Nutzer sie zurückhaben will.",
    inputSchema: { type: "object", properties: { id: str("Seite (pg:…)"), markdown: str("Genau eine Seite. " + FORMAT) }, required: ["id", "markdown"] } },
];

function pagesFrom(md: string, title?: string) {
  if (md.length > MAX_IN) throw new Nope("Das ist zu lang. Teile es auf mehrere Aufrufe auf.");
  const pages = L.mdToPages(md, title);
  if (!pages.length) throw new Nope("Im Markdown steht keine Seite. Jede Seite beginnt mit „## Seitentitel“.");
  return pages;
}

const RUN: Record<string, (uid: string, a: Record<string, string>) => Promise<unknown>> = {
  async list_notebooks(uid) {
    return { notebooks: (await notebooks(uid)).sort((a, b) => (b.data.changed || 0) - (a.data.changed || 0)).map((r) =>
      ({ id: r.id, title: r.data.title, pages: r.data.pages?.length ?? 0, changed: new Date(r.data.changed || r.updated).toISOString() })) };
  },

  async search(uid, { query }) {
    const norm = (s: string) => s.normalize("NFC").toLowerCase();
    const words = norm(query).match(/[\p{L}\p{N}]+/gu) ?? []; // nur Buchstaben und Ziffern, also nichts, was im Filter etwas bedeutet
    if (!words.length) return { results: [] };
    const nbs = new Map((await notebooks(uid)).map((r) => [r.id.slice(3), r.data.title]));
    let q = own(uid, PAGE).or("id.like.pg:%,id.like.sq:%");
    for (const w of words) q = q.or(["title", "chapter", "blocks", "texts", "text"].map((f) => `data->>${f}.ilike.%${w}%`).join(","));
    // shortcut: sieht höchstens 200 Treffer der Datenbank an, reicht für einige tausend Seiten; danach Volltextsuche in Postgres
    const hits = (await rows(q.limit(200))).filter((r) => {
      const all = norm([r.title, r.chapter, r.text ?? L.pageToMd(r)].join(" ")); // die Datenbank findet auch Wörter wie „text“ aus dem Datenformat
      return nbs.has(r.id.split(":")[1]) && words.every((w) => all.includes(w));
    });
    return { results: [
      ...[...nbs].filter(([, t]) => words.every((w) => norm(t).includes(w))).map(([id, t]) => ({ id: "nb:" + id, title: "Notizbuch: " + t, url: APP })),
      ...hits.map((r) => ({ id: r.id, title: `${r.title || "Seite ohne Titel"} (${nbs.get(r.id.split(":")[1])})`, url: APP })),
    ].slice(0, 30) };
  },

  async fetch(uid, { id }) {
    const [kind, nbId] = id.split(":"), n = await notebook(uid, "nb:" + nbId);
    let title = n.data.title, text: string;
    if (kind === "nb") {
      // shortcut: höchstens 1000 Seiten je Notizbuch (so viele Zeilen gibt Supabase auf einmal zurück)
      const all = (await rows(own(uid, PAGE).like("id", `%:${nbId}:%`))).filter((r) => r.id.slice(3).startsWith(nbId + ":"));
      const pos = new Map((n.data.pages ?? []).map((p: string, i: number) => [`pg:${nbId}:${p}`, i]));
      const pages = all.filter((r) => r.id.startsWith("pg:")).sort((a, b) => Number(pos.get(a.id) ?? 1e9) - Number(pos.get(b.id) ?? 1e9));
      const list = (h: string, rs: any[]) => rs.length ? `${h}:\n${rs.map((r, i) => `- ${r.id} ${r.title || "Seite " + (i + 1)}`).join("\n")}\n\n` : "";
      text = list("Seiten", pages) + list("Quellen", all.filter((r) => r.id.startsWith("sq:"))) + pages.map(pageMd).join("\n\n");
    } else {
      const [r] = await rows(own(uid, PAGE).eq("id", id));
      if (!r) throw new Nope("Diese Seite oder Quelle gibt es nicht (mehr).");
      title = r.title || "Seite ohne Titel";
      text = r.text ?? pageMd(r);
    }
    if (text.length > MAX_OUT) text = text.slice(0, MAX_OUT) + "\n\n[Hier abgeschnitten, weil es zu lang ist. Lies die übrigen Seiten einzeln mit ihrer ID.]";
    return { id, title, text, url: APP, metadata: { notebook_id: n.id, notebook: n.data.title } };
  },

  async add_pages(uid, { markdown, notebook_id, title }) {
    const old = notebook_id ? await notebook(uid, notebook_id) : null;
    const pages = pagesFrom(markdown, title);
    const name = old?.data.title ?? (title || markdown.match(/^#\s+(.+)/m)?.[1].trim() || pages[0].title), id = old?.id ?? "nb:" + L.uid();
    const pid = (p: any) => `pg:${id.slice(3)}:${p.id}`;
    // Notizbuch und Seiten in einem Schreibvorgang: entweder kommt alles an oder nichts
    await put(uid, [
      { id, old: old?.updated, data: { ...(old?.data ?? { id: id.slice(3), title: name, folder: "", fav: false, trashed: 0 }), pages: [...(old?.data.pages ?? []), ...pages.map((p: any) => p.id)], changed: Date.now() } },
      ...pages.map((p: any) => ({ id: pid(p), data: p })),
    ]);
    return { notebook_id: id, notebook: name, added: pages.map((p: any) => ({ id: pid(p), title: p.title })), url: APP };
  },

  async replace_page(uid, { id, markdown }) {
    const [kind, nbId] = id.split(":"), n = await notebook(uid, "nb:" + nbId);
    const [r] = kind === "pg" ? await rows(own(uid, "id,updated,data").eq("id", id)) : [];
    if (!r) throw new Nope("Diese Seite gibt es nicht (mehr). Nötig ist die ID einer Seite (pg:…).");
    const pages = pagesFrom(markdown, r.data.title);
    if (pages.length > 1) throw new Nope(`Das sind ${pages.length} Seiten. Ersetzt wird genau eine, weitere legst du mit add_pages an.`);
    const before = pageMd(r.data), p = L.replacePage(r.data, { ...pages[0], chapter: pages[0].chapter || r.data.chapter, layout: r.data.layout });
    await put(uid, [{ id: n.id, old: n.updated, data: { ...n.data, changed: Date.now() } }, { id, old: r.updated, data: p }]);
    return { id, title: p.title, notebook: n.data.title, before, url: APP };
  },
};

async function call(uid: string, name: string, args: any) {
  const tool = TOOLS.find((t) => t.name === name);
  const answer = (o: unknown) => ({ content: [{ type: "text", text: JSON.stringify(o) }], structuredContent: o });
  const no = (text: string) => ({ content: [{ type: "text", text }], isError: true });
  if (!tool) return no("Dieses Werkzeug gibt es nicht.");
  const schema = tool.inputSchema as { properties: Record<string, unknown>; required?: string[] }, a: Record<string, string> = {};
  for (const k of Object.keys(schema.properties)) {
    const v = args?.[k];
    if (typeof v === "string" && v.trim()) a[k] = v;
    else if (v != null && typeof v !== "string") return no(`„${k}“ muss Text sein.`);
    else if (schema.required?.includes(k)) return no(`„${k}“ fehlt.`);
  }
  try { return answer(await RUN[name](uid, a)); } catch (e) {
    if (e instanceof Nope) return no(e.message);
    console.error(name, e);
    return no("Auf dem Server von xnotes ging etwas schief. Versuch es noch einmal.");
  }
}

/* ---------- Anfragen ---------- */
const json = (o: unknown, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const rpcError = (id: unknown, code: number, message: string, status = 200) => json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);

Deno.serve(async (req) => {
  if (new URL(req.url).pathname.endsWith(META)) {
    return json({ resource: SELF, authorization_servers: [BASE + "/auth/v1"], scopes_supported: ["email"], bearer_methods_supported: ["header"], resource_name: "xnotes" });
  }
  // Jede Anfrage neu prüfen: Wer in xnotes auf „Trennen“ tippt, sperrt die KI sofort aus
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: who, error } = jwt ? await admin.auth.getUser(jwt) : { data: null, error: true };
  if (error || !who?.user) return json({ error: "Nicht angemeldet." }, 401, { "www-authenticate": `Bearer resource_metadata="${SELF}${META}", scope="email"` });
  const uid = who.user.id;
  const { data: ok } = await admin.from("allowed_users").select("user_id").eq("user_id", uid).maybeSingle();
  if (!ok) return json({ error: "Dieses Konto ist für xnotes nicht freigeschaltet." }, 403);

  if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const version = req.headers.get("mcp-protocol-version"), m = await req.json().catch(() => null);
  if (!m || typeof m.method !== "string") return rpcError(m?.id, -32600, "Keine gültige Anfrage.", 400);
  if (version && !VERSIONS.includes(version) && m.method !== "initialize") return rpcError(m.id, -32000, "Unsupported protocol version. Supported: " + VERSIONS.join(", "), 400);
  if (m.id == null) return new Response(null, { status: 202 }); // Mitteilung, will keine Antwort
  const done = (result: unknown) => json({ jsonrpc: "2.0", id: m.id, result });
  if (m.method === "initialize") {
    return done({
      protocolVersion: VERSIONS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : VERSIONS[0],
      capabilities: { tools: {} },
      serverInfo: { name: "xnotes", title: "xnotes", version: "1.0.0", websiteUrl: APP, icons: ICONS },
      instructions: "xnotes ist ein Lernbuch: gestaltete Seiten, auf die der Nutzer mit dem Stift schreibt. Finde Seiten mit search oder list_notebooks und lies sie mit fetch. " +
        "Neue Lernseiten legst du mit add_pages an, replace_page gestaltet eine vorhandene neu. Mach aus Material zusammenhängende Erklärungen und erfinde nichts dazu, " +
        "am besten mit einem Merke-Kasten und einer Übung je Seite. Handschrift kannst du nicht lesen. Änderungen erscheinen in der offenen App innerhalb einer Minute.",
    });
  }
  if (m.method === "ping") return done({});
  if (m.method === "tools/list") return done({ tools: TOOLS });
  if (m.method === "tools/call") return done(await call(uid, m.params?.name, m.params?.arguments));
  return rpcError(m.id, -32601, "Method not found");
});
