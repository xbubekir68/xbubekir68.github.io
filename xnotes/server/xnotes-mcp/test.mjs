// Selbsttest für index.ts ohne Netz und ohne Deno: node xnotes/server/xnotes-mcp/test.mjs (Node 24)
// Lädt die echte Function und die echte lib.js, ersetzt nur Supabase und Deno durch Attrappen.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { crc32, inflateSync } from "node:zlib";
import { createRequire, stripTypeScriptTypes } from "node:module";
createRequire(import.meta.url)("../../lib.js");

/* Tabelle xnotes im Speicher; versteht genau die Filter, die index.ts benutzt */
const db = [], users = { ok: "u1", fremd: "u2", gesperrt: "u3" };
const col = (r, c) => { if (c === "data->ink->0->>id") return r.data?.ink?.[0]?.id; const [, k] = c.match(/^data->>?(\w+)$/) ?? []; if (!k) return r[c]; const v = r.data?.[k]; return c.includes("->>") && v != null && typeof v !== "string" ? JSON.stringify(v) : v; };
const like = (v, p) => v != null && new RegExp("^" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".") + "$", "is").test(v);
const table = (name) => {
  const tests = []; let cols = "*", max = 1e9;
  const run = () => ({ error: null, data: (name === "allowed_users" ? [{ user_id: "u1" }, { user_id: "u2" }] : db).filter((r) => tests.every((t) => t(r))).slice(0, max)
    .map((r) => cols === "*" ? r : structuredClone(Object.fromEntries(cols.split(",").map((c) => { const i = /^\w+:/.test(c) ? c.indexOf(":") : -1; return [c.slice(0, i < 0 ? undefined : i), col(r, c.slice(i + 1)) ?? null]; })))) });
  const q = {
    select: (c) => (cols = c, q), eq: (c, v) => (tests.push((r) => col(r, c) === v), q), like: (c, p) => (tests.push((r) => like(col(r, c), p)), q), limit: (n) => (max = n, q),
    or: (s) => { const parts = s.split(",").map((x) => x.match(/^(.+?)\.(like|ilike)\.(.*)$/)); tests.push((r) => parts.some(([, c, , p]) => like(col(r, c), p))); return q; },
    maybeSingle: async () => ({ data: run().data[0] ?? null }),
    upsert: async (list) => { // wie der Trigger private.chats_stamp: eine ältere Fassung überschreibt nie eine neuere
      for (const n of list) { const i = db.findIndex((r) => r.user_id === n.user_id && r.id === n.id); if (i < 0) db.push(structuredClone(n)); else if (n.updated >= db[i].updated) db[i] = structuredClone(n); }
      return { data: null, error: null };
    },
    then: (ok, no) => Promise.resolve(run()).then(ok, no),
  };
  return q;
};
let handler;
globalThis.Deno = { env: { get: (k) => k === "SUPABASE_URL" ? "https://x.supabase.co" : "x-" + k }, serve: (f) => { handler = f; } };
globalThis.__createClient = () => ({ from: table, auth: { getUser: async (jwt) => users[jwt] ? { data: { user: { id: users[jwt] } }, error: null } : { data: {}, error: new Error("nein") } } });
const src = readFileSync(new URL("index.ts", import.meta.url), "utf8")
  .replace(/^import \{ createClient \} from .*$/m, "const createClient = globalThis.__createClient;").replace(/^import "https:.*lib\.js";$/m, "");
await import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(src)).toString("base64"));
export { handler, db }; // für einen Versuch mit einem echten MCP-Client

const URL0 = "https://x.supabase.co/functions/v1/xnotes-mcp";
const send = (body, jwt = "ok", headers = {}) => handler(new Request(URL0, { method: "POST", headers: { "content-type": "application/json", ...(jwt && { authorization: "Bearer " + jwt }), ...headers }, body: JSON.stringify(body) }));
const rpc = async (method, params, jwt) => (await (await send({ jsonrpc: "2.0", id: 1, method, params }, jwt)).json());
const tool = async (name, args, jwt) => (await rpc("tools/call", { name, arguments: args }, jwt)).result;
const get = async (...a) => { const r = await tool(...a); assert.ok(!r.isError, r.content[0].text); if (r.structuredContent) assert.deepEqual(JSON.parse(r.content[0].text), r.structuredContent); return JSON.parse(r.content[0].text); };
const fails = async (re, ...a) => { const r = await tool(...a); assert.ok(r.isError); assert.match(r.content[0].text, re); };

const stroke = { id: "s1", b: "b1", tool: "pen", color: "#000", w: 1, pts: [[0, 0, .5], [1, 1, .5]] };
const future = Date.now() + 3600e3; // die Uhr des iPads geht eine Stunde vor
const row = (id, data, more) => db.push({ user_id: "u1", id, updated: 5, deleted: false, data, ...more });
row("nb:n1", { id: "n1", title: "Informatik", pages: ["b", "a"], fav: true, folder: "f", trashed: 0, changed: 10 });
row("pg:n1:a", { id: "a", title: "Bäume", chapter: "Graphen", layout: "zettel", blank: false, paper: "kariert", blocks: [{ id: "b1", type: "text", text: "Ein ==Baum== hat keinen Kreis." }], ink: [stroke], tapes: [], texts: [{ id: "t", b: "b1", x: 0, y: 0, fs: 1, color: "#000", text: "Klausur!" }] }, { updated: future });
row("pg:n1:b", { id: "b", title: "", chapter: "", layout: "buch", blank: true, blocks: [], ink: [stroke], tapes: [], texts: [] });
row("sq:n1:q", { id: "q", title: "Skript", kind: "text", text: "Huffman baut einen Baum.", added: 1 });
row("nb:weg", { id: "weg", title: "Baum im Papierkorb", pages: ["x"], trashed: 99, changed: 1 });
row("pg:weg:x", { id: "x", title: "Baum", chapter: "", blocks: [], ink: [], tapes: [], texts: [] });
row("nb:n9", { id: "n9", title: "Fremder Baum", pages: ["z"], trashed: 0, changed: 1 }, { user_id: "u2" });
row("pg:n9:z", { id: "z", title: "Baum", chapter: "", blocks: [], ink: [], tapes: [], texts: [] }, { user_id: "u2" });

/* Zugang */
const no = await send({ jsonrpc: "2.0", id: 1, method: "initialize" }, "");
assert.equal(no.status, 401, "ohne Anmeldung kein Zugang");
const meta = no.headers.get("www-authenticate").match(/resource_metadata="([^"]+)"/)[1];
const pr = await (await handler(new Request(meta))).json();
assert.deepEqual([pr.resource, pr.authorization_servers], [URL0, ["https://x.supabase.co/auth/v1"]], "die KI findet die Anmeldung");
assert.equal((await send({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "falsch")).status, 401);
assert.equal((await send({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "gesperrt")).status, 403, "nicht freigeschaltet");
assert.equal((await handler(new Request(URL0, { headers: { authorization: "Bearer ok" } }))).status, 405, "kein Dauerstrom");

/* Protokoll */
assert.equal((await rpc("initialize", { protocolVersion: "2025-06-18" })).result.protocolVersion, "2025-06-18");
assert.equal((await rpc("initialize", { protocolVersion: "2099-01-01" })).result.protocolVersion, "2025-11-25", "unbekannte Fassung: unsere neueste");
const pics = (await rpc("initialize", {})).result.serverInfo.icons;
for (const { src } of pics) assert.ok(existsSync(new URL("../../" + src.split("/xnotes/")[1], import.meta.url)), src + " gibt es nicht");
assert.equal((await send({ jsonrpc: "2.0", id: 1, method: "tools/list" }, "ok", { "mcp-protocol-version": "2026-07-28" })).status, 400, "neue Clients weichen auf initialize aus");
assert.equal((await send({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
assert.equal((await rpc("gibt/es/nicht")).error.code, -32601);
assert.deepEqual((await rpc("tools/list")).result.tools.map((t) => t.name), ["list_notebooks", "search", "fetch", "add_pages", "replace_page"], "nichts zum Löschen");

/* Lesen: nur eigenes, nichts aus dem Papierkorb */
assert.deepEqual((await get("list_notebooks", {})).notebooks.map((n) => [n.id, n.pages]), [["nb:n1", 2]]);
const ids = async (query, jwt) => (await get("search", { query }, jwt)).results.map((r) => r.id);
assert.deepEqual(await ids("baum"), ["pg:n1:a", "sq:n1:q"]);
assert.deepEqual(await ids("KREIS graphen"), ["pg:n1:a"], "jedes Wort, auch im Kapitel");
assert.deepEqual(await ids("klausur"), ["pg:n1:a"], "Textfelder");
assert.deepEqual(await ids("informatik"), ["nb:n1"], "Titel des Notizbuchs");
assert.deepEqual(await ids("callout"), []); assert.deepEqual(await ids("type"), [], "Wörter des Datenformats zählen nicht");
assert.deepEqual(await ids('%",)(*'), [], "Sonderzeichen gehen nicht in den Filter");
const page = await get("fetch", { id: "pg:n1:a" });
assert.match(page.text, /^# Graphen\n\n## Bäume\n\nEin ==Baum==/); assert.ok(!page.text.includes("pts"), "ohne Handschrift");
assert.equal((await get("fetch", { id: "sq:n1:q" })).text, "Huffman baut einen Baum.");
const whole = (await get("fetch", { id: "nb:n1" })).text;
assert.ok(whole.indexOf("pg:n1:b Seite 1") < whole.indexOf("pg:n1:a Bäume") && whole.includes("sq:n1:q Skript"), "Verzeichnis in der Reihenfolge des Notizbuchs");
for (const id of ["pg:n9:z", "nb:n9", "nb:weg", "pg:weg:x", "pg:n1:gibtsnicht", "unsinn"]) await fails(/gibt es nicht/, "fetch", { id });
await fails(/fehlt/, "fetch", {}); await fails(/Text sein/, "fetch", { id: 5 }); await fails(/gibt es nicht/, "delete_page", {});

/* Seiten hinzufügen */
const at = (id) => db.find((r) => r.id === id);
const plus = await get("add_pages", { notebook_id: "nb:n1", markdown: "# Sortieren\n## Quicksort\nSchnell.\n## Mergesort\nStabil." });
assert.equal(plus.added.length, 2);
assert.deepEqual(at("nb:n1").data.pages, ["b", "a", ...plus.added.map((p) => p.id.split(":")[2])], "hinten angehängt");
assert.deepEqual([at("nb:n1").data.fav, at("nb:n1").data.folder], [true, "f"], "der Platz in der Bibliothek bleibt");
assert.deepEqual([at(plus.added[0].id).data.title, at(plus.added[0].id).data.chapter], ["Quicksort", "Sortieren"]);
const fresh = await get("add_pages", { markdown: "# Chemie\n## Säuren\nSauer." });
assert.equal(fresh.notebook, "Chemie"); assert.equal(at(fresh.notebook_id).user_id, "u1");
await fails(/gibt es nicht/, "add_pages", { notebook_id: "nb:n1", markdown: "## X\nY" }, "fremd");
await fails(/keine Seite/, "add_pages", { markdown: "---" });
/* Aussehen: gewählt beim Anlegen, danach übernimmt es das Notizbuch von selbst */
const prof = await get("add_pages", { markdown: "# 1 Kosten\n## 1 Kosten\n> **Lernziele:**\n> - fix\n> - variabel", style: "skript" });
const go = await get("add_pages", { notebook_id: prof.notebook_id, markdown: "## 1.1 Fix\nMiete." });
assert.deepEqual([...prof.added, ...go.added].map((p) => db.find((r) => r.id === p.id).data.layout), ["skript", "skript"]);
await fails(/Möglich sind: skript, notiz, buch/, "add_pages", { markdown: "## X\nY", style: "toString" });

/* Seite neu gestalten: Handschrift, Notizen, Papier und Kapitel bleiben, auch wenn die Uhr des Geräts vorgeht */
const neu = await get("replace_page", { id: "pg:n1:a", markdown: "## Bäume\n> **Merke:** Kein Kreis.\n\nEin ==Baum== hat keinen Kreis und hängt zusammen." });
const p = at("pg:n1:a").data;
assert.deepEqual(p.blocks.map((b) => b.type), ["callout", "text"], "die Änderung ist angekommen");
assert.equal(p.ink[0].b, p.blocks[1].id, "der Strich wandert mit seinem Absatz");
assert.deepEqual([p.id, p.chapter, p.paper, p.layout, p.texts[0].text], ["a", "Graphen", "kariert", "zettel", "Klausur!"]);
assert.ok(at("pg:n1:a").updated > future && neu.before.includes("Ein ==Baum== hat keinen Kreis."), "die alte Fassung steht in der Antwort");
await get("replace_page", { id: "pg:n1:b", markdown: "## Neu\nText" });
assert.equal(at("pg:n1:b").data.paper, "liniert-schmal", "eine leere Seite behält ihre Linien");
await fails(/genau eine/, "replace_page", { id: "pg:n1:a", markdown: "## A\nx\n## B\ny" });
await fails(/ID einer Seite/, "replace_page", { id: "sq:n1:q", markdown: "## A\nx" });
await fails(/gibt es nicht/, "replace_page", { id: "pg:n1:a", markdown: "## A\nx" }, "fremd");
assert.equal(at("nb:n9").updated, 5, "Fremdes bleibt unberührt");
row("nb:h", { id: "h", title: "Mitschrift", pages: ["l"], trashed: 0, changed: 1 });
row("pg:h:l", { id: "l", title: "", chapter: "", blank: true, blocks: [], tapes: [], texts: [], ink: [
  { id: "i1", b: "_page", tool: "pen", pen: "fueller", color: "#c62828", w: .01, pts: [[.1, .1, .5], [.5, .1, .5]] },
  { id: "i2", b: "_page", tool: "marker", color: "#ffff00", w: .04, pts: [[.1, .3, .5], [.5, .3, .5]] }] });
/* Handschrift kommt als Bild, das man wirklich öffnen kann, mit den Farben der Striche */
assert.match((await get("fetch", { id: "nb:h" })).text, /pg:h:l Seite 1 \(mit Handschrift\)/);
const hand = await tool("fetch", { id: "pg:h:l" });
assert.equal(hand.structuredContent, undefined);
assert.deepEqual(hand.content.map((c) => c.type), ["text", "text", "image"]);
const pic = Buffer.from(hand.content[2].data, "base64"), parts = {};
for (let i = 8; i < pic.length;) { const n = pic.readUInt32BE(i), body = pic.subarray(i + 4, i + 8 + n); assert.equal(crc32(body), pic.readUInt32BE(i + 8 + n)); parts[body.toString("latin1", 0, 4)] = body.subarray(4); i += n + 12; }
const wide = parts.IHDR.readUInt32BE(0), high = parts.IHDR.readUInt32BE(4), px = inflateSync(parts.IDAT);
assert.equal(px.length, (wide + 1) * high);
const seen = new Set([...Array(high)].map((_, y) => [...parts.PLTE.subarray(3 * px[y * (wide + 1) + 1 + (wide >> 1)]).subarray(0, 3)].join())); // Spalte in der Mitte
assert.deepEqual([...seen].sort(), ["198,40,40", "255,255,140", "255,255,255"], "roter Strich, gelber Marker, weißer Grund");

console.log("xnotes-mcp: alle Prüfungen bestanden");
