// xbubekir Server (Supabase Edge Function „bild“, Projekt „xbubekir“ – getrennt von Mufradaat): erzeugt Bilder mit FLUX.2 [klein] 4B
// über Cloudflare Workers AI. Zugang und Konto-ID liegen nur hier als Secrets CLOUDFLARE_API_TOKEN und CLOUDFLARE_ACCOUNT_ID.
// Zugang nur für angemeldete Nutzer, die in public.allowed_users stehen.
// Kosten: Cloudflare schenkt jedem Konto 10.000 Neurons pro Tag (Neustart 00:00 UTC). Ein Bild mit 1024×1024 kostet etwa 104 Neurons,
// also rund 95 Bilder am Tag. Im kostenlosen Workers-Plan lehnt Cloudflare danach ab (Fehler 3036), es entstehen keine Kosten.
// Bereitstellen: über das Supabase-MCP-Werkzeug deploy_edge_function (verify_jwt aus, die Prüfung macht der Code selbst).
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = "@cf/black-forest-labs/flux-2-klein-4b", FALLBACK = "@cf/black-forest-labs/flux-1-schnell";
// Formate: quadratisch 1024×1024, hoch/quer etwa 9:16 (gut als Handy-Hintergrund). Das Modell nimmt 256 bis 1920 px pro Seite.
const SIZE: Record<string, [number, number]> = { quadrat: [1024, 1024], hoch: [768, 1344], quer: [1344, 768] };
const MAX_PROMPT = 2048, MAX_REF = 4, MAX_REF_BYTES = 400_000; // Vorlagen: höchstens 4, die App verkleinert sie vorher (Cloudflare: kleiner als 512×512)
const CORS = {
  "Access-Control-Allow-Origin": "https://xbubekir68.github.io",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "7200",
  "Vary": "Origin",
};
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

// Geprüfte Anmeldungen bis zu 5 Minuten merken (wie in server/gemini)
const okUntil = new Map<string, number>();
async function denied(jwt: string): Promise<0 | 401 | 403> {
  if ((okUntil.get(jwt) ?? 0) > Date.now()) return 0;
  const { data: who, error } = await admin.auth.getUser(jwt);
  if (error || !who.user) return 401;
  const { data: ok } = await admin.from("allowed_users").select("user_id").eq("user_id", who.user.id).maybeSingle();
  if (!ok) return 403;
  let exp = 0;
  try { exp = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp * 1000; } catch { /* ohne Ablaufdatum nicht merken */ }
  if (okUntil.size > 200) okUntil.clear();
  if (exp > Date.now()) okUntil.set(jwt, Math.min(Date.now() + 300_000, exp));
  return 0;
}

// grund sagt der App, welche Meldung passt: setup (Zugang fehlt oder stimmt nicht), limit (Tageskontingent), busy, abgelehnt, fehler
const fail = (code: number, grund: string, message: string) =>
  new Response(JSON.stringify({ error: { code, grund, message, status: "XBUBEKIR_SERVER" } }), {
    status: code, headers: { ...CORS, "content-type": "application/json" },
  });

// Vorlage: data:-Adresse oder reines Base64 → Bytes; null, wenn es kein JPEG, PNG oder WebP ist
function refOf(s: unknown): Uint8Array | null {
  if (typeof s !== "string") return null;
  const b64 = s.replace(/^data:image\/(jpeg|png|webp);base64,/, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length > MAX_REF_BYTES * 4 / 3 + 4) return null;
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8, png = bytes[0] === 0x89 && bytes[1] === 0x50;
  const webp = bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  return jpg || png || webp ? bytes : null;
}
const mimeOf = (b64: string) => b64.startsWith("iVBOR") ? "image/png" : b64.startsWith("UklGR") ? "image/webp" : "image/jpeg";

// Zugang aus den Secrets, nachsichtig: Groß-/Kleinschreibung, Leerzeichen und Bindestriche im Namen sind egal, ebenso Leerzeichen
// am Rand, Anführungszeichen und ein mitkopiertes „Bearer “ im Wert. Gängige andere Namen gehen auch.
const norm = (k: string) => k.toUpperCase().replace(/[^A-Z0-9]/g, "");
const clean = (v: string) => v.trim().replace(/^Bearer\s+/i, "").replace(/^["']|["']$/g, "").trim();
const TOKEN_NAMES = ["CLOUDFLARE_API_TOKEN", "CF_API_TOKEN", "CLOUDFLARE_TOKEN", "CF_TOKEN", "CLOUDFLARE_API_KEY", "CLOUDFLARE_KEY", "WORKERS_AI_TOKEN", "WORKERS_AI_API_TOKEN"];
const ACC_NAMES = ["CLOUDFLARE_ACCOUNT_ID", "CF_ACCOUNT_ID", "CLOUDFLARE_ACCOUNT", "CF_ACCOUNT", "ACCOUNT_ID", "CLOUDFLARE_ID"];
const HEX32 = /^[0-9a-f]{32}$/i;
function envList(): [string, string][] {
  let all: Record<string, string>;
  try { all = Deno.env.toObject(); } catch { all = Object.fromEntries([...TOKEN_NAMES, ...ACC_NAMES].map((n) => [n, Deno.env.get(n) ?? ""])); }
  return Object.entries(all).filter(([k]) => !/^(SUPABASE_|SB_|DENO_)/i.test(k));
}
// Erst die bekannten Namen, dann jeder Name, der nach Cloudflare aussieht (loose)
function secret(names: string[], loose: (n: string) => boolean): string {
  const env = envList();
  for (const n of names) for (const [k, v] of env) if (norm(k) === norm(n) && clean(v)) return clean(v);
  for (const [k, v] of env) if (loose(norm(k)) && clean(v)) return clean(v);
  for (const [k, v] of env) if (names.some((n) => norm(n) === norm(v)) && valueLike(k)) return clean(k); // Name und Wert vertauscht
  return "";
}
// Sieht eher wie ein Token oder eine ID aus als wie ein Name (dann nie ausgeben)
const valueLike = (k: string) => HEX32.test(k) || (k.length >= 24 && /[a-z]/.test(k) && /\d/.test(k));
const cfName = (n: string) => n.includes("CLOUD") || n.startsWith("CF") || n.includes("WORKERSAI"); // CLOUD: auch Tippfehler wie CLOUDFARE
// Fehlt die Account ID (oder ist sie keine 32-stellige Hex-Kennung), fragt der Server Cloudflare mit dem Token, zu welchem Konto er gehört
let accSeen = "", accWhy = "";
async function accountOf(token: string, a: string): Promise<string> {
  if (HEX32.test(a)) return a.toLowerCase();
  if (accSeen) return accSeen;
  try {
    const r = await fetch("https://api.cloudflare.com/client/v4/accounts?per_page=5", { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(15_000) });
    const id = (await r.json().catch(() => null))?.result?.[0]?.id;
    if (typeof id === "string" && HEX32.test(id)) accSeen = id;
    else accWhy = r.status === 401 || r.status === 403 ? "Cloudflare lehnt den Token ab" : r.ok ? "der Token darf das Konto nicht nennen, bitte die Account ID eintragen" : `Cloudflare antwortet ${r.status}`;
  } catch (e) { accWhy = "Cloudflare nicht erreichbar: " + (e instanceof Error ? e.message : String(e)); }
  return accSeen;
}
// Für die Fehlermeldung: welche Secrets es gibt (nur Namen, nie Werte; leere sind markiert)
const names = () => envList().map(([k, v]) => valueLike(k) ? "ein Name, der wie ein Token oder eine ID aussieht (Name und Wert vertauscht?)" : k + (clean(v) ? "" : " (leer)")).sort().slice(0, 40).join(", ") || "keine";
// Einrichtungsfehler auch ins Log, damit man ihn ohne die App sieht (nur Namen, nie Werte)
const setup = (message: string) => { console.error("setup", message); return fail(500, "setup", message); };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return fail(405, "fehler", "Nur POST.");

  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const no = await denied(jwt);
  if (no === 401) return fail(401, "konto", "Nicht angemeldet. Bitte in xbubekir neu anmelden.");
  if (no === 403) return fail(403, "konto", "Dieses Konto ist für xbubekir nicht freigeschaltet.");

  let token = secret(TOKEN_NAMES, (n) => cfName(n) && /TOKEN|KEY/.test(n));
  let accRaw = secret(ACC_NAMES, (n) => n.includes("ACCOUNT") && (cfName(n) || n.startsWith("ACCOUNT")));
  // Vertauscht eingetragen? Die Account ID hat 32 Hex-Zeichen, ein API Token nicht
  if (HEX32.test(token) && accRaw && !HEX32.test(accRaw)) [token, accRaw] = [accRaw, token];
  if (!token) return setup(`Auf dem Server fehlt das Secret CLOUDFLARE_API_TOKEN. Vorhandene Secrets: ${names()}.`);
  if (HEX32.test(token)) return setup(`Im Secret CLOUDFLARE_API_TOKEN steht die Account ID statt des Tokens. Den Token gibt es in Cloudflare unter Workers AI → „Use REST API“ → „Create a Workers AI API Token“. Vorhandene Secrets: ${names()}.`);
  if (/^[0-9a-f]{37}$/i.test(token)) return setup(`Im Secret CLOUDFLARE_API_TOKEN steht der „Global API Key“. Gebraucht wird ein API Token: Workers AI → „Use REST API“ → „Create a Workers AI API Token“.`);
  const acc = await accountOf(token, accRaw);
  if (!acc) return setup(`Die Cloudflare-Account-ID fehlt (Secret CLOUDFLARE_ACCOUNT_ID, 32 Zeichen aus 0–9 und a–f${accRaw ? `; eingetragen sind ${accRaw.length} Zeichen` : ""}) und ließ sich mit dem Token nicht herausfinden (${accWhy}). Vorhandene Secrets: ${names()}.`);

  let q: { prompt?: unknown; format?: unknown; vorlagen?: unknown; seed?: unknown };
  try { q = await req.json(); } catch { return fail(400, "fehler", "Die Anfrage ist kein JSON."); }
  const prompt = typeof q.prompt === "string" ? q.prompt.trim() : "";
  if (!prompt || prompt.length > MAX_PROMPT) return fail(400, "fehler", `Die Bildbeschreibung fehlt oder ist länger als ${MAX_PROMPT} Zeichen.`);
  const [w, h] = SIZE[typeof q.format === "string" ? q.format : "quadrat"] ?? SIZE.quadrat;
  const raw = Array.isArray(q.vorlagen) ? q.vorlagen : [];
  if (raw.length > MAX_REF) return fail(400, "fehler", `Höchstens ${MAX_REF} Vorlagen.`);
  const refs = raw.map(refOf);
  if (refs.some((r) => !r)) return fail(400, "fehler", "Eine Vorlage ist kein gültiges Bild.");
  const fixed = Number.isInteger(q.seed) && (q.seed as number) >= 0 && (q.seed as number) < 2 ** 31, newSeed = () => Math.floor(Math.random() * 2 ** 31);
  let seed = fixed ? q.seed as number : newSeed();

  // FLUX.2 nimmt immer multipart/form-data, auch ohne Vorlage. Die Grenze im Content-Type setzt fetch selbst.
  const form = new FormData();
  form.append("prompt", prompt);
  form.append("width", String(w));
  form.append("height", String(h));
  form.append("seed", String(seed));
  refs.forEach((r, i) => form.append(`input_image_${i}`, new Blob([r!], { type: "image/jpeg" }), `vorlage${i}.jpg`));

  const run = async (model: string, body: FormData | string) => {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(acc)}/ai/run/${model}`, {
      method: "POST", headers: { Authorization: "Bearer " + token, ...(typeof body === "string" ? { "content-type": "application/json" } : {}) },
      body, signal: AbortSignal.timeout(90_000),
    });
    const j = await res.json().catch(() => null);
    return { res, j, img: res.ok && j?.success !== false && typeof j?.result?.image === "string" && j.result.image.length > 100 ? j.result.image as string : "" };
  };
  const ok = (img: string, model: string) => new Response(JSON.stringify({ bild: `data:${mimeOf(img)};base64,${img}`, seed, model }), {
    headers: { ...CORS, "content-type": "application/json" },
  });
  let r: Awaited<ReturnType<typeof run>>;
  try { r = await run(MODEL, form); } catch (e) {
    return fail(504, "busy", "Cloudflare hat nicht rechtzeitig geantwortet: " + (e instanceof Error ? e.message : String(e)));
  }
  // 3030: Cloudflares Filter prüft das fertige Bild und schlägt auch bei harmlosen Motiven an, nicht immer gleich (das Bild hängt am Seed).
  // Ohne festen Seed einmal mit neuem Seed nachfassen: gleiches Modell, gleicher Filter. Kostet das Kontingent ein zweites Mal.
  const flagged = (x: typeof r) => Number(x.j?.errors?.[0]?.code) === 3030 || /flagged/i.test(String(x.j?.errors?.[0]?.message ?? ""));
  if (!r.img && flagged(r) && !fixed) {
    seed = newSeed();
    form.set("seed", String(seed));
    try { r = await run(MODEL, form); } catch { /* bleibt bei der ersten Meldung */ }
  }
  if (r.img) return ok(r.img, MODEL);

  // Fehler von Cloudflare in kurzen Worten (Codes: developers.cloudflare.com/workers-ai/platform/errors/)
  const { res, j } = r, e = j?.errors?.[0], code = Number(e?.code) || 0, msg = String(e?.message || res.statusText || "Keine Antwort") + (code ? ` (${code})` : "");
  console.error("cloudflare", res.status, msg);
  // Modell nicht (mehr) da oder nur im Bezahl-Plan: ohne Vorlage einspringen mit FLUX.1 [schnell] (nur quadratisch, kann keine Vorlagen)
  if ([5007, 5028, 3042, 5035].includes(code) && !refs.length) {
    try {
      const f = await run(FALLBACK, JSON.stringify({ prompt, steps: 6, seed }));
      if (f.img) return ok(f.img, FALLBACK);
    } catch { /* unten die ursprüngliche Meldung */ }
  }
  if (code === 3036 || /daily free allocation|neurons/i.test(msg)) return fail(429, "limit", msg);
  if (code === 3040 || res.status === 429 || res.status === 408) return fail(429, "busy", msg);
  if (res.status === 401 || res.status === 403 || [10000, 9109, 7003, 7000].includes(code)) return fail(502, "setup", msg); // 7003: Account ID passt nicht
  if (code === 3030 || (res.status === 400 && /nsfw|safety|moderat|flagged|inappropriate|not allowed/i.test(msg))) return fail(422, "abgelehnt", msg);
  return fail(502, "fehler", msg);
});
