// Selbsttest für das Einspringen von Flash-Lite, wenn Helium hängt oder überlastet ist, ohne Netz: node xbubekir/tools/spare-test.mjs
import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const app=readFileSync(new URL("../app.js",import.meta.url),"utf8");
const part=(a,b)=>{const i=app.indexOf(a),j=app.indexOf(b,i);assert(i>=0&&j>i,a);return app.slice(i,j)};
const HE="gemini-helium",LI="gemini-3.5-flash-lite";
// Zeiten auf ein Hundertstel gekürzt, damit der Test schnell läuft
const src=part("const MODELS={","// Ersetzte Gehirne")+part("const LEVEL={","const NOTES=").replace(/(\d+)e3/g,(_,n)=>n*10)
 +part("const byOf=","function switchModel")+part("const gemFmt=","function histOpen")
 +part("// Antwortstücke zusammenfügen","// ---------- DeepSeek (Open Source) über")+part("function refuse","// Fehlgeschlagene Runde")
 +"\nreturn{askGemini,stop:()=>stopFn(),PATIENCE}";
const wait=(ms,sig)=>new Promise((ok,no)=>{const t=setTimeout(ok,ms);sig?.addEventListener("abort",()=>{clearTimeout(t);no(Object.assign(new Error("abgebrochen"),{name:"AbortError"}))})});
const txt=(text,more={})=>({candidates:[{content:{parts:[{text,...more}]}}]}),end=(r="STOP")=>({candidates:[{content:{parts:[{text:"",thoughtSignature:"sig"}]},finishReason:r}]});
// plan[Modell]: Liste aus [Wartezeit, Stück] oder [Wartezeit, Fehler]
async function round(plan,{effort="low",stopAt=0}={}){
  const calls=[],aborted=[],shown=[];
  const client=async()=>({models:{generateContentStream:async q=>{
    calls.push(q);const sig=q.config.abortSignal,steps=[...plan[q.model]];sig.addEventListener("abort",()=>aborted.push(q.model));
    const next=async()=>{const[ms,x]=steps.shift();await wait(ms,sig);if(x instanceof Error)throw x;return x};
    const first=await next(); // wie bei Google: Die Antwort beginnt erst mit dem ersten Stück
    return(async function*(){yield first;while(steps.length)yield await next()})();
  }}});
  const X=new Function("client","S","V","sysOf","systemPrompt","memBlock","b64","textOf","paint","undo","say","stopFn",src)
   (client,{effort},{},()=>"SYS Helium",(p,m)=>"SYS "+m,()=>" MEM",u=>u,m=>m.content.map?m.content.filter(p=>!p.thought).map(p=>p.text).join(""):m.content,(l,b)=>shown.push(b.map(x=>x.text||"").join("")),(c,u)=>{c.msgs.splice(c.msgs.indexOf(u));c.undone=true},()=>{},null);
  const um={role:"user",content:"Hallo"},live={innerHTML:""};
  const c={model:HE,created:0,msgs:[{role:"user",content:"a"},{role:"assistant",content:[{text:"b",thoughtSignature:"alt"}]},um]};
  if(stopAt)setTimeout(X.stop,stopAt);
  let err=null;const t0=Date.now();await X.askGemini(c,um,live).catch(e=>{err=e});
  const n=calls.length;await wait(30);assert.equal(calls.length,n,"nach dem Ende keine weitere Anfrage");
  return{c,um,calls,aborted,shown,live,err,ms:Date.now()-t0,last:c.msgs.at(-1),asked:calls.map(q=>q.model)};
}
const E=s=>Object.assign(new Error("Fehler "+s),{status:s});
let r=await round({[HE]:[[5,txt("Hi")],[5,txt("!")],[1,end()]]});
assert.deepEqual(r.asked,[HE],"Helium ist flott: Flash-Lite wird gar nicht gefragt");
assert.equal(r.last.by,HE);assert.deepEqual(r.last.content,[{text:"Hi!",thoughtSignature:"sig"}]);
assert.equal(r.calls[0].config.thinkingConfig.thinkingLevel,"MINIMAL");assert.equal(r.calls[0].config.systemInstruction,"SYS Helium");

r=await round({[HE]:[[5,txt("denke",{thought:true})],[120,txt("Klug.")],[1,end()]]});
assert.deepEqual(r.asked,[HE],"Helium denkt sichtbar nach: Das zählt als Lebenszeichen");assert.equal(r.last.by,HE);

r=await round({[HE]:[[2000,txt("zu spät")]],[LI]:[[5,txt("Lite")],[1,end()]]});
assert.deepEqual(r.asked,[HE,LI],"Helium hängt: Flash-Lite springt ein");assert.equal(r.last.by,LI);assert.equal(r.last.content[0].text,"Lite");
assert.deepEqual(r.aborted,[HE],"die hängende Anfrage wird abgebrochen");assert(r.ms<600,"ohne auf Helium zu warten");
assert.match(r.live.innerHTML,/Helium kommt gerade nicht durch, Flash-Lite springt ein/);
assert.equal(r.calls[1].config.systemInstruction,"SYS "+LI+" MEM","Flash-Lite weiß, wer es ist");
assert.equal(r.calls[1].config.thinkingConfig.thinkingLevel,"LOW");
assert.equal(r.calls[0].contents[1].parts[0].thoughtSignature,"alt");
assert.deepEqual(r.calls[1].contents[1].parts,[{text:"b"}],"Heliums Denk-Signatur geht nicht an Flash-Lite");

r=await round({[HE]:[[70,txt("Doch ich")],[1,end()]],[LI]:[[500,txt("Lite")]]});
assert.equal(r.last.by,HE,"Helium kommt doch noch zuerst");assert.deepEqual(r.aborted,[LI]);assert(!r.shown.join().includes("Lite"));

r=await round({[HE]:[[80,txt("spät")],[1,end()]]},{effort:"medium"});
assert.deepEqual(r.asked,[HE],"bei „Mittel“ mehr Geduld mit Helium");

for(const s of[429,503]){
  r=await round({[HE]:[[1,E(s)]],[LI]:[[1,txt("Lite")],[1,end()]]});
  assert.equal(r.last.by,LI,s+": sofort Flash-Lite");
}
r=await round({[HE]:[[1,E(400)]]});assert.equal(r.err.status,400);assert.deepEqual(r.asked,[HE],"400 liegt an der Anfrage: kein Ersatz");
r=await round({[HE]:[[1,E(503)]],[LI]:[[1,E(429)]]});assert.equal(r.err.status,503,"beide fallen aus: Fehler von Helium");
r=await round({[HE]:[[90,txt("Ich doch")],[1,end()]],[LI]:[[1,E(429)]]});
assert.equal(r.err,null);assert.equal(r.last.by,HE,"Flash-Lite fällt aus: weiter auf Helium warten");
r=await round({[HE]:[[1,txt("halb")],[1,E(500)]]});assert.equal(r.err.status,500,"Abbruch mitten in der Antwort bleibt ein Fehler");assert.deepEqual(r.asked,[HE]);

r=await round({[HE]:[[2000,txt("x")]]},{stopAt:20});assert.equal(r.c.undone,true,"Stopp vor dem ersten Zeichen");assert.equal(r.err,null);assert.deepEqual(r.asked,[HE]);
r=await round({[HE]:[[2000,txt("x")]],[LI]:[[2000,txt("y")]]},{stopAt:80});assert.equal(r.c.undone,true);assert.deepEqual(r.aborted.sort(),[LI,HE].sort(),"Stopp bricht beide ab");
r=await round({[HE]:[[1,txt("halb")],[2000,txt("x")]]},{stopAt:20});assert.equal(r.last.note,"stop");assert.equal(r.last.content[0].text,"halb");
r=await round({[HE]:[[1,end("SAFETY")]]});assert.equal(r.um.note,"refusal","Ablehnung bleibt eine Ablehnung");assert.deepEqual(r.asked,[HE]);
console.log("Einspringen von Flash-Lite: alle Prüfungen bestanden");
