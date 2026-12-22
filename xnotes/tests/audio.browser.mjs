// Browser-Test für die Audio-Zusammenfassung in xnotes (WebKit). Gemini wird nachgestellt, es braucht kein Konto.
// Aufruf wie bei quellen.browser.mjs: Server im Repo-Ordner (py -m http.server 8765 --bind 127.0.0.1), dann
//   PW_DIR=<Ordner mit playwright@1.49.1> node xnotes/tests/audio.browser.mjs [Ordner für Bildschirmfotos]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { webkit } = createRequire(process.env.PW_DIR ? process.env.PW_DIR + '/' : import.meta.url)('playwright');

const OUT = process.argv[2] || '.';
const browser = await webkit.launch();
const page = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error' && !/supabase|Failed to load resource/i.test(m.text())) errors.push(m.text()); });

// Ton: eine halbe Sekunde Stille, einmal als WAV (3.8), einmal als rohes PCM (ältere Modelle)
const RATE = 24000, pcm = Buffer.alloc(RATE); // 0,5 s, 16 Bit mono
const wavHead = Buffer.alloc(44);
wavHead.write('RIFF', 0); wavHead.writeUInt32LE(36 + pcm.length, 4); wavHead.write('WAVEfmt ', 8); wavHead.writeUInt32LE(16, 16); wavHead.writeUInt16LE(1, 20); wavHead.writeUInt16LE(1, 22);
wavHead.writeUInt32LE(RATE, 24); wavHead.writeUInt32LE(RATE * 2, 28); wavHead.writeUInt16LE(2, 32); wavHead.writeUInt16LE(16, 34); wavHead.write('data', 36); wavHead.writeUInt32LE(pcm.length, 40);
const SCRIPT = { titel: 'Kompression zum Hören', dialog: [
  { s: 'Mia', t: 'Hallo! Heute geht es um **Kompression**.', stil: 'fröhlich' },
  { s: 'Ben', t: 'Was heißt verlustfrei, $x$?' },
  { s: 'Jemand', t: 'Fremder Sprecher wird Mia.' },
  { s: 'Ben', t: '' }] };
const calls = [];
let ttsMode = 'wav', reject2 = false;
await page.route('**/functions/v1/gemini/**', async r => {
  const url = r.request().url(), body = JSON.parse(r.request().postData());
  calls.push({ url, body });
  if (!url.includes('-tts:')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(SCRIPT) }] } }] }) });
  if (reject2 && body.generationConfig.speechConfig.multiSpeakerVoiceConfig) return r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { message: 'multi-speaker not supported' } }) });
  const inlineData = ttsMode === 'wav' ? { mimeType: 'audio/wav', data: Buffer.concat([wavHead, pcm]).toString('base64') } : { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcm.toString('base64') };
  await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ inlineData }] } }] }) });
});

await page.addInitScript(() => localStorage.setItem('xnotes:guest', '1'));
await page.goto('http://127.0.0.1:8765/xnotes/');
await page.waitForSelector('#lib:not([hidden])');
const login = () => page.evaluate(() => { sync = () => Promise.resolve(); session = { user: { id: 'test' } }; accessToken = async () => 'tok'; openNotebook(SAMPLE_ID); showPanel('verstehen'); });
await login();
assert.equal(await page.isHidden('#audioBox'), true, 'ohne Ton kein Player');

// 1. Gespräch schreiben, mit zwei Stimmen einsprechen, Player zeigen
await page.click('#audioBtn');
await page.waitForSelector('#audioBox:not([hidden])');
const tts = calls.find(c => c.url.includes('gemini-3.8-flash-lite-tts:generateContent')).body;
assert.deepEqual(tts.generationConfig.responseModalities, ['AUDIO']);
assert.deepEqual(tts.generationConfig.speechConfig.multiSpeakerVoiceConfig.speakerVoiceConfigs.map(v => [v.speaker, v.voiceConfig.prebuiltVoiceConfig.voiceName]), [['Mia', 'Kore'], ['Ben', 'Puck']]);
assert.deepEqual(tts.contents[0].parts, [
  { text: 'Hallo! Heute geht es um Kompression.', speechMetadata: { speaker: 'Mia', style: 'fröhlich' } },
  { text: 'Was heißt verlustfrei, x?', speechMetadata: { speaker: 'Ben' } },
  { text: 'Fremder Sprecher wird Mia.', speechMetadata: { speaker: 'Mia' } }]);
assert.match(await page.textContent('#audioMeta'), /^Kompression zum Hören · erstellt am \d/);
assert.equal(await page.getAttribute('#audioDl', 'download'), 'Kompression zum Hören.wav');
assert.equal(await page.$$eval('#audioText p', ps => ps.length), 3);
// WebKit von Playwright unter Windows spielt keinen Ton ab: geprüft wird die Datei hinter dem Player
const wavOfPlayer = () => page.evaluate(async () => { const b = await (await fetch($('#audioEl').src)).arrayBuffer(); return [new TextDecoder().decode(b.slice(0, 4)), new DataView(b).getUint32(24, true), b.byteLength]; });
assert.deepEqual(await wavOfPlayer(), ['RIFF', 24000, 44 + 24000]);
await page.evaluate(() => { $('.audio-text').open = true; });
await page.screenshot({ path: OUT + '/audio.png' });

// 2. Nach dem Neuladen ist der Ton noch da (IndexedDB), in einem anderen Notizbuch nicht
await page.reload();
await page.waitForSelector('#lib:not([hidden])');
await login();
await page.waitForSelector('#audioBox:not([hidden])');
await page.evaluate(() => { const n = normNotebook({ title: 'Anderes' }); store.notebooks.push(n); openNotebook(n.id); });
await page.waitForFunction(() => $('#audioBox').hidden && !$('#audioEl').getAttribute('src'));

// 3. Kann das Modell keine zwei Stimmen (400), liest eine Stimme alles; rohes PCM wird zur WAV-Datei
reject2 = true; ttsMode = 'pcm';
await page.evaluate(() => { nb().pages[0].blocks.push(normBlock({ type: 'text', text: 'Inhalt' })); showPanel('verstehen'); });
await page.click('#audioBtn');
await page.waitForSelector('#audioBox:not([hidden])');
const last = calls.at(-1).body.generationConfig.speechConfig;
assert.deepEqual(last, { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } });
assert.equal(calls.at(-1).body.contents[0].parts[0].speechMetadata, undefined);
assert.deepEqual(await wavOfPlayer(), ['RIFF', 24000, 44 + 24000]);

// 4. Ohne Inhalt keine Anfrage
const before = calls.length;
await page.evaluate(() => { const n = normNotebook({ title: 'Leer' }); store.notebooks.push(n); openNotebook(n.id); showPanel('verstehen'); });
await page.click('#audioBtn');
assert.match(await page.textContent('#toast'), /Füge erst Seiten oder Quellen hinzu/);
assert.equal(calls.length, before);

// 5. Ein normalisiertes Gespräch bleibt unter dem Limit des Sprachmodells
assert.ok(await page.evaluate(() => normDialog({ dialog: Array.from({ length: 300 }, (_, i) => ({ s: 'Mia', t: 'x'.repeat(100) })) }).reduce((s, d) => s + d.t.length, 0) <= TTS_MAX));

assert.deepEqual(errors, []);
console.log('audio: alle Prüfungen bestanden');
await browser.close();
