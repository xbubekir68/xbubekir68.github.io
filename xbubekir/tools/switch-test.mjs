// Selbsttest für den Gehirnwechsel im laufenden Chat und die Bildbeschreibung für Gehirne ohne Augen, ohne Netz: node xbubekir/tools/switch-test.mjs
import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const app=readFileSync(new URL("../app.js",import.meta.url),"utf8");
const part=(a,b)=>{const i=app.indexOf(a),j=app.indexOf(b,i);assert(i>=0&&j>i,a);return app.slice(i,j)};
const src=part("const MODELS={","const SB_URL")+part("function selfPrompt","// Anbieter, Modell, System-Prompt und Werkzeuge werden")+part("const byOf=","// text: fester Text")
 +"\nconst textOf="+part("const textOf=","\n").slice(13)+"\n"+part("const msgBlocks=","function chatHTML");
const f=new Function("S","session","memOn","PERSONA","NO_MEM","HAS_MEM","WEB_YES","WEB_NO","IMG_GEN","IMG_SVG","VOICE_PROMPT","store","busy","gone","b64","orText","client","toast","say","geminiBlocks",
 src+";return{switchModel,histGemini,histOpen,seeFor,msgBlocks,selfPrompt,MODELS,upgrade}");
const calls=[];let orFail=false;
const S={web:true,name:"",about:"",style:"",gmode:"konto",gkey:""};
const X=f(S,{},()=>false,"P","n","h","WY","WN","IG","IS","",()=>{},false,()=>false,u=>u.slice(u.indexOf(",")+1),
 async m=>{calls.push(m);if(orFail)throw new Error("x");return "Bild 1: Ein Arbeitsblatt mit der Aufgabe 2x+3=7."},
 async()=>({models:{generateContent:async()=>({text:"Gemini sieht: Aufgabe 2x+3=7"})}}),()=>{},()=>{},p=>p.filter(x=>x.text).map(x=>x.thought?{type:"thinking",thinking:x.text}:{type:"text",text:x.text}));
// Chat mit Gemini begonnen, Antwort im Gemini-Format mit Signatur
const img="data:image/jpeg;base64,AAAA";
const c={created:0,provider:"gemini",model:"gemini-helium",tools:[],system:"",msgs:[
 {role:"user",content:"Was steht hier?",imgs:[img]},
 {role:"assistant",content:[{text:"denke",thought:true},{text:"Da steht 2x+3=7.",thoughtSignature:"sig"}]}]};
// gleiches Modell: Original zurück
assert.deepEqual(X.histGemini(c)[1].parts[1].thoughtSignature,"sig");
// Wechsel zu xbu.plus
assert.equal(X.switchModel(c,"deepseek/deepseek-v4-pro"),true);
assert.equal(c.msgs[1].by,"gemini-helium");assert.equal(c.provider,"open");assert.match(c.system,/xbu\.plus \(technisch DeepSeek V4 Pro/);
assert.equal(c.tools.length,1);
c.msgs.push({role:"user",content:"Und löse es"});
const live={innerHTML:""};
await X.seeFor(c,live);
assert.equal(c.msgs[0].seen.by,"xbu");assert.equal(calls.length,1);assert.equal(calls[0][1].content[1].type,"image_url");
const h=X.histOpen(c);
assert.equal(h[0].content.includes("[Angehängtes Bild, beschrieben von xbu"),true);assert.equal(typeof h[0].content,"string");
assert.equal(h[1].content,"Da steht 2x+3=7.");assert.equal(h[1].role,"assistant");
// zweites Mal: nicht nochmal beschreiben
await X.seeFor(c,live);assert.equal(calls.length,1);
// Antwort von xbu.plus, dann zurück zu Gemini Flash-Lite: alles als Text, Bild wieder echt
c.msgs.push({role:"assistant",content:[{type:"thinking",thinking:"hm"},{type:"text",text:"x = 2"}],by:"deepseek/deepseek-v4-pro"});
X.switchModel(c,"gemini-3.5-flash-lite");
const g=X.histGemini(c);
assert.deepEqual(g[1].parts,[{text:"Da steht 2x+3=7."}]);assert.deepEqual(g[3].parts,[{text:"x = 2"}]);assert.equal(g[0].parts[0].inlineData.data,"AAAA");
assert.equal(c.tools.length,0);
// xbu (sieht selbst): Bild als Bild
X.switchModel(c,"deepseek/deepseek-v4.1-flash");assert.equal(X.histOpen(c)[0].content[1].type,"image_url");
// Anzeige beider Formate
assert.equal(X.msgBlocks(c.msgs[1]).at(-1).text,"Da steht 2x+3=7.");assert.equal(X.msgBlocks(c.msgs[3]).at(-1).text,"x = 2");
// xbu fällt aus: Gemini springt ein
orFail=true;const c2={created:0,provider:"open",model:"deepseek/deepseek-v4-pro",tools:[],msgs:[{role:"user",content:"",imgs:[img]}]};
await X.seeFor(c2,live);assert.equal(c2.msgs[0].seen.by,"Gemini");
// Alter Chat mit Gemini 3.8 Flash (ersetzt): denkt mit Helium weiter, ohne neues Änderungsdatum; 3.8-Signaturen gehen nicht an Helium
const old={created:0,updated:5,provider:"gemini",model:"gemini-3.8-flash",tools:[],system:"alt",msgs:[
 {role:"user",content:"Hallo"},{role:"assistant",content:[{text:"Hi!",thoughtSignature:"sig38"}]}]};
assert.equal(X.upgrade(old),old);
assert.equal(old.model,"gemini-helium");assert.equal(old.msgs[1].by,"gemini-3.8-flash");assert.equal(old.updated,5);
assert.match(old.system,/Gemini Helium von Google/);
assert.deepEqual(X.histGemini(old)[1].parts,[{text:"Hi!"}]);
assert.equal(X.upgrade({model:"gemini-3.5-flash-lite",msgs:[]}).model,"gemini-3.5-flash-lite");
assert.equal(X.MODELS["gemini-3.8-flash"],undefined);
console.log("Gehirnwechsel: alle Prüfungen bestanden");
