// Selbsttest für den Update-Hinweis, ohne Netz: node xbubekir/tools/update-test.mjs
// Die Seite kennt ihre Version (APPV in app.js), der Service Worker meldet seine (V in sw.js). Beide müssen gleich sein,
// sonst zeigt die App nach jedem Neuladen „Update verfügbar“ oder verpasst echte Updates.
import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const app=readFileSync(new URL("../app.js",import.meta.url),"utf8"),sw=readFileSync(new URL("../sw.js",import.meta.url),"utf8");
const V=sw.match(/const V="([^"]+)"/)?.[1],APPV=app.match(/const APPV="([^"]+)"/)?.[1];
assert.ok(V&&APPV,"beide Versionen gefunden");
assert.equal(APPV,V,"APPV in app.js muss V in sw.js entsprechen");

// Ablauf nachspielen: Der neue Worker meldet beim Übernehmen seine Version an alle Fenster
const sent=[];
const self={clients:{claim:async()=>{},matchAll:async()=>[{postMessage:m=>sent.push(m)}]},registration:{scope:"https://x/xbubekir/"},addEventListener:(t,f)=>{self["on"+t]=f}};
const caches={keys:async()=>["xb-alt","xb-"+V.slice(3),"webllm/x","mfr-v1"],delete:async k=>{caches.gone.push(k)},gone:[]};
new Function("self","caches","location",sw)(self,caches,{origin:"https://x"});
let wait;self.onactivate({waitUntil:p=>{wait=p}});await wait;
assert.deepEqual(sent,[{v:V}],"neuer Worker meldet seine Version");
assert.deepEqual(caches.gone.sort(),["webllm/x","xb-alt"],"nur eigene alte Caches weg, Mufradaat bleibt");

// Seite: Hinweis nur, wenn die gemeldete Version nicht die eigene ist
const i=app.indexOf('SW.addEventListener("message"'),onMsg=app.slice(i,app.indexOf("\n",i));
assert.match(onMsg,/e\.data\?\.v&&e\.data\.v!==APPV/,"Hinweis nur bei anderer Version");
console.log("Update-Hinweis: alle Prüfungen bestanden");
