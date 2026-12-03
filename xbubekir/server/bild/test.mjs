// Selbsttest für index.ts ohne Netz und ohne Deno: node xbubekir/server/bild/test.mjs (Node 22.13 oder neuer)
// Lädt die echte Function, ersetzt nur Supabase, Deno und fetch durch Attrappen und prüft Zugang, Prüfung der Eingaben,
// die Anfrage an Cloudflare (multipart, Größe, Vorlagen), die Antwort und die Übersetzung der Cloudflare-Fehler.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const ACC = "0123456789abcdef0123456789abcdef";
let handler, calls = [], reply = null, env = { CLOUDFLARE_ACCOUNT_ID: ACC, CLOUDFLARE_API_TOKEN: "tok1" };
const base = { SUPABASE_URL: "x", SUPABASE_SERVICE_ROLE_KEY: "x" };
globalThis.Deno = { env: { get: (k) => ({ ...base, ...env })[k], toObject: () => ({ ...base, ...env }) }, serve: (f) => { handler = f; } };
globalThis.__createClient = () => ({
  auth: { getUser: async (jwt) => (jwt === "ok" || jwt === "fremd" ? { data: { user: { id: jwt === "ok" ? "u1" : "u2" } } } : { data: {}, error: new Error("nein") }) },
  from: () => ({ select: () => ({ eq: (_k, id) => ({ maybeSingle: async () => ({ data: id === "u1" ? { user_id: "u1" } : null }) }) }) }),
});
let accReply = { result: [{ id: "fedcba9876543210fedcba9876543210" }], success: true };
const IMG = "/9j/" + "A".repeat(200); // sieht aus wie ein JPEG
globalThis.fetch = async (url, init) => {
  if (url.includes("/accounts?")) { calls.push({ url, auth: init.headers.Authorization }); return new Response(JSON.stringify(accReply), { status: 200 }); }
  const body = init.body, form = body instanceof FormData ? Object.fromEntries([...body.keys()].map((k) => [k, body.get(k)])) : JSON.parse(body);
  calls.push({ url, auth: init.headers.Authorization, form });
  const r = typeof reply === "function" ? reply(url) : reply;
  return new Response(JSON.stringify(r?.json ?? { result: { image: IMG }, success: true, errors: [] }), { status: r?.status ?? 200 });
};

const src = readFileSync(new URL("index.ts", import.meta.url), "utf8")
  .replace(/^import \{ createClient \} from .*$/m, "const createClient = globalThis.__createClient;");
await import("data:text/javascript;base64," + Buffer.from(stripTypeScriptTypes(src)).toString("base64"));

const ask = async (body, jwt = "ok", method = "POST") => {
  calls = [];
  const res = await handler(new Request("https://x/functions/v1/bild", { method, headers: { authorization: "Bearer " + jwt }, body: method === "POST" ? JSON.stringify(body) : undefined }));
  return { status: res.status, j: res.status === 204 || method === "OPTIONS" ? null : await res.json() };
};
const KLEIN = `https://api.cloudflare.com/client/v4/accounts/${ACC}/ai/run/@cf/black-forest-labs/flux-2-klein-4b`;
const jpeg = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]).toString("base64");

// Zugang
assert.equal((await ask({ prompt: "a cat" }, "falsch")).status, 401, "ohne Anmeldung kein Bild");
assert.equal(calls.length, 0, "Abgelehntes geht nicht an Cloudflare");
assert.equal((await ask({ prompt: "a cat" }, "fremd")).j.error.grund, "konto", "nicht freigeschaltete Konten nicht");
assert.equal(calls.length, 0);
assert.equal((await ask(null, "ok", "OPTIONS")).status, 200, "CORS-Vorabfrage");
assert.equal((await ask(null, "ok", "GET")).status, 405, "nur POST");

// Anfrage an Cloudflare
let r = await ask({ prompt: "  a red fox in the snow  " });
assert.equal(r.status, 200);
assert.equal(r.j.bild, "data:image/jpeg;base64," + IMG, "Bild als data:-Adresse mit passendem Typ");
assert.equal(calls[0].url, KLEIN, "FLUX.2 klein 4B über die REST-API des eigenen Kontos");
assert.equal(calls[0].auth, "Bearer tok1", "Zugang aus dem Secret");
assert.equal(calls[0].form.prompt, "a red fox in the snow", "Beschreibung ohne Rand-Leerzeichen");
assert.deepEqual([calls[0].form.width, calls[0].form.height], ["1024", "1024"], "Standard quadratisch");
assert.ok(/^\d+$/.test(calls[0].form.seed), "zufälliger Seed");
r = await ask({ prompt: "wallpaper", format: "hoch", seed: 42 });
assert.deepEqual([calls[0].form.width, calls[0].form.height, calls[0].form.seed], ["768", "1344", "42"], "Hochformat und fester Seed");
await ask({ prompt: "banner", format: "quer" });
assert.deepEqual([calls[0].form.width, calls[0].form.height], ["1344", "768"], "Querformat");
await ask({ prompt: "x", format: "riesig" });
assert.equal(calls[0].form.width, "1024", "unbekanntes Format wird quadratisch");
await ask({ prompt: "make it a comic", vorlagen: [jpeg, jpeg.slice(23)] });
assert.ok(calls[0].form.input_image_0 instanceof Blob && calls[0].form.input_image_1 instanceof Blob, "Vorlagen als Bilddateien");
assert.equal(calls[0].form.input_image_2, undefined);
reply = { json: { result: { image: "iVBOR" + "A".repeat(200) }, success: true } };
assert.ok((await ask({ prompt: "png" })).j.bild.startsWith("data:image/png;base64,"), "PNG wird als PNG gekennzeichnet");
reply = null;

// Eingaben prüfen
assert.equal((await ask({ prompt: "   " })).status, 400, "leere Beschreibung");
assert.equal((await ask({ prompt: "x".repeat(2049) })).status, 400, "zu lange Beschreibung");
assert.equal((await ask({ prompt: "x", vorlagen: [jpeg, jpeg, jpeg, jpeg, jpeg] })).status, 400, "höchstens 4 Vorlagen");
assert.equal((await ask({ prompt: "x", vorlagen: ["data:text/html;base64,PGgxPg=="] })).status, 400, "Vorlage muss ein Bild sein");
assert.equal((await ask({ prompt: "x", vorlagen: ["data:image/jpeg;base64," + Buffer.from("<script>").toString("base64")] })).status, 400, "Bild-Typ wird an den Bytes geprüft");
assert.equal(calls.length, 0, "ungültige Anfragen gehen nicht an Cloudflare");

// Fehler von Cloudflare
const cf = (status, code, message) => ({ status, json: { success: false, errors: [{ code, message }], result: null } });
reply = cf(429, 3036, "You have used up your daily free allocation of 10,000 neurons.");
r = await ask({ prompt: "x" });
assert.deepEqual([r.status, r.j.error.grund], [429, "limit"], "Tageskontingent aufgebraucht");
assert.ok(r.j.error.message.includes("3036"), "Originalmeldung mit Code bleibt erhalten");
reply = cf(429, 3040, "Capacity temporarily exceeded, please try again.");
assert.equal((await ask({ prompt: "x" })).j.error.grund, "busy", "überlastet");
reply = cf(401, 10000, "Authentication error");
assert.equal((await ask({ prompt: "x" })).j.error.grund, "setup", "falscher Zugang");
reply = cf(400, 3030, "Input prompt contains NSFW content.");
assert.equal((await ask({ prompt: "x" })).j.error.grund, "abgelehnt", "Inhaltsfilter");
// 3030 (Filter am fertigen Bild, schwankt mit dem Seed): einmal mit neuem Seed nachfassen
const FLAG = "AiError: AiError: Your output has been flagged. Please choose another prompt / input image combination (x)";
let n = 0; reply = () => (n++ === 0 ? cf(400, 3030, FLAG) : null);
r = await ask({ prompt: "a black sports sedan" });
assert.equal(r.status, 200, "zweiter Versuch mit neuem Seed klappt");
assert.equal(calls.length, 2);
assert.ok(calls[0].url === KLEIN && calls[1].url === KLEIN, "gleiches Modell, kein Umweg um den Filter");
assert.notEqual(calls[0].form.seed, calls[1].form.seed, "neuer Seed");
assert.equal(String(r.j.seed), calls[1].form.seed, "Antwort nennt den Seed des Bildes");
reply = cf(400, 3030, FLAG);
r = await ask({ prompt: "x" });
assert.deepEqual([r.status, r.j.error.grund, calls.length], [422, "abgelehnt", 2], "zweimal aussortiert: Meldung, kein dritter Versuch");
await ask({ prompt: "x", seed: 7 });
assert.equal(calls.length, 1, "fester Seed: kein zweiter Versuch");
reply = cf(400, 1000, "Invalid content-type header");
assert.equal((await ask({ prompt: "x" })).j.error.grund, "fehler", "„content“ allein ist keine Ablehnung");
reply = cf(500, 0, "Internal error");
assert.equal((await ask({ prompt: "x" })).j.error.grund, "fehler", "sonstiger Fehler");

// Ersatzmodell, wenn FLUX.2 klein fehlt (nur ohne Vorlagen)
reply = (url) => url.endsWith("flux-2-klein-4b") ? cf(400, 5007, "No such model") : null;
r = await ask({ prompt: "a lighthouse" });
assert.equal(r.status, 200, "springt ein");
assert.equal(calls.length, 2);
assert.ok(calls[1].url.endsWith("@cf/black-forest-labs/flux-1-schnell"), "mit FLUX.1 schnell");
assert.equal(calls[1].form.prompt, "a lighthouse", "gleiche Beschreibung als JSON");
r = await ask({ prompt: "x", vorlagen: [jpeg] });
assert.equal(r.status, 502, "mit Vorlage kein Ersatz (FLUX.1 schnell kann keine Vorlagen)");
assert.equal(calls.length, 1);
reply = null;

// Zugang: nachsichtig bei Namen und Leerzeichen, Account ID notfalls über den Token
const logs = []; console.error = (...a) => logs.push(a.join(" "));
env = { CLOUDFLARE_API_TOKEN: "  Bearer tok2\n" };
r = await ask({ prompt: "x" });
assert.equal(r.status, 200, "ohne Account ID: wird mit dem Token bei Cloudflare nachgeschlagen");
assert.ok(calls[0].url.endsWith("/accounts?per_page=5") && calls[0].auth === "Bearer tok2", "Token ohne Leerzeichen und ohne doppeltes Bearer");
assert.ok(calls[1].url.includes("/accounts/fedcba9876543210fedcba9876543210/ai/run/"), "nachgeschlagene Account ID wird benutzt");
await ask({ prompt: "x" });
assert.equal(calls.length, 1, "nachgeschlagene Account ID wird gemerkt");
env = { CF_API_TOKEN: "tok3", CF_ACCOUNT_ID: ACC.toUpperCase() };
await ask({ prompt: "x" });
assert.ok(calls[0].url.includes(ACC) && calls[0].auth === "Bearer tok3", "andere übliche Namen gehen auch");
env = { "cloudflare api token ": "tok4", "Cloudflare-Account-ID": ` "${ACC}" ` };
await ask({ prompt: "x" });
assert.ok(calls[0].url.includes(ACC) && calls[0].auth === "Bearer tok4", "Groß-/Kleinschreibung, Leerzeichen und Anführungszeichen egal");
env = { MY_CLOUDFLARE_WORKERS_TOKEN: "tok5", CLOUDFLARE_ACCOUNT_ID: ACC };
await ask({ prompt: "x" });
assert.equal(calls[0].auth, "Bearer tok5", "unbekannter Name, der nach Cloudflare-Token aussieht");
env = { CLOUDFARE_API_TOKEN: "tok7", CLOUDFARE_ACCOUNT_ID: ACC, GEMINI_API_KEY: "g", OPENROUTER_API_KEY: "o" };
await ask({ prompt: "x" });
assert.ok(calls[0].url.includes(ACC) && calls[0].auth === "Bearer tok7", "Tippfehler CLOUDFARE geht auch, fremde Schlüssel werden nicht genommen");
env = { CLOUDFLARE_API_TOKEN: ACC, CLOUDFLARE_ACCOUNT_ID: "tok6-abc_DEF" };
await ask({ prompt: "x" });
assert.ok(calls[0].url.includes(ACC) && calls[0].auth === "Bearer tok6-abc_DEF", "vertauschte Werte werden erkannt");
env = { "Ab3dEf9hIjKlMn0pQr5tUvWxYz1234567890abcd": "CLOUDFLARE_API_TOKEN", "0123456789ABCDEF0123456789ABCDEF": "cloudflare_account_id" };
await ask({ prompt: "x" });
assert.ok(calls[0].url.includes(ACC) && calls[0].auth === "Bearer Ab3dEf9hIjKlMn0pQr5tUvWxYz1234567890abcd", "Name und Wert vertauscht wird erkannt");

// Einrichtungsfehler: klare Meldung, auch im Log, mit Namen, nie mit Werten
const setupFail = async (e, needle, why) => {
  env = e; logs.length = 0;
  const r = await ask({ prompt: "x" });
  assert.deepEqual([r.status, r.j.error.grund], [500, "setup"], why);
  assert.ok(r.j.error.message.includes(needle), why + ": " + r.j.error.message);
  assert.ok(logs.some((l) => l.includes(needle)), why + " (im Log)");
  for (const v of Object.values(e)) if (v.length > 3) assert.ok(!r.j.error.message.includes(v) && !logs.join().includes(v), "nie die Werte");
  return r;
};
r = await setupFail({ CLOUDFLARE_ACCOUNT_ID: ACC, GEMINI_KEY: "geheim123", LEER: " " }, "CLOUDFLARE_API_TOKEN", "fehlender Token");
assert.ok(r.j.error.message.includes("GEMINI_KEY") && r.j.error.message.includes("LEER (leer)"), "Meldung nennt die vorhandenen Namen");
assert.ok(!r.j.error.message.includes("SUPABASE_"), "ohne die Supabase-eigenen");
r = await setupFail({ "Zz9yXx8wWv7uUt6sSr5qQp4oOn3": "irgendwas" }, "Name und Wert vertauscht?", "Token im Namensfeld");
assert.ok(!r.j.error.message.includes("Zz9yXx8wWv7uUt6sSr5qQp4oOn3") && !logs.join().includes("Zz9yXx8w"), "Token im Namensfeld wird nie ausgegeben");
await setupFail({ CLOUDFLARE_API_TOKEN: ACC, CLOUDFLARE_ACCOUNT_ID: ACC }, "Account ID statt des Tokens", "Account ID im Token-Feld");
await setupFail({ CLOUDFLARE_API_TOKEN: "a".repeat(37), CLOUDFLARE_ACCOUNT_ID: ACC }, "Global API Key", "Global API Key statt Token");
assert.equal(calls.length, 0, "Einrichtungsfehler gehen nicht an Cloudflare");

console.log("server/bild: alle Prüfungen bestanden");
