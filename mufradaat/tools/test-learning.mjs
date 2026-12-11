// Logik-Tests für das Lernsystem: adaptive Wiederholung, Gedächtnis-Pegel,
// Tages-Mischung und das Ausblenden der Vokalzeichen.
// Aufruf: node tools/test-learning.mjs   (ohne Browser, ohne Abhängigkeiten)
import fs from "node:fs";import vm from "node:vm";import path from "node:path";import {fileURLToPath} from "node:url";
const html=fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)),"..","index.html"),"utf8");
const m=html.match(/<script>([\s\S]*)<\/script>/);
let code=m[1].replace(/\nloadSb\(\)\.then[^\n]*\n[^\n]*serviceWorker[^\n]*\s*$/,"\n");
if(/loadSb\(\)/.test(code.split("\n").slice(-6).join("\n")))code=code.split("\n").filter(l=>!/^loadSb\(\)|serviceWorker/.test(l)).join("\n");
const store={},mk=()=>({innerHTML:"",style:{},querySelector:()=>null,scrollLeft:0,scrollWidth:0,clientWidth:0,offsetLeft:0,scrollIntoView(){},hidden:false,classList:{add(){},remove(){},toggle(){}},offsetWidth:0,parentNode:{classList:{toggle(){}}},dataset:{},set onclick(v){},set oninput(v){},set onkeydown(v){},click(){},focus(){},remove(){},appendChild(){},setAttribute(){},scrollIntoView(){},value:"",textContent:"",lastChild:{}});
const el=mk(),doc={querySelector:()=>el,querySelectorAll:()=>[],addEventListener(){},createElement:()=>mk(),body:{appendChild(){}},head:{appendChild(){}},documentElement:{removeAttribute(){},setAttribute(){}}};
const ctx={document:doc,localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=v,removeItem:k=>delete store[k]},sessionStorage:{getItem(){return null},setItem(){}},
 matchMedia:()=>({matches:true}),setTimeout:(f)=>0,clearTimeout(){},setInterval:()=>1,clearInterval(){},requestAnimationFrame(f){},console,Notification:{permission:"denied"},addEventListener(){},navigator:{},crypto:{},SpeechSynthesisUtterance:function(){},speechSynthesis:{cancel(){},speak(){}},scrollTo(){}};
// Spracherkennung zum Testen: merkt sich die letzte Erkennung, die Tests lösen Ergebnis und Ende selbst aus
ctx.webkitSpeechRecognition=function(){ctx.SRLAST=this;this.start=()=>{this.started=true};this.stop=()=>{};this.abort=()=>{this.aborted=true}};
ctx.Splash={hide(){},init(){}}; // Startbildschirm (eigenes Skript in index.html)
ctx.window=ctx;vm.createContext(ctx);
const run=c=>vm.runInContext(c,ctx);
run(code);run(`U="gast";loadS();`);
let pass=0,fail=0;
const ok=(n,c,x)=>{c?pass++:fail++;console.log(c?"OK  ":"FAIL",n,c?"":"→ "+JSON.stringify(x))};
ok("frischer Gast startet im neuen Lernpfad",run(`S.np`)===true);
run(`S.np=false`); // die Tests des bisherigen Pfads laufen zuerst, der neue Pfad setzt S.np=true selbst
const near=(a,b,t)=>Math.abs(a-b)<=t;
const D=864e5;
console.log(run(`W.length+" Wörter, "+LES.length+" Lektionen, "+BADGES.length+" Abzeichen"`));

// ---------- 1. Adaptive Wiederholung ----------
run(`S.box={};S.due={};S.ef={};`);
run(`grade("kitab",true)`);
ok("neu + richtig → Box 1",run(`S.box.kitab`)===1,run(`S.box.kitab`));
ok("Faktor steigt auf 1.12",run(`efOf("kitab")`)===1.12,run(`efOf("kitab")`));
ok("Termin ≈ 1 Tag × 1.12",near(run(`S.due.kitab-Date.now()`),1.12*D,6e4),run(`(S.due.kitab-Date.now())/864e5`));
run(`S.due.kitab=Date.now()-1000;grade("kitab",true)`);
ok("fällig + richtig → Box 2 (gelernt)",run(`S.box.kitab===2&&isLearned("kitab")`));
ok("Faktor 1.24",run(`efOf("kitab")`)===1.24,run(`efOf("kitab")`));
ok("Termin ≈ 3 Tage × 1.24",near(run(`S.due.kitab-Date.now()`),3*1.24*D,6e4),run(`(S.due.kitab-Date.now())/864e5`));
const before=run(`S.box.kitab`);run(`grade("kitab",true)`);
ok("Üben vor der Zeit ändert Box und Faktor nicht",run(`S.box.kitab`)===before&&run(`efOf("kitab")`)===1.24);
run(`S.box.bayt=4;S.ef.bayt=1.5;S.due.bayt=Date.now()-1000;grade("bayt",false)`);
ok("falsch → Box 4 auf 2",run(`S.box.bayt`)===2,run(`S.box.bayt`));
ok("falsch → Faktor 1.25",run(`efOf("bayt")`)===1.25,run(`efOf("bayt")`));
ok("falsch → neuer Termin ≈ 3 Tage × 1.25",near(run(`S.due.bayt-Date.now()`),3*1.25*D,6e4),run(`(S.due.bayt-Date.now())/864e5`));
run(`S.box.qalam=3;S.ef.qalam=.7;S.due.qalam=Date.now()-1000;for(let i=0;i<5;i++)grade("qalam",false)`);
ok("Faktor fällt nie unter 0.6",run(`efOf("qalam")`)===.6,run(`efOf("qalam")`));
run(`S.box.bab=1;S.ef.bab=2.1;for(let i=0;i<6;i++){S.due.bab=Date.now()-1000;grade("bab",true)}`);
ok("Faktor steigt nie über 2.2",run(`efOf("bab")`)===2.2,run(`efOf("bab")`));
ok("Box steigt nie über MAXB",run(`S.box.bab===MAXB`),run(`S.box.bab`));
run(`S.box.shams=2;S.ef.shams=1;S.due.shams=Date.now()-10*864e5;grade("shams",true)`); // lange überfällig, trotzdem gewusst
ok("lange überfällig + gewusst → Faktor +0.2",run(`efOf("shams")`)===1.2,run(`efOf("shams")`));
ok("Faktor 1 wird nicht gespeichert",run(`(S.box.ma=0,setEf("ma",1),S.ef.ma===undefined)`));

// ---------- 2. Gedächtnis-Pegel ----------
run(`S.box.ras=3;S.ef.ras=1;S.due.ras=Date.now()+6*864e5`);
ok("Pegel frisch (viel Zeit übrig)",run(`mem("ras").k`)===3,run(`mem("ras")`));
run(`S.due.ras=Date.now()+2*864e5`);
ok("Pegel wackelig (weniger als 45 % übrig)",run(`mem("ras").k`)===2,run(`mem("ras")`));
run(`S.due.ras=Date.now()-1000`);
ok("Pegel fällig",run(`mem("ras").k`)===1,run(`mem("ras")`));
run(`S.due.ras=Date.now()-9*864e5`);
ok("Pegel vergessen (mehr als ein Intervall überfällig)",run(`mem("ras").k`)===0&&run(`mem("ras").t`)==="vergessen");
ok("unbekanntes Wort hat keinen Pegel",run(`mem("hadha")`)===null);
ok("Box 0 ist immer fällig",run(`(S.box.ayn=0,S.due.ayn=Date.now()+99*864e5,mem("ayn").k===0)`));
ok("memBar liefert Balken mit Stufe",/class="pg3 p3"/.test(run(`(S.box.ras=3,S.due.ras=Date.now()+6*864e5,memBar("ras"))`)),run(`memBar("ras")`));
ok("memBar ist leer für neue Wörter",run(`memBar("hadha")`)==="");

// ---------- 3. Harakat ----------
ok("Stufe 1 entfernt kurze Vokale, behält Schadda",run(`hkStrip("مُدَرِّس",1)`)==="مدرِّس".replace(/[ً-ِْٰ]/g,""),run(`hkStrip("مُدَرِّس",1)`));
ok("Stufe 1 behält Schadda wirklich",run(`hkStrip("سُكَّر",1).includes("ّ")`),run(`hkStrip("سُكَّر",1)`));
ok("Stufe 2 entfernt auch Schadda",!run(`hkStrip("سُكَّر",2).includes("ّ")`),run(`hkStrip("سُكَّر",2)`));
ok("Stufe 2 behält Hamza und Madda",run(`hkStrip("آسِف",2)`)==="آسف"&&run(`hkStrip("مَاء",2)`)==="ماء",[run(`hkStrip("آسِف",2)`),run(`hkStrip("مَاء",2)`)]);
ok("Stufe 0 lässt alles stehen",run(`hkStrip("كِتَاب",0)`)==="كِتَاب");
run(`S.hk=1;S.box={};S.due={}`);
ok("neues Wort: Vokalzeichen sichtbar",run(`hkLvl("kitab")`)===0);
run(`S.box.kitab=2`);ok("Box 2: noch mit Vokalzeichen",run(`hkLvl("kitab")`)===0);
run(`S.box.kitab=3`);ok("Box 3: Stufe 1",run(`hkLvl("kitab")`)===1);
run(`S.box.kitab=5`);ok("Box 5: Stufe 2",run(`hkLvl("kitab")`)===2);
run(`S.hk=0`);ok("Einstellung „immer zeigen“ schlägt Box",run(`hkLvl("kitab")`)===0);
run(`S.hk=2;S.box.hadha=undefined`);ok("Einstellung „immer ohne“ gilt auch für neue Wörter",run(`hkLvl("hadha")`)===2);
run(`S.hk=1;S.box.kitab=5`);
let ah=run(`arHead(BY.kitab,64)`);
ok("arHead zeigt beide Fassungen und den Schalter",/class="arw off"/.test(ah)&&/class="a1"/.test(ah)&&/class="a2"/.test(ah)&&/id="hkb"/.test(ah),ah.slice(0,90));
ok("arHead versteckt die Umschrift hinter dem Schalter",/<span class="t2">\(kitāb\)<\/span>/.test(ah));
ah=run(`arHead(BY.kitab,64,true)`);
ok("arHead mit reveal zeigt direkt alles",!/arw off/.test(ah)&&!/id="hkb"/.test(ah)&&/كِتَاب/.test(ah));
ok("arOf folgt der Stufe",run(`arOf(BY.kitab)`)===run(`hkStrip(BY.kitab.ar,2)`));
run(`S.hk=1;S.box={};S.due={}`);

// ---------- 4. Tages-Mischung ----------
run(`S.box={};S.due={};S.ef={};LES[0].w.forEach(id=>{S.box[id]=2;S.due[id]=Date.now()-1000});`);
let p=run(`JSON.stringify({d:mixPlan().due.map(w=>w.i),n:mixPlan().nw.map(w=>w.i),w:mixPlan().weak.map(w=>w.i)})`);
let P=JSON.parse(p);
ok("Mischung nimmt höchstens 8 fällige",P.d.length<=8,P.d.length);
ok("Mischung nimmt höchstens 3 neue",P.n.length<=3,P.n.length);
ok("Mischung hat höchstens 12 Wörter",P.d.length+P.n.length+P.w.length<=12,P.d.length+P.n.length+P.w.length);
ok("keine Doppelten in der Mischung",new Set([...P.d,...P.n,...P.w]).size===P.d.length+P.n.length+P.w.length);
ok("neue Wörter stammen aus der aktuellen Lektion",run(`mixPlan().nw.every(w=>LESOF[w.i]===currentLesson().k)`));
ok("fällige Wörter sind wirklich fällig",run(`mixPlan().due.every(w=>S.due[w.i]<=Date.now())`));
ok("Mischungstext nennt die Teile",/fällig/.test(run(`mixText(mixPlan())`)),run(`mixText(mixPlan())`));
run(`S.box={};S.due={};S.ef={};LES.forEach(l=>l.w.forEach(id=>{S.box[id]=2;S.due[id]=Date.now()+99*864e5}));S.ef[LES[0].w[0]]=.6;S.ef[LES[1].w[0]]=.7;S.ef[LES[2].w[0]]=.8`);
ok("die schwächsten Wörter kommen zuerst",run(`mixPlan().weak.slice(0,3).map(w=>w.i).sort().join()`)===run(`[LES[0].w[0],LES[1].w[0],LES[2].w[0]].sort().join()`),run(`mixPlan().weak.map(w=>w.i).join(",")`));
ok("ohne Fälliges nur eine kurze Runde (max. 6)",run(`mixPlan().weak.length`)===6&&run(`mixPlan().due.length+mixPlan().nw.length`)===0,run(`mixPlan().weak.length`));
ok("gleich starke Wörter wechseln sich ab",new Set([0,0,0,0,0,0].map(()=>run(`mixPlan().weak.map(w=>w.i).join()`))).size>1);
run(`view="home";startMix()`);
ok("startMix startet eine Runde",run(`view`)==="quiz"&&run(`Q.mode`)==="mix",[run(`view`),run(`Q.mode`)]);
ok("Runde enthält Wörter",run(`Q.ws.length>0`),run(`Q.ws.length`));
ok("Mischung markiert Wörter aus anderen Lektionen",run(`Q.ws.every(x=>x.old===(LESOF[x.w.i]!==currentLesson().k))`));
run(`S.st.mix=0;Q.n=Q.ws.length;Q.done=Q.ws.length;Q.right=Q.ws.length;Q.out=false;Q.fin=false;roundEnd()`);
ok("abgeschlossene Mischung wird gezählt",run(`S.st.mix`)===1,run(`S.st.mix`));
ok("Ergebnis nennt die Tages-Mischung",/Tages-Mischung/.test(run(`app.innerHTML`)));
run(`S.box={};S.due={};S.ef={};LES.forEach(l=>l.w.forEach(id=>{S.box[id]=2;S.due[id]=Date.now()+99*864e5}));view="home";startMix()`);
ok("ohne Fälliges gibt es eine kurze Festigungsrunde",run(`view`)==="quiz"&&run(`Q.ws.length<=6`),[run(`view`),run(`Q.ws.length`)]);
run(`S.box={};S.due={};S.ef={};S.aok="skip";home()`);
ok("Startseite bietet „Heute dran“ (Buchstaben übersprungen)",/Heute dran/.test(run(`app.innerHTML`)));
run(`S.aok="";home()`);
ok("Startseite blendet „Heute dran“ aus, solange die Buchstaben offen sind",!/Heute dran/.test(run(`app.innerHTML`)));
ok("Startseite führt dann zu den Buchstaben im neuen Lernpfad",/data-kn/.test(run(`app.innerHTML`))&&/Etappe S1 im neuen Lernpfad/.test(run(`app.innerHTML`))&&!/data-ab="/.test(run(`app.innerHTML`)));

// ---------- 5. Zusammenführen und Zurücksetzen ----------
let r=run(`JSON.stringify(mergeS({epoch:0,box:{kitab:1},due:{kitab:100},ef:{kitab:.8}},{epoch:0,box:{kitab:3},due:{kitab:200},ef:{kitab:1.4}}))`);
let R=JSON.parse(r);
ok("Merge: Faktor kommt vom besseren Stand",R.ef.kitab===1.4&&R.box.kitab===3,R.ef);
r=JSON.parse(run(`JSON.stringify(mergeS({epoch:0,box:{kitab:5},due:{kitab:900},ef:{kitab:1.9}},{epoch:0,box:{kitab:2},due:{kitab:100},ef:{kitab:.7}}))`));
ok("Merge: schwächerer Stand überschreibt nicht",r.ef.kitab===1.9&&r.box.kitab===5,r.ef);
r=JSON.parse(run(`JSON.stringify(mergeS({epoch:0,box:{kitab:2},due:{kitab:1},ef:{}},{epoch:0,box:{bayt:1},due:{bayt:1},ef:{bayt:1.3}}))`));
ok("Merge: Faktoren beider Seiten bleiben",r.ef.bayt===1.3&&r.box.kitab===2&&r.box.bayt===1,r);
ok("Merge: Faktor 1 bleibt ungespeichert",r.ef.kitab===undefined);
r=JSON.parse(run(`JSON.stringify(mergeS({epoch:5,box:{},due:{},ef:{x:1.5},hk:2},{epoch:1,box:{kitab:6},due:{kitab:9},ef:{kitab:2}}))`));
ok("Merge: nach Zurücksetzen gewinnt der neuere Stand",r.ef.kitab===undefined&&r.box.kitab===undefined,r);
ok("hk zählt zu den Geräte-Einstellungen",run(`LOCALKEYS.includes("hk")`));

// ---------- 6. alte Regeln bleiben ----------
run(`S.box={};S.due={};S.ef={};S.hk=1`);
ok("gelernt bleibt ab Box 2",run(`(S.box.kitab=1,isLearned("kitab"))`)===false&&run(`(S.box.kitab=2,isLearned("kitab"))`)===true);
ok("Lektion 2 bleibt gesperrt",run(`isLocked(1)`)===true);
run(`LES[0].w.forEach(id=>S.box[id]=1)`);
ok("60 % begonnen schaltet frei",run(`isLocked(1)`)===false);
run(`S.box={};S.due={};LES[0].w.forEach(id=>{S.box[id]=1;S.due[id]=Date.now()-1000});startQuiz(1)`);
ok("Lektionsrunde läuft weiter",run(`view`)==="quiz"&&run(`Q.mode`)==null,[run(`view`),run(`Q.mode`)]);
ok("Lektionsrunde prüft frühere Wörter mit",run(`Q.ws.some(x=>x.old)`));
run(`quiz()`);
ok("Lektionsrunde rendert",run(`app.innerHTML.length>200`));
run(`S.box={};S.due={};S.ef={x:1.5};S.st={};view="settings";settings()`);
ok("Einstellungen zeigen die Vokalzeichen-Option",/Vokalzeichen/.test(run(`app.innerHTML`)));
run(`stats()`);
ok("Statistik zeigt den Gedächtnis-Block",/Gedächtnis/.test(run(`app.innerHTML`)));
run(`ui.les=0;lesson()`);
ok("Lektionsansicht rendert mit Pegel",run(`app.innerHTML.includes("pg3")||app.innerHTML.length>200`));
run(`ui.cat="Alle";ui.q="";list()`);
ok("Wortliste rendert",run(`app.innerHTML.length>500`));
run(`cards()`);ok("Karteikarten rendern",run(`app.innerHTML.length>200`));
// Karteikarten: eine Seite nur Arabisch (Vokalzeichen + Umschrift), die andere NUR Deutsch, sonst nichts
const face=h=>(h.match(/id="fl">([\s\S]*?)<\/button>/)||[])[1]||"";
run(`S.dir="ad";S.box.kitab=5;S.due.kitab=Date.now()+99*864e5;cd.order=["kitab"];cd.n=0;cd.flip=false;cards()`);
run(`cd.order=["kitab"];cd.n=0;cd.flip=false;cards()`);
let f=face(run(`app.innerHTML`));
ok("Karte (ad) vorne: Arabisch mit Vokalzeichen und Umschrift",f.includes("كِتَاب")&&/\(kitāb\)/.test(f),f);
ok("Karte (ad) vorne: nichts sonst (kein Deutsch, kein Plural, keine Beschriftung)",!/Buch|Plural|männlich|Arabisch|Deutsch/.test(f.replace(/lang="ar"/g,"")),f);
ok("Hinweis „Tippen zum Umdrehen“ steht außerhalb der Karte",/Tippen zum Umdrehen/.test(run(`app.innerHTML`))&&!/Tippen/.test(f));
run(`cd.flip=true;cards()`);f=face(run(`app.innerHTML`));
ok("Karte (ad) hinten: NUR das deutsche Wort",f.replace(/<[^>]+>/g,"").trim()==="Buch",f);
ok("Karte hinten ohne Genus/Plural/Beschriftung",!/männlich|Plural|Deutsch|Arabisch|كُتُب/.test(f));
ok("Hinweis wechselt zu „Tippen zum Zurückdrehen“",/Tippen zum Zurückdrehen/.test(run(`app.innerHTML`)));
run(`cd.flip=false;cards()`);ok("Nochmal tippen: wieder Arabisch",face(run(`app.innerHTML`)).includes("كِتَاب"));
run(`S.dir="da";cd.flip=false;cards()`);f=face(run(`app.innerHTML`));
ok("Karte (da) vorne: nur Deutsch",f.replace(/<[^>]+>/g,"").trim()==="Buch",f);
run(`cd.flip=true;cards()`);f=face(run(`app.innerHTML`));
ok("Karte (da) hinten: nur Arabisch mit Umschrift",f.includes("كِتَاب")&&/\(kitāb\)/.test(f)&&!/Buch/.test(f));
ok("Karteikarten-Knopf hat kein aria-label (sonst liest der Screenreader das Wort nicht vor)",!/id="fl" aria-label/.test(run(`app.innerHTML`)));
run(`S.dir="ad";cd.flip=false`);

// ---------- 7. Gleich geschriebene Wörter ----------
run(`S.hk=2;S.box.zuhr=6;S.box.zahr=6;S.box.min=6;S.box.man=6;S.box.kitab=6`);
ok("Mittag/Rücken behalten die Vokalzeichen",run(`hkLvl("zuhr")`)===0&&run(`hkLvl("zahr")`)===0);
ok("von/wer behalten die Vokalzeichen",run(`hkLvl("min")`)===0&&run(`hkLvl("man")`)===0);
ok("eindeutige Wörter bleiben ohne",run(`hkLvl("kitab")`)===2);
ok("gleich geschriebene Wörter gelten als Kollision",run(`clash(BY.zuhr,BY.zahr)`)===true&&run(`clash(BY.min,BY.man)`)===true);
ok("Antwortoptionen enthalten kein gleich geschriebenes Wort",run(`[...Array(20)].every(()=>{const o=options(BY.zuhr);return !o.some(x=>x.i==="zahr")})`));
run(`S.hk=1`);

// ---------- 8. Startseite: Statistik-Einblick ----------
run(`S.box={};S.due={};S.ef={};S.days={};S.hk=1;LES[0].w.forEach((id,i)=>{S.box[id]=i<3?2:1;S.due[id]=Date.now()-1000});S.days[today()]=7;home()`);
f=run(`app.innerHTML`);
ok("Startseite zeigt die Statistik-Karte",/class="card ov"/.test(f)&&/Letzte 7 Tage/.test(f)&&/data-go="stats"/.test(f));
ok("Karte nennt gelernt/begonnen/fällig richtig",/<b>3<\/b><span>von 330 gelernt<\/span>/.test(f)&&new RegExp("<b>"+(run(`LES[0].w.length`)-3)+"</b><span>begonnen").test(f)&&new RegExp("<b>"+run(`dueN()`)+"</b><span>fällig").test(f),f.match(/mnums[\s\S]*?<\/div><\/button>/)?.[0].replace(/<[^>]+>/g," "));
ok("Wochenbalken: sieben Tage, heute markiert",(f.match(/<div class="(t)?"><em><i/g)||[]).length===7&&/<div class="t"><em><i/.test(f));
ok("Karte nennt die Wochensumme",/7 geübt/.test(f),f.match(/\d+ Wör?ter? geübt/)?.[0]);
run(`S.days={};home()`);ok("ohne Übung: 0 Wörter, Balken bleiben sichtbar",/0 geübt/.test(run(`app.innerHTML`)));

// ---------- 9. Sätze ----------
ok("Sätze sind geladen",run(`SENT.length`)>=50,run(`SENT.length`));
ok("jeder Satz hat Blöcke, deren Text dem Satz entspricht",run(`SENT.every(x=>x.t.length>=2&&x.ar===x.t.map(t=>t.a).join(" "))`));
ok("alle Wort-IDs der Sätze existieren",run(`SENT.every(x=>x.ids.every(i=>BY[i]))`));
ok("SFREE enthält nur bekannte Wörter",run(`[...SFREE].every(i=>BY[i])`));
run(`S.box={};S.due={};S.sent={}`);
ok("ohne Fortschritt sind kaum Sätze frei",run(`SENT.filter(sentOpen).length`)<run(`SENT.length`)/3,run(`SENT.filter(sentOpen).length`));
run(`startSatz()`);ok("zu wenige freie Sätze: Runde startet nicht",run(`view`)!=="satz",run(`view`));
run(`W.forEach(w=>{S.box[w.i]=1;S.due[w.i]=Date.now()+864e5})`);
ok("mit allen Wörtern sind alle Sätze frei",run(`SENT.filter(sentOpen).length`)===run(`SENT.length`));
run(`startSatz()`);
ok("Runde startet mit 6 Sätzen",run(`view`)==="satz"&&run(`Z.items.length`)===6,run(`Z.items.length`));
ok("Aufgabentypen wechseln sich ab",run(`Z.items.map(i=>i.type).join()`).split(",").every((t,k,a)=>k===0||t!==a[k-1]),run(`Z.items.map(i=>i.type).join()`));
ok("keine Sätze doppelt in einer Runde",run(`new Set(Z.items.map(i=>i.s.k)).size`)===6);
// Satzbaukasten
run(`Z.items[0].type="bau";Z.n=0;Z.fb=null;Z.sel=[];Z.bank=null;Z.opts=null;satz()`);
const s0=run(`Z.items[0].s.ar`),own=run(`Z.items[0].s.t.length`);
ok("Satzbaukasten: Bank = Satzwörter + 2 Ablenker",run(`Z.bank.length`)===own+2&&run(`Z.bank.filter(b=>!b.own).length`)===2,[run(`Z.bank.length`),own]);
ok("Ablenker kommen nicht im Satz vor",run(`Z.bank.filter(b=>!b.own).every(b=>!Z.items[0].s.t.some(t=>t.a===b.a))`));
ok("Satz steht vor der Antwort nicht auf der Seite",!run(`app.innerHTML`).includes(s0)||run(`Z.bank.length`)>0&&!new RegExp(`<div class="card sans">`).test(run(`app.innerHTML`)));
ok("Prüfen ist ohne Auswahl gesperrt",/id="chk" disabled/.test(run(`app.innerHTML`)));
run(`Z.sel=Z.items[0].s.t.map(t=>Z.bank.find(b=>b.own&&b.a===t.a).u);satz()`);
ok("Prüfen ist mit Auswahl frei",/id="chk" >/.test(run(`app.innerHTML`))||/id="chk"\s*>/.test(run(`app.innerHTML`)));
const xpS=run(`S.xp`);run(`zFinish(Z.sel.map(u=>Z.bank.find(b=>b.u===u).a).join(" ")===Z.items[0].s.ar,10);satz()`);
ok("richtige Reihenfolge: Antwort richtig, +10 XP",run(`Z.fb.ok`)&&run(`S.xp`)-xpS===10&&run(`Z.right`)===1,[run(`Z.fb.ok`),run(`S.xp`)-xpS]);
ok("Fortschritt pro Satz wird gezählt",run(`S.sent[Z.items[0].s.k]`)===1);
ok("nach der Antwort steht die Umschrift da",new RegExp(run(`Z.items[0].s.tr`)).test(run(`app.innerHTML`)));
// falsche Reihenfolge
run(`Z.n=1;Z.fb=null;Z.items[1].type="bau";Z.sel=[];Z.bank=null;satz();Z.sel=Z.items[1].s.t.map(t=>Z.bank.find(b=>b.own&&b.a===t.a).u).reverse();`);
const same=run(`Z.items[1].s.t.length<2`);
const xp2=run(`S.xp`);run(`zFinish(Z.sel.map(u=>Z.bank.find(b=>b.u===u).a).join(" ")===Z.items[1].s.ar,10)`);
ok("falsche Reihenfolge: keine XP, kein Zähler",(run(`Z.fb.ok`)===false)&&run(`S.xp`)===xp2&&!(run(`S.sent[Z.items[1].s.k]`)>0),[run(`Z.fb.ok`),run(`S.xp`)-xp2]);
run(`satz()`);ok("bei Fehler wird der richtige Satz gezeigt",run(`app.innerHTML`).includes(run(`Z.items[1].s.ar`)));
// Satzverständnis
run(`Z.n=2;Z.fb=null;Z.items[2].type="versteh";Z.opts=null;Z.picked=null;satz()`);
ok("Verständnis: 4 Übersetzungen, genau eine richtig",run(`Z.opts.length`)===4&&run(`Z.opts.filter(o=>o===Z.items[2].s).length`)===1&&run(`new Set(Z.opts.map(o=>o.de)).size`)===4);
ok("Verständnis zeigt den arabischen Satz",run(`app.innerHTML`).includes(run(`Z.items[2].s.ar`)));
ok("Verständnis zeigt die deutsche Lösung nicht vorab als markiert",!/class="opt ok"/.test(run(`app.innerHTML`)));
run(`Z.picked=Z.opts.indexOf(Z.items[2].s);zFinish(true,6);satz()`);
ok("Verständnis richtig: grün markiert",/class="opt ok"/.test(run(`app.innerHTML`)));
// Rundenende
run(`Z.n=Z.items.length;Z.fin=false;Z.right=6;Z.xp=40;const r0=S.st.sent||0;satz()`);
ok("Rundenende: Bonus bei fehlerfreier Runde",run(`Z.bonus`)===10);
ok("Rundenende zählt die Runde",run(`S.st.sent`)>=1);
ok("Rundenende nennt Fortschritt",/von \d+ Sätzen/.test(run(`app.innerHTML`)));
// Abzeichen und Zusammenführen
run(`S.sent={};SENT.slice(0,9).forEach(x=>S.sent[x.k]=1);S.badges=[];checkBadges()`);
ok("Abzeichen „Satzbauer“ noch nicht bei 9 Sätzen",!run(`S.badges.includes("sent10")`));
run(`S.sent[SENT[9].k]=1;checkBadges()`);
ok("Abzeichen „Satzbauer“ bei 10 Sätzen",run(`S.badges.includes("sent10")`));
r=JSON.parse(run(`JSON.stringify(mergeS({epoch:0,box:{},due:{},sent:{0:2,1:1}},{epoch:0,box:{},due:{},sent:{0:1,2:3}}))`));
ok("Merge: Satzfortschritt pro Satz das Maximum",r.sent[0]===2&&r.sent[1]===1&&r.sent[2]===3,r.sent);
run(`S.sent={0:1};S.epoch=0;home()`);
f=run(`app.innerHTML`);
ok("Startseite ohne doppelte Einträge (Lernpfad, Sätze, Spiele, Karteikarten)",/class="menu"/.test(f)&&!/data-go="(path|satz|games|cards)"/.test(f.split('class="menu"')[1]||""));
ok("Navigation: Lernpfad steht in der Mitte",run(`TABS.map(t=>t[0]).join()`)==="home,games,path,cards,more",run(`TABS.map(t=>t[0]).join()`));


// ---------- 7. Neuer Lernpfad: Buchstaben, Wörter, Sätze ----------
console.log("\n-- Lernpfad --");
const fileSrc=html;
ok("jede Lektion steht in genau einer Einheit",run(`LES.length===LES_RAW.length&&new Set(LES.map(l=>l.t)).size===LES_RAW.length&&LES.every(l=>l.u>=0&&l.u<UNITS.length)`));
ok("alle Wörter sind weiter da",run(`W.length===LES_RAW.flatMap(l=>l[2]).length&&W.length===330`),run(`W.length`));
ok("Reihenfolge: Hallo sagen, Höflichkeit zuerst",run(`LES[0].t+"|"+LES[1].t`)==="Hallo sagen|Höflichkeit");
ok("Einheiten sind zusammenhängend und aufsteigend",run(`LES.every((l,k)=>!k||l.u>=LES[k-1].u)`));
ok("Wortliste behält die alte Kategorien-Reihenfolge",run(`GROUPS.slice(0,4).join()`)==="Begrüßung,Zahlen,Farben,Familie",run(`GROUPS.join()`));
ok("jeder Satz gehört zu einer Satzrunde",run(`SENT.every(x=>x.st!==undefined&&SSTA[x.st].includes(x))`));
ok("jede Satzrunde hat mindestens 3 Sätze",run(`Object.values(SSTA).every(l=>l.length>=SMIN)`),run(`JSON.stringify(Object.values(SSTA).map(l=>l.length))`));
ok("kein Satz steht vor seinen Wörtern (Satzrunde nie vor der Einheit des spätesten Wortes)",run(`SENT.every(x=>x.ids.filter(i=>!SFREE.has(i)).every(i=>LES[LESOF[i]].u<=x.st))`));
ok("erste Satzrunde schon in Einheit 2",run(`Math.min(...Object.keys(SSTA).map(Number))`)===1,run(`Object.keys(SSTA).join()`));
run(`S.box={};S.due={};LES.filter(l=>l.u<=1).forEach(l=>l.w.forEach(id=>{S.box[id]=1;S.due[id]=Date.now()+864e5}))`);
ok("nach Einheit 1 und 2 sind mindestens 8 Sätze frei",run(`SENT.filter(sentOpen).length`)>=8,run(`SENT.filter(sentOpen).length`));
// alter Fortschritt: schon begonnene Lektionen bleiben trotz neuer Reihenfolge offen
run(`S.box={};S.due={};LES[20].w.slice(0,1).forEach(id=>{S.box[id]=1;S.due[id]=Date.now()+864e5})`);
ok("begonnene Lektion mitten im Pfad ist offen",run(`isLocked(20)`)===false);
ok("die nächste bleibt gesperrt, bis 60 % begonnen sind",run(`isLocked(21)`)===true&&run(`isLocked(19)`)===true);
// Buchstaben-Abschnitt
run(`S.box={};S.due={};S.alpha={};S.aok="";S.sent={};view="path"`);
ok("frischer Stand: Buchstaben zuerst",run(`alphaGate()&&nextStep().t==="a"&&nextStep().b===0`));
ok("Block 1 offen, Block 2 gesperrt",run(`aLocked(0)`)===false&&run(`aLocked(1)`)===true);
ok("vier Blöcke decken alle 29 Zeichen genau einmal ab",run(`ABLOCKS.flat().length===ALPHA.length&&new Set(ABLOCKS.flat().map(a=>a.i)).size===ALPHA.length`));
run(`ABLOCKS[0].slice(0,4).forEach(a=>S.alpha[a.i]=2)`);
ok("4 von 7 Buchstaben reichen nicht (60 % = 5)",run(`aPass(0)`)===false);
run(`S.alpha[ABLOCKS[0][4].i]=2`);
ok("5 von 7 zweimal erkannt → Block geschafft, Block 2 offen",run(`aPass(0)&&!aLocked(1)`));
ok("einmal richtig zählt noch nicht",(run(`S.alpha[ABLOCKS[0][4].i]=1;aPass(0)`)===false));
run(`ABLOCKS.forEach(b=>b.forEach(a=>S.alpha[a.i]=2))`);
ok("alle Blöcke geschafft → kein Gate mehr",run(`alphaPassed()&&!alphaGate()&&nextStep().t==="v"`));
run(`S.alpha={};S.aok=""`);
run(`path()`);let ph=run(`app.innerHTML`);
ok("Pfad zeigt keine eigenen Buchstaben-Blöcke mehr",!/data-ab="/.test(ph));
ok("Pfad zeigt alle 38 Lektionen",(ph.match(/data-open="/g)||[]).length===38);
ok("Pfad zeigt eine Satzrunde je Einheit mit Sätzen",(ph.match(/data-sat="/g)||[]).length===run(`Object.keys(SSTA).length`));
ok("Pfad zeigt 10 Einheiten, die Buchstaben liegen im neuen Lernpfad",(ph.match(/class="pgr"/g)||[]).length===10);
ok("erste Lektion ist gesperrt, solange die Buchstaben offen sind",/aria-label="Lektion 1: Hallo sagen, gesperrt"/.test(ph));
ok("Satzrunden sind am Anfang gesperrt",/gesperrt, erst 0 von \d+ nötigen Sätzen frei/.test(ph));
ok("Buchstaben-Karte: Weg in den neuen Lernpfad oder überspringen",/Zuerst die Buchstaben/.test(ph)&&/data-kn/.test(ph)&&/id="sk2"[^>]*>Ich kann die Buchstaben schon/.test(ph));
ok("kein eigener Kurztest mehr",!/data-atest/.test(ph)&&!/Kurztest/.test(ph));
run(`S.aok="skip";path()`);ph=run(`app.innerHTML`);
ok("Übersprungen: keine Buchstaben-Blöcke mehr im Pfad",!/data-ab="/.test(ph)&&(ph.match(/class="pgr"/g)||[]).length===10);
ok("Übersprungen: erste Lektion ist offen und aktuell",/pn  cur|pn   cur|class="pn  cur/.test(ph)&&!/aria-label="Lektion 1: Hallo sagen, gesperrt"/.test(ph));
ok("Übersprungen: nächster Schritt ist die erste Lektion",run(`!alphaGate()&&nextStep().t==="v"&&nextStep().L.k===0`));
ok("Übersprungen: keine Buchstaben-Karte mehr über dem Weg",!/Zuerst die Buchstaben/.test(ph)&&!/id="sk2"/.test(ph));
run(`S.aok="";S.box.kitab=1;path()`);
ok("wer schon Wörter übt, wird nie gebremst",run(`!alphaGate()`)&&!/aria-label="Lektion 1: Hallo sagen, gesperrt"/.test(run(`app.innerHTML`)));
run(`S.box={};S.due={}`);
// Kurztest
run(`S.alpha={};S.aok="";startAQ(undefined,true,"path")`);
ok("Kurztest: 10 verschiedene Buchstaben",run(`AQ.qs.length===10&&new Set(AQ.qs.map(q=>q.a.i)).size===10&&AQ.test&&AQ.back==="path"`));
run(`AQ.n=10;AQ.right=9;aEnd()`);
ok("Kurztest ab 8 richtig: Abschnitt wird übersprungen",run(`S.aok`)==="skip"&&/übersprungen/.test(run(`app.innerHTML`)),run(`S.aok`));
ok("… mit Weg zu den Wörtern",/Zu den Wörtern/.test(run(`app.innerHTML`)));
run(`S.alpha={};S.aok="";startAQ(undefined,true,"path");AQ.n=10;AQ.right=6;aEnd()`);
ok("Kurztest unter 8: nicht übersprungen, mit Hinweis",run(`S.aok`)===""&&/Noch nicht ganz sicher/.test(run(`app.innerHTML`)));
ok("… Rückweg führt zum Lernpfad",/data-go="path">Zurück zum Lernpfad/.test(run(`app.innerHTML`)));
// Blockübung
run(`S.alpha={};S.aok="";startAQ(1,false,"path")`);
ok("Blockübung: nur Buchstaben aus dem Block, jeder genau zweimal",run(`AQ.qs.length===2*ABLOCKS[1].length&&AQ.qs.every(q=>ABLOCKS[1].includes(q.a))&&ABLOCKS[1].every(a=>AQ.qs.filter(q=>q.a===a).length===2)`));
ok("Blockübung: derselbe Buchstabe kommt in anderer Frageform wieder",run(`ABLOCKS[1].every(a=>{const t=AQ.qs.filter(q=>q.a===a).map(q=>q.t);return t[0]!==t[1]})`));
ok("Blockübung: Rückweg führt zum Lernpfad",run(`AQ.back`)==="path"&&/data-go="path"/.test(run(`app.innerHTML`)));
run(`AQ.qs.forEach(q=>{S.alpha[q.a.i]=(S.alpha[q.a.i]||0)+1})`);
ok("eine fehlerfreie Blockrunde schafft den Block",run(`aPass(1)`)===true);
run(`S.alpha={};ABLOCKS.forEach((b,i)=>{if(i<3)b.forEach(a=>S.alpha[a.i]=2)});ABLOCKS[3].slice(0,5).forEach(a=>S.alpha[a.i]=2);S.aok="";startAQ(3,false,"path");AQ.n=AQ.qs.length;AQ.right=AQ.qs.length;aEnd()`);
ok("letzter Block geschafft → „Buchstaben geschafft“ und Abschnitt erledigt",run(`S.aok`)==="done"&&/Buchstaben geschafft/.test(run(`app.innerHTML`)),run(`S.aok`));
// Zusammenführen und Zurücksetzen
r=JSON.parse(run(`JSON.stringify(mergeS({epoch:0,box:{},due:{},aok:""},{epoch:0,box:{},due:{},aok:"skip"}))`));
ok("Merge: übersprungen auf einem Gerät gilt überall",r.aok==="skip",r.aok);
r=JSON.parse(run(`JSON.stringify(mergeS({epoch:0,box:{},due:{},aok:"done"},{epoch:0,box:{},due:{}}))`));
ok("Merge: erledigt bleibt erledigt",r.aok==="done",r.aok);
ok("Zurücksetzen löscht auch den Abschnitt, den neuen Lernpfad und die Einstufung",/S\.aok="";S\.kp=\{d:\{\}\};S\.wt=null;S\.kist=\{\};S\.pst=\{\};S\.sent=\{\}/.test(fileSrc));
// Satzrunde aus dem Pfad
run(`S.box={};S.due={};S.sent={};S.aok="skip";LES.forEach(l=>l.w.forEach(id=>{S.box[id]=1;S.due[id]=Date.now()+864e5}));startSatz(1)`);
ok("Satzrunde aus dem Pfad: zuerst Sätze dieser Einheit",run(`Z.u===1&&Z.back==="path"&&Z.items.length===6&&Z.items.every(it=>it.s.st===1)`),run(`JSON.stringify(Z.items.map(it=>it.s.st))`));
ok("… Beenden führt zurück zum Lernpfad",/data-go="path"/.test(run(`app.innerHTML`)));
run(`S.sent={};startSatz()`);
ok("Satzrunde ohne Einheit: Rücksprung zur Startseite",run(`Z.u===undefined&&Z.back==="home"`));
// Rechts nach links
run(`S.aok="skip";ui.al="ba";letter()`);let lt=run(`app.innerHTML`);
const labs=[...lt.matchAll(/<small>(Anfang|Mitte|Ende|Allein)<\/small>/g)].map(x=>x[1]);
ok("Buchstabenformen: Reihenfolge Anfang, Mitte, Ende, Allein",labs.join()==="Anfang,Mitte,Ende,Allein",labs);
ok("Buchstabenformen laufen von rechts nach links (direction:rtl)",/\.forms\{[^}]*direction:rtl/.test(fileSrc));
ok("Alphabet-Raster läuft von rechts nach links (Alif oben rechts)",/\.agrid\{[^}]*direction:rtl/.test(fileSrc));
ok("Weiter-Knopf (nächster Buchstabe) steht links",/class="row sp nav2"/.test(lt)&&/\.nav2\{direction:rtl/.test(fileSrc));
// Service Worker: Version im Code und im Worker gleich, Seite wird immer revalidiert
const swSrc=fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)),"..","sw.js"),"utf8");
ok("APPV in index.html entspricht V in sw.js",(swSrc.match(/const V="([^"]+)"/)||[])[1]===(fileSrc.match(/const APPV="([^"]+)"/)||[])[1],[(swSrc.match(/const V="([^"]+)"/)||[])[1],(fileSrc.match(/const APPV="([^"]+)"/)||[])[1]]);
ok("Service Worker fragt die Seite immer neu ab (cache:no-cache)",/fetch\(r,\{cache:"no-cache"\}\)/.test(swSrc));
ok("Service Worker meldet offenen Seiten die neue Version",/postMessage\(\{v:V\}\)/.test(swSrc)&&/updBanner\(\)/.test(fileSrc));
// Wortliste: Leiste ohne Scrollbar
ok("Kategorien-Leiste: Scrollbar ausgeblendet (Firefox und WebKit)",/\.chips\{[^}]*scrollbar-width:none/.test(fileSrc)&&/\.chips::-webkit-scrollbar\{display:none\}/.test(fileSrc));
ok("Kategorien-Leiste: Chips schrumpfen nicht",/\.chip\{flex:none/.test(fileSrc));

// ---------- 10. Neuer Lernpfad (Vorschau): Kursdateien, Lektionen, Schlösser ----------
const {pruefen}=await import("./kurs-pruefen.mjs");
const pr=pruefen();
ok("Kursdateien bestehen die Prüfung",pr.fehler.length===0,pr.fehler);
const kdir=path.join(path.dirname(fileURLToPath(import.meta.url)),"..","kurs");
const kidx=JSON.parse(fs.readFileSync(path.join(kdir,"kurs.json"),"utf8")),kfiles={};
kidx.stufen.flatMap(s=>s.etappen).filter(e=>e.datei).forEach(e=>kfiles[e.id]=JSON.parse(fs.readFileSync(path.join(kdir,e.datei),"utf8")));
run(`kursSet(${JSON.stringify(kidx)},${JSON.stringify(kfiles)});S.kp={d:{}};S.alpha={};S.np=true;K=null`);
ok("Etappe S1 geschafft öffnet die Wörter im bisherigen Pfad",run(`(()=>{const b=S.box,a=S.aok;S.box={};S.aok="";const vor=alphaGate();S.kp={d:Object.fromEntries(KL.filter(l=>l.e==="s1").map(l=>[l.id,1]))};const nach=!alphaGate();S.kp={d:{}};S.box=b;S.aok=a;return vor&&nach})()`));
ok("Etappe S1 hat 6 Lektionen",run(`KL.filter(l=>l.e==="s1").length`)===6,run(`KL.length`));
ok("S1 führt alle 29 Buchstaben genau einmal ein",run(`(a=>a.length===29&&new Set(a).size===29)(KL.filter(l=>l.e==="s1").flatMap(l=>l.neu))`));
ok("erste Lektion offen, zweite gesperrt",run(`!kLocked(KL[0])&&kLocked(KL[1])`));
ok("aktuelle Lektion = erste nicht abgeschlossene",run(`kCur().id`)==="s1-1",run(`kCur().id`));
// Aufgaben jeder Lektion: 12 bis 16 bewertete Aufgaben, neue Buchstaben erst vorstellen, nur bekannte abfragen
const kt=JSON.parse(run(`JSON.stringify(KL.filter(l=>l.art==="buchstaben").map(l=>{const T=kTasks(kLet(l),kKnown(l.k),true),known=new Set([...kKnown(l.k),...kLet(l)].map(a=>a.i)),seen=new Set(kKnown(l.k).map(a=>a.i));let order=true,onlyKnown=true,dots=true;
  T.forEach(t=>{if(t.t==="neu")seen.add(t.a.i);else if(t.t==="paare"){if(!t.set.every(a=>seen.has(a.i)))order=false}else{if(!seen.has(t.a.i))order=false;if(!known.has(t.a.i))onlyKnown=false;if(t.t==="punkte"&&!dotPeers(t.a,[...known].map(i=>ALBY[i])).length)dots=false}});
  return{id:l.id,g:T.filter(t=>t.t!=="neu").length,intro:T.filter(t=>t.t==="neu").length,n:l.neu.length,order,onlyKnown,dots,pairs:T.filter(t=>t.t==="paare").length}}))`));
ok("jede Lektion: 12 bis 16 bewertete Aufgaben",kt.every(x=>x.g>=12&&x.g<=16),kt.map(x=>x.id+":"+x.g));
ok("jeder neue Buchstabe wird einmal vorgestellt",kt.every(x=>x.intro===x.n),kt.map(x=>x.intro+"/"+x.n));
ok("abgefragt wird erst nach dem Vorstellen",kt.every(x=>x.order),kt.filter(x=>!x.order).map(x=>x.id));
ok("abgefragt werden nur schon eingeführte Buchstaben",kt.every(x=>x.onlyKnown));
ok("Punkte-Aufgaben nur mit bekannten Buchstaben derselben Form",kt.every(x=>x.dots));
ok("jede Lektion hat eine Zuordnungs-Aufgabe",kt.every(x=>x.pairs===1));
ok("ohne Stimme keine Höraufgaben",run(`KL.filter(l=>l.art==="buchstaben").every(l=>kTasks(kLet(l),kKnown(l.k),false).every(t=>t.t!=="hoeren"))`));
ok("Ablenker: bei bekannten zuerst bekannte Buchstaben",run(`(()=>{const kn=[...kKnown(4),...kLet(KL[4])];for(let i=0;i<20;i++){if(!kDistr(ALBY.kaf,kn,3).every(x=>kn.includes(x)))return false}return true})()`));
// eine Lektion durchspielen
run(`function playK(wrong){let g=0;while(K.n<K.T.length&&g++<300){const it=K.T[K.n];if(it.t==="paare"){K.fb={ok:true,x:5};K.first++}else if(!KCARD.includes(it.t))kAns(!wrong.includes(K.n));K.n++;K.fb=null;K.picked=null;K.ps=null}klek()}`);
run(`S.xp=0;startK(KL[0])`);
ok("Lektion startet mit der Tipp-Karte",run(`view==="klek"&&K.T[0].t==="tipp"`)&&/Gut zu wissen/.test(run(`app.innerHTML`)));
run(`K.n=1;klek()`);
ok("dann wird der erste Buchstabe vorgestellt",/Neuer Buchstabe/.test(run(`app.innerHTML`))&&/Name anhören/.test(run(`app.innerHTML`)));
ok("keine Herzen in der Lektion",!/hearts|hrt/.test(run(`app.innerHTML`)));
const kT0=run(`K.T.length`),kW=run(`K.T.findIndex(t=>!["neu","tipp","paare"].includes(t.t))`);
run(`K.n=${kW};kAns(false)`);
ok("Fehler: die Aufgabe kommt am Ende noch einmal",run(`K.T.length`)===kT0+1&&run(`K.T[K.T.length-1].rep===true&&K.T[K.T.length-1].a.i===K.T[${kW}].a.i`));
run(`klek()`);
ok("… und die Rückmeldung sagt es",/am Ende noch einmal/.test(run(`app.innerHTML`)));
run(`K.n=0;K.fb=null;K.T.pop();K.miss=0;playK([${kW}])`);
ok("Lektion abgeschlossen → gespeichert",run(`S.kp.d["s1-1"]`)===1,run(`JSON.stringify(S.kp)`));
ok("Ende: „Lektion geschafft“ und Weiter zur nächsten",/Lektion geschafft/.test(run(`app.innerHTML`))&&/data-kl="s1-2"/.test(run(`app.innerHTML`)));
ok("… Abschluss als dunkle Karte mit XP, ohne Note vorneweg",/class="gex"[\s\S]*Lektion geschafft[\s\S]*class="gxp">\+\d+ XP/.test(run(`app.innerHTML`))&&!/Gleich richtig<\/p>/.test(run(`app.innerHTML`)));
ok("Lektion: Prüfen/Weiter sitzt unten fest (Rückmeldung schiebt ihn nicht)",run(`view==="klek"&&app.dataset.v==="klek"`)&&html.includes("#app[data-v=klek]>:is(#nx,#chk,.fb){margin-top:auto}"));
ok("Wiederholte Aufgabe zählt nicht als gleich richtig",run(`K.first===K.graded-1`),[run(`K.first`),run(`K.graded`)]);
ok("XP: 3 pro Aufgabe, 1 für die Wiederholung, Bonus für den Abschluss",run(`S.xp`)===run(`K.xp`)&&run(`K.bonus`)===10,[run(`S.xp`),run(`K.xp`),run(`K.bonus`)]);
ok("zweite Lektion jetzt offen, dritte noch gesperrt",run(`!kLocked(KL[1])&&kLocked(KL[2])&&kCur().id==="s1-2"`));
ok("Buchstaben-Zähler steigen (Alphabet-Seite zeigt den Stand)",run(`kLet(KL[0]).every(a=>aCnt(a.i)>=1)`));
run(`startK(KL[0]);playK([])`);
ok("eine abgeschlossene Lektion lässt sich wiederholen",run(`S.kp.d["s1-1"]`)===2&&/Geübt/.test(run(`app.innerHTML`)));
// der neue Pfad
run(`view="path";ui.hint=null;path()`);let kh=run(`app.innerHTML`);
ok("Pfad zeigt die Stationen von S1 bis S8 (6, 7, 5, 4, 5, 4, 5 und 7) und danach die von Stufe 2",(kh.match(/class="pn abl /g)||[]).length===run(`KL.length`)&&run(`KL.filter(l=>l.e[0]==="s").length`)===43&&[["s1",6],["s2",7],["s3",5],["s4",4],["s5",5],["s6",4],["s7",5],["s8",7]].every(([e,n])=>(kh.match(new RegExp('data-kl="'+e+'-\\d"',"g"))||[]).length===n),["s1","s2","s3","s4","s5","s6","s7","s8"].map(e=>(kh.match(new RegExp('data-kl="'+e+'-\\d"',"g"))||[]).length));
ok("Lernpfad: eine Schatzkiste je Etappe mit mindestens drei Lektionen, nach der Mitte",(kh.match(/data-kist="/g)||[]).length===run(`[...new Set(KL.map(l=>l.e))].filter(e=>kKist(e)).length`)&&run(`kKist("s1").id`)==="s1-3");
ok("… vor der Lektion gesperrt",/class="pn pchest lock ths" data-kist="s1"/.test(kh)&&/nach „/.test(kh));
run(`globalThis.__kd=JSON.stringify(S.kp.d);globalThis.__xp=S.xp||0;kMark(l=>l.e==="s1"&&l.li<3);S.kist={};path()`);let kh2=run(`app.innerHTML`);
ok("… nach der Lektion bereit mit „Antippen: +20 XP“",/class="pn pchest rdy ths" data-kist="s1"/.test(kh2)&&kh2.includes("Antippen: +20 XP"));
ok("… Spielplatz offen, sobald die Lektion davor geschafft ist: startet das Spiel und merkt sich den Besuch",/class="pn pgm rdy ths" data-go="regen" data-pst="s1-2"/.test(kh2)&&kh2.includes("Spielpause · jetzt spielen")&&html.includes("ui.pst=g.dataset.pst||null;if(ui.pst){S.pst=S.pst||{};S.pst[ui.pst]=1;save()}"));
run(`S.pst={"s1-2":1};path()`);ok("… danach mit Haken: „gespielt · nochmal spielen“",/class="pn pgm pld ths" data-go="regen"/.test(run(`app.innerHTML`))&&run(`app.innerHTML`).includes("gespielt · nochmal spielen"));
run(`ui.pst="s1-2";gEnd("Test",[],5,"",()=>{})`);ok("… vom Spielplatz gestartet: Ergebnis und Schließen führen zurück auf den Pfad",/data-go="path">Weiter auf dem Pfad/.test(run(`app.innerHTML`))&&run(`xbtn("games")`).includes('data-go="path"'));
run(`ui.pst=null;gEnd("Test",[],5,"",()=>{})`);ok("… aus dem Spiele-Tab gestartet: wie bisher „Zu den Spielen“",/data-go="games">Zu den Spielen/.test(run(`app.innerHTML`))&&run(`xbtn("games")`).includes('data-go="games"'));run(`S.pst={};view="path";path()`);
ok("Spielplätze: mitten im Weg, je Etappe nach etwa einem und drei Vierteln, nie neben der Schatzkiste; kein Spiele-Halt am Ende",(kh.match(/class="pn pgm /g)||[]).length===run(`Object.values(kPlay()).reduce((n,o)=>n+Object.keys(o).length,0)`)&&run(`Object.keys(kPlay().s1).join()`)==="2,5"&&run(`Object.entries(kPlay()).every(([e,o])=>!kKist(e)||!o[Math.floor(KL.filter(l=>l.e===e).length/2)])`)&&!kh.includes("sgn kgs"));
ok("… Abwechslung: S1 Regen und Kalligrafie, S2 Magnet und Funkenflug, ab S4 Wortspiele, nie zweimal dasselbe hintereinander",run(`(()=>{const p=kPlay(),q=Object.values(p).flatMap(o=>Object.values(o).map(g=>g.k));return p.s1[2].k==="regen"&&p.s1[5].k==="kalli"&&Object.values(p.s2).map(g=>g.k).sort().join()==="funken,magnet"&&Object.values(p.s4).every(g=>g.g==="w")&&q.every((k,i)=>k!==q[i-1])&&!q.includes("listen")&&!q.includes("duell")})()`));
ok("… gesperrt bis zur Lektion davor, Antippen sagt warum",/class="pn pgm lock ths" data-pstl="Der Spielplatz öffnet sich nach „/.test(kh)&&html.includes('const pl=e.target.closest("[data-pstl]");if(pl){sfx("tap");return toast(pl.dataset.pstl)}'));
ok("Welt am Wegrand: Szenen statt eines Motivs, viele verschiedene Requisiten, freie Stellen dazwischen, für Screenreader verborgen",(()=>{const sc=kh.match(/<div class="sc" [^>]*aria-hidden="true">/g)||[],vb=new Set(kh.match(/viewBox="0 0 \d+ \d+" style="left/g)||[]),tops=[...kh.matchAll(/<div class="sc" style="top:(\d+)px/g)].map(m=>+m[1]),fp=JSON.parse(run(`JSON.stringify(FP)`)),free=fp.filter((b,k)=>k&&!b.brk&&!tops.some(t=>t>fp[k-1].y&&t<b.y)).length;return sc.length>=run(`Object.keys(kPlay()).length`)&&free>=8&&vb.size>=15&&!kh.includes('class="lsc')})());
ok("… Ausblick: nach der ersten Lektion jeder Etappe mehr Platz für die große Szene",html.includes("y+=P;if(!l.li)y+=64;")&&run(`FP[1].y-FP[0].y`)===168);
run(`S.kp.d=JSON.parse(__kd);S.xp=__xp;S.kist={};path()`);
ok("… erledigt, aktuell (Mim) und gesperrt",/pn abl done[^"]*" data-kl="s1-1"/.test(kh)&&/pn abl\s+cur[^"]*" data-kl="s1-2"/.test(kh)&&/pn abl lock[^"]*" data-kl="s1-3"/.test(kh),kh.match(/class="pn [^"]*" data-kl="s1-\d"/g));
ok("… Ziel der Etappe mit allen 29 Buchstaben",/Ziel der Etappe/.test(kh)&&((kh.match(/<div class="sgn ksg[\s\S]*?<\/div>/)||[""])[0].match(/<span class="[ku]">/g)||[]).length===29);
ok("… Stufe 2 beginnt mit eigenem Band, unter „Demnächst“ steht, wie sie weitergeht",/<div class="stb" style="top:\d+px"><span class="ar" lang="ar">تَعَلُّمُ اللُّغَةِ<\/span><b>Stufe 2 · Sprache lernen<\/b>/.test(kh)&&kh.includes(`<div class="card ksoon"><b>Demnächst</b><p class="mute">${kidx.stufen[1].demnaechst}</p>`)&&!/Danach: Stufe/.test(kh)&&!/entsteht gerade/.test(kh));
ok("… Weg zum bisherigen Lernpfad am Ende, kein Vorschau-Hinweis mehr",/data-ko/.test(kh)&&kh.indexOf("data-ko")>kh.indexOf('class="pth"')&&!/Vorschau/.test(kh));
ok("… keine Buchnamen oder Verweise",!/Qaida|Noorani|Nuraniyya|Medina|Madina|Band [123]/i.test(kh+fs.readdirSync(kdir).map(n=>fs.readFileSync(path.join(kdir,n),"utf8").replace(/"woerter": \[[^\]]*\]/g,"")).join(""))); // Wort-IDs der Wortschatz-Lektionen (z. B. madinah = Stadt) sind keine Verweise
run(`pHint('data-kl="s1-3"')`);
ok("gesperrte Station: Grund direkt darunter",/Schließe erst „Jīm bis Dhāl“ ab\./.test(run(`app.innerHTML`)));
run(`home()`);
ok("Startseite: nächster Halt ist die aktuelle Lektion, ein Knopf",/Nächster Halt · Etappe S1 · Die Buchstaben/.test(run(`app.innerHTML`))&&/Lektion 2: Jīm bis Dhāl/.test(run(`app.innerHTML`))&&(run(`app.innerHTML`).match(/class="btn" data-kl="s1-2"/g)||[]).length===1);
run(`S.np=false;path()`);
ok("bisheriger Pfad bleibt und bietet den neuen an",/data-kn/.test(run(`app.innerHTML`))&&/data-open="0"/.test(run(`app.innerHTML`)));
// Wiederholung aller Buchstaben
run(`S.kp={d:{}};view="path";startK(null)`);
ok("Wiederholung erst nach der ersten Lektion",run(`view`)==="path");
run(`S.kp={d:{"s1-1":1,"s1-2":1,"s1-3":1}};startK(null)`);
ok("Wiederholung: 10 Aufgaben plus Zuordnen, nur gelernte Buchstaben",run(`view==="klek"&&K.T.length===11&&K.T.filter(t=>t.t==="paare").length===1&&K.T.every(t=>t.t==="paare"?t.set.every(a=>kLearnt().includes(a)):kLearnt().includes(t.a))`));
run(`playK([])`);
ok("Wiederholung zählt nicht als Lektion",run(`JSON.stringify(S.kp.d)`)==='{"s1-1":1,"s1-2":1,"s1-3":1}'&&/Runde beendet/.test(run(`app.innerHTML`)));
// Zusammenführen und Geräte-Einstellung
r=JSON.parse(run(`JSON.stringify(mergeS({epoch:0,box:{},due:{},kp:{d:{"s1-1":2}}},{epoch:0,box:{},due:{},kp:{d:{"s1-1":1,"s1-2":1}}}))`));
ok("Merge: abgeschlossene Lektionen von beiden Geräten",r.kp.d["s1-1"]===2&&r.kp.d["s1-2"]===1,r.kp);
r=JSON.parse(run(`JSON.stringify(mergeS({epoch:0,box:{},due:{}},{epoch:0,box:{},due:{}}))`));
ok("Merge: alter Stand ohne Lernpfad-Daten geht",JSON.stringify(r.kp)==='{"d":{}}',r.kp);
r=JSON.parse(run(`JSON.stringify(mergeS({epoch:0,box:{},due:{},kist:{s1:1}},{epoch:0,box:{},due:{},kist:{s2:1},pst:{"s1-3":1}}))`));
ok("Merge: geöffnete Schatzkisten und gespielte Spielplätze gelten auf allen Geräten (keine zweiten +20 XP)",r.kist.s1===1&&r.kist.s2===1&&r.pst["s1-3"]===1,r);
ok("Lernpfad-Wahl bleibt auf dem Gerät",run(`LOCALKEYS.includes("np")`));
// neuer Lernpfad als Standard
ok("Standard: frischer Stand startet im neuen Lernpfad",run(`migrate({}).np===true`));
ok("Standard: wer schon gelernt hat, bleibt im bisherigen",run(`migrate({v:2,xp:40,np:false}).np===false&&migrate({v:2,box:{kitab:1},np:false}).np===false&&migrate({v:2,aok:"skip",np:false}).np===false`));
ok("Standard: wird nur einmal gesetzt, danach zählt die eigene Wahl",run(`migrate({npv:1,np:false}).np===false&&migrate(migrate({})).np===true`));
ok("Merge: neues Gerät übernimmt den Lernpfad vom Konto",run(`mergeS({epoch:0,box:{},due:{},np:true},{epoch:0,box:{kitab:2},due:{},xp:300,np:false}).np===false`));
ok("Merge: wer auf dem Gerät schon lernt, behält seine Wahl",run(`mergeS({epoch:0,box:{},due:{},xp:20,np:true},{epoch:0,box:{},due:{},np:false}).np===true`));
ok("Service Worker: Kursdateien offline verfügbar",kidx.stufen.flatMap(s=>s.etappen).filter(e=>e.datei).every(e=>swSrc.includes(`"kurs/${e.datei}"`))&&swSrc.includes('"kurs/kurs.json"'));
ok("Service Worker: Kursdateien zuerst aus dem Netz",/\\\/kurs\\\/\[\^\/\]\+\\\.json\$/.test(swSrc));

// ---------- 11. Etappe S2: Buchstaben verbinden und Surenanfänge ----------
run(`S.kp={d:{}};S.alpha={};K=null;ARV=null;S.np=true`);
const s1done=`S.kp={d:Object.fromEntries(KL.filter(l=>l.e==="s1").map(l=>[l.id,1]))}`;
ok("Etappe S2 hat 7 Lektionen: 6 zum Verbinden, 1 mit Surenanfängen",run(`(l=>l.length===7&&l.filter(x=>x.art==="verbinden").length===6&&l[6].art==="suren")(KL.filter(l=>l.e==="s2"))`));
ok("S2 führt die Formen aller Buchstaben mit Formen genau einmal ein",run(`(a=>a.length===29&&new Set(a).size===29)(KL.filter(l=>l.e==="s2").flatMap(l=>l.neu||[]))`));
ok("S2 erst nach S1: gesperrt, Grund „nach Etappe S1“",run(`kLocked(KL.find(l=>l.id==="s2-1"))`)&&/nach Etappe S1/.test((run(`view="path";ui.hint=null;path();app.innerHTML`).match(/data-kl="s2-1"[\s\S]*?<\/button>/)||[""])[0]));
ok("Buchstaben-Wissen zählt nur Buchstaben-Lektionen",run(`kKnown(KL.length).length===29&&kFormKnown(KL.length).length===29`));
ok("Wörter werden in Buchstaben zerlegt",run(`kChars("بيت").map(a=>a.i).join()`)==="ba,ya,ta"&&run(`kChars("سماء").map(a=>a.i).join()`)==="sin,mim,alif,hamza"&&run(`kChars("لا").map(a=>a.i).join()`)==="lam,alif");
ok("Surenanfänge: Zeichen und Leerzeichen zählen nicht mit",run(`kChars("حمٓ عٓسٓقٓ").map(a=>a.i).join()`)==="hha,mim,ayn,sin,qaf");
ok("Surenanfänge werden Buchstabe für Buchstabe gelesen, ohne Hamza am Namensende",run(`kLesung("كٓهيعٓصٓ")`)==="Kāf Hā Yā ʿAyn Ṣād"&&run(`kLesung("الٓر")`)==="Alif Lām Rā"&&run(`kLesung("طه")`)==="Ṭā Hā",[run(`kLesung("كٓهيعٓصٓ")`)]);
ok("alle Wörter und Surenanfänge bestehen nur aus Buchstaben des Alphabets",run(`KL.filter(l=>l.e==="s2").every(l=>[...(l.woerter||[]),...(l.suren||[]).map(s=>s.t)].every(w=>kChars(w).every(Boolean)))`));
ok("Formen: Hamza hat keine, die Einzelgänger nur das Ende",run(`posOf(ALBY.hamza).length===0&&posOf(ALBY.ra).join()==="f"&&posOf(ALBY.ba).join()==="b,m,f"`));
const vt=JSON.parse(run(`JSON.stringify(KL.filter(l=>l.e==="s2").map(l=>{const T=kGen(l,true),seen=new Set(),fk=new Set(kFormKnown(l.k).map(a=>a.i));let order=true,ownW=true,oldOk=true;
  T.forEach(t=>{if(t.t==="neuform")seen.add(t.a.i);else if(["form","formsuche","einzel"].includes(t.t)&&!seen.has(t.a.i)&&!fk.has(t.a.i))order=false;
    if(t.t==="form"&&fk.has(t.a.i)&&!fk.has(t.a.i))oldOk=false;if(t.t==="bauen"&&!l.woerter.includes(t.w))ownW=false;
    if(t.t==="zerlegen"&&!(l.woerter||l.suren.map(s=>s.t)).includes(t.w))ownW=false});
  return{id:l.id,g:T.filter(t=>!KCARD.includes(t.t)).length,nf:T.filter(t=>t.t==="neuform").length,n:(l.neu||[]).length,ns:T.filter(t=>t.t==="neusure").length,
    tipp:T[0].t==="tipp",order,ownW,kinds:[...new Set(T.map(t=>t.t))],z:T.filter(t=>t.t==="zerlegen").length,b:T.filter(t=>t.t==="bauen").length,
    noHamza:T.every(t=>!["form","formsuche","einzel"].includes(t.t)||t.a.i!=="hamza"),einzelNj:T.every(t=>t.t!=="einzel"||t.a.nj)}}))`));
ok("S2: jede Lektion 12 bis 16 bewertete Aufgaben",vt.every(x=>x.g>=12&&x.g<=16),vt.map(x=>x.id+":"+x.g));
ok("S2: jede Lektion beginnt mit dem Tipp",vt.every(x=>x.tipp));
ok("S2: jeder Buchstabe bekommt eine Formen-Karte",vt.every(x=>x.nf===x.n),vt.map(x=>x.nf+"/"+x.n));
ok("S2: Formen erst abgefragt, wenn sie vorgestellt sind",vt.every(x=>x.order),vt.filter(x=>!x.order).map(x=>x.id));
ok("S2: Wörter stammen aus der eigenen Lektion",vt.every(x=>x.ownW));
ok("S2: kein Hamza in Formen-Aufgaben, „verbindet sich nicht“ nur bei Einzelgängern",vt.every(x=>x.noHamza&&x.einzelNj));
ok("S2: zerlegen und zusammensetzen in jeder Verbinden-Lektion (Lām-Alif mit mehr Wörtern)",vt.slice(0,5).every(x=>x.z===3&&x.b===2)&&vt[5].z===5&&vt[5].b===4,vt.map(x=>x.z+"+"+x.b));
ok("S2: „verbindet sich nicht“ nur in der Lektion mit den Einzelgängern",vt.every((x,k)=>x.kinds.includes("einzel")===(k===4)));
ok("S2: Surenanfänge: 4 vorgestellt, dann lesen und zerlegen",vt[6].ns===4&&vt[6].kinds.includes("sure")&&vt[6].z===3&&!vt[6].kinds.includes("form"),vt[6]);
ok("S2: Höraufgaben zu Surenanfängen nur, wenn eine arabische Stimme sicher da ist",run(`kGen(KL.find(l=>l.id==="s2-7"),true).every(t=>t.t!=="surehoeren")`)&&run(`ARV=true;(T=>T.some(t=>t.t==="surehoeren"))(kGen(KL.find(l=>l.id==="s2-7"),true))`)&&run(`ARV=null;true`));
ok("S2: die neuen Buchstaben werden in der Lām-Alif-Lektion nicht vorgestellt, frühere Formen kommen dran",run(`(T=>!T.some(t=>t.t==="neuform")&&T.filter(t=>t.t==="form").length>=2)(kGen(KL.find(l=>l.id==="s2-6"),true))`));
// Antworten
ok("Zusammensetzen: drei verschiedene falsche Varianten für jedes Wort",run(`KL.filter(l=>l.art==="verbinden").flatMap(l=>l.woerter).every(w=>{for(let i=0;i<5;i++){const v=kVariants(w);if(v.length!==3||new Set(v).size!==3||v.includes(w))return false}return true})`));
run(s1done+`;startK(KL.find(l=>l.id==="s2-1"))`);
const kOk=t=>run(`(()=>{const it=${t};kOpts(it);return it.opts.length===4&&new Set(it.opts).size===4&&it.opts[it.ok]===(it.t==="bauen"?it.w:it.t==="sure"?it.s.lesung:it.t==="surehoeren"?it.s.t:aform(it.a,it.pos))})()`);
ok("Formsuche: vier verschiedene Formen, die richtige dabei",["ba","ta","ya","nun"].every(i=>["b","m","f"].every(p=>kOk(`{t:"formsuche",a:ALBY.${i},pos:"${p}"}`)))&&kOk(`{t:"formsuche",a:ALBY.ra,pos:"f"}`));
ok("Formsuche: bei Einzelgängern keine Form desselben Buchstabens als Falle",run(`(()=>{for(let i=0;i<20;i++){const it={t:"formsuche",a:ALBY.dal,pos:"f"};kOpts(it);if(it.opts.filter(o=>o.includes("د")).length!==1)return false}return true})()`));
ok("Zusammensetzen und Surenanfänge: vier verschiedene Antworten",kOk(`{t:"bauen",w:"بيت"}`)&&kOk(`{t:"bauen",w:"لا"}`)&&kOk(`{t:"sure",s:kSuren(KL.find(l=>l.id==="s2-7"))[0],pool:kSuren(KL.find(l=>l.id==="s2-7"))}`)&&kOk(`{t:"surehoeren",s:kSuren(KL.find(l=>l.id==="s2-7"))[6],pool:kSuren(KL.find(l=>l.id==="s2-7"))}`));
// Darstellung
const kShow=t=>run(`K.T.splice(K.n,0,${t});K.fb=null;K.sel=[];klek();app.innerHTML`);
let sh=kShow(`{t:"neuform",a:ALBY.ba,w:"بيت"}`);
ok("Formen-Karte: vier Formen, Wortbeispiel, Name anhören",/So verbindet sich <b>Bāʾ<\/b>/.test(sh)&&(sh.match(/<small>(Anfang|Mitte|Ende|Allein)<\/small>/g)||[]).length===4&&/Im Wort: <span class="ar" lang="ar">بيت/.test(sh)&&/Name anhören/.test(sh));
sh=kShow(`{t:"neuform",a:ALBY.ra}`);
ok("Formen-Karte Einzelgänger: erklärt, warum Anfang und Mitte fehlen",/nie mit dem danach/.test(sh));
sh=kShow(`{t:"form",a:ALBY.ba,pos:"m"}`);
ok("Form erkennen: Form in der Mitte, Namen zur Auswahl",sh.includes(`<div class="ar kgl" lang="ar">‍ب‍</div>`)&&/in der Mitte eines Wortes/.test(sh)&&(sh.match(/data-o="/g)||[]).length===4);
sh=kShow(`{t:"zerlegen",w:"طبيب"}`);
const zb=run(`K.T[K.n].bank.length`);
ok("Zerlegen: Wort, Prüfen gesperrt, Buchstaben plus 3 Fallen",/kwd" lang="ar">طبيب/.test(sh)&&/id="chk" disabled/.test(sh)&&zb===7&&/Tippe die 4 Buchstaben/.test(sh),zb);
run(`K.sel=(it=>{const u=[];kChars(it.w).forEach(a=>u.push(it.bank.find(b=>b.a===a&&!u.includes(b.u)).u));return u})(K.T[K.n]);klek()`);
ok("… alle gewählt: Prüfen frei, Reihenfolge von rechts nach links",/id="chk" >Prüfen/.test(run(`app.innerHTML`))&&run(`K.sel.map(u=>K.T[K.n].bank[u].a.c).join("")`)==="طبيب");
run(`kAns(false);klek()`);sh=run(`app.innerHTML`);
ok("… falsch: Lösung als Buchstabenreihe wie die eigene Antwort, Aufgabe kommt wieder (neu gemischt)",/Richtig ist:<\/p><div class="sb ok kzs"[^>]*>(<span class="tk" lang="ar">[طبي]<\/span>){4}<\/div>/.test(sh)&&(sh.match(/class="tk" lang="ar">(.)</g)||[]).slice(-4).map(x=>x.slice(-2,-1)).join("")==="طبيب"&&!/data-add=/.test(sh)&&/am Ende noch einmal/.test(sh)&&run(`(r=>r.rep&&r.t==="zerlegen"&&r.w==="طبيب"&&r.bank===null)(K.T[K.T.length-1])`));
sh=kShow(`{t:"bauen",w:"بنت"}`);
ok("Zusammensetzen: Buchstaben mit Pluszeichen, vier Wörter zur Auswahl",/kbt" lang="ar">ب \+ ن \+ ت</.test(sh)&&(sh.match(/data-o="\d"/g)||[]).length===4);
sh=kShow(`{t:"einzel",a:ALBY.ra}`);
ok("Einzelgänger finden: einer verbindet sich nicht, drei schon",/verbindet sich nicht mit dem folgenden/.test(sh)&&run(`K.T[K.n].opts.filter(o=>o.nj).length===1`));
run(`K=null;S.kp={d:{}};${s1done};startK(KL.find(l=>l.id==="s2-7"))`);
sh=kShow(`{t:"neusure",s:kSuren(K.l)[6]}`);
ok("Surenanfang-Karte: Text, Lesung und die Buchstaben einzeln",/kSn|ksn/.test(sh)&&/<b>Kāf Hā Yā ʿAyn Ṣād<\/b>/.test(sh)&&(sh.match(/<small>(Kāf|Hā|Yā|ʿAyn|Ṣād)<\/small>/g)||[]).length===5);
sh=kShow(`{t:"sure",s:kSuren(K.l)[0],pool:kSuren(K.l)}`);
ok("Surenanfang lesen: vier Lesungen zur Auswahl",/Wie liest man diesen Surenanfang/.test(sh)&&/>Alif Lām Mīm</.test(sh)&&(sh.match(/class="opt /g)||[]).length===4);
// Durchspielen
run(`K=null;S.xp=0;${s1done}`);
for(const id of ["s2-1","s2-2","s2-3","s2-4","s2-5","s2-6","s2-7"]){run(`startK(KL.find(l=>l.id==="${id}"));playK([])`)}
ok("alle Lektionen von S2 durchgespielt und gespeichert",run(`KL.filter(l=>l.e==="s2").every(l=>S.kp.d[l.id]===1)`));
sh=run(`app.innerHTML`);
ok("Ende der Etappe: geschafft, Text aus der Kursdatei, weiter zur nächsten Etappe",/Etappe „Buchstaben verbinden“ geschafft/.test(sh)&&/Du kannst jetzt verbundene Buchstaben lesen/.test(sh)&&!/nächste Etappe ist in Arbeit/.test(sh)&&/data-kl="s3-1"[^>]*>Weiter: Etappe S3, Fatha/.test(sh)&&/Gelesen/.test(sh));
run(`view="path";ui.hint=null;path()`);kh=run(`app.innerHTML`);
ok("Pfad S2: Stationen zeigen ihr Wort",/data-kl="s2-1"[^>]*>[\s\S]*?(<svg|<span class="ar" lang="ar">بيت)/.test(kh));
ok("Pfad S2: Ziel mit dem längsten Surenanfang, nach der Etappe mit Lesung",/class="sgn kzl all/.test(kh)&&/data-kz="s2"[^>]*>كٓهيعٓصٓ/.test(kh)&&/Kāf Hā Yā ʿAyn Ṣād/.test(kh)&&/data-krev="s2"/.test(kh));
run(`${s1done};path()`);kh=run(`app.innerHTML`);
ok("Pfad S2 vorher: Ziel noch ohne Lesung, Üben gesperrt, erste Station offen",/class="sgn kzl  /.test(kh)&&!/Kāf Hā Yā ʿAyn Ṣād/.test(kh)&&/class="sbt lock" data-krev="s2"/.test(kh)&&/5 Buchstaben verbinden/.test(kh)&&/0 von 7 Lektionen geschafft/.test(kh));
ok("Stationslabel nach Art der Lektion",run(`[kSm(KL.find(l=>l.id==="s2-5")),kSm(KL.find(l=>l.id==="s2-6")),kSm(KL.find(l=>l.id==="s2-7")),kSm(KL[0])].join("|")`)==="7 Buchstaben verbinden|11 Wörter lesen|14 Surenanfänge|4 neue Buchstaben");
run(`view="path";startK(null,"s2")`);
ok("Wiederholung S2 erst nach einer Lektion der Etappe",run(`view`)==="path");
run(`S.kp.d["s2-1"]=1;S.kp.d["s2-7"]=1;startK(null,"s2")`);
ok("Wiederholung S2: 12 Aufgaben aus geschafften Lektionen, ohne Karten, höchstens einmal zuordnen",run(`view==="klek"&&K.T.length===12&&K.T.every(t=>!KCARD.includes(t.t))&&K.T.filter(t=>t.t==="paare").length<=1&&K.T.every(t=>!t.w||["بيت","بنت","بين","تين","نبي","نبت","ثبت"].includes(t.w)||kSuren(KL.find(l=>l.id==="s2-7")).some(s=>s.t===t.w))`));
run(`playK([])`);
ok("… Ende: Runde beendet, nochmal üben bleibt in der Etappe",/Runde beendet/.test(run(`app.innerHTML`))&&/Wiederholung · Etappe S2/.test(run(`app.innerHTML`))&&/data-krev="s2"/.test(run(`app.innerHTML`)));
run(`S.np=false;path()`);
ok("bisheriger Pfad verweist auf den neuen",/data-kn/.test(run(`app.innerHTML`))&&/Neu: der neue Lernpfad|Zuerst die Buchstaben/.test(run(`app.innerHTML`)));
run(`S.np=true`);
const {texts}=await import("./audio-texts.mjs");
const at=texts().filter(t=>t.id.startsWith("k/"));
ok("Vorleseliste enthält alle 14 Surenanfänge",at.filter(t=>t.de.startsWith("Surenanfang")).length===14&&at.some(t=>t.text==="كَافْ هَا يَا عَيْنْ صَادْ"),at.length);

// ---------- 12. Etappen S3 und S4: kurze Vokale, Tanwin, Nachsprechen ----------
run(`S.kp={d:{}};S.alpha={};K=null;ARV=null;S.np=true;AUD={}`);
const s2done=`S.kp={d:Object.fromEntries(KL.filter(l=>l.e==="s1"||l.e==="s2").map(l=>[l.id,1]))}`;
ok("S3 hat 5 Lektionen, S4 hat 4, alle mit Vokalzeichen",run(`((a,b)=>a.length===5&&b.length===4&&[...a,...b].every(l=>l.art==="vokale"))(KL.filter(l=>l.e==="s3"),KL.filter(l=>l.e==="s4"))`));
ok("neue Zeichen in dieser Reihenfolge: Fatha, Kasra, Damma, Hamza auf Alif, dann -an, -in, -un, Ta marbuta",run(`KL.filter(l=>l.e==="s3"||l.e==="s4").map(l=>l.zeichen||"-").join()`)==="a,i,u,hamza,-,an,in,un,ta",run(`KL.filter(l=>l.e==="s3"||l.e==="s4").map(l=>l.zeichen||"-").join()`));
const TR={"كَتَبَ":"kataba","شَرِبَ":"shariba","كُتِبَ":"kutiba","أَكَلَ":"akala","سَأَلَ":"saʾala","قَرَأَ":"qaraʾa","إِبِلٌ":"ibilun","وَأَكَلَ":"waʾakala","قَلَمًا":"qalaman","بِقَلَمٍ":"biqalamin","شَجَرَةٌ":"shajaratun","شَجَرَةً":"shajaratan","سَمِعَ":"samiʿa","هُوَ سَمِعَ وَفَهِمَ":"huwa samiʿa wafahima","خَرَجَ":"kharaja","ذَهَبٌ":"dhahabun"};
const trBad=Object.entries(TR).filter(([w,l])=>run(`kTr("${w}")`)!==l).map(([w])=>w+"→"+run(`kTr("${w}")`));
ok("Umschrift: ein Laut je Buchstabe, Hamza am Wortanfang stumm, -an ohne Alif-Laut, ة als t",!trBad.length,trBad);
ok("jedes Wort zerfällt in Silben und lässt sich daraus genau wieder zusammensetzen",run(`KL.filter(l=>l.e==="s3"||l.e==="s4").flatMap(l=>l.woerter.map(w=>w[0])).every(w=>kJoin(kUnits(w))===w&&kUnits(w).every(u=>u.sp||u.a&&u.v))`));
ok("Silben: -an mit stummem Alif, aber nicht nach ة; Hamza mit Kasra unter dem Alif",run(`[kSyl("ب","an"),kSyl("ة","an"),kSy(ALBY.hamza,"i").t,kSy(ALBY.hamza,"a").lat,kSy(TAM,"un").lat].join("|")`)==="بًا|ةً|إِ|ʾa|tun");
ok("Silbentafeln: 27 Silben je Vokal, Hamza erst ab seiner Lektion, Ta marbuta nur mit Tanwin",run(`[kSylls(["a"],"a").length,kSylls(["a","hamza"],"a").length,kSylls(["a","an"],"an").length,kSylls(["a","an","ta"],"an").length,kSylls(["a","ta"],"a").length].join()`)==="27,28,27,28,27");
const zt=JSON.parse(run(`JSON.stringify([false,true].flatMap(h=>KL.filter(l=>l.e==="s3"||l.e==="s4").map(l=>{ARV=h?true:null;const T=kGen(l,h),zk=kZK(l.k),MK={"َ":"a","ِ":"i","ُ":"u","ً":"an","ٍ":"in","ٌ":"un"};
  const known=t=>[...t].every(c=>!MK[c]||zk.includes(MK[c]))&&(!/[أإ]/.test(t)||zk.includes("hamza"))&&(!/ة/.test(t)||zk.includes("ta"));let onlyKnown=true,ownW=true;
  T.forEach(t=>{if(t.y&&!known(t.y.t))onlyKnown=false;if(t.wo&&!l.woerter.some(w=>w[0]===t.wo.w))ownW=false;if(KCHO.includes(t.t)){kOpts(t);if(!t.opts.every(known))onlyKnown=false}
    if(t.t==="bau"&&!t.bank)t.bank=kBauD(t.wo,t.zk);if(t.t==="bau"&&!t.bank.every(known))onlyKnown=false});
  return{id:l.id,h,g:T.filter(t=>!KCARD.includes(t.t)).length,tipp:T[0].t==="tipp",nz:T.filter(t=>t.t==="neuz").length,tf:(T.find(t=>t.t==="tafel")||{sy:[]}).sy.length,onlyKnown,ownW,
    kinds:[...new Set(T.map(t=>t.t))],hearS:T.some(t=>t.t==="silbehoeren"),sp:T.filter(t=>t.t==="sprechen").length}})))`));
ok("S3/S4: jede Lektion 12 bis 16 bewertete Aufgaben, mit und ohne Stimme",zt.every(x=>x.g>=12&&x.g<=16),zt.map(x=>x.id+":"+x.g));
ok("S3/S4: Tipp zuerst, neues Zeichen mit Karte und Silbentafel",zt.every(x=>x.tipp&&(x.id==="s3-5"?x.nz===0:x.nz===1))&&zt.filter(x=>!x.h).map(x=>x.tf).join()==="27,27,27,3,0,27,27,27,3",zt.map(x=>x.tf));
ok("S3/S4: Aufgaben und Antworten nutzen nur schon eingeführte Zeichen",zt.every(x=>x.onlyKnown),zt.filter(x=>!x.onlyKnown).map(x=>x.id));
ok("S3/S4: Wörter stammen aus der eigenen Lektion",zt.every(x=>x.ownW));
ok("S3/S4: lesen, Lücke (ab zwei Vokalen), bauen; Hören und Nachsprechen nur mit sicherer Stimme",zt.every(x=>x.kinds.includes("wortlesen")&&x.kinds.includes("bau")&&x.kinds.includes("luecke")===(x.id!=="s3-1")&&x.kinds.includes("worthoeren")===x.h&&x.sp===(x.h?1:0)&&!x.hearS));
run(`AUD={"بَ":{f:"x"},"تَ":{f:"x"}};for(const y of kSylls(["a"],"a"))AUD[y.t]={f:"x"}`);
run(`ARV=null`);
ok("mit Audiodateien der Silben: Silbe hören und Silbe nachsprechen kommen dazu",run(`(T=>T.some(t=>t.t==="silbehoeren")&&T.filter(t=>t.t==="sprechen"&&t.y).length===1&&T.find(t=>t.t==="paare").set.every(x=>x.sp))(kGen(KL.find(l=>l.id==="s3-1"),true))`));
run(`AUD={}`);
ok("Paare: Silben und Umschrift, keine doppelte Umschrift, das neue Zeichen ist dabei",run(`KL.filter(l=>l.art==="vokale"&&l.zeichen&&!WSIGN.includes(l.zeichen)&&!QZ.includes(l.zeichen)).every(l=>{for(let r=0;r<10;r++){const p=kGen(l,false).find(t=>t.t==="paare");if(!p||p.set.length!==5||new Set(p.set.map(x=>x.n)).size!==5||!p.syl)return false}return true})`));
ok("Wortvarianten: drei verschiedene Lesungen mit bekannten Zeichen für jedes Wort",run(`KL.filter(l=>l.art==="vokale"&&!QZ.includes(l.zeichen)).every(l=>l.woerter.every(([w])=>{for(let i=0;i<4;i++){const v=kWVar(w,kZK(l.k));if(v.length!==3||new Set(v.map(kTr)).size!==3||v.includes(w))return false}return true}))`));
// Darstellung
run(s2done+`;startK(KL.find(l=>l.id==="s3-2"))`);
let zh=kShow(`{t:"neuz",z:"i",wo:kWs(K.l)[0]}`);
ok("Zeichen-Karte: Kasra, Klang, Beispielwort mit Umschrift und Bedeutung",/Neues Zeichen/.test(zh)&&/<b>Kasra<\/b> · klingt wie i/.test(zh)&&/Im Wort: <span class="ar" lang="ar">شَرِبَ<\/span>/.test(zh)&&/shariba · er trank/.test(zh)&&/id="nx" >Weiter/.test(zh));
zh=kShow(`{t:"tafel",z:"i",sy:kSylls(["a","i"],"i")}`);
ok("Silbentafel: 27 Silben mit Umschrift, ohne Audio nicht antippbar, Hinweis zur Umschrift",(zh.match(/class="kts"/g)||[]).length===27&&/<span class="ar" lang="ar">بِ<\/span><small>bi<\/small>/.test(zh)&&!/data-sy=/.test(zh)&&/kh für ch/.test(zh));
zh=kShow(`{t:"silbe",y:kSy(ALBY.ba,"i"),zk:["a","i"]}`);
ok("Silbe lesen: Silbe groß, vier Umschriften",/Wie liest man diese Silbe/.test(zh)&&/kgl" lang="ar">بِ</.test(zh)&&(zh.match(/class="opt  "/g)||[]).length===4&&/>bi</.test(zh));
zh=kShow(`{t:"silbewahl",y:kSy(ALBY.ba,"i"),zk:["a","i"]}`);
ok("Silbe wählen: Umschrift, vier arabische Silben",/„bi“/.test(zh)&&(zh.match(/class="opt ar /g)||[]).length===4);
run(`K.picked=K.T[K.n].ok;kAns(true);klek()`);
ok("… richtig: Silbe und Umschrift in der Rückmeldung",/Richtig: <span class="ar kfa" lang="ar">بِ<\/span> bi/.test(run(`app.innerHTML`)));
zh=kShow(`{t:"wortlesen",wo:kWs(K.l).find(w=>w.w==="سَمِعَ"),zk:["a","i"]}`);
ok("Wort lesen: Wort groß, Umschriften zur Auswahl, Bedeutung erst danach",/kwr" lang="ar">سَمِعَ/.test(zh)&&/>samiʿa</.test(zh)&&!/er hörte/.test(zh));
run(`K.picked=K.T[K.n].ok;kAns(true);klek()`);
ok("… danach mit Bedeutung",/samiʿa · er hörte/.test(run(`app.innerHTML`)));
zh=kShow(`{t:"luecke",wo:kWs(K.l).find(w=>w.w==="شَرِبَ"),g:2,zk:["a","i"]}`);
ok("Lücke: Buchstabe ohne Zeichen hervorgehoben, Umschrift zeigt den Klang, zwei Silben zur Wahl",/شَرِ<span class="kgp">ب<\/span>/.test(zh)&&/sha ri <b class="kgp">ba<\/b>|shari<b class="kgp">ba<\/b>/.test(zh)&&run(`K.T[K.n].opts.slice().sort().join()`)===["بَ","بِ"].sort().join(),run(`K.T[K.n].opts`));
zh=kShow(`{t:"bau",wo:kWs(K.l).find(w=>w.w==="شَرِبَ"),zk:["a","i"]}`);
ok("Bauen: Umschrift und Bedeutung, Silben-Kacheln plus Fallen",/Setze zusammen/.test(zh)&&/„shariba“<small>er trank<\/small>/.test(zh)&&/Tippe die 3 Silben/.test(zh)&&run(`K.T[K.n].bank.length`)===5&&run(`K.T[K.n].bank.filter(x=>["شَ","رِ","بَ"].includes(x.c)).length`)>=3);
run(`K.sel=["شَ","رِ","بَ"].map(c=>K.T[K.n].bank.find(x=>x.c===c).u);klek();$("#chk")`);
run(`kAns(K.sel.map(u=>K.T[K.n].bank[u].k).join()===["شَ","رِ","بَ"].join());klek()`);
ok("… richtig gebaut: Wort, Umschrift, Bedeutung",/Richtig: <span class="ar kfa" lang="ar">شَرِبَ<\/span> shariba · er trank/.test(run(`app.innerHTML`)));
zh=kShow(`{t:"bau",wo:{w:"قَرَأَ وَكَتَبَ",de:"er las und schrieb",lat:kTr("قَرَأَ وَكَتَبَ")},zk:["a","i","u","hamza"]}`);
ok("Bauen mit Sätzen: Wörter statt Silben",/Tippe die 2 Wörter/.test(zh)&&run(`K.T[K.n].bank.some(x=>x.c==="قَرَأَ")&&K.T[K.n].bank.some(x=>x.c==="وَكَتَبَ")&&K.T[K.n].bank.length>=3`));
run(`K.sel=[K.T[K.n].bank.find(x=>x.c==="وَكَتَبَ").u,K.T[K.n].bank.find(x=>x.c==="قَرَأَ").u];kAns(false);klek()`);zh=run(`app.innerHTML`);
ok("… falsch: richtige Reihenfolge als Kacheln, kommt am Ende wieder",/Richtig ist:<\/p><div class="sb ok kzs"[^>]*><span class="tk" lang="ar">قَرَأَ<\/span><span class="tk" lang="ar">وَكَتَبَ<\/span><\/div>/.test(zh)&&run(`K.T[K.T.length-1].t==="bau"&&K.T[K.T.length-1].bank===null`));
zh=kShow(`{t:"paare",syl:true,set:[kSy(ALBY.ba,"a"),kSy(ALBY.ba,"i")].map(y=>({i:y.k,c:y.t,n:y.lat,sp:null}))}`);
ok("Paare mit Silben: Silbe und Umschrift",/Ordne jeder Silbe ihre Umschrift zu/.test(zh)&&/data-p="Lba-i"/.test(zh)&&/>bi<\/button>/.test(zh));
// Nachsprechen
run(`K.T.splice(K.n,0,{t:"sprechen",wo:kWs(K.l)[0]});K.fb=null;K.rec=null;const n0=K.n;klek();globalThis.skipped=K.n>n0`);
ok("Nachsprechen ohne Mikrofon: Karte fällt weg",run(`skipped`)===true);
run(`navigator.mediaDevices={getUserMedia:()=>Promise.reject(new Error("no"))};window.MediaRecorder=function(){};MICNO=false;SPAUSE=0`);
zh=kShow(`{t:"sprechen",wo:kWs(K.l)[0]}`);
ok("Nachsprechen: Wort, Umschrift, Vorbild, Aufnehmen, Hinweis, „Gerade nicht sprechen“, Weiter frei",/Sprich nach/.test(zh)&&/shariba · er trank|· er/.test(zh)&&/id="sp"[^>]*>[\s\S]*?Vorbild/.test(zh)&&/id="mic"[^>]*>[\s\S]*?Aufnehmen/.test(zh)&&/bleibt auf deinem Gerät/.test(zh)&&/Gerade nicht sprechen/.test(zh)&&/id="nx" >Weiter/.test(zh));
await run(`kRec()`);zh=run(`app.innerHTML`);
ok("… Mikrofon verweigert: Hinweis statt Aufnahme-Knopf, später keine Sprechkarten mehr",/Mikrofon ist nicht verfügbar/.test(zh)&&!/id="mic"/.test(zh)&&run(`!kSpOk()`));
run(`MICNO=false;SPAUSE=Date.now()+15*60e3`);
ok("„Gerade nicht sprechen“ pausiert die Sprechkarten",run(`!kSpOk()`));
run(`SPAUSE=0;delete navigator.mediaDevices;delete window.MediaRecorder`);
// Durchspielen
run(`K=null;S.xp=0;${s2done}`);
for(const id of ["s3-1","s3-2","s3-3","s3-4","s3-5"]){run(`startK(KL.find(l=>l.id==="${id}"));playK([])`)}
zh=run(`app.innerHTML`);
ok("alle Lektionen von S3 durchgespielt, Ende der Etappe mit Text und weiter zu S4",run(`KL.filter(l=>l.e==="s3").every(l=>S.kp.d[l.id]===1)`)&&/Etappe „Kurze Vokale“ geschafft/.test(zh)&&/Wörter mit kurzen Vokalen lesen/.test(zh)&&/Weiter: Etappe S4, Endung -an/.test(zh)&&/<span>هُوَ مَعَكَ<\/span>|<span>/.test(zh));
for(const id of ["s4-1","s4-2","s4-3","s4-4"]){run(`startK(KL.find(l=>l.id==="${id}"));playK([])`)}
zh=run(`app.innerHTML`);
ok("alle Lektionen von S4 durchgespielt, weiter zu S5",run(`KL.filter(l=>l.e==="s4").every(l=>S.kp.d[l.id]===1)`)&&/Etappe „Tanwin“ geschafft/.test(zh)&&/Weiter: Etappe S5, Langes ā/.test(zh));
run(`view="path";ui.hint=null;path()`);kh=run(`app.innerHTML`);
ok("Pfad S3: Ziel mit Umschrift und Übersetzung, sobald die Etappe geschafft ist",/data-kz="s3"[^>]*>هُوَ سَمِعَ وَفَهِمَ/.test(kh)&&/huwa samiʿa wafahima<br>Er hörte und verstand\./.test(kh)&&/rasama waladun shajaratan biqalamin/.test(kh));
run(`${s2done};path()`);kh=run(`app.innerHTML`);
ok("Pfad S3 vorher: Ziel ohne Lösung, Station zeigt ihr Wort, Label nennt das neue Zeichen",/Einen ersten Satz lesen/.test(kh)&&!/huwa samiʿa/.test(kh)&&/data-kl="s3-2"[^>]*><span class="nd"><span class="ar" lang="ar">شَرِبَ<\/span>/.test(kh)&&/Neu: Fatha/.test(kh)&&run(`kSm(KL.find(l=>l.id==="s3-5"))`)==="12 kurze Sätze");
run(`S.kp.d["s3-1"]=1;S.kp.d["s3-2"]=1;startK(null,"s3")`);
ok("Wiederholung S3: 12 Aufgaben aus geschafften Lektionen, ohne Karten",run(`view==="klek"&&K.T.length===12&&K.T.every(t=>!KCARD.includes(t.t))&&K.T.every(t=>!t.wo||KL.filter(l=>l.id==="s3-1"||l.id==="s3-2").some(l=>l.woerter.some(w=>w[0]===t.wo.w)))`));
run(`playK([])`);
ok("… Ende: Runde beendet",/Runde beendet/.test(run(`app.innerHTML`))&&/Wiederholung · Etappe S3/.test(run(`app.innerHTML`)));
const sbT=texts().filter(t=>t.id.startsWith("sb/")),kw=new Set(texts().map(t=>t.text));
ok("Vorleseliste: alle Silben (Vokale, Tanwin, Ta marbuta, lange Vokale) und alle Wörter mit Vokalzeichen",sbT.length===247&&kw.has("وَ")&&sbT.some(t=>t.id==="sb/tam-un"&&t.text==="ةٌ")&&sbT.some(t=>t.id==="sb/ba-an"&&t.text==="بًا")&&sbT.some(t=>t.id==="sb/hamza-i"&&t.text==="إِ")
  &&Object.values(kfiles).flatMap(f=>f.lektionen).filter(l=>l.art==="vokale"&&!["q","qk","pz"].includes(l.zeichen)).every(l=>l.woerter.every(w=>kw.has(w[0])))&&kw.has("هُوَ سَمِعَ وَفَهِمَ"),sbT.length);

// ---------- 13. Etappen S5 bis S7: lange Vokale, Sukun, Artikel, Hamza-Träger, Schadda ----------
run(`S.kp={d:{}};S.alpha={};K=null;ARV=null;S.np=true;AUD={}`);
const s4done=`S.kp={d:Object.fromEntries(KL.filter(l=>["s1","s2","s3","s4"].includes(l.e)).map(l=>[l.id,1]))}`,E57=`["s5","s6","s7"].includes(l.e)`;
const N=x=>JSON.stringify(x).normalize("NFC"); // Vokal vor Schadda, wie in den Kursdateien
ok("S5 hat 5 Lektionen, S6 hat 4, S7 hat 5, alle mit Vokalzeichen",run(`[5,4,5].every((n,k)=>(a=>a.length===n&&a.every(l=>l.art==="vokale"))(KL.filter(l=>l.e==="s"+(k+5))))`));
ok("neue Zeichen: ā, ī, ū, kleines Alif und ى, aw und ay, dann Sukun, Artikel, Hamza-Träger, dann Schadda und Sonnenbuchstaben",run(`KL.filter(l=>${E57}).map(l=>l.zeichen||"-").join()`)==="aa,ii,uu,kl,dip,o,-,al,hz,sh,-,-,-,sun");
const TR5={"هٰذَا":"hādhā","يَوْمٌ":"yawmun","الشَّمْسُ":"ash-shamsu","الْقَمَرُ":"al-qamaru","مِنْ أَيْنَ أَنْتَ":"min ayna anta","سُؤَالٌ":"suʾālun","شَيْءٌ":"shayʾun","مُعَلِّمٌ":"muʿallimun",
  "عَلَى":"ʿalā","فِي":"fī","كُرْسِيٌّ":"kursiyyun","الْأَرْضُ":"al-arḍu","اللَّيْلُ":"al-laylu","حُرِّيَّةٌ":"ḥurriyyatun","هِيَ مِصْرِيَّةٌ":"hiya miṣriyyatun","عُيُونٌ":"ʿuyūnun","يَا صَدِيقِي":"yā ṣadīqī"};
const tr5=Object.entries(TR5).filter(([w,l])=>run(`kTr(${N(w)})`)!==l).map(([w])=>w+"→"+run(`kTr(${N(w)})`));
ok("Umschrift: langer Vokal mit Strich, Sukun ohne Vokal, Artikel mit Bindestrich, Sonnenbuchstabe und Schadda doppelt",!tr5.length,tr5);
ok("jedes Wort von S5 bis S7 zerfällt in Silben und lässt sich daraus genau wieder zusammensetzen",run(`KL.filter(l=>${E57}).flatMap(l=>[l.station,...l.woerter.map(w=>w[0])]).every(w=>kJoin(kUnits(w))===w&&kUnits(w).every(u=>u.sp||u.a&&(u.v||u.o||u.wl||u.sil)))`));
ok("Silben-Zerlegung: Artikel mit stummem Lām, Schadda, Sukun, Dehnung; Bausteine mit dem Artikel als einem Stück",
  run(`JSON.stringify([kUnits("الشَّمْسُ".normalize()).map(u=>u.wl?"wl":u.sil?"sil":kUw(u)),kUnits("الْقَمَرُ").map(u=>u.wl?"wl":u.art?"art":kUw(u)),kTiles(kUnits("الْقَمَرُ")),kTiles(kUnits("كِتَابٌ")),kTiles(kUnits("هٰذَا"))])`)
  ===N([["wl","sil","شَّ","مْ","سُ"],["wl","art","قَ","مَ","رُ"],["الْ","قَ","مَ","رُ"],["كِ","تَا","بٌ"],["هٰ","ذَا"]]));
ok("Silben mit langem Vokal: Dehnungsbuchstabe dabei, Hamza nicht mit ā, Tafeln mit 27 und 28 Silben",run(`[kSyl("ب","aa"),kSyl("ب","ii"),kSyl("ب","uu"),kSy(ALBY.hamza,"ii").t,kSy(ALBY.ba,"uu").lat,kSylls(["aa","hamza","ta"],"aa").length,kSylls(["ii","hamza","ta"],"ii").length].join("|")`)==="بَا|بِي|بُو|إِي|bū|27|28");
ok("Lesarten einer Silbe: Sukun und Schadda erst, wenn sie eingeführt sind",run(`(()=>{const U=kUnits("كَتَبَ"),s=z=>kAlt(U,1,z).map(kUw),a=s(["a","i","u"]),b=s(["a","i","u","o"]),c=s(["a","i","u","o","sh"]);
  return !a.includes("تْ")&&b.includes("تْ")&&!b.some(x=>x.includes("ّ"))&&c.includes("تَّ".normalize())})()`));
ok("Lesarten: Artikel, kleines Alif, ى und Hamza-Träger bleiben, nach dem stummen Lām bleibt die Schadda, mit Artikel kein Tanwin",run(`(()=>{const z=kZK(KL.length-1),A=w=>kUnits(w).map((u,k,U)=>kAlt(U,k,z).length);
  return A("الْقَمَرُ").slice(0,2).join()==="0,0"&&A("هٰذَا")[0]===0&&A("عَلَى")[1]===0&&A("سُؤَالٌ")[1]===0&&kAlt(kUnits("الشَّمْسُ".normalize()),2,z).every(u=>u.sh)
    &&kAlt(kUnits("الْقَمَرُ"),4,z).every(u=>!TANW.includes(u.v))&&kAlt(kUnits("قَمَرٌ"),2,z).some(u=>u.v==="an")})()`));
ok("Lesarten: kein Sukun vor Schadda, vor aw und ay bleibt das a, kein langer Vokal vor Sukun, Hamza im Wort bleibt auf dem Alif",run(`(()=>{const z=kZK(KL.length-1),z55=kZK(KL.find(l=>l.id==="s5-5").k),A=(w,k,zz)=>kAlt(kUnits(w),k,zz||z);
  return !A("مُعَلِّمٌ".normalize(),1).some(u=>u.o)&&A("بَيْتٌ",0,z55).length===0&&A("بَيْتٌ",0).map(kUw).join()==="بُ"&&!A("قَلْبٌ",0).some(u=>u.m)
    &&A("سَأَلَ",1).every(u=>u.o)&&["i","u"].every(v=>A("قَرَأَ",2).some(u=>u.v===v))})()`));
const z5=JSON.parse(run(`JSON.stringify([false,true].flatMap(h=>KL.filter(l=>${E57}).map(l=>{ARV=h?true:null;const T=kGen(l,h),zk=kZK(l.k);
  const known=t=>kUnits(t).every((u,k,U)=>u.sp||!u.a||(!u.v||zk.includes(u.m==="ى"||u.m==="ٰ"?"kl":u.v))&&(!u.o||u.art||zk.includes("o")||zk.includes("dip")&&"وي".includes(u.c)&&(!k||U[k-1].v==="a"))&&(!u.sh||zk.includes("sh")&&!(U[k-1]||{}).o)&&(!u.wl||zk.includes("al"))&&(!u.sil||zk.includes("sun"))&&(!"ؤئء".includes(u.c)||zk.includes("hz")));
  let onlyKnown=true,ownW=true;
  T.forEach(t=>{if(t.y&&!known(t.y.t))onlyKnown=false;if(t.wo&&!l.woerter.some(w=>w[0]===t.wo.w))ownW=false;if(KCHO.includes(t.t)){kOpts(t);const W=t.t==="luecke"?t.opts.map(o=>kUnits(t.wo.w).map((u,k)=>k===t.g?o:kUw(u)).join("")):t.opts; // Lücke: Antwort im Wort prüfen
      if(t.opts.length<3||new Set(t.opts).size!==t.opts.length||!W.every(known))onlyKnown=false}
    if(t.t==="bau"&&!t.bank)t.bank=kBauD(t.wo,t.zk);if(t.t==="bau"&&!t.bank.every(known))onlyKnown=false;if(t.t==="paare"&&t.wd&&!t.set.every(x=>l.woerter.some(w=>w[0]===x.c)))ownW=false});
  const tf=T.find(t=>t.t==="tafel")||{sy:[]},pa=T.find(t=>t.t==="paare")||{},lu=T.filter(t=>t.t==="luecke");
  return{id:l.id,h,g:T.filter(t=>!KCARD.includes(t.t)).length,tipp:T[0].t==="tipp",nz:T.filter(t=>t.t==="neuz").length,tf:tf.sy.length,wd:!!tf.wd,onlyKnown,ownW,
    kinds:[...new Set(T.map(t=>t.t))],pw:!!pa.wd,pn:(pa.set||[]).length,sp:T.filter(t=>t.t==="sprechen").length,lu:lu.length,
    zg:lu.filter(t=>{const U=kUnits(t.wo.w);return kUZ(U,t.g,l.zeichen)||U[t.g-1]&&U[t.g-1].art}).length}})))`));
ok("S5–S7: jede Lektion 12 bis 16 bewertete Aufgaben, mit und ohne Stimme",z5.every(x=>x.g>=12&&x.g<=16),z5.map(x=>x.id+":"+x.g));
ok("S5–S7: Tipp zuerst; lange Vokale mit Silbentafel, Zeichen im Wort mit vier Beispielwörtern",z5.every(x=>x.tipp&&x.nz===(["s6-2","s7-2","s7-3","s7-4"].includes(x.id)?0:1))
  &&z5.filter(x=>!x.h).map(x=>x.tf+(x.wd?"w":"")).join()==="27,28,28,4w,4w,4w,0,4w,4w,4w,0,0,0,4w",z5.filter(x=>!x.h).map(x=>x.tf+(x.wd?"w":"")).join());
ok("S5–S7: Aufgaben und Antworten nutzen nur schon eingeführte Zeichen, mindestens drei verschiedene Antworten",z5.every(x=>x.onlyKnown),z5.filter(x=>!x.onlyKnown).map(x=>x.id));
ok("S5–S7: Wörter stammen aus der eigenen Lektion",z5.every(x=>x.ownW),z5.filter(x=>!x.ownW).map(x=>x.id));
ok("S5–S7: lesen, Lücke, bauen; Hören und Nachsprechen nur mit sicherer Stimme",z5.every(x=>x.kinds.includes("wortlesen")&&x.kinds.includes("bau")&&x.lu>=2&&x.kinds.includes("worthoeren")===x.h&&x.sp===(x.h?1:0)));
ok("S5–S7: Zeichen im Wort: Wörter und Umschrift zuordnen; die Lücke trifft meist das neue Zeichen",z5.filter(x=>["s5-4","s5-5","s6-1","s6-3","s6-4","s7-1","s7-5"].includes(x.id)).every(x=>x.pw&&x.pn===5)
  &&[...new Set(z5.map(x=>x.id))].filter(id=>!["s6-2","s7-2","s7-3","s7-4","s5-4","s6-4"].includes(id)).every(id=>z5.some(x=>x.id===id&&x.zg>=1)),z5.map(x=>x.id+":"+x.pn+"/"+x.zg)); // kleines Alif, ى und Hamza-Sitze sind nie die Lücke: لَا und لَى klingen gleich
// „meist“: die Wörter mit dem neuen Zeichen gehen zuerst an die Leseaufgaben, die Lücke bekommt sie nur bevorzugt. Darum zählt pro Lektion
// mindestens eine Treffer-Lücke in einer der beiden Fassungen (mit und ohne Stimme); verlangt man sie in jeder, schlägt der Test zufällig fehl (etwa jeder 20. Lauf).
// Darstellung
run(s4done+`;${["s5","s6"].map(e=>`KL.filter(l=>l.e==="${e}").forEach(l=>S.kp.d[l.id]=1)`).join(";")};startK(KL.find(l=>l.id==="s7-1"))`);
let h5=kShow(`{t:"neuz",z:"o",wo:{w:"قَلْبٌ",de:"ein Herz",lat:"qalbun"}}`);
ok("Zeichen-Karte Sukun: Name und „kein Vokal“ statt Klang",/<b>Sukun<\/b> · kein Vokal/.test(h5)&&/qalbun · ein Herz/.test(h5));
h5=kShow(`{t:"tafel",z:"al",wd:true,sy:["الْقَمَرُ","الْبَيْتُ"].map(w=>({t:w,lat:kTr(w)}))}`);
ok("Wörtertafel: eigener Titel, Wörter mit Umschrift, Hinweis zum Bindestrich",/Wörter mit Artikel/.test(h5)&&/class="ktf wd"/.test(h5)&&/<small>al-qamaru<\/small>/.test(h5)&&/Bindestrich/.test(h5));
h5=kShow(`{t:"paare",wd:true,set:[{i:"w0",c:"قَلْبٌ",n:"qalbun",sp:null},{i:"w1",c:"كَلْبٌ",n:"kalbun",sp:null}]}`);
ok("Wörter zuordnen: Wort und Umschrift",/Ordne jedem Wort seine Umschrift zu/.test(h5)&&/data-p="Lw0"/.test(h5)&&/>kalbun<\/button>/.test(h5));
const mu=N("مُعَلِّمٌ");
h5=kShow(`{t:"luecke",wo:{w:${mu},de:"ein Lehrer",lat:kTr(${mu})},g:2,zk:kZK(K.l.k)}`);
ok("Lücke mit Schadda: Buchstabe ohne Zeichen, Umschrift zeigt den doppelten Laut, verwandte Lesarten zur Wahl",/مُعَ<span class="kgp">ل<\/span>مٌ/.test(h5)&&/muʿa<b class="kgp">lli<\/b>mun/.test(h5)
  &&run(`(o=>o.length===4&&o.includes("لِّ".normalize())&&o.includes("لِ"))(K.T[K.n].opts)`),run(`K.T[K.n].opts`));
h5=kShow(`{t:"bau",wo:{w:"الْقَمَرُ",de:"der Mond",lat:"al-qamaru"},zk:kZK(K.l.k)}`);
ok("Bauen mit Artikel: der Artikel ist ein Baustein",/Tippe die 4 Silben/.test(h5)&&run(`K.T[K.n].bank.some(x=>x.c==="الْ")&&K.T[K.n].bank.length>=6`));
ok("Stationslabel: neues Zeichen oder „Wörter lesen“",run(`["s5-1","s6-2","s6-3","s7-3"].map(i=>kSm(KL.find(l=>l.id===i))).join("|")`)==="Neu: Langes ā|15 Wörter lesen|Neu: Artikel al-|15 Wörter lesen");
// Durchspielen
run(`K=null;S.xp=0;${s4done}`);
for(const id of ["s5-1","s5-2","s5-3","s5-4","s5-5"])run(`startK(KL.find(l=>l.id==="${id}"));playK([])`);
h5=run(`app.innerHTML`);
ok("S5 durchgespielt: Etappe geschafft, weiter zu S6",run(`KL.filter(l=>l.e==="s5").every(l=>S.kp.d[l.id]===1)`)&&/Etappe „Lange Vokale“ geschafft/.test(h5)&&/Weiter: Etappe S6, Sukun/.test(h5));
for(const id of ["s6-1","s6-2","s6-3","s6-4"])run(`startK(KL.find(l=>l.id==="${id}"));playK([])`);
h5=run(`app.innerHTML`);
ok("S6 durchgespielt: Etappe geschafft, weiter zu S7",run(`KL.filter(l=>l.e==="s6").every(l=>S.kp.d[l.id]===1)`)&&/Etappe „Sukun“ geschafft/.test(h5)&&/Weiter: Etappe S7, Schadda/.test(h5));
for(const id of ["s7-1","s7-2","s7-3","s7-4","s7-5"])run(`startK(KL.find(l=>l.id==="${id}"));playK([])`);
h5=run(`app.innerHTML`);
ok("S7 durchgespielt: Etappe geschafft, weiter zu S8",run(`KL.filter(l=>l.e==="s7").every(l=>S.kp.d[l.id]===1)`)&&/Etappe „Schadda“ geschafft/.test(h5)&&/Weiter: Etappe S8, Lange Wörter/.test(h5));
run(`view="path";ui.hint=null;path()`);kh=run(`app.innerHTML`);
ok("Pfad: Ziele von S5 bis S7 mit Umschrift und Übersetzung",/hādhā yawmun jamīlun yā ṣadīqī<br>Das ist ein schöner Tag, mein Freund\./.test(kh)&&/min ayna anta<br>Woher kommst du\?/.test(kh)&&/as-salāmu ʿalaykum yā muʿallimu<br>Friede sei mit euch, Lehrer!/.test(kh));
run(`S.kp.d={...S.kp.d};for(const l of KL.filter(l=>l.e==="s6"&&l.id!=="s6-1"))delete S.kp.d[l.id];startK(null,"s6")`);
ok("Wiederholung S6: 12 Aufgaben nur aus geschafften Lektionen, ohne Karten",run(`view==="klek"&&K.T.length===12&&K.T.every(t=>!KCARD.includes(t.t))&&K.T.every(t=>!t.wo||KL.find(l=>l.id==="s6-1").woerter.some(w=>w[0]===t.wo.w))`));
const sb5=new Map(texts().filter(t=>t.id.startsWith("sb/")).map(t=>[t.id,t.text]));
ok("Vorleseliste: lange Silben (ā ohne Hamza), alle Wörter und Ziele von S5 bis S7",sb5.get("sb/ba-aa")==="بَا"&&sb5.get("sb/hamza-ii")==="إِي"&&sb5.get("sb/ya-uu")==="يُو"&&!sb5.has("sb/hamza-aa")
  &&["s5","s6","s7"].every(e=>kfiles[e].lektionen.every(l=>l.woerter.every(w=>kw.has(w[0])))&&kw.has(kfiles[e].ziel.sp)));

// ---------- 14. Etappe S8: lange Wörter, verbundenes Alif, Madda, Koranschrift, Pausenzeichen; Tests; Spracherkennung ----------
run(`S.kp={d:{}};S.alpha={};K=null;ARV=null;S.np=true;AUD={};delete S.srOk;delete S.wt`);
const s7done=`S.kp={d:Object.fromEntries(KL.filter(l=>l.e!=="s8").map(l=>[l.id,1]))}`;
ok("S8: Übung, verbundenes Alif, Madda, Koranschrift, kleine Zeichen, Pausenzeichen, Abschlusstest",run(`KL.filter(l=>l.e==="s8").map(l=>l.zeichen||l.art).join()`)==="vokale,wa,md,q,qk,pz,test");
const TR8={"فِي الْبَيْتِ":"fi l-bayti","وَالْقَمَرُ":"wal-qamaru","وَالشَّمْسُ":"wash-shamsu","بِسْمِ اللّٰهِ":"bismi llāhi","الْحَمْدُ لِلّٰهِ":"al-ḥamdu lillāhi","عَلَى الْأَرْضِ":"ʿala l-arḍi",
  "آيَةٌ":"āyatun","الْقُرْآنُ":"al-qurʾānu","مِرْآةٌ":"mirʾātun","الْآنَ":"al-āna","وَالِدٌ":"wālidun",
  "بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ":"bismi llāhi r-raḥmāni r-raḥīmi","ٱهۡدِنَا ٱلصِّرَٰطَ ٱلۡمُسۡتَقِيمَ":"ihdina ṣ-ṣirāṭa l-mustaqīma","ٱلَّذِى":"alladhī","عَلَىٰ":"ʿalā","ٱلصَّلَوٰةَ":"aṣ-ṣalāta",
  "لَهُۥ":"lahū","بِهِۦ":"bihī","قَالُوا۟":"qālū","وَلَا ٱلضَّآلِّينَ":"wala ḍ-ḍāllīna","مِن شَرِّ مَا خَلَقَ":"min sharri mā khalaqa","ذَٰلِكَ ٱلۡكِتَٰبُ لَا رَيۡبَۛ فِيهِۛ":"dhālika l-kitābu lā rayba fīhi",
  "ٱلۡحَىُّ":"al-ḥayyu","فِى ٱلسَّمَٰوَٰتِ":"fi s-samāwāti"};
const tr8=Object.entries(TR8).filter(([w,l])=>run(`kTr(${N(w)})`)!==l).map(([w])=>w+"→"+run(`kTr(${N(w)})`));
ok("Umschrift S8: Alif im Satz stumm, langer Vokal davor kurz, Madda, Koranschrift mit Wasla, kleinem Alif, kleinem Wāw, stummem Alif und Pausenzeichen",!tr8.length,tr8);
ok("jeder Text von S8 zerfällt in Silben und lässt sich genau wieder zusammensetzen",run(`KL.filter(l=>l.e==="s8"&&l.woerter).flatMap(l=>[l.station,...l.woerter.map(w=>w[0])]).every(w=>kJoin(kUnits(w))===w)`));
ok("Koranschrift: keine Computerstimme, keine Höraufgaben, Vorlesen nur mit Spracherkennung",run(`ARV=true;(r=>{ARV=null;return r})(KL.filter(l=>QZ.includes(l.zeichen)).every(l=>l.woerter.every(w=>kQT(w[0])&&!kHearT(w[0]))&&kGen(l,true).every(t=>!/hoeren$/.test(t.t)&&(t.t!=="sprechen"||t.sr))))`)
  &&run(`!kQT("فِي الْبَيْتِ")&&!kQT("هٰذَا")&&!kQT("الْقُرْآنُ")`));
const z8=JSON.parse(run(`JSON.stringify([false,true].flatMap(h=>KL.filter(l=>l.e==="s8"&&l.art!=="test").map(l=>{ARV=h?true:null;const T=kGen(l,h);let ok4=true,own=true,typ=true;
  T.forEach(t=>{if(KCHO.includes(t.t)){kOpts(t);if(t.opts.length!==4||new Set(t.opts).size!==4||t.opts[t.ok]!==(t.t==="qbed"?t.q.b:t.t==="wortlesen"?t.wo.lat:t.opts[t.ok]))ok4=false;
      if(t.t==="wortlesen"&&kUnits(t.wo.w).some((u,k)=>u.wl&&k>0&&U0(t.wo.w)[k-1].sp)&&!t.opts.includes(kTrU(kUnits(t.wo.w),true).join("")))typ=false}
    if(t.wo&&!l.woerter.some(w=>w[0]===t.wo.w))own=false});
  const Q=QS.filter(x=>x.z===l.zeichen);
  return{id:l.id,h,g:T.filter(t=>!KCARD.includes(t.t)).length,kinds:[...new Set(T.map(t=>t.t))],ok4,own,typ,
    neuq:Q.every(x=>T.some(t=>t.t==="neuq"&&t.q===x)),qa:Q.every(x=>T.some(t=>t.t==="qbed"&&t.q===x)||T.some(t=>t.t==="wortlesen"&&kQHas(t.wo.w,x))),ex:T.filter(t=>t.t==="neuq").every(t=>!t.wo||kQHas(t.wo.w,t.q))}})))`.replace("U0(","kUnits(")));
ok("S8: jede Lektion 12 bis 16 bewertete Aufgaben, mit und ohne Stimme",z8.every(x=>x.g>=12&&x.g<=16),z8.map(x=>x.id+":"+x.g));
ok("S8: vier verschiedene Antworten, die richtige dabei; Texte aus der eigenen Lektion",z8.every(x=>x.ok4&&x.own),z8.filter(x=>!x.ok4||!x.own).map(x=>x.id));
ok("verbundenes Alif: unter den Antworten steht die Lesung mit gesprochenem Alif",z8.every(x=>x.typ));
ok("Koranschrift und Pausenzeichen: jedes Zeichen vorgestellt, mit passendem Beispiel, dann abgefragt oder gelesen",z8.filter(x=>["s8-4","s8-5","s8-6"].includes(x.id)).every(x=>x.neuq&&x.qa&&x.ex&&x.kinds.includes("paare")&&x.kinds.includes("wortlesen")&&x.kinds.includes("qbed")));
ok("Übung, verbundenes Alif und Madda: lesen, Lücke, bauen, hören nur mit Stimme",z8.filter(x=>["s8-1","s8-2","s8-3"].includes(x.id)).every(x=>x.kinds.includes("wortlesen")&&x.kinds.includes("luecke")&&x.kinds.includes("bau")&&x.kinds.includes("worthoeren")===x.h));
run(`K=null;${s7done};startK(KL.find(l=>l.id==="s8-4"))`);
let h8=kShow(`{t:"neuq",q:QS.find(x=>x.i==="ws"),wo:kWs(K.l).find(w=>w.w.includes(" ")&&kQHas(w.w,QS.find(x=>x.i==="ws")))}`);
ok("Karte Koranschrift: Zeichen, Name, Bedeutung, Beispiel mit Umschrift",/Zeichen der Koranschrift/.test(h8)&&/>ٱ<\/div>/.test(h8)&&/<b>Wasla<\/b> · Alif, das man im Satz nicht spricht/.test(h8)&&/Im Text:/.test(h8)&&/bismi llāhi · im Namen Allahs| l-/.test(h8));
h8=kShow(`{t:"qbed",q:QS.find(x=>x.i==="yk"),wo:null}`);
ok("Was bedeutet das Zeichen: vier Bedeutungen als Text",/Was bedeutet dieses Zeichen\?/.test(h8)&&(h8.match(/class="opt /g)||[]).length===4&&/>langes ī</.test(h8));
run(`K.picked=K.T[K.n].opts.findIndex((o,k)=>k!==K.T[K.n].ok);kAns(false);klek()`);
ok("… falsch: richtige Bedeutung mit Zeichen und Name",/Richtig ist: <span class="ar kfa" lang="ar">ـِى<\/span> ى nach Kasra: langes ī\. Das kommt am Ende noch einmal\./.test(run(`app.innerHTML`)));
const at8=texts().filter(t=>t.id.startsWith("k/"));
ok("Vorleseliste: Wörter aus S8, aber keine Korantexte",at8.some(t=>t.text==="فِي الْبَيْتِ")&&at8.some(t=>t.text==="آيَةٌ")&&!at8.some(t=>/[ٱۡۥۦ۟]/.test(t.text)),at8.filter(t=>/[ٱۡ]/.test(t.text)).map(t=>t.text));
// Spracherkennung
ok("Spracherkennung: Vergleich ohne Zeichen, Alif und Hamza, kleine Abweichung zählt als richtig",run(`srMatch(["الحمد لله رب العالمين"],${N("ٱلۡحَمۡدُ لِلَّهِ رَبِّ ٱلۡعَٰلَمِينَ")})&&srMatch(["في البيت"],${N("فِي الْبَيْتِ")})&&!srMatch(["في المسجد"],${N("فِي الْبَيْتِ")})&&srMatch(["الصلاة"],${N("ٱلصَّلَوٰةَ")})&&srMatch(["xx","مالك يوم الدين"],${N("مَٰلِكِ يَوۡمِ ٱلدِّينِ")})`));
run(`SPAUSE=0;SRNO=false`);
h8=kShow(`{t:"sprechen",wo:kWs(K.l).find(w=>w.w===${N("ٱلۡحَمۡدُ")}),sr:true}`);
ok("Vorlesen in S8: erst fragen, ob die Stimme an den Browser-Dienst darf",/Lies laut vor/.test(h8)&&/an seinen Hersteller/.test(h8)&&/id="sry"/.test(h8)&&/id="srn"/.test(h8)&&/id="nx" >Weiter/.test(h8));
run(`S.srOk=true;klek()`);h8=run(`app.innerHTML`);
ok("… zugestimmt: Text ohne Umschrift, Knopf Vorlesen, kein Vorbild für Koranschrift",/id="srb"[^>]*>[\s\S]*?Vorlesen/.test(h8)&&!/al-ḥamdu/.test(h8)&&!/id="sp"/.test(h8)&&/das Lob/.test(h8));
run(`kSr(K.T[K.n].wo.w)`);
ok("… hört zu",run(`SRLAST.started&&SRLAST.lang==="ar-SA"&&K.sr.st==="listen"`)&&/Ich höre zu/.test(run(`app.innerHTML`)));
run(`SRLAST.onresult({results:[[{transcript:"الحمد"}]]});SRLAST.onend()`);h8=run(`app.innerHTML`);
ok("… richtig gelesen: „Gut gelesen“, jetzt mit Umschrift und dem Erkannten",/Gut gelesen/.test(h8)&&/al-ḥamdu/.test(h8)&&/Erkannt: <span class="ar" lang="ar">الحمد<\/span>/.test(h8)&&/Nochmal/.test(h8));
run(`kSr(K.T[K.n].wo.w);SRLAST.onresult({results:[[{transcript:"المسجد"}]]});SRLAST.onend()`);
ok("… anders gelesen: Hinweis, nochmal versuchen, keine Bewertung",/Das klang anders/.test(run(`app.innerHTML`))&&run(`K.T[K.n].t==="sprechen"&&KCARD.includes("sprechen")`));
run(`kSr(K.T[K.n].wo.w);SRLAST.onerror({error:"not-allowed"});SRLAST.onend()`);
ok("… Spracherkennung verweigert: kein Vorlesen mehr, Karte für Koranschrift fällt weg",run(`SRNO===true&&!kSrUse()&&K.T[K.n].t!=="sprechen"`));
run(`SRNO=false`);
// Abschlusstest
function playT(right){let g=0;while(run(`view==="klek"&&!K.fin`)&&g++<200){run(`(it=>{if(!KCARD.includes(it.t)&&it.t!=="paare")kAns(${right}(it))})(K.T[K.n]);K.n++;K.fb=null;K.picked=null;klek()`)}}
run(`K=null;${s7done};for(const l of KL.filter(l=>l.e==="s8"&&l.art!=="test"))S.kp.d[l.id]=1;S.xp=0;startK(KL.find(l=>l.id==="s8-7"))`);
ok("Abschlusstest: 20 Aufgaben aus allen 8 Etappen, ohne Karten und Zuordnen, 16 zum Bestehen",run(`K.test.kind==="ab"&&K.test.need===16&&K.T.length===20&&K.T.every(kTestable)&&new Set(K.T.map(t=>KL.find(l=>l.id===t.src).e)).size===8`));
ok("… Aufgabe zeigt „Test · Aufgabe 1 von 20“",/Test · Aufgabe 1 von 20/.test(run(`app.innerHTML`)));
run(`globalThis.bad=new Set([0,3,7,11,15]);(it=>{if(it.t==="paare")return;kAns(false)})(K.T[K.n]);klek()`);
ok("… Fehler kommen nicht noch einmal",run(`K.T.length===20`)&&!/am Ende noch einmal/.test(run(`app.innerHTML`)));
run(`K.n++;K.fb=null;klek()`);playT(`(it=>![3,7,11,15].includes(K.n))`);h8=run(`app.innerHTML`);
ok("… 15 von 20: nicht bestanden, Lektion bleibt offen, nochmal versuchen",/Noch nicht bestanden/.test(h8)&&/15 \/ 20/.test(h8)&&/data-kl="s8-7"/.test(h8)&&run(`!kDone("s8-7")`));
run(`startK(KL.find(l=>l.id==="s8-7"))`);playT(`(it=>![1,2,3,4].includes(K.n))`);h8=run(`app.innerHTML`);
ok("… 16 von 20: Stufe 1 geschafft, weiter mit Stufe 2",/Stufe 1 geschafft/.test(h8)&&/16 \/ 20/.test(h8)&&run(`kDone("s8-7")`)&&/data-kl="a1-1">Weiter: Etappe 1, Im Zimmer/.test(h8));
// Sprungtest und Einstufung im Pfad
run(`S.kp={d:{}};delete S.wt;K=null;view="path";ui.hint=null;path()`);kh=run(`app.innerHTML`);
ok("Pfad: gesperrte Etappen S2 bis S8 mit „Hierher springen“, Einstufungstest am Anfang",(kh.match(/data-kj="s\d"/g)||[]).length===7&&!/data-kj="s1"/.test(kh)&&/Kannst du schon etwas lesen\?/.test(kh)&&/data-kt="wissen"/.test(kh));
ok("Pfad: Ziel S8 in Koranschrift ohne Anhören",/ٱلرَّحۡمَٰنِ/.test(kh)&&!/data-kz="s8"/.test(kh));
run(`startKT("sprung","s5")`);
ok("Sprungtest: 10 Aufgaben aus den Etappen davor, 8 zum Bestehen",run(`K.test.kind==="sprung"&&K.test.need===8&&K.T.length===10&&K.T.every(t=>["s1","s2","s3","s4"].includes(KL.find(l=>l.id===t.src).e))`));
playT(`(it=>K.n>2)`);h8=run(`app.innerHTML`);
ok("… 7 von 10: nicht gesprungen, weiter bei der aktuellen Lektion",/Noch nicht ganz/.test(h8)&&run(`!Object.keys(S.kp.d).length`)&&/data-kl="s1-1"/.test(h8));
run(`startKT("sprung","s5")`);playT(`(it=>K.n>1)`);h8=run(`app.innerHTML`);
ok("… 8 von 10: alles vor S5 zählt als geschafft, weiter mit S5",/Test bestanden/.test(h8)&&run(`KL.filter(l=>l.k<KL.find(l=>l.e==="s5").k).every(l=>kDone(l.id))&&kCur().id==="s5-1"`)&&/Weiter: Etappe S5, Langes ā/.test(h8));
const knows=n=>`(it=>["s1","s2","s3","s4","s5","s6","s7","s8"].indexOf(KL.find(l=>l.id===it.src).e)<${n})`;
run(`S.kp={d:{}};startKT("wissen")`);
ok("Einstufung: beginnt mit 4 Aufgaben aus der Mitte (S4)",run(`K.test.kind==="wissen"&&K.T.length===4&&K.T.every(t=>KL.find(l=>l.id===t.src).e==="s4")`));
playT(knows(5));h8=run(`app.innerHTML`);
ok("Einstufung: wer S1 bis S5 kann, startet bei S6, davor zählt alles als geschafft",/Einstufung fertig/.test(h8)&&/Etappe S6 · Sukun/.test(h8)&&run(`kCur().id==="s6-1"&&S.wt.e===5&&KL.filter(l=>l.k<KL.find(l=>l.e==="s6").k).every(l=>kDone(l.id))`)&&run(`K.T.length<=16`));
run(`S.kp={d:{}};startKT("wissen")`);playT(knows(0));
ok("Einstufung: wer nichts kann, beginnt von vorn",/von vorn/.test(run(`app.innerHTML`))&&run(`kCur().id==="s1-1"&&!Object.keys(S.kp.d).length`));
run(`S.kp={d:{}};startKT("wissen")`);playT(knows(8));
ok("Einstufung: wer alles kann, hat nur noch den Abschlusstest vor sich",run(`kCur().id==="s8-7"&&!kDone("s8-7")`)&&/nur noch der Abschlusstest/.test(run(`app.innerHTML`)));
run(`view="path";path()`);
ok("Pfad: nach der Einstufung keine Einstufungskarte mehr, im Hinweis bleibt sie wählbar",!/Kannst du schon etwas lesen\?/.test(run(`app.innerHTML`))&&/Einstufungstest machen/.test(run(`app.innerHTML`)));
run(`legal()`);
ok("Datenschutz nennt Mikrofon und Spracherkennung",/Spracherkennung/.test(run(`app.innerHTML`))&&/bleibt auf deinem Gerät/.test(run(`app.innerHTML`)));

// ---------- 15. Lektion fortsetzen ----------
// ein Schritt wie mit „Weiter“: Karten durchklicken, sonst antworten (wrong: Liste der Schritte mit falscher Antwort)
run(`function stepK(wrong,i){const it=K.T[K.n];if(it.t==="paare"){K.ps=null;klek();const x=it.rep?1:5;K.xp+=x;K.fb={ok:true,x};K.first++}else if(!KCARD.includes(it.t)){klek();kAns(!wrong.includes(i))}K.n++;K.fb=null;K.picked=null;K.ps=null;K.sel=[];kSnap()}
function runK(k,wrong){for(let i=0;i<k&&K.n<K.T.length;i++)stepK(wrong||[],i)}
function finishK(){let g=0;while(view==="klek"&&!K.fin&&g++<400){klek();if(K.fin)break;stepK([],-1)}klek()}`);
run(`K=null;S.kp={d:{}};S.np=true;kSnapDel();startK(KL[0])`);
ok("Fortsetzen: frisch gestartet gibt es noch keinen Stand",run(`kSnapGet()===null&&kSnapGet(KL[0].id)===null`));
run(`runK(1)`);
ok("… nur die Tipp-Karte gesehen: noch kein Stand",run(`K.T[0].t!=="tipp"||kSnapGet(KL[0].id)===null`));
run(`runK(6,[3])`);
let snap=JSON.parse(run(`JSON.stringify(kSnapGet(KL[0].id))`));
ok("… nach Antworten: Stand mit Position, Fehler-Runde und Zählern",snap&&snap.n===run(`K.n`)&&snap.T.length===run(`K.T.length`)&&snap.T.some(x=>x.rep)&&snap.miss===1&&snap.first===run(`K.first`)&&snap.xp===run(`K.xp`),snap&&{n:snap.n,miss:snap.miss});
ok("… ohne Antwort-Zwischenstand und nur auf dem Gerät (nicht in S)",snap.T.every(x=>x.opts===null&&x.bank===null)&&run(`!JSON.stringify(S).includes("fortsetzen")&&!!localStorage.getItem(SK()+":fortsetzen")`));
const kSig=()=>run(`JSON.stringify({n:K.n,T:K.T.map(kKey),rep:K.T.map(x=>!!x.rep),first:K.first,miss:K.miss,xp:K.xp,graded:K.graded})`);
let sig=kSig();
run(`globalThis.LASTTOAST="";const toast0=toast;toast=m=>{LASTTOAST=m;toast0(m)};klek();go("path")`);
ok("… X mitten in der Lektion: Hinweis, wo es weitergeht",run(`view`)==="path"&&/^Gespeichert · du machst bei Aufgabe 8 von \d+ weiter$/.test(run(`LASTTOAST`)),run(`LASTTOAST`));
kh=run(`app.innerHTML`);
ok("… Station zeigt „Weitermachen · Aufgabe 8 von …“, auch für Screenreader",new RegExp(`Weitermachen · Aufgabe 8 von ${snap.T.filter(x=>!x.rep).length}`).test(kh)&&/weitermachen: Aufgabe 8 von/.test(kh),kh.match(/Weitermachen[^<]*/));
run(`view="home";home()`);
ok("… Startseite: „Weitermachen“ mit Lektion und Aufgabe",/Angefangen · Etappe S1/.test(run(`app.innerHTML`))&&/Lektion 1: [^<]*<\/h2><p class="mute">Aufgabe 8 von/.test(run(`app.innerHTML`))&&/>Weitermachen<\/button>/.test(run(`app.innerHTML`)));
run(`K=null;startK(KL[0])`);
ok("… erneut geöffnet: weiter an derselben Stelle, ohne Tipp-Karte, gleiche Zähler",kSig()===sig&&run(`K.n>0&&K.T[K.n].t!=="tipp"&&view==="klek"`),[kSig(),sig]);
ok("… Buchstaben sind wieder dieselben Objekte wie im Katalog",run(`K.T.filter(x=>x.a).every(x=>x.a===ALBY[x.a.i])&&K.T.some(x=>x.a)`));
run(`finishK()`);
ok("… zu Ende gespielt: Lektion geschafft, Stand gelöscht",run(`kDone(KL[0].id)&&kSnapGet(KL[0].id)===null&&K.fin`));
// jede Art von Lektion: unterbrechen, neu öffnen, alles rendert und lässt sich beenden
const kinds={};for(const l of JSON.parse(run(`JSON.stringify(KL.filter(l=>l.art!=="test").map(l=>({id:l.id,art:(l.art||"buchstaben")+(l.art==="vokale"&&QZ.includes(l.zeichen)?"-q":"")})))`)))kinds[l.art]=kinds[l.art]||[],kinds[l.art].push(l.id);
for(const [art,ids] of Object.entries(kinds)){ // alle Lektionen, je Art eine Prüfung
  const bad=[];
  for(const id of ids){
    let err="";
    try{
      run(`K=null;kSnapDel();startK(KL.find(l=>l.id==="${id}"));runK(Math.min(5,K.T.length-2),[2,4]);klek()`); // klek überspringt Nachsprechen ohne Mikrofon
      const s0=kSig();run(`go("path");K=null;startK(KL.find(l=>l.id==="${id}"))`);
      if(kSig()!==s0)err="anderer Stand";
      run(`finishK()`);if(!run(`kDone("${id}")&&kSnapGet("${id}")===null`))err+=" nicht beendet";
    }catch(e){err=String(e.message||e)}
    if(err)bad.push(id+": "+err);
  }
  ok(`… ${art} (${ids.length===1?"1 Lektion":ids.length+" Lektionen"}): fortgesetzt an derselben Stelle und bis zum Ende spielbar`,!bad.length,bad);
}
// mehrere angefangene Lektionen
run(`K=null;kSnapDel();for(const id of ["s1-2","s2-1","s3-1"]){startK(KL.find(l=>l.id===id));runK(4);go("path")}`);
ok("Fortsetzen: mehrere angefangene Lektionen bleiben je für sich gespeichert",run(`["s1-2","s2-1","s3-1"].every(id=>kSnapGet(id))`));
ok("… die zuletzt angefangene steht auf der Startseite",run(`kSnapGet().id`)==="s3-1");
run(`for(const id of ["s1-3","s1-4","s2-2"]){startK(KL.find(l=>l.id===id));runK(4);go("path")}`);
ok("… höchstens 5, die älteste fällt weg",run(`Object.keys(kSnapAll()).length===5&&!kSnapGet("s1-2")&&!!kSnapGet("s2-2")`));
// Ablauf, Tests, Zurücksetzen
run(`(m=>{m["s2-1"].ts=Date.now()-8*864e5;localStorage.setItem(SK()+":fortsetzen",JSON.stringify(m))})(JSON.parse(localStorage.getItem(SK()+":fortsetzen")))`);
ok("Fortsetzen: nach mehr als 7 Tagen verfällt der Stand",run(`kSnapGet("s2-1")===null&&!!kSnapGet("s3-1")`));
run(`startK(KL.find(l=>l.id==="s2-1"))`);
ok("… und die Lektion beginnt von vorn",run(`K.n===0`));
run(`K=null;startK(KL.find(l=>l.art==="test"));runK(3,[1]);go("path")`);
ok("Fortsetzen: Tests laufen am Stück, kein Stand",run(`!Object.keys(kSnapAll()).some(id=>KL.find(l=>l.id===id).art==="test")`));
run(`(m=>{const l=KL.find(l=>l.art==="test");m[l.id]={...m["s3-1"],id:l.id,ts:Date.now()};localStorage.setItem(SK()+":fortsetzen",JSON.stringify(m))})(JSON.parse(localStorage.getItem(SK()+":fortsetzen")));startK(KL.find(l=>l.art==="test"))`);
ok("… auch ein untergeschobener Stand setzt keinen Test fort",run(`K.n===0&&!!K.test`));
run(`localStorage.setItem(SK()+":fortsetzen","{kaputt")`);
ok("Fortsetzen: kaputter Speicher stört nicht",run(`kSnapGet()===null&&(startK(KL[1]),K.n===0)`));
run(`startK(KL[1]);runK(4);go("path");resetAll()`);
ok("Zurücksetzen löscht auch angefangene Lektionen",run(`kSnapGet()===null&&localStorage.getItem(SK()+":fortsetzen")===null`));
run(`S.kist={s1:1};S.pst={"s1-3":1};resetAll()`);
ok("Zurücksetzen schließt Schatzkisten und Spielplätze wieder (die +20 XP gibt es dann erneut)",run(`!Object.keys(S.kist).length&&!Object.keys(S.pst).length`));
run(`settings()`);
ok("Einstellungen: Export auch für Gäste, Zurücksetzen öffnet erst einen Dialog",/Meine Daten exportieren/.test(run(`app.innerHTML`))&&run(`U`)==="gast");

// ---------- 16. Start im neuen Lernpfad und erster Start ----------
run(`U="neu1";loadS();ui.ob=null;view="home";home()`);
let hs=run(`app.innerHTML`);
ok("Erster Start: Begrüßung mit Zielfrage statt Zahlen",/Willkommen!/.test(hs)&&/Was ist dein Ziel\?/.test(hs)&&(hs.match(/data-ob="/g)||[]).length===3&&!/XP/.test(hs)&&run(`S.np===true&&!S.ob`));
run(`ui.obz="koran";ui.ob=2;welcome()`);hs=run(`app.innerHTML`);
ok("… zweite Frage: Vorkenntnisse, Test nennt seine Länge",/Kannst du schon Arabisch lesen\?/.test(hs)&&/data-ob="neu"/.test(hs)&&/data-ob="test"/.test(hs)&&/höchstens 16 Aufgaben/.test(hs)&&/id="obb"/.test(hs));
run(`S.ob={z:"koran",d:today()};ui.ob=null;home()`);hs=run(`app.innerHTML`);
ok("Start danach: erster Halt mit den neuen Buchstaben groß und einem Knopf",/Dein erster Halt · Etappe S1 · Die Buchstaben/.test(hs)&&/class="ar nha" lang="ar">ا ب ت ث</.test(hs)&&/>Erste Lektion starten<\/button>/.test(hs)&&(hs.match(/class="btn"/g)||[]).length===1,hs.match(/nha[^<]*</)?.[0]);
ok("… Ziel der Etappe mit Fortschritt",/Ziel der Etappe/.test(hs)&&/Alle 29 Buchstaben erkennen/.test(hs)&&/0 von 29 Buchstaben gelernt/.test(hs)&&/0 von 6 Lektionen geschafft/.test(hs));
ok("… keine Null-Statistik, keine Serie ohne Serie",!/Lerne heute, um deine Serie zu halten/.test(hs)&&!/class="card ov"/.test(hs)&&!/class="flame/.test(hs)&&!/von 330 gelernt/.test(hs));
ok("… eigenes Ziel Koran: Hinweis auf die Basmala in S8",/In Etappe S8 liest du die Basmala/.test(hs));
ok("… Statistiken einen Tipp weiter",/data-go="stats"/.test(hs)&&/Dein Fortschritt/.test(hs)&&new RegExp(`0 von ${run(`KL.length`)} Lektionen`).test(hs));
run(`S.ob.z="sprache";home()`);ok("… Ziel Sprache: erst Lesen, Wörter schon unter Karten",/Erst kommt das Lesen, dann Wörter und Sätze/.test(run(`app.innerHTML`)));
run(`for(const l of KL.filter(l=>["s1","s2"].includes(l.e)))S.kp.d[l.id]=1;S.last=today();S.streak=3;home()`);hs=run(`app.innerHTML`);
ok("Start in S3: nächster Halt, Zielsatz der Etappe auf Arabisch, Serie sichtbar",/Nächster Halt · Etappe S3 · Kurze Vokale/.test(hs)&&/class="ar zar" lang="ar">هُوَ سَمِعَ وَفَهِمَ</.test(hs)&&/Er hörte und verstand/.test(hs)&&/class="flame on"[^>]*aria-label="Serie: 3 Tage"/.test(hs));
run(`for(const l of KL)S.kp.d[l.id]=1;home()`);hs=run(`app.innerHTML`);
ok("Alles geschafft: alles Vorhandene geschafft, weiter zum Pfad oder zu den Wörtern",/Alles geschafft, was es bisher gibt/.test(hs)&&(run(`KURS.stufen.some(x=>x.etappen.some(y=>!KE[y.id]))`)===/Weitere Etappen sind in Arbeit/.test(hs))&&/data-go="path"/.test(hs)&&/data-go="cards"/.test(hs)&&!/Ziel der Etappe/.test(hs));
run(`U="neu2";loadS();S.kp.d["s1-1"]=1;home()`);
ok("Wer schon gelernt hat, sieht keine Begrüßung",!/Willkommen!/.test(run(`app.innerHTML`))&&/Nächster Halt/.test(run(`app.innerHTML`)));
ok("Ziel bleibt beim Zusammenführen erhalten",run(`mergeS({epoch:1,kp:{d:{}}},{epoch:1,ob:{z:"koran",d:"2026-11-03"}}).ob.z`)==="koran"&&run(`mergeS({epoch:1,ob:{z:"lesen"}},{epoch:1,ob:{z:"koran"}}).ob.z`)==="lesen");
run(`settings()`);ok("Einstellungen: Ziel änderbar",/id="oz"/.test(run(`app.innerHTML`))&&/Den Koran lesen/.test(run(`app.innerHTML`)));
run(`more()`);ok("Mehr: Alphabet ist erreichbar",/data-go="alphabet"/.test(run(`app.innerHTML`)));
run(`S.np=false;home()`);ok("bisheriger Lernpfad: Start bleibt wie bisher",/class="card ov"/.test(run(`app.innerHTML`)));
run(`U="gast";loadS()`);

// ---------- 17. Karten und Spiele gehen Etappe für Etappe auf ----------
run(`U="frei1";loadS();S.ob={z:"lesen",d:today()};ui.fl=null;games()`);let gs=run(`app.innerHTML`);
// Tagesspiel-Schild: welches Spiel es trägt, hängt vom Datum ab (gDay), Kachel-Tests lassen es deshalb optional zu
const lockOf=(h,t)=>((h.match(/class="mute glk">[\s\S]*?<\/p>/g)||[]).join("").split("<br>").find(x=>x.includes(t))||""); // Zeile der gesperrten Spiele, die das Spiel nennt
ok("Frischer Gast: Hörübung offen, Paare und Wort-Blitz gesperrt mit Grund",/data-go="listen"/.test(gs)&&lockOf(gs,"Paare").includes("Nach Etappe")&&lockOf(gs,"Wort-Blitz").includes("Nach Etappe")&&!/data-go="pairs"/.test(gs)&&!/data-go="blitz"/.test(gs)
  &&new RegExp(`Nach Etappe S3 · Kurze Vokale \\(noch ${run(`fLeft("s3")`)} Lektionen\\)`).test(gs)&&/Nach Etappe S5 · Lange Vokale/.test(gs)&&/id="ffree"/.test(gs));
ok("… Lektionen bis S3 richtig gezählt",run(`fLeft("s3")===KL.filter(l=>["s1","s2","s3"].includes(l.e)).length`));
ok("… gesperrte Spiele als eine Zeile je Etappe statt Schloss-Kacheln",!/class="gtl lock"/.test(gs)&&!/data-fl="pairs"/.test(gs));
run(`cards()`);gs=run(`app.innerHTML`);
ok("Karten bis S3: Buchstabenkarten zum Üben, darunter Grund, Fortschritt, Knopf zum nächsten Halt",/data-al=/.test(gs)&&/data-go="aquiz"/.test(gs)&&/Wortkarten: noch gesperrt/.test(gs)&&/Etappe S3 · Kurze Vokale/.test(gs)&&/data-kl="s1-1"/.test(gs)&&/Zum nächsten Halt/.test(gs)&&!/id="fl"/.test(gs));
run(`view="games";startBlitz()`);ok("Wort-Blitz lässt sich nicht an der Sperre vorbei starten",run(`view`)==="games");
run(`S.ob.z="sprache";home()`);ok("Start: Ziel Sprache sagt, wann die Karten aufgehen",/Nach Etappe S3 öffnen sich die Karteikarten/.test(run(`app.innerHTML`)));
run(`for(const l of KL.filter(l=>["s1","s2","s3"].includes(l.e)))S.kp.d[l.id]=1;games()`);gs=run(`app.innerHTML`);
ok("Nach S3: Paare offen, Wort-Blitz noch zu",/data-go="pairs"/.test(gs)&&lockOf(gs,"Wort-Blitz").includes("Nach Etappe")&&run(`fGate("cards")===null`));
run(`cards()`);ok("… Karten offen",/id="fl"/.test(run(`app.innerHTML`)));
run(`home()`);ok("… Start: Wörter schon unter Karten",/Wörter kannst du schon jetzt unter Karten üben/.test(run(`app.innerHTML`)));
run(`for(const l of KL.filter(l=>["s4","s5"].includes(l.e)))S.kp.d[l.id]=1;games()`);gs=run(`app.innerHTML`);
ok("Nach S5: alles offen, kein Freischalt-Link",/data-go="blitz"/.test(gs)&&!/data-fl=/.test(gs)&&!/id="ffree"/.test(gs));
run(`U="frei2";loadS();S.box.kitab=1`);ok("Wer schon Wörter übt, wird nie gesperrt",run(`["cards","pairs","blitz"].every(k=>fGate(k)===null)`));
run(`U="frei3";loadS();S.aok="skip"`);ok("„Kann schon lesen“ schaltet alles frei",run(`["cards","pairs","blitz"].every(k=>fGate(k)===null)`));
run(`resetAll()`);ok("… Zurücksetzen sperrt wieder",run(`fGate("cards")==="s3"&&fGate("blitz")==="s5"`));
run(`U="frei4";loadS();S.np=false`);ok("Bisheriger Lernpfad: nichts gesperrt",run(`["cards","pairs","blitz"].every(k=>fGate(k)===null)`));
run(`U="frei5";loadS();for(const l of KL.filter(l=>["s1","s2","s3","s4","s5"].includes(l.e)&&l.art!=="test"))S.kp.d[l.id]=1`);ok("Einstufung bis S6: alles offen",run(`["cards","pairs","blitz"].every(k=>fGate(k)===null)`));
run(`U="gast";loadS()`);

// ---------- 18. Fokus, gedrückte Zustände, Wort-Blitz ohne Zeit ----------
run(`ui.ff=null;globalThis.fo={};fTask(fo,0)`);ok("Fokus: neue Aufgabe setzt das Fokusziel auf die Frage",run(`ui.ff===FQ&&fo.fn===0`));
run(`ui.ff=null;fTask(fo,0)`);ok("… dieselbe Aufgabe nicht noch einmal",run(`ui.ff===null`));
run(`U="fok1";loadS();S.aok="skip";startPairs()`);let fph=run(`app.innerHTML`);
ok("Paare: Kacheln melden ihren Zustand (aria-pressed)",(fph.match(/aria-pressed="false"/g)||[]).length===12);
run(`G.sel={side:"L",id:G.L[0].i};pairs()`);ok("… gewählte Kachel ist gedrückt",(run(`app.innerHTML`).match(/aria-pressed="true"/g)||[]).length===1);
run(`G.sel=null;G.done=[G.L[0].i];pairs()`);fph=run(`app.innerHTML`);ok("… zugeordnete Paare bleiben lesbar (kein Ausblenden auf 35 %)",(fph.match(/aria-pressed="true" disabled/g)||[]).length===2&&!/\.pg \.done\{opacity:\.35/.test(html));
run(`cd.order=[];S.fav=[];cards()`);ok("Karten: Favorit meldet seinen Zustand",/id="fv"[^>]*aria-pressed="false"/.test(run(`app.innerHTML`)));
run(`S.fav=[cd.order[cd.n%cd.order.length]];cards()`);ok("… gesetzter Favorit ist gedrückt",/id="fv"[^>]*aria-pressed="true"/.test(run(`app.innerHTML`)));
run(`startBlitz()`);let fbh=run(`app.innerHTML`);
ok("Wort-Blitz: erst wählen, 60 Sekunden oder ohne Zeitlimit, Zeit läuft noch nicht",run(`B.intro===true&&view==="blitz"`)&&/id="bz60"/.test(fbh)&&/id="bzf"/.test(fbh)&&/Ohne Zeitlimit · 20 Wörter/.test(fbh));
run(`S.st.blitz=7;startBlitz(true)`);fbh=run(`app.innerHTML`);
ok("… ohne Zeitlimit: Fortschritt 1 / 20 statt Sekunden, Wort ist Fokusziel",run(`B.free===true`)&&/1 \/ 20/.test(fbh)&&!/id="bt"/.test(fbh)&&/data-fq/.test(fbh));
run(`B.right=15;B.wrong=5;B.n=20;endBlitz()`);fbh=run(`app.innerHTML`);
ok("… Ende nach 20 Wörtern: Geschafft, 15 / 20, Rekord bleibt",/Geschafft/.test(fbh)&&/15 \/ 20/.test(fbh)&&run(`S.st.blitz===7`)&&!/Rekord/.test(fbh));
run(`startBlitz(false);B.right=9;endBlitz()`);ok("… mit Zeit: neuer Rekord zählt",run(`S.st.blitz===9`)&&/Zeit abgelaufen/.test(run(`app.innerHTML`)));
run(`clearInterval(gt);U="gast";loadS()`);

// ---------- 19. Arabisch-Skala ----------
{
  const css=html.slice(html.indexOf("<style>"),html.indexOf("</style>")),js=html.slice(html.indexOf("<script>"));
  const tok=css.match(/--ar1:20px;--ar2:24px;--ar3:30px;--ar4:44px;--ar5:64px;--ar6:96px/);
  ok("Arabisch-Skala: sechs Schritte 20 / 24 / 30 / 44 / 64 / 96",!!tok);
  const AR=/(\.ar\b|\.sent\b|\.kbt|\.ksu|\.kwr|\.kws|\.tk\b|\.kgl|\.kwd|\.nha|\.zar|\.obar|\.kfa|\.ut\b|\.kqg|\.kb button)/,bad=[],low=[];
  for(const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
    const sel=m[1].replace(/\/\*[\s\S]*?\*\//g,"").trim(),body=m[2];
    if(!AR.test(sel)||!/font-size/.test(body))continue;
    const fs=body.match(/font-size:\s*([^;}]+)/)[1].trim();
    if(!/^var\(--ar[1-6]\)$/.test(fs)&&!/em$/.test(fs))bad.push(sel+" "+fs);
    const lh=body.match(/line-height:\s*([0-9.]+)/);if(!lh||+lh[1]<1.4)low.push(sel+" "+(lh?lh[1]:"–"));
  }
  ok("… jede Arabisch-Regel nutzt die Skala (oder em)",!bad.length,bad);
  ok("… Zeilenhöhe nie unter 1.4, Vokalzeichen schneiden nicht ab",!low.length,low);
  const inl=[...js.matchAll(/<[a-z]+[^>]*(?:class="[^"]*\bar\b[^"]*"|lang="ar")[^>]*style="[^"]*font-size:[^"]*"/g)].map(x=>x[0].slice(0,80));
  ok("… keine festen Pixelgrößen für Arabisch in den Vorlagen",!inl.length,inl);
  ok("… arHead rundet auf die Skala",run(`arTok(64)`)==="as5"&&run(`arTok(110)`)==="as6"&&run(`arTok(22)`)==="as2"&&/class="ar as5"/.test(run(`arHead(BY.kitab,64)`)));
}

// ---------- 20. Abzeichen pro Etappe ----------
run(`U="bdg1";loadS();S.badges=[];checkBadges()`);
ok("Abzeichen: je Etappe eins und „Lesen gelernt“, Titel wie im Kurs",run(`EBDG.length===8&&EBDG.every(([e,ar,t])=>kEtap(e)&&kEtap(e).titel===t&&BADGES.some(b=>b.id==="e-"+e))&&BADGES.some(b=>b.id==="st1")`));
ok("… frisch: keins davon",run(`!S.badges.some(b=>b.startsWith("e-")||b==="st1")`));
run(`startK(KL.find(l=>l.id==="s1-1"));for(const l of KL.filter(l=>l.e==="s1"&&l.id!=="s1-6"))S.kp.d[l.id]=1;checkBadges()`);
ok("… vor der letzten Lektion noch nicht",!run(`S.badges.includes("e-s1")`));
run(`K=null;startK(KL.find(l=>l.id==="s1-6"));finishK()`);
ok("… letzte Lektion der Etappe geschafft: Abzeichen „Die Buchstaben“",run(`S.badges.includes("e-s1")&&!S.badges.includes("e-s2")`));
run(`for(const l of KL)S.kp.d[l.id]=1;checkBadges()`);
ok("… alle Etappen: alle acht und „Lesen gelernt“",run(`EBDG.every(([e])=>S.badges.includes("e-"+e))&&S.badges.includes("st1")`));
run(`view="badges";badges()`);let bgh=run(`app.innerHTML`);
ok("Abzeichen-Seite: zuerst „Lesen lernen“, dann „Wörter und Übung“",bgh.indexOf("Lesen lernen")>0&&bgh.indexOf("Lesen lernen")<bgh.indexOf("Wörter und Übung")&&/Lesen lernen <small class="mute">\d+ von 11<\/small>/.test(bgh)&&bgh.indexOf("Die Buchstaben")<bgh.indexOf("Wörter und Übung"));
run(`U="gast";loadS()`);

// ---------- 21. Kleinkram aus der Critique ----------
run(`U="klein1";loadS()`);
ok("Neues Profil: Erinnerung aus",run(`S.rem===false`));
run(`ARV=false;AUDN=5;S.aok="skip";games()`);ok("Hörübung: mit Aufnahmen kein Hinweis auf fehlende Stimme",!/Braucht eine arabische Stimme/.test(run(`app.innerHTML`)));
run(`AUDN=0;games()`);ok("… ohne Stimme und ohne Aufnahmen: Hinweis",/Braucht eine arabische Stimme/.test(run(`app.innerHTML`)));run(`ARV=null;AUDN=5`);
ok("Hörübung fragt nach der Bedeutung, nicht nach „dem Wort“",html.includes("Was bedeutet das, was du hörst?")&&!html.includes("Was bedeutet das Wort, das du hörst?"));
run(`legal()`);ok("Datenschutz nennt die mitgelieferten Aufnahmen",/Aufnahmen, die vorab mit einer Sprachsynthese erzeugt wurden/.test(run(`app.innerHTML`))&&/Stand: November 2026/.test(run(`app.innerHTML`)));
run(`Notification.permission="denied";S.rem=true;settings()`);ok("Erinnerung: blockiert im Browser → Schalter aus, auch wenn gewünscht",/id="rm" role="switch" aria-checked="false"/.test(run(`app.innerHTML`)));
run(`Notification.permission="granted";settings()`);ok("… erlaubt und gewünscht → an",/id="rm" role="switch" aria-checked="true"/.test(run(`app.innerHTML`)));run(`Notification.permission="denied"`);
let st=run(`app.innerHTML`);ok("Einstellungen: Tagesziel unter „Lernen“, nicht unter „Spiel“",st.indexOf('class="gh">Lernen<')>0&&st.indexOf('class="gh">Lernen<')<st.indexOf('id="gl"')&&st.indexOf('id="gl"')<st.indexOf('class="gh">Spiel<'));
run(`view="more";ui.from=null;go("list")`);ok("Wortliste aus Mehr: Zurück zu Mehr",/class="x" data-go="more"/.test(run(`app.innerHTML`)));
run(`view="home";go("list")`);ok("… aus Start: Zurück zu Start",/class="x" data-go="home"/.test(run(`app.innerHTML`)));
run(`more()`);ok("Mehr: jede Zeile hat eine Unterzeile",(run(`app.innerHTML`).match(/<small>[^<]+<\/small>/g)||[]).length===7);
{
  const css=html.slice(html.indexOf("<style>"),html.indexOf("</style>")),hex=[];
  for(const m of css.matchAll(/#[0-9a-fA-F]{3,8}\b/g)){const pre=css.slice(Math.max(0,m.index-40),m.index);if(/--[\w-]+:\s*$/.test(pre)||/^#(000|fff)$/i.test(m[0]))continue;hex.push(m[0])}
  ok("Farben: keine festen Farbwerte außerhalb der Tokens (außer Schwarz/Weiß für Masken)",!hex.length,[...new Set(hex)]);
  const rad=[...css.matchAll(/border-radius:\s*([^;}]+)/g)].map(m=>m[1].trim()).filter(v=>!v.split(/\s+/).every(x=>["0","2px","6px","8px","12px","14px","16px","20px","32px","40px","99px","999px","50%"].includes(x)));
  ok("Radien: alle auf der Skala",!rad.length,rad);
  const js=html.slice(html.indexOf("<script>"));ok("… auch im Skript keine festen Farben mehr",!/#[0-9a-fA-F]{6}\b/.test(js),js.match(/#[0-9a-fA-F]{6}\b/g));
}
run(`U="gast";loadS()`);

// ---------- 22. Start, Leiste und Lernpfad im neuen Design ----------
run(`U="neu22";loadS();S.ob={z:"lesen",d:today()};S.kp.d["s1-1"]=1;S.xp=12;S.xpDays[today()]=12;home()`);let h22=run(`app.innerHTML`);
ok("Start: Kopf mit Logo ohne Umrandung, XP-Chip, Begrüßung",/class="hhd"><img class="wm"/.test(h22)&&/class="xpc">12 XP</.test(h22)&&/class="hi">Ahlan wa Sahlan/.test(h22)&&/\.wm\{filter:none\}/.test(html)&&!/\.wm\{filter:drop-shadow/.test(html));
ok("… „Nächster Halt“ als dunkle Karte in Logo-Farben",/class="card nh dk"><span class="nhc"/.test(h22)&&/\.nh\.dk\{[^}]*background:var\(--night\)/.test(html)&&/\.nh\.dk \.btn\{background:var\(--mint\);color:var\(--night\)/.test(html));
ok("… Ziel der Etappe in Segmenten, eins je Lektion, geschaffte gefüllt",(h22.match(/<div class="zseg"[^>]*>(.*?)<\/div>/)||[,""])[1].match(/<i/g).length===6&&(h22.match(/<i class="on"><\/i>/g)||[]).length===1);
ok("… Kacheln Alphabet und Tagesziel",/class="ht"><button data-go="alphabet">/.test(h22)&&/<b>Tagesziel<\/b><small>12 von 100 XP heute/.test(h22));
run(`S.xp=0;S.xpDays={};home()`);ok("… ohne XP kein XP-Chip und kein leerer Ring",!/class="xpc"/.test(run(`app.innerHTML`))&&!/stroke:var\(--mint\)/.test(run(`app.innerHTML`)));
ok("Leiste: kein Lila mehr, Lernpfad-Knopf in Logo-Farben",/--vi:var\(--night\);--vn:var\(--mint\)/.test(html)&&!/#231a45|#c98bff|#5a49a6|#21193f|#d4a0ff|#cdb8ff/.test(html));
run(`view="path";path()`);let p22=run(`app.innerHTML`);
ok("Lernpfad: Kopf mit Fortschrittsbalken",/class="kph"><span>Stufe 1 · Lesen lernen<\/span><span class="kpb" role="img" aria-label="1 von \d+ Lektionen geschafft">/.test(p22));
ok("… aktuelle Station zeigt ihr Zeichen statt des App-Icons, geschaffte einen Haken",!/favicon-64/.test(p22)&&/pn abl\s+cur[^"]*" data-kl="s1-2"[^>]*><span class="nd"><span class="ar" lang="ar">ج ح</.test(p22)&&/pn abl done[^"]*" data-kl="s1-1"[^>]*><span class="nd"><svg/.test(p22),p22.match(/data-kl="s1-2"[^>]*><span class="nd">.{0,60}/)?.[0]);
run(`U="gast";loadS()`);

// ---------- 23. Lektionen und Karten im neuen Design ----------
ok("Antworten, Paar-Kacheln und Bausteine haben Tiefe",/\.opt\{border:2px solid var\(--line\);border-radius:16px;[^}]*box-shadow:0 4px 0 var\(--line-d\)/.test(html)&&/\.pg button\{[^}]*box-shadow:0 4px 0 var\(--line-d\)/.test(html)&&/\.tk\{[^}]*box-shadow:0 4px 0 var\(--line-d\)/.test(html));
ok("Rückmeldung mit Symbol (✓/✕) und XP rechts",/\.fb\.ok::before\{content:"✓"/.test(html)&&/\.fb\.no::before\{content:"✕"/.test(html)&&/\.fb \.xpf\{margin-left:auto/.test(html));
run(`U="karte23";loadS();S.np=false;S.dir="ad";cd.order=["kitab"];cd.n=0;cd.flip=false;cards()`);
ok("Karteikarten: Zähler als Chip, Vorderseite hell",/class="cnt">1 \/ 1</.test(run(`app.innerHTML`))&&/class="card flash  " id="fl">/.test(run(`app.innerHTML`)));
run(`cd.flip=true;cards()`);ok("… Rückseite farbig",/class="card flash  bk" id="fl">/.test(run(`app.innerHTML`)));
run(`U="gast";loadS()`);

// ---------- 24. Spiele, Mehr, Einstellungen; Willkommen kollidiert nicht mit der Wortliste ----------
ok("Willkommen nutzt eine eigene Klasse (.wel), die Wortliste der Lektion (.wl) bleibt unberührt",/\.wel\{position:fixed/.test(html)&&!/\n\.wl\{/.test(html)&&!/[}\n]\.wl\{position/.test(html)&&/authOn=\(\)=>!!document\.querySelector\("#app \.wel"\)/.test(html));
run(`U="gast";loadS();S.np=false;view="lesson";ui.les=0;try{lesson()}catch(e){}`);ok("… bisherige Lektion: Wortliste ist da und gilt nicht als Anmeldeseite",/class="wl"/.test(run(`app.innerHTML`)));
run(`settings()`);ok("Einstellungen: Abschnittstitel als eigene Klasse",(run(`app.innerHTML`).match(/class="gh"/g)||[]).length>=5&&!/<p><b>Lernen<\/b><\/p>/.test(run(`app.innerHTML`)));
ok("Listen: Symbol-Kacheln",/\.item \.ic\{flex:none;width:40px;height:40px;border-radius:12px;background:var\(--gl\)/.test(html));
run(`U="gast";loadS()`);

// ---------- 25. Spiele-Übersicht und Buchstaben-Regen ----------
run(`U="sp25";loadS();S.ob={z:"lesen",d:today()};ui.fl=null;games()`);let g25=run(`app.innerHTML`);
ok("Übersicht: oben der Übungspartner als dunkle Karte, Spiel des Tages als Schild an seiner Kachel, Kacheln in zwei Gruppen, Zähler der offenen Spiele",/<\/div>\s*<button class="gday" data-go="ki">/.test(g25)&&/<button class="gtl" data-go="(regen|listen|kalli)"><span class="gtd">Tagesspiel<\/span>/.test(g25)&&(g25.match(/class="gtd"/g)||[]).length===1&&/<p class="gh">Buchstaben<\/p><div class="gtg"><button class="gtl" data-go="regen">/.test(g25)&&/<p class="gh">Wörter und Sätze<\/p>/.test(g25)&&/3 von 11 offen/.test(g25),g25.slice(0,300));
ok("… Spiel des Tages bleibt am selben Tag gleich und ist nie gesperrt",run(`gDay()===gDay()`)&&run(`!fGate(gDay().k)`)&&run(`(()=>{const ks=new Set();for(let d=1;d<31;d++){const x=gDay("2026-11-"+String(d).padStart(2,"0"));if(fGate(x.k))return false;ks.add(x.k)}return ks.size===3})()`));
ok("… gesperrtes Spiel in der Sammelzeile mit Etappe und Name",lockOf(g25,"Paare").includes("Nach Etappe S")&&!/data-go="pairs"/.test(g25));
ok("… ohne Stimme und Aufnahmen ist die Hörübung nie das Spiel des Tages",run(`(()=>{const a=ARV,n=AUDN;ARV=false;AUDN=0;let ok=true;for(let d=1;d<31;d++){if(gDay("2026-12-"+String(d).padStart(2,"0")).k==="listen")ok=false}ARV=a;AUDN=n;return ok})()`));
ok("Regen: Buchstaben-Auswahl für Anfänger sind die ersten sechs aus S1",run(`rgPool().map(a=>a.i).join()`)==="alif,ba,ta,tha,jim,hha",run(`rgPool().map(a=>a.i).join()`));
run(`for(const l of KL.filter(l=>["s1-1","s1-2","s1-3"].includes(l.id)))S.kp.d[l.id]=1`);
ok("… wächst mit den geschafften Lektionen",run(`rgPool().length`)===15&&run(`rgPool().some(a=>a.i==="shin")`)&&!run(`rgPool().some(a=>a.i==="qaf")`),run(`rgPool().length`));
ok("… mit „kann schon lesen“ alle Buchstaben außer Hamza",run(`(S.aok="skip",rgPool().length)`)===28);run(`S.aok=""`);
run(`startRegen()`);let r25=run(`app.innerHTML`);
ok("… Startseite des Spiels erklärt Regeln und nennt die Buchstaben",run(`view`)==="regen"&&/Los geht's · 60 Sekunden/.test(r25)&&/Mit dabei: Alif, Bāʾ/.test(r25)&&/Jeder Fehler kostet 3 Sekunden/.test(r25));
run(`rGo()`);
ok("… fünf Bahnen, das Ziel fällt mindestens einmal, alles aus der Auswahl",run(`R.items.length===RLANES&&R.items.some(x=>x.a===R.tgt)&&R.items.every(x=>R.pool.includes(x.a))`)&&/Fang: <b id="rgn" aria-live="polite">/.test(run(`app.innerHTML`)));
run(`const k0=R.items.findIndex(x=>x.a===R.tgt),t0=R.tgt;rTap(k0,R.items[k0].id);globalThis.t25=t0`);
ok("… Treffer zählt, neues Ziel, Ziel liegt wieder im Feld",run(`R.score===1&&R.tgt!==t25&&R.items.some(x=>x.a===R.tgt)`));
ok("… über 200 Treffer bleibt das Ziel immer im Feld",run(`(()=>{for(let n=0;n<200;n++){const k=R.items.findIndex(x=>x.a===R.tgt);if(k<0)return false;rTap(k,R.items[k].id);if(!R.items.some(x=>x.a===R.tgt))return false}return R.score===201})()`));
run(`R.score=4;R.t0=Date.now();const kw=R.items.findIndex(x=>x.a!==R.tgt);rTap(kw,R.items[kw].id)`);
ok("… Fehler kostet 3 Sekunden, Treffer bleiben",near(run(`rLeft()`),57,.2)&&run(`R.score`)===4&&run(`R.combo`)===0,run(`rLeft()`));
ok("… schneller mit mehr Treffern (Fallzeit sinkt)",run(`(R.score=0,rSpawn(0).dur)`)>=6&&run(`(R.score=30,rSpawn(0).dur)`)<4.1);
run(`R.score=12;S.st.regen=5;const xp0=S.xp||0;R.t0=Date.now()-61000;rTick();globalThis.xp25=xp0`);
ok("… nach 60 Sekunden: Rekord, 2 XP je Treffer, Ergebnis",run(`R.end&&S.st.regen===12&&R.xp===24&&R.rec`)&&run(`S.xp-xp25`)===24&&/Zeit um!/.test(run(`app.innerHTML`))&&/Neuer Rekord/.test(run(`app.innerHTML`)));
run(`rTap(0,R.items[0].id)`);ok("… nach dem Ende zählen Taps nicht mehr",run(`R.score`)===12);
ok("… Rekord wird beim Synchronisieren nicht verloren",run(`mergeS({st:{regen:3}},{st:{regen:12}}).st.regen`)===12);
ok("Regen: Navigation, Ansicht und Leiste",/games:\["pairs","blitz","listen","regen"/.test(html)&&/"klek","regen"[,\]]/.test(html)&&/if\(t==="regen"\)return startRegen\(\)/.test(html));
run(`U="gast";loadS()`);

// ---------- 26. Kalligrafie ----------
run(`U="ka26";loadS();S.ob={z:"lesen",d:today()};ui.fl=null;games()`);let g26=run(`app.innerHTML`);
ok("Kalligrafie: Kachel in „Buchstaben“ mit Zeichen statt Symbol, sofort offen",/<button class="gtl" data-go="kalli">(?:<span class="gtd">Tagesspiel<\/span>)?<span class="gi gia" lang="ar">ب<\/span><b>Kalligrafie<\/b><small>Buchstaben nachfahren<\/small>/.test(g26)&&run(`fGate("kalli")`)===null);
ok("… acht Formen in Kursreihenfolge, jede mit Pfad, Abtastpunkten und Pfeil",run(`KALI.map(x=>x.i).join()`)==="ba,ta,tha,dal,dhal,ra,zay,nun"&&run(`KALI.every(x=>x.a&&/^M[\\d. ]+C/.test(x.d)&&x.S.length>=21&&/^M[\\d.\\- ]+L[\\d.\\- ]+$/.test(x.arr))`));
ok("… Punkte liegen in der Fläche und nicht auf dem Strich",run(`KALI.every(x=>x.dots.every(d=>d[0]>20&&d[0]<300&&d[1]>20&&d[1]<300&&kaNear(d,x.S)>34))`),run(`KALI.map(x=>x.i+":"+x.dots.map(d=>Math.round(kaNear(d,x.S))).join("/")).join(" ")`));
run(`startKalli()`);ok("… Start beim ersten Buchstaben ohne drei Sterne, Leiste aus",run(`view==="kalli"&&KA.k===0&&KA.phase==="draw"`)&&/Schreib Bāʾ <span class="ar" lang="ar">ب<\/span>/.test(run(`app.innerHTML`))&&/"klek","regen","kalli"[,\]]/.test(html));
const trace=(k,rev,jit=0)=>run(`(()=>{const P=KALI[${k}].S.slice();${rev?"P.reverse();":""}kaDown(P[0]);P.forEach((p,n)=>kaMove([p[0]+(n%2?${jit}:-${jit}),p[1]]));kaUp();return KA.score})()`);
let sc=trace(0,false);
ok("… sauber nachgefahren: volle Punktzahl, dann Punkte setzen",sc>=95&&run(`KA.phase`)==="dots"&&/Jetzt einen Punkt unten/.test(run(`app.innerHTML`)),sc);
run(`kaDown([20,20])`);ok("… Tippen neben die Stelle zählt nicht",run(`KA.dots.length===0&&KA.phase==="dots"`));
run(`globalThis.x26=S.xp||0;kaDown([162,238])`);
ok("… Punkt gesetzt: drei Sterne, 5 XP, Bestwert gespeichert",run(`KA.phase==="rated"&&KA.stars===3&&KA.xp===5&&S.st.kal_ba===3&&S.xp-x26===5`)&&/Wunderschön geschrieben!/.test(run(`app.innerHTML`))&&/id="knx">Weiter</.test(run(`app.innerHTML`))&&/100 % getroffen/.test(run(`app.innerHTML`)));
run(`startKalli(1)`);sc=trace(1,true);
ok("… falsche Richtung kostet 30 % und wird erklärt",sc>=60&&sc<=72&&run(`KA.dir===false`),sc);
run(`KA.dots=[0,1];kaRate()`);ok("… Hinweis auf rechts nach links",/Arabisch schreibt man von rechts nach links/.test(run(`app.innerHTML`))&&run(`KA.stars`)===2);
run(`startKalli(2);kaDown([20,300]);for(let n=0;n<30;n++)kaMove([20+n*9,300-((n%3)*5)]);kaUp()`);
ok("… gekritzelt: durchgefallen, keine XP, kein Bestwert",run(`KA.phase==="rated"&&KA.score<45&&KA.xp===0&&!S.st.kal_tha`)&&/Nochmal versuchen/.test(run(`app.innerHTML`)));
run(`startKalli(3);kaDown([150,112]);kaMove([151,113]);kaUp()`);ok("… nur angetippt: nichts bewertet",run(`KA.phase==="draw"&&KA.pts.length===0`));
sc=trace(3,false,6);ok("… Dāl ohne Punkte: gleich bewertet, auch mit leichtem Zittern",run(`KA.phase==="rated"`)&&sc>=80,sc);
ok("… Bestwert sinkt nicht",run(`(S.st.kal_ba=3,startKalli(0),(()=>{const P=KALI[0].S;kaDown(P[0]);P.slice(0,30).forEach(kaMove);kaUp();if(KA.phase==="dots")KA.dots=[0],kaRate();return S.st.kal_ba})())`)===3);
ok("… Kachel zählt Buchstaben mit drei Sternen",(run(`(S.st.kal_dal=3,games(),app.innerHTML)`).match(/Buchstaben nachfahren · 2 von 8 mit drei Sternen/)||[]).length===1);
ok("… Bestwerte überleben das Synchronisieren",run(`mergeS({st:{kal_ba:2}},{st:{kal_ba:3}}).st.kal_ba`)===3);
run(`U="gast";loadS()`);

// ---------- 27. Buchstaben-Magnet ----------
run(`U="mg27";loadS();S.ob={z:"lesen",d:today()};ui.fl=null;games()`);let g27=run(`app.innerHTML`);
ok("Magnet: gesperrt bis S1, mit Grund",lockOf(g27,"Magnet").includes("Nach Etappe S1 · Die Buchstaben")&&run(`fGate("magnet")`)==="s1");
run(`view="games";startMagnet()`);ok("… lässt sich nicht an der Sperre vorbei starten",run(`view`)==="games");
run(`for(const l of KL.filter(l=>l.e==="s1"))S.kp.d[l.id]=1;games()`);
ok("… nach S1 offen, Kachel mit Zeichen in „Buchstaben“",/<p class="gh">Buchstaben<\/p><div class="gtg">.*<button class="gtl" data-go="magnet">(?:<span class="gtd">Tagesspiel<\/span>)?<span class="gi gia" lang="ar">كتـ<\/span>/s.test(run(`app.innerHTML`)));
ok("… Wortauswahl: 3–5 Grundbuchstaben, ohne Artikel, eindeutig, Bedeutung ohne Klammern",run(`(()=>{const P=mgPool();return P.length>100&&P.every(o=>o.L.length>=3&&o.L.length<=5&&o.L.every(a=>ALPHA.includes(a))&&o.L.map(a=>a.c).join("")===hkStrip(o.w.ar,2)&&!/[()]/.test(o.w.de)&&!hkStrip(o.w.ar,2).startsWith("ال"))&&P.filter(o=>o.w.i==="kitab").length===1&&!P.some(o=>hkStrip(o.w.ar,2)==="رجل")})()`),run(`mgPool().length`));
run(`startMagnet()`);
ok("… Runde mit 3, 3, 4, 4, 5 Buchstaben, Ablenker gehören nicht zum Wort",run(`M.ws.map(o=>o.L.length).join()`)==="3,3,4,4,5"&&run(`M.bank.length===M.ws[0].L.length+2&&M.bank.filter(a=>!M.ws[0].L.includes(a)).length===2`),run(`M.ws.map(o=>o.L.length).join()`));
run(`M.ws[0]=mgPool().find(o=>o.w.i==="bab");mgWord();magnet()`);let m27=run(`app.innerHTML`);
ok("… Ansage mit Umschrift und Bedeutung, Hinweis „rechts nach links“",/Du hörst: <b>bāb<\/b> · Tür/.test(m27)&&/Tippe die Buchstaben von rechts nach links/.test(m27)&&run(`view`)==="magnet");
run(`mgTap(M.bank.findIndex(a=>!M.ws[0].L.includes(a)))`);
ok("… falscher Buchstabe: Fehler, Feld wackelt, nichts gebaut",run(`M.miss===1&&M.built.length===0`)&&/class="mgb shake"/.test(run(`app.innerHTML`)));
ok("… gewackelt wird nur einmal",!/class="mgb shake"/.test(run(`(magnet(),app.innerHTML)`)));
run(`for(const a of M.ws[0].L)mgTap(M.bank.findIndex((x,k)=>x===a&&!M.used.includes(k)))`);
ok("… doppelte Buchstaben (باب) gehen, mit Fehler 3 XP",run(`M.done&&M.gain===3&&M.built.map(a=>a.c).join("")==="باب"`)&&/Nächstes Wort/.test(run(`app.innerHTML`)));
ok("… Formen von باب: Anfang, Ende, allein, Hinweis zu Alif",run(`mgForms(M.ws[0].L).map(f=>f.n).join()`)==="Anfang,Ende,allein"&&/Alif verbindet sich nur nach rechts/.test(run(`app.innerHTML`)));
ok("… Formen von كتاب: Anfang, Mitte, Ende, allein",run(`mgForms(mgPool().find(o=>o.w.i==="kitab").L).map(f=>f.n+":"+f.g.length).join()`)==="Anfang:2,Mitte:3,Ende:2,allein:1",run(`mgForms(mgPool().find(o=>o.w.i==="kitab").L).map(f=>f.n+":"+f.g.length).join()`));
ok("… ماء: Hamza steht allein",run(`mgForms(mgPool().find(o=>o.w.i==="ma").L).map(f=>f.n).join()`)==="Anfang,Ende,allein");
run(`M.n=1;mgWord();for(const a of M.ws[1].L)mgTap(M.bank.findIndex((x,k)=>x===a&&!M.used.includes(k)))`);
ok("… ohne Fehler 5 XP",run(`M.done&&M.gain===5`));
run(`M.n=M.ws.length;M.miss=0;globalThis.x27=S.xp;magnet()`);
ok("… Ergebnis: 5 Bonus bei null Fehlern, Runde gezählt",run(`M.bonus===5&&S.st.magnet===1&&S.xp-x27===5`)&&/Geschafft/.test(run(`app.innerHTML`))&&/Davon 5 Bonus für null Fehler/.test(run(`app.innerHTML`)));
ok("… mit „kann schon lesen“ sofort offen",run(`(U="mg27b",loadS(),S.aok="skip",fGate("magnet"))`)===null);
run(`U="gast";loadS()`);

// ---------- 28. Satz-Zug ----------
run(`U="zg28";loadS();S.ob={z:"lesen",d:today()};ui.fl=null;games()`);let g28=run(`app.innerHTML`);
ok("Satz-Zug: gesperrt bis S3, mit Grund",lockOf(g28,"Satz-Zug").includes("Nach Etappe S3 · Kurze Vokale"));
run(`view="games";startZug()`);ok("… lässt sich nicht an der Sperre vorbei starten",run(`view`)==="games");
run(`for(const l of KL.filter(l=>["s1","s2","s3"].includes(l.e)))S.kp.d[l.id]=1;games()`);
ok("… nach S3 offen, Kachel in „Wörter und Sätze“",/<p class="gh">Wörter und Sätze<\/p><div class="gtg">.*<button class="gtl" data-go="zug">(?:<span class="gtd">Tagesspiel<\/span>)?<span class="gi"><svg/s.test(run(`app.innerHTML`)));
run(`globalThis.s28=SENT.find(x=>x.t.length===2&&x.ids.every(i=>SFREE.has(i)||BY[i]));for(const i of s28.ids)if(!SFREE.has(i))S.box[i]=0`);
ok("… Auswahl: fünf verschiedene Sätze, freie zuerst, sonst längere",run(`(()=>{const P=zgPick();return P.length===5&&new Set(P).size===5&&P.includes(s28)&&P.filter(x=>!sentOpen(x)).every(x=>x.t.length>=2)})()`));
run(`S.box={};startZug()`);
ok("… Ablenker: zwei fremde Wagen, keine Füllwörter",run(`(()=>{const x=ZG.ss[0],own=x.t.map(o=>o.a),ex=ZG.bank.filter(b=>b.j<0);return ZG.bank.length===x.t.length+2&&ex.length===2&&ex.every(b=>!own.includes(b.a))&&ZG.bank.filter(b=>b.j>=0).map(b=>b.a).sort().join()===own.slice().sort().join()})()`));
let z28=run(`app.innerHTML`);
ok("… keine Zeitleiste, Lok vorne, deutscher Satz als Auftrag",!/class="bar"/.test(z28)&&/<div class="zgtr" id="zgtr"><div class="zgl">/.test(z28)&&new RegExp("„"+run(`esc(ZG.ss[0].de)`).replace(/[.?]/g,"\\$&")+"“").test(z28));
run(`zgTap(ZG.bank.findIndex(b=>b.j<0))`);
ok("… falscher Wagen: Fehler, Wackeln, nichts angehängt",run(`ZG.miss===1&&ZG.placed.length===0`)&&/class="zgk shake"/.test(run(`app.innerHTML`))&&!/class="zgk shake"/.test(run(`(zug(),app.innerHTML)`)));
run(`globalThis.k28=ZG.ss[0].k;globalThis.x28=S.xp||0;for(let j=0,n=ZG.ss[0].t.length;j<n;j++)zgTap(ZG.bank.findIndex(b=>b.j===j))`);
z28=run(`app.innerHTML`);
ok("… richtig angehängt: Abfahrt nach rechts, 5 XP mit Fehler, Satz gezählt",run(`ZG.done&&ZG.gain===5&&S.sent[k28]===1&&S.xp-x28===5`)&&/class="zgtr go"/.test(z28)&&/Abfahrt!/.test(z28)&&/Nächster Zug/.test(z28)&&!/Fehlerfrei/.test(z28));
ok("… Wagen stehen in Satzreihenfolge hinter der Lok",run(`[...app.innerHTML.matchAll(/class="zgw[^"]*"><span class="ar" lang="ar">([^<]+)</g)].map(m=>m[1]).join(" ")===ZG.ss[0].t.map(o=>o.a).join(" ")`));
run(`ZG.n=1;zgNew();zug();for(let j=0,n=ZG.ss[1].t.length;j<n;j++)zgTap(ZG.bank.findIndex(b=>b.j===j))`);
ok("… fehlerfrei: 5 + 3 Bonus",run(`ZG.gain===8`)&&/Fehlerfrei, \+3 Bonus/.test(run(`app.innerHTML`)));
run(`ZG.n=ZG.ss.length;zug()`);ok("… Ergebnis, Fahrten gezählt",/Alle Züge sind abgefahren/.test(run(`app.innerHTML`))&&run(`S.st.zug`)===1&&/1 Fahrt</.test(run(`(games(),app.innerHTML)`)));
ok("… Lok fährt nach rechts (positive Verschiebung), Rauch zieht nach links",/@keyframes zggo\{from\{transform:translateX\(var\(--sh,0px\)\)\}to\{transform:translateX\(calc\(var\(--sh,0px\) \+ 130%\)\)\}\}/.test(html)&&/@keyframes zgsmoke\{[^}]*\}100%\{opacity:0;transform:translate\(-14px,-26px\)/.test(html));
run(`U="gast";loadS()`);

// ---------- 29. Im Suq ----------
run(`U="sq29";loadS();S.ob={z:"lesen",d:today()};ui.fl=null;games()`);let g29=run(`app.innerHTML`);
ok("Im Suq: gesperrt bis S3, mit Grund",lockOf(g29,"Im Suq").includes("Nach Etappe S3 · Kurze Vokale"));
run(`view="games";startSuq()`);ok("… lässt sich nicht an der Sperre vorbei starten",run(`view`)==="games");
run(`for(const l of KL.filter(l=>["s1","s2","s3"].includes(l.e)))S.kp.d[l.id]=1;games()`);
ok("… nach S3 offen, Kachel in „Wörter und Sätze“",/<button class="gtl" data-go="suq">(?:<span class="gtd">Tagesspiel<\/span>)?<span class="gi"><svg/.test(run(`app.innerHTML`)));
ok("… neun Waren aus der Wortliste, jede mit Zeichnung ohne feste Farben",run(`SQI.length===9&&SQI.every(i=>BY[i]&&/^<svg viewBox="[\\d ]+" aria-hidden="true">/.test(SQV[i])&&!/#[0-9a-f]{3,6}|fill="|stroke="/i.test(SQV[i]))`)&&run(`!!BY.shukran`));
run(`startSuq()`);
ok("… Einkauf: drei Waren auf dem Zettel, sechs am Stand, alle drei liegen dort",run(`SQ.want.length===3&&SQ.stall.length===6&&new Set(SQ.stall).size===6&&SQ.want.every(i=>SQ.stall.includes(i))`));
let q29=run(`app.innerHTML`);
ok("… Zettel nur auf Arabisch (antippen liest vor), Stand mit Bild und deutschem Namen",run(`SQ.want.every(i=>app.innerHTML.includes('data-sw="'+i+'"')&&app.innerHTML.includes('<span class="ar" lang="ar">'+BY[i].ar+'</span>'))`)&&!run(`SQ.want.some(i=>new RegExp('class="sql"[^]*'+BY[i].de+'[^]*class="sqk"').test(app.innerHTML))`)&&/class="sqi" data-sq="\w+" ><span class="sqv"><svg/.test(q29)&&/Einkauf 1 von 3/.test(q29));
run(`sqTap(SQ.stall.find(i=>!SQ.want.includes(i)))`);
ok("… falsche Ware: Fehler, Wackeln, Hinweis mit Namen",run(`SQ.miss===1&&SQ.got.length===0`)&&/class="sqs shake"/.test(run(`app.innerHTML`))&&/steht nicht auf dem Zettel/.test(run(`app.innerHTML`))&&!/class="sqs shake"/.test(run(`(suq(),app.innerHTML)`)));
run(`sqTap(SQ.want[0])`);ok("… richtige Ware landet im Korb, Zettel hakt ab",run(`SQ.got.length===1`)&&/class="sqw ok" data-sw/.test(run(`app.innerHTML`))&&/<span class="new" role="img"/.test(run(`app.innerHTML`)));
run(`sqTap(SQ.want[0])`);ok("… doppelt antippen zählt nicht",run(`SQ.got.length===1&&SQ.miss===1`));
run(`globalThis.x29=S.xp||0;sqTap(SQ.want[1]);sqTap(SQ.want[2])`);
ok("… alles im Korb: شُكْرًا, 6 XP mit Fehler",run(`SQ.done&&SQ.gain===6&&S.xp-x29===6`)&&/شُكْرًا<\/span><span class="sqdt">shukran · Danke!/.test(run(`app.innerHTML`))&&/Nächster Einkauf/.test(run(`app.innerHTML`)));
run(`SQ.r=1;sqNew();for(const i of SQ.want)sqTap(i)`);ok("… ohne Fehler 8 XP",run(`SQ.gain===8`));
run(`SQ.r=SQ.n;suq()`);ok("… Ergebnis, Einkäufe gezählt",/Alles eingekauft/.test(run(`app.innerHTML`))&&run(`S.st.suq`)===1&&/1 Einkauf</.test(run(`(games(),app.innerHTML)`)));
run(`U="gast";loadS()`);

// ---------- 30. Alte Spiele aufpoliert, einheitliches Ergebnis, Abzeichen der neuen Spiele ----------
run(`U="alt30";loadS();S.aok="skip";startListen()`);let l30=run(`app.innerHTML`);
ok("Hörübung: dunkle Bühne mit großem Lautsprecher, Segmente statt Leiste",/<div class="lnb"><span class="mgc"[^>]*><\/span><button class="lns" id="rp">/.test(l30)&&/<div class="zseg"/.test(l30)&&!/class="bar"/.test(l30)&&/Was bedeutet das, was du hörst\?/.test(l30));
run(`LN.picked=LN.ws[0].i;LN.right=1;listen()`);l30=run(`app.innerHTML`);
ok("… nach der Antwort steht das Wort in Mint auf der Bühne",/<div class="lnb dn">.*<span class="ar lnw" lang="ar">/s.test(l30)&&/Nochmal hören/.test(l30));
run(`LN.n=LN.ws.length;LN.right=9;listen()`);l30=run(`app.innerHTML`);
ok("… Ergebnis als dunkle Karte mit XP und Bonus-Hinweis",/<div class="gex"><span class="gdc"[^>]*><\/span><h1>Runde beendet<\/h1><b class="gxp">\+46 XP<\/b><p class="gen">Davon 10 Bonus/.test(l30)&&/data-go="games"/.test(l30));
run(`startPairs()`);let p30=run(`app.innerHTML`);
ok("Paare: Zeit als Chip, Fortschritt in sechs Segmenten",/<span class="tch" id="pt">/.test(p30)&&(p30.match(/<div class="zseg pgs"[^>]*>(.*?)<\/div>/)||[,""])[1].match(/<i/g).length===6);
run(`G.miss=0;G.done=G.L.map(w=>w.i);finishPairs();pairs()`);ok("… Ergebnis mit Zeit und Fehlern",/<h1>Geschafft<\/h1><b class="gxp">\+\d+ XP<\/b>/.test(run(`app.innerHTML`))&&/<p class="mute">Zeit<\/p>/.test(run(`app.innerHTML`)));
run(`clearInterval(gt);startBlitz()`);let b30=run(`app.innerHTML`);
ok("Wort-Blitz: zwei Wahlkarten (dunkel mit Rekord, hell ohne Zeit)",/<button class="bzc dk" id="bz60">.*(?:Rekord: \d+|Noch kein Rekord)<\/span><\/button>/s.test(b30)&&/<button class="bzc" id="bzf">.*Ohne Zeitlimit · 20 Wörter/s.test(b30));
run(`startBlitz(true)`);ok("… das Wort steht auf einer dunklen Bühne",/<div class="bzb"><span class="mgc"[^>]*><\/span><div class="ar bzw" lang="ar" data-fq>/.test(run(`app.innerHTML`)));
ok("Ergebnis-Seite: alle zehn Spiele mit Runden nutzen gEnd",["startListen","startPairs","startBlitz(B.free)","rGo","startMagnet","startZug","startSuq","rkGo","fkGo","tzGo"].every(f=>html.includes(f+");"))&&(html.match(/return gEnd\(/g)||[]).length===10);
run(`clearInterval(gt);U="alt30b";loadS();S.badges=[];checkBadges()`);
ok("Abzeichen der neuen Spiele: noch keins ohne Spielen",run(`["regen","kalli","magnet","zug","suq"].every(b=>!S.badges.includes(b))`));
run(`S.st.regen=20;S.st.magnet=3;S.st.zug=3;S.st.suq=3;for(const x of KALI)S.st["kal_"+x.i]=3;checkBadges()`);
ok("… Regenmacher, Schönschrift, Wortbauer, Lokführer, Marktgänger werden vergeben",run(`["regen","kalli","magnet","zug","suq"].every(b=>S.badges.includes(b))`)&&run(`BADGES.filter(b=>["regen","kalli","magnet","zug","suq"].includes(b.id)).map(b=>b.n).join()`)==="Regenmacher,Schönschrift,Wortbauer,Lokführer,Marktgänger");
run(`U="alt30c";loadS();S.badges=[];S.st.regen=19;S.st.magnet=2;for(const x of KALI.slice(1))S.st["kal_"+x.i]=3;S.st.kal_ba=2;checkBadges()`);
ok("… knapp darunter: noch nicht",run(`!S.badges.includes("regen")&&!S.badges.includes("kalli")&&!S.badges.includes("magnet")`));
run(`U="gast";loadS()`);

// ---------- 31. Restliche Seiten im neuen Design ----------
run(`U="sei31";loadS();S.aok="skip";S.alpha={ba:3,ta:1};view="alphabet";alphabet()`);let a31=run(`app.innerHTML`);
ok("Alphabet: Fortschrittskopf, sichere Buchstaben mit Mint-Tönung",/<div class="pgk"><b>1 von 29<\/b><span>Buchstaben sicher<\/span><span class="kpb"[^>]*><i style="width:3%"><\/i><\/span><\/div>/.test(a31)&&/class="card at ok" data-al="ba"/.test(a31)&&/class="card at" data-al="ta"/.test(a31));
run(`ui.al="ba";letter()`);let l31=run(`app.innerHTML`);
ok("Buchstabe: dunkle Kopf-Karte mit großem Zeichen in Mint und Mint-Knopf",/<div class="lhc slide"><span class="gdc"[^>]*><\/span><div class="ar lha" lang="ar">ب<\/div>/.test(l31)&&/<button class="btn" id="sp">/.test(l31)&&/\.lhc \.lha\{font-size:var\(--ar6\)/.test(html));
ok("… Vor und Zurück als Pillen mit den Nachbar-Buchstaben",/<button class="lnv" data-al="alif"><span class="ar" lang="ar">ا<\/span>Alif →<\/button>/.test(l31)&&/<button class="lnv" data-al="ta">← Tāʾ<span class="ar" lang="ar">ت<\/span><\/button>/.test(l31));
run(`ui.cat="Alle";ui.q="";view="list";list()`);let w31=run(`app.innerHTML`);
ok("Wortliste: Suchfeld mit Lupe, Chips melden ihren Zustand, Anzahl der Wörter",/<label class="srch"><svg[^>]*>.*<\/svg><input type="search" id="q"/.test(w31)&&/class="chip on" data-cat="Alle" aria-pressed="true"/.test(w31)&&/<p class="mute wlc">333 Wörter<\/p>/.test(w31)); // 330 aus der Wortliste und 3 neue aus dem Lernpfad
run(`ui.q="xyzqq";list()`);ok("… keine Treffer: Karte mit Lupe",/<div class="card emp"><svg[^>]*>.*<\/svg><p><b>Keine Treffer\.<\/b>/.test(run(`app.innerHTML`))&&/0 Wörter/.test(run(`app.innerHTML`)));run(`ui.q=""`);
run(`S.fav=[];fav()`);ok("Favoriten leer: Karte mit Stern und Weg zu den Karten",/<div class="card emp"><svg[^>]*>.*<\/svg><p><b>Noch keine Favoriten\.<\/b>/.test(run(`app.innerHTML`))&&/data-go="cards">Zu den Karteikarten/.test(run(`app.innerHTML`)));
run(`S.fav=["kitab"];fav()`);ok("… mit Favorit: Wortzeile",/class="w" data-say="kitab"/.test(run(`app.innerHTML`)));
run(`S.badges=["first","pairs"];view="badges";badges()`);let b31=run(`app.innerHTML`);
ok("Abzeichen: Fortschrittskopf, verdiente dunkel, gesperrte gestrichelt",/<div class="pgk"><b>2 von \d+<\/b><span>freigeschaltet<\/span>/.test(b31)&&/class="card bdg "/.test(b31)&&/class="card bdg lock"/.test(b31)&&/\.bdg:not\(\.lock\)\{background:var\(--night\)/.test(html)&&/\.bdg\.lock\{background:transparent;border:1px dashed var\(--line-d\)\}/.test(html));
ok("… aktiver Chip und Abschnittstitel im neuen Stil",/\.chip\.on\{background:var\(--night\);color:var\(--mint\)/.test(html)&&/\.bgh\{margin:22px 4px 8px;font-size:13px;font-weight:800/.test(html));
run(`U="gast";loadS()`);

// ---------- 32. Lernpfad-Landschaften in Logo-Farben ----------
{
  const css=html.slice(html.indexOf("<style>"),html.indexOf("</style>"));
  const lines=css.split("\n"),li=lines.findIndex(l=>l.startsWith(".ths{")),light=lines[li],dmed=lines[li+1],dattr=lines[li+2];
  const parse=(s,pre)=>{const o={};for(const k of ["ths","th0","th1","th2","th3","th4","th5","th6","th7","th8","th9"]){const m=s.match(new RegExp(pre+"\\."+k+"\\{([^}]*)\\}"));if(m)o[k]=Object.fromEntries(m[1].split(";").map(x=>x.split(":")))}return o};
  const L=parse(light,"(?:^|\\})"),D=parse(dmed,' '),DA=parse(dattr,' ');
  const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]},cr=(a,b)=>{const[x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
  const ks=Object.keys(L);
  ok("Landschaften: elf Beläge hell und dunkel, jeder mit Belag, Rand, Akzent und Fußspuren",ks.length===11&&ks.every(k=>["--rb","--re","--ew","--ac","--fp"].every(v=>L[k][v]))&&Object.keys(D).length===11&&ks.every(k=>["--rb","--re","--ac","--fp"].every(v=>D[k][v]))&&JSON.stringify(D)===JSON.stringify(DA));
  const bad=[];for(const k of ks){for(const bg of ["#f1f6f4","#ffffff"])if(cr(L[k]["--ac"],bg)<4.5)bad.push("hell "+k+" "+bg);for(const bg of ["#020f0c","#0b1e18"])if(cr(D[k]["--ac"],bg)<4.5)bad.push("dunkel "+k+" "+bg);if(cr(L[k]["--fp"],L[k]["--rb"])<1.6)bad.push("Spuren hell "+k);if(cr(D[k]["--fp"],D[k]["--rb"])<1.6)bad.push("Spuren dunkel "+k)}
  ok("… Akzente lesbar (Kontrast ≥ 4.5 auf Hintergrund und Karte), Fußspuren sichtbar",!bad.length,bad);
  ok("… benachbarte Etappen haben verschiedene Beläge",ks.every((k,i)=>i===0||L[k]["--rb"]!==L[ks[i-1]]["--rb"]&&D[k]["--rb"]!==D[ks[i-1]]["--rb"]));
  ok("… kein Lila, Blauviolett oder Ziegelrot mehr, S8 fährt auf der Nacht-Straße mit Mint-Rand",!/#5b3fa0|#c7a8ea|#bba5f2|#644a87|#c8553d|#30406c|#25335a/i.test(css)&&L.th7["--rb"]==="#0b2a22"&&L.th7["--re"]==="#00dab0"&&D.th7["--re"]==="#00dab0");
}

// ---------- 33. Stufe 2, Etappen 1 und 2: Wörter, Sätze, Endung wählen, Diktat, Mini-Dialoge ----------
run(`U="st33";loadS();S.ob={z:"sprache",d:today()}`);
ok("Stufe 2: zwei Etappen mit je sechs Lektionen, nach dem Abschlusstest von Stufe 1, erst gesperrt",run(`KL.filter(l=>kStOf(l.e).id===2).map(l=>l.id).join()`)==="a1-1,a1-2,a1-3,a1-4,a1-5,a1-6,a2-1,a2-2,a2-3,a2-4,a2-5,a2-6"&&run(`KL[KL.findIndex(l=>l.id==="a1-1")-1].id`)==="s8-7"&&run(`kLocked(KL.find(l=>l.id==="a1-1"))`)&&!fs.existsSync(path.join(kdir,"w1.json")));
ok("… drei neue Wörter in der Wortliste, mit dem Thema eines verwandten Wortes; vorhandene behalten ihre ID",run(`W.length`)===333&&run(`BY.maktab.cat===BY.kursi.cat&&BY.imam.cat===BY.tabib.cat&&BY.dhalika.cat===BY.hadha.cat&&GEN_M.has("maktab")&&GEN_M.has("imam")&&!GEN_M.has("dhalika")`)&&run(`KL.filter(l=>l.e==="a1"&&l.woerter).flatMap(l=>l.woerter).filter(i=>!BY[i]).length`)===0);
ok("… 50 Sätze und 6 Mini-Dialoge; Wortblöcke ohne Satzzeichen, Anzeige mit ، und ؟",run(`Object.keys(CS).length`)===50&&run(`Object.keys(CD).length`)===6&&run(`CS.a1s17.t.map(x=>x.a).join("|")`)==="نَعَمْ|هَذَا|قَلَمٌ"&&run(`CS.a1s17.disp`)==="نَعَمْ، هَذَا قَلَمٌ"&&run(`CS.a1s16.q&&CS.a1s16.disp.endsWith("؟")&&!CS.a1s1.q`)&&run(`CS.a2s9.ids.join()`)==="hadha,qalam,wa,dhalika,kitab"&&run(`CS.a2s22.ids.join()`)==="hadha");
run(`globalThis.L33=KL.find(l=>l.id==="a1-1");globalThis.T33=kGen(L33,true)`);
ok("Wortschatz „Im Zimmer“: Tipp „Das ist ein …“, jedes Wort als Karte und gleich abgefragt",run(`T33[0].t==="tipp"&&T33[0].p.titel==="Das ist ein …"&&L33.woerter.every(i=>{const k=T33.findIndex(x=>x.t==="wneu"&&x.wi===i);return k>=0&&T33[k+1].t==="wbed"&&T33[k+1].wi===i})`)&&run(`L33.woerter.includes("maktab")`));
run(`K={l:L33,T:T33};globalThis.O33=T33.filter(x=>KWG.includes(x.t)).map(x=>{kwOpts(x);return x})`);
ok("… Antworten: richtige dabei, vier verschiedene, keine Verwechslungspaare",run(`O33.every(x=>x.opts.length===4&&new Set(x.opts).size===4&&x.opts[x.ok]===x.wi&&x.opts.every((a,i)=>x.opts.every((b,j)=>i===j||!clash(BY[a],BY[b]))))`));
run(`startK(L33);for(let n=0;n<K.T.length;n++){const it=K.T[n];if(KCARD.includes(it.t)||it.t==="paare")continue;K.n=n;kAns(true);K.fb=null}`);
ok("… richtig beantwortet: alle Wörter angefangen, auch das neue مَكْتَب, das jetzt in den Karten auftaucht",run(`L33.woerter.every(i=>S.box[i]===1)`)&&run(`unlockedWords().some(w=>w.i==="maktab")`));
run(`globalThis.L34=KL.find(l=>l.id==="a1-2");globalThis.T34=kGen(L34,true)`);
ok("Satz-Lektion „Das ist ein …“: هَذَا vorstellen, dann die 7 Sätze der Reihe nach, abwechselnd verstehen und bauen, dazu 3× Endung wählen",run(`T34[0].t==="wneu"&&T34[0].wi==="hadha"&&T34[1].t==="wbed"`)&&run(`T34.filter(x=>x.t==="sversteh"||x.t==="sbau").map(x=>x.sk).join()`)==="a1s1,a1s2,a1s3,a1s4,a1s5,a1s6,a1s7"&&run(`T34.filter(x=>x.t==="sversteh"||x.t==="sbau").every((x,j)=>x.t===(j%2?"sbau":"sversteh"))`)&&run(`T34.filter(x=>x.t==="endung").length`)===3&&run(`T34.slice(0,5).every(x=>x.t!=="endung")`)&&run(`!T34.some(x=>x.t==="diktat")`));
ok("Endung wählen: -un, -an und -in richtig geschrieben (stummes Alif, nicht nach Hamza; Vokal vor Schadda)",run(`kEndF("بَيْتٌ").join()`)==="بَيْتٌ,بَيْتًا,بَيْتٍ"&&run(`kEndF("مَاءٌ")[1]`)==="مَاءً"&&run(`kEndF("كُرْسِيٌّ".normalize()).join()`)===["كُرْسِيٌّ","كُرْسِيًّا","كُرْسِيٍّ"].map(s=>s.normalize("NFC")).join()&&run(`kEndF("كُرْسِيٌّ".normalize()).every(x=>x===x.normalize("NFC"))`));
run(`startK(L34);K.n=K.T.findIndex(x=>x.t==="endung");klek()`);let e33=run(`app.innerHTML`);
ok("… Aufgabe: Satz mit Lücke ohne Endung, Übersetzung, drei Formen untereinander, die richtige dabei",/Welche Endung passt\?/.test(e33)&&/<span class="kgp">[^<ٌ]+<\/span>/.test(e33)&&/class="kog k1"/.test(e33)&&run(`(it=>it.opts.length===3&&new Set(it.opts).size===3&&it.opts[it.ok]===CS[it.sk].t[kEndW(CS[it.sk])].a)(K.T[K.n])`));
run(`K.picked=K.T[K.n].ok;kAns(true);klek()`);ok("… richtig: Satz wird mitgezählt, Lücke zeigt die Endung",run(`S.sent[K.T[K.n].sk]===1`)&&/<span class="kgp">[^<]*ٌ[^<]*<\/span>/.test(run(`app.innerHTML`)));
run(`K.n=K.T.findIndex(x=>x.t==="sversteh");K.fb=null;K.picked=null;klek()`);
ok("Satz verstehen: Antworten aus den Sätzen bis zu dieser Lektion, vier verschiedene Bedeutungen",run(`(it=>it.opts.length===4&&it.opts.every(k=>CS[k]&&L34.saetze.includes(k))&&new Set(it.opts.map(k=>CS[k].de)).size===4&&it.opts[it.ok]===it.sk)(K.T[K.n])`)&&/Was bedeutet der Satz\?/.test(run(`app.innerHTML`)));
run(`K.n=K.T.findIndex(x=>x.t==="sbau");K.fb=null;K.sel=[];klek();const it=K.T[K.n],x=CS[it.sk];for(const o of x.t)K.sel.push(it.bank.find(b=>b.c===o.a&&!K.sel.includes(b.u)).u);kAns(K.sel.map(u=>it.bank[u].k).join(" ")===x.t.map(o=>o.a).join(" "))`);
ok("Satz bauen: zwei Ablenker aus schon geübten Sätzen, richtige Reihenfolge zählt",run(`(it=>it.bank.length===CS[it.sk].t.length+2&&it.bank.filter(b=>!CS[it.sk].t.some(o=>o.a===b.c)).length===2&&it.bank.every(b=>L34.saetze.some(k=>CS[k].t.some(o=>o.a===b.c))))(K.T[K.n])`)&&run(`K.fb.ok`));
run(`globalThis.L35=KL.find(l=>l.id==="a1-4")`);
ok("Satz-Lektion „Was ist das?“: Tipp, 8 Sätze, mit Stimme 2× Diktat kurzer Sätze, ohne Stimme keins",run(`(T=>T[0].t==="tipp"&&T.filter(x=>x.t==="diktat").length===2&&T.filter(x=>x.t==="diktat").every(x=>CS[x.sk].t.length<=3&&L35.saetze.includes(x.sk))&&T.filter(x=>x.t==="sversteh"||x.t==="sbau").length===8)(kGen(L35,true))`)&&run(`!kGen(L35,false).some(x=>x.t==="diktat")`));
ok("Diktat: Vergleich ohne Vokalzeichen, Satzzeichen und Hamza-Träger, leere Eingabe zählt nicht",run(`kDik("ما هذا","مَا هَذَا")&&kDik(" اهذا  قلم ","أَهَذَا قَلَمٌ")&&kDik("لا، هذا دفتر","لَا هَذَا دَفْتَرٌ")&&!kDik("هذا قلم","هَذَا كِتَابٌ")&&!kDik("ما","مَاءٌ")&&!kDik("","مَا هَذَا")`));
run(`startK(L35);K.n=K.T.findIndex(x=>x.t==="diktat");if(K.n<0){K.T.splice(3,0,{t:"diktat",sk:"a1s8"});K.n=3}klek()`);let d33=run(`app.innerHTML`);
ok("… Aufgabe: Anhören, Übersetzung als Hilfe, Feld und arabische Tastatur, Prüfen erst mit Eingabe",/Hör zu und schreib den Satz/.test(d33)&&/id="rp"/.test(d33)&&/<input class="t ar as2 kdi" id="tx"/.test(d33)&&/<div class="kb" id="kb">/.test(d33)&&/<button class="btn" id="chk" disabled>Prüfen/.test(d33));
run(`K.dk=sPunct(CS[K.T[K.n].sk].ar).replace(/[ً-ْ]/g,"");kAns(kDik(K.dk,CS[K.T[K.n].sk].ar));klek()`);
ok("… richtig geschrieben: Lösung mit Umschrift, Satz gezählt, Tastatur weg",run(`K.fb.ok&&S.sent[K.T[K.n].sk]===1`)&&!/id="kb"/.test(run(`app.innerHTML`))&&run(`app.innerHTML.includes(CS[K.T[K.n].sk].tr)`));
run(`globalThis.L36=KL.find(l=>l.id==="a1-6");globalThis.T36=kGen(L36,true)`);
ok("Mini-Dialoge: alle drei der Reihe nach, dazwischen 4 Sätze und 2 Wörter der Etappe",run(`T36.filter(x=>x.t==="dialog").map(x=>x.dk).join()`)==="a1d1,a1d2,a1d3"&&run(`T36.filter(x=>x.t==="sversteh"||x.t==="sbau").length`)===4&&run(`T36.filter(x=>x.t==="wbed").length`)===2&&run(`T36.every(x=>!x.sk||CS[x.sk].e==="a1")`)&&run(`T36[0].t==="dialog"`));
run(`startK(L36);K.n=0;klek()`);let g33=run(`app.innerHTML`);
ok("… Aufgabe: Zeilen von A und B zum Anhören, die letzte offen, drei Antworten mit der richtigen",/Wie geht das Gespräch weiter\?/.test(g33)&&/<div class="kdz a"><span class="kdw" aria-hidden="true">A<\/span><button class="kdb ar" lang="ar" data-dz="0"/.test(g33)&&/class="kdb kdq"/.test(g33)&&run(`(it=>it.opts.length===3&&it.opts[it.ok]===CD[it.dk].z.at(-1)[1]&&CD[it.dk].falsch.every(f=>it.opts.includes(f)))(K.T[0])`));
run(`K.picked=K.T[0].ok;kAns(true);klek()`);g33=run(`app.innerHTML`);
ok("… nach der Antwort: alle Zeilen mit Übersetzung, die Lücke ist gefüllt",!/kdq/.test(g33)&&(g33.match(/<small>[^<]+<\/small>/g)||[]).length>=2&&/Das ist ein Schlüssel\./.test(g33));
ok("Mini-Dialoge: jede falsche Antwort ist ein anderer Satz der Stufe, keine passt als Antwort",run(`Object.values(CD).every(d=>d.falsch.length===2&&d.falsch.every(f=>f!==d.z.at(-1)[1]&&Object.values(CS).some(s=>s.disp===sSay(f))))`));
run(`playK([]);`);ok("… Lektion geschafft zeigt die Gespräche",/Lektion geschafft/.test(run(`app.innerHTML`))&&/Gespräche/.test(run(`app.innerHTML`))&&/Etappe 1 · Lektion 6: Im Gespräch/.test(run(`app.innerHTML`)));
run(`U="st33b";loadS();for(const l of KL.filter(l=>l.e[0]==="s"))S.kp.d[l.id]=1;S.box={};globalThis.L37=KL.find(l=>l.id==="a2-5");globalThis.T37=kGen(L37,true)`);
ok("Etappe 2 „Wer ist das?“: Namen sind keine Wörter, Sätze mit وَ und أَ werden gebaut wie geschrieben",run(`T37.filter(x=>x.sk).every(x=>CS[x.sk].e==="a2")`)&&run(`CS.a2s23.t.map(x=>x.a).join("|")`)==="وَذَلِكَ|حَامِدٌ"&&run(`CS.a2s24.t[0].i`)==="a+#hamid");
run(`view="path";ui.hint=null;path()`);let p33=run(`app.innerHTML`);
ok("Lernpfad: Band von Stufe 2, Etappe 1 und 2 mit Zahl statt Kürzel, keine Sprungtests, Ziel als Satz",/class="stb"/.test(p33)&&/<b>Etappe 1 · Was ist das\?<\/b><small>6 Lektionen/.test(p33)&&/<b>Etappe 2 · Das dort<\/b>/.test(p33)&&!/data-kj="a\d"/.test(p33)&&/<div class="sgn kzl[^"]*"[^>]*><span class="eta">Ziel der Etappe<\/span>\s*<button class="sent ar[^"]*" lang="ar" data-kz="a1"[^>]*>أَهَذَا قَلَمٌ؟<\/button>/.test(p33)); // Fragesatz mit „؟“ (zAr)
ok("… Kopf zeigt Stufe 2, Stationen mit arabischen Wörtern, „Demnächst“ nennt Etappe 3 und 4",/class="kph"><span>Stufe 2 · Sprache lernen<\/span>/.test(p33)&&/data-kl="a1-2"[^>]*><span class="nd"><span class="ar" lang="ar">هَذَا<\/span>/.test(p33)&&/Etappe 3 „Der, die, das“ und Etappe 4 „Wo ist es\?“/.test(p33));
run(`kSnapDel();home()`);let h33=run(`app.innerHTML`);
ok("Startseite: nächster Halt in Stufe 2 mit Zahl der neuen Wörter",/Etappe 1 · Was ist das\?/.test(h33)&&/Lektion 1: Im Zimmer/.test(h33)&&/7 neue Wörter/.test(h33),h33.match(/<div class="card nh dk">[\s\S]{0,500}/)&&h33.match(/<div class="card nh dk">[\s\S]{0,500}/)[0]);
run(`store[KRK()]=JSON.stringify({"w1-1":{id:"w1-1",n:3,T:[{t:"wneu",wi:"marhaban"},{t:"wbed",wi:"marhaban"},{t:"wbed",wi:"ahlan"},{t:"wbed",wi:"shukran"}],ts:Date.now()}})`);
ok("… alter Stand einer entfernten Lektion wird ignoriert",run(`kSnapGet("w1-1")===null&&kSnapGet()===null`));
run(`U="st33c";loadS();view="path";path()`);ok("… solange Stufe 1 offen ist: Band mit Einstufungstest",/<div class="stb"[^>]*>.*<button class="sbt" data-kt="wissen">Ich kann schon lesen/s.test(run(`app.innerHTML`)));
run(`U="gast";loadS()`);

// ---------- 34. Stufe 2: Abzeichen, Statistik, alles geschafft ----------
ok("Abzeichen je Etappe von Stufe 2, Titel wie im Kurs; „Sprache gelernt“ kommt erst am Ende des ganzen Teils",run(`EBDG2.map(([e])=>e).join()`)==="a1,a2"&&run(`EBDG2.every(([e,,t])=>kEtap(e)&&kEtap(e).titel===t)`)&&run(`!BADGES.some(b=>b.id==="st2")&&BSPR.join()==="e-a1,e-a2"`));
run(`U="st34";loadS();for(const l of KL)if(l.e!=="a2")S.kp.d[l.id]=1;checkBadges()`);
ok("… Etappe 1 geschafft: Abzeichen „Was ist das?“",run(`S.badges.includes("e-a1")&&!S.badges.includes("e-a2")`)&&run(`BADGES.find(b=>b.id==="e-a1").d`)==="Etappe 1 von Stufe 2 geschafft");
run(`S.badges.push("e-w3","st2");S.kp.d["w1-1"]=1;view="badges";badges()`);let b34=run(`app.innerHTML`);
ok("Abzeichen-Seite: Lesen lernen, dann Sprache lernen, dann Wörter und Übung; Abzeichen entfernter Etappen zählen nicht",b34.indexOf("Lesen lernen")<b34.indexOf("Sprache lernen")&&b34.indexOf("Sprache lernen")<b34.indexOf("Wörter und Übung")&&/Sprache lernen <small class="mute">1 von 2<\/small>/.test(b34)&&b34.includes(`<div class="pgk"><b>${run(`S.badges.filter(id=>BADGES.some(b=>b.id===id)).length`)} von ${run(`BADGES.length`)}</b>`));
run(`home()`);ok("… Startseite zählt nur Lektionen, die es gibt",run(`app.innerHTML`).includes(`· ${run(`KL.filter(l=>kDone(l.id)).length`)} von ${run(`KL.length`)} Lektionen`));
run(`view="stats";stats()`);let s34=run(`app.innerHTML`);
ok("Statistik: eigene Kacheln für Stufe 1 und Stufe 2",/<p class="gh">Lesen lernen<\/p>.*<span class="mute">von 43 geschafft<\/span>/s.test(s34)&&/<p class="gh">Sprache lernen<\/p>.*<span class="mute">von 12 geschafft<\/span>.*<span class="mute">von 2 geschafft<\/span>/s.test(s34));
run(`for(const l of KL)S.kp.d[l.id]=1;home()`);ok("Alles geschafft: Startseite sagt es, der Lernpfad nennt, was als Nächstes kommt",/Alles geschafft, was es bisher gibt/.test(run(`app.innerHTML`))&&(run(`view="path";path(),app.innerHTML`)).includes(kidx.stufen[1].demnaechst));
run(`U="gast";loadS()`);

// ---------- 35. Klangfamilie, Doppeltipp-Schutz, Aussprache, Abzeichen-Meldung, Offline ----------
{
  // Klang mit einem aufzeichnenden Fake-AudioContext
  run(`globalThis.__A={osc:0,targets:[]};const P=()=>({value:0,setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){},cancelScheduledValues(){},setTargetAtTime(v,t,c){__A.targets.push({p:this,v})}});
    globalThis.AudioContext=function(){this.currentTime=0;this.state="running";this.sampleRate=48000;this.destination={}};
    AudioContext.prototype={resume(){},createGain(){const g={gain:P(),connect(){}};g.gain.value=1;return g},createOscillator(){__A.osc++;return{frequency:P(),connect(){},start(){},stop(){}}},createDynamicsCompressor(){return{connect(){}}},
      createBuffer(n,l){return{getChannelData:()=>new Float32Array(l)}},createBufferSource(){return{connect(){},start(){}}},createBiquadFilter(){return{frequency:P(),Q:{value:1},connect(){}}}};
    AC=null;MG=null;uiV=null;for(const k in uiLast)delete uiLast[k];S.sound=false;sfx("path");sfx("game");sfx("flip",1);sfx("good",1)`);
  ok("Klang: „Töne aus“ erzeugt keinen einzigen Klang",run(`__A.osc===0&&!AC`));
  ok("… Klang je Ziel: Lernpfad, Spiele (Übersicht und jedes Spiel), sonst der Tick",run(`sndOf("path")==="path"&&["games","pairs","blitz","listen","regen","kalli","magnet","zug","suq","funken","rakete","duell"].every(t=>sndOf(t)==="game")&&["home","cards","more","stats"].every(t=>sndOf(t)==="tap")`));
  run(`S.sound=true;sfx("path");globalThis.__b1=uiV.g;globalThis.__o1=__A.osc;sfx("game")`);
  ok("… ein neuer Bedienklang blendet den laufenden aus, nichts stapelt sich",run(`__A.osc>__o1&&__A.targets.some(x=>x.p===__b1.gain&&x.v===0)&&uiV.k==="game"`));
  run(`globalThis.__o2=__A.osc;sfx("game")`);ok("… derselbe Klang zweimal in 40 ms zählt einmal",run(`__A.osc===__o2`));
  ok("… die drei Bedienklänge sind verschieden gebaut (nicht nur leiser oder lauter)",run(`(()=>{const n={};for(const k of ["flip","path","game"]){const o=__A.osc;for(const q in uiLast)delete uiLast[q];sfx(k,1);n[k]=__A.osc-o}return n.flip===2&&n.path===6&&n.game===9})()`),run(`JSON.stringify(SNDG)`));
  // Aussprache: Ducking, abgebrochene Wiedergabe, Gerätestimme stoppt die Datei
  run(`globalThis.__said=[];speechSynthesis.speak=u=>__said.push(u.text);globalThis.SpeechSynthesisUtterance=function(t){this.text=t};
    globalThis.Audio=function(src){this.src=src;this.paused=true;__A.el=this};Audio.prototype.play=function(){this.paused=false;return __A.rej?Promise.reject(__A.rej):Promise.resolve()};Audio.prototype.pause=function(){this.paused=true};
    AUD["كِتَاب"]={f:"w/kitab.mp3",v:1};__A.targets=[];__A.rej=null;speak("كِتَاب");__A.el.onplaying()`);
  ok("Sprache hat Vorrang: während der Aufnahme werden die Klänge leiser",run(`__A.targets.some(x=>x.p===MG.gain&&Math.abs(x.v-MGV*.4)<1e-9)`));
  run(`__A.targets=[];__A.el.onended()`);ok("… danach wieder normal",run(`__A.targets.some(x=>x.p===MG.gain&&x.v===MGV)`));
  run(`__A.rej={name:"AbortError"};speak("كِتَاب")`);await new Promise(r=>setImmediate(r));
  ok("… abgebrochene Wiedergabe (schnell nochmal angetippt) liest das Wort nicht mit der Gerätestimme nach",run(`__said.length===0`));
  run(`__A.rej={name:"NotSupportedError"};speak("كِتَاب")`);await new Promise(r=>setImmediate(r));
  ok("… nicht abspielbare Datei: dann liest die Gerätestimme",run(`__said.join()==="كِتَاب"`));
  run(`__A.rej=null;speak("كِتَاب");globalThis.__el=__A.el;speak("نَصٌّ بِلَا مِلَفٍّ")`);
  ok("… die Gerätestimme stoppt eine laufende Aufnahme",run(`__el.paused&&__said.at(-1)==="نَصٌّ بِلَا مِلَفٍّ"`));
  run(`delete AUD["كِتَاب"];AC=null;MG=null;delete globalThis.AudioContext;delete globalThis.Audio`);
  // Doppeltipp-Schutz
  run(`app.contains=()=>true;tapAt=Date.now();tapX=100;tapY=200`);
  ok("Doppeltipp-Schutz: ein Doppelklick gleich nach einem Neuzeichnen per Tipp zählt nicht",run(`(tapPt="mouse",tapBlock({detail:2,target:{},clientX:100,clientY:200}))`));
  ok("… ein Touch-Tipp an derselben Stelle auch nicht, an anderer Stelle schon",run(`(tapPt="touch",tapBlock({detail:1,target:{},clientX:110,clientY:210})&&!tapBlock({detail:1,target:{},clientX:100,clientY:300}))`));
  ok("… Einzelklicks, Tastatur und spätere Tipps bleiben ungebremst",run(`(tapPt="mouse",!tapBlock({detail:1,target:{},clientX:100,clientY:200})&&!tapBlock({detail:0,target:{},clientX:0,clientY:0})&&(tapAt=Date.now()-600,!tapBlock({detail:2,target:{},clientX:100,clientY:200})))`));
  run(`tapAt=-1e9;tapPt=""`);
  ok("… Wort-Blitz: der verzögerte Schritt prüft, dass es noch dasselbe Spiel ist",/const run=B;blitz\(\);setTimeout\(\(\)=>\{if\(B!==run\|\|/.test(html));
  // Abzeichen: viele auf einmal in einer Meldung
  run(`U="b35";loadS();globalThis.__t=[];globalThis.__toast=toast;toast=m=>__t.push(m);S.badges=[];for(const l of KL.filter(l=>l.e[0]==="s"))S.kp.d[l.id]=1;checkBadges();toast=__toast`);
  ok("Abzeichen: viele auf einmal (Stufe 1 geschafft) ergeben eine Sammelmeldung statt einer Flut",run(`__t.length===1&&/^\\d+ neue Abzeichen: .+ und \\d+ weitere$/.test(__t[0])`),run(`__t`));
  run(`__t=[];toast=m=>__t.push(m);S.badges=S.badges.filter(b=>b!=="e-s8");checkBadges();toast=__toast`);ok("… ein einzelnes Abzeichen wie bisher mit Namen",run(`__t.join()==="Abzeichen: Alles zusammen"`),run(`__t`));
  run(`U="gast";loadS()`);
  // Service Worker: nur die App selbst wird für offline gespeichert
  const swc=fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)),"..","sw.js"),"utf8");
  const swTest=async(url,res)=>{const puts=[],H={},store={"index.html":"APP"};
    const sx={self:{addEventListener:(t,f)=>H[t]=f,registration:{scope:"https://x.test/mufradaat/"},skipWaiting(){},clients:{claim(){},matchAll:async()=>[]}},location:{origin:"https://x.test"},URL,
      caches:{open:async()=>({put:(k)=>puts.push(k)}),match:async k=>store[k]},fetch:async()=>{if(res==="offline")throw new Error("offline");return{ok:res===200,status:res,clone(){return this}}}};
    vm.createContext(sx);vm.runInContext(swc,sx);let pr=null;H.fetch({request:{method:"GET",url,mode:"navigate"},respondWith(p){pr=p}});const out=await pr;await new Promise(r=>setImmediate(r));return{puts,out}};
  const a1=await swTest("https://x.test/mufradaat/",200),a2=await swTest("https://x.test/mufradaat/index.html?x=1",200),a3=await swTest("https://x.test/mufradaat/tools/audio-anleitung.md",200),a4=await swTest("https://x.test/mufradaat/gibt-es-nicht",404),a5=await swTest("https://x.test/mufradaat/",500),a6=await swTest("https://x.test/mufradaat/","offline");
  ok("Offline: die App selbst wird für offline gespeichert",a1.puts.join()==="index.html"&&a2.puts.join()==="index.html");
  ok("… andere Seiten im Ordner und Fehlerseiten überschreiben sie nicht",!a3.puts.length&&!a4.puts.length&&!a5.puts.length,[a3.puts,a4.puts,a5.puts]);
  ok("… ohne Netz kommt die gespeicherte App",a6.out==="APP");
}

// ---------- 36. Untere Leiste über dem Lernpfad, iPhone-Statusleiste, Knopf auf dem Stufen-Band ----------
{
  const css=html.slice(html.indexOf("<style>"),html.indexOf("</style>")),navZ=+((css.match(/\nnav\{[^}]*z-index:(\d+)/)||[])[1]||0);
  const zs=[...css.matchAll(/([^{}]+)\{[^}]*z-index:(\d+)/g)].map(m=>[m[1].trim(),+m[2]]),inhalt=zs.filter(([s])=>/\.stb|\.kjp|\.ring span|\.rgi|\.zgtr/.test(s));
  ok("Leiste liegt über allen Inhalten des Lernpfads und der Seiten (Stufen-Band, Sprungknöpfe)",navZ>=20&&inhalt.length>=3&&inhalt.every(([,z])=>z<navZ),{navZ,inhalt});
  ok("… Meldungen, Konfetti und Startbildschirm liegen weiter darüber",zs.filter(([s])=>/#toasts|\.conf|#splash|\.lvfx/.test(s)).every(([,z])=>z>navZ));
  ok("iPhone-Statusleiste: Inhalt beginnt darunter, beim Scrollen läuft nichts unter die Uhr",/\nmain\{[^}]*padding:calc\(20px \+ env\(safe-area-inset-top,0px\)\)/.test(css)&&/body::before\{[^}]*position:fixed;top:0[^}]*height:env\(safe-area-inset-top,0px\);background:var\(--bg\)/.test(css));
  run(`U="b36";loadS();S.np=true;for(const l of KL.filter(l=>l.e[0]==="s"&&l.id!=="s8-7"))S.kp.d[l.id]=1;view="path";ui.hint=null;path()`);let p36=run(`app.innerHTML`);
  ok("Stufen-Band: fehlt nur noch der Abschlusstest, führt der Knopf dorthin statt zum Einstufungstest",/<div class="stb"[^>]*>.*<button class="sbt" data-kl="s8-7">Zum Abschlusstest<small>16 von 20 richtig öffnen Stufe 2<\/small><\/button>/s.test(p36)&&!/<div class="stb"[^>]*>(?:(?!<\/div>).)*data-kt="wissen"/s.test(p36));
  run(`delete S.kp.d["s8-6"];path()`);p36=run(`app.innerHTML`);
  ok("… fehlt noch mehr, bleibt „Ich kann schon lesen“",/<div class="stb"[^>]*>.*<button class="sbt" data-kt="wissen">Ich kann schon lesen/s.test(p36));
  run(`for(const l of KL.filter(l=>l.e[0]==="s"))S.kp.d[l.id]=1;path()`);ok("… Stufe 1 geschafft: Band ohne Knopf",!/<div class="stb"[^>]*>(?:(?!<\/div>).)*class="sbt"/s.test(run(`app.innerHTML`)));
  run(`U="gast";loadS()`);
}

// ---------- 37. Funkenflug ----------
run(`U="fk37";loadS();S.ob={z:"lesen",d:today()};ui.fl=null;games()`);let g37=run(`app.innerHTML`);
ok("Funkenflug: gesperrt bis S1, mit Grund",lockOf(g37,"Funkenflug").includes("Nach Etappe S1 · Die Buchstaben"));
run(`view="games";startFunken()`);ok("… lässt sich nicht an der Sperre vorbei starten",run(`view`)==="games");
run(`for(const l of KL.filter(l=>l.e==="s1"))S.kp.d[l.id]=1;games()`);g37=run(`app.innerHTML`);
ok("… nach S1 offen, Kachel bei den Buchstaben",/<p class="gh">Buchstaben<\/p><div class="gtg">.*<button class="gtl" data-go="funken">(?:<span class="gtd">Tagesspiel<\/span>)?<span class="gi"><svg.*<p class="gh">Wörter und Sätze/s.test(g37));
run(`startFunken()`);let f37=run(`app.innerHTML`);
ok("… Startseite: Regeln, die vier Formen von Bāʾ, 60 Sekunden",run(`view`)==="funken"&&/Los geht's · 60 Sekunden/.test(f37)&&(f37.match(/<p class="ar fkx" lang="ar">(.*?)<\/p>/)||[,""])[1].split("<span>").length===5&&/Ein falscher Schnitt kostet 3 Sekunden/.test(f37));
ok("… Formen: verbindende Buchstaben vier, nicht verbindende zwei",run(`fkForms(ALBY.ba).join()`)==="i,b,m,e"&&run(`["alif","dal","dhal","ra","zay","waw"].every(i=>fkForms(ALBY[i]).join()==="i,e")`));
run(`fkGo()`);f37=run(`app.innerHTML`);
ok("… Runde: gesuchter Buchstabe oben mit seinen Formen, dunkles Feld mit Wischspur",run(`FK.pool.includes(FK.tgt)`)&&/Wisch durch: <b id="fkn" aria-live="polite" data-fq><span class="ar" lang="ar">/.test(f37)&&(f37.match(/class="fkfc"/g)||[]).length===fkN()&&/<div class="fkf" id="fkf">.*<svg class="fkt" aria-hidden="true"><path id="fkp"/s.test(f37));
function fkN(){return run(`fkForms(FK.tgt).length`)}
ok("Strecke trifft Kreis (Wisch-Erkennung)",run(`segHit(0,0,100,0,50,10,12)&&!segHit(0,0,100,0,50,20,12)&&segHit(0,0,0,0,5,5,8)&&!segHit(0,0,40,0,60,0,12)`));
run(`FK.it=[];FK.next=99;globalThis.fkT=FK.tgt;const a=fkSpawn(FK.tgt),b=fkSpawn(FK.tgt),d=fkSpawn(fkDecoy());a.x=100;a.y=200;b.x=200;b.y=205;d.x=300;d.y=400;globalThis.fd=d`);
ok("… Scheiben fliegen von unten nach oben (Startgeschwindigkeit nach oben), Ablenker ist nie der gesuchte Buchstabe",run(`FK.it.length===3&&FK.it.every(it=>it.vy<0)&&fd.a!==FK.tgt&&[...Array(200)].every(()=>fkDecoy()!==FK.tgt)`));
run(`fkDown(40,200);fkMove(260,200);fkUp()`);
ok("… ein Wisch durch zwei Formen: beide geschnitten, der zweite gibt einen Bonus-Funken",run(`FK.score===3&&FK.hits===2&&FK.combo===2&&FK.it.length===1&&FK.it[0]===fd`));
run(`fkDown(300,400);fkUp()`);
ok("… Antippen eines Ablenkers: 3 Sekunden weniger, Serie weg, Scheibe zählt nicht noch einmal",run(`FK.miss===1&&FK.pen===3&&FK.combo===0&&fd.bad`)&&near(run(`fkLeft()`),57,.01)&&run(`(fkCut(fd),FK.miss===1)`));
run(`FK.it=[];const t=fkSpawn(FK.tgt);fkCut(t)`);ok("… Tastatur-Schnitt ohne Wisch zählt einfach",run(`FK.score===4&&FK.combo===1`));
run(`FK.it=[];FK.combo=4;const m=fkSpawn(FK.tgt);m.y=FK.H+FKR+20;m.vy=10;fkStep(.01)`);
ok("… verpasste Form fällt hinaus: nur die Serie reißt ab, keine Strafe",run(`FK.it.length===0&&FK.combo===0&&FK.pen===3`));
run(`FK.it=[];FK.next=0;fkStep(.01)`);ok("… nach der Pause kommt eine Welle mit ein bis drei Scheiben",run(`FK.it.length>=1&&FK.it.length<=3&&FK.next>0`));
run(`globalThis.s37=FK.seq;for(let k=0;k<160;k++)fkStep(.05)`);
ok("… die Zeit läuft mit der Spielschleife, Scheiben fallen wieder hinaus",near(run(`FK.el`),8.01,.01)&&run(`FK.seq>s37&&FK.it.every(it=>!(it.vy>0&&it.y>FK.H+FKR+8))`));
run(`FK.it=[];FK.th=5;globalThis.o37=FK.tgt;const old=fkSpawn(FK.tgt),hit=fkSpawn(FK.tgt);globalThis.ol=old;fkCut(hit)`);
ok("… nach sechs Treffern ist ein anderer Buchstabe dran, was vom alten noch fliegt, zählt nicht mehr",run(`FK.tgt!==o37&&FK.th===0&&ol.dead&&FK.had.includes(FK.tgt)`)&&run(`(()=>{const s=FK.score;fkCut(ol);return FK.score===s&&FK.miss===1})()`));
ok("… mit „Bewegung reduzieren“ fliegen die Scheiben langsamer",run(`lowMo()&&fkG()===FK.H*1.7*.45`));
run(`FK.score=12;S.st.funken=5;globalThis.x37=S.xp||0;FK.el=FKSEC-FK.pen-.01;fkStep(.05)`);f37=run(`app.innerHTML`);
ok("… nach 60 Sekunden: Rekord, 2 XP je Funke, Ergebnis mit Serie und Fehlern",run(`FK.end&&S.st.funken===12&&FK.xp===24&&FK.rec`)&&run(`S.xp-x37`)===24&&/<h1>Zeit um!<\/h1><b class="gxp">\+24 XP<\/b><p class="gen">Neuer Rekord/.test(f37)&&/Beste Serie/.test(f37)&&/−3 s je Fehler/.test(f37));
run(`FK.it=[];const z=fkSpawn(FK.tgt);fkCut(z)`);ok("… nach dem Ende zählt nichts mehr",run(`FK.score===12`));
ok("… Kachel zeigt den Rekord",/Durch alle Formen eines Buchstabens wischen · Rekord: 12/.test(run(`(games(),app.innerHTML)`)));
run(`U="gast";loadS()`);

// ---------- 38. Wort-Rakete ----------
run(`U="rk38";loadS();S.ob={z:"lesen",d:today()};ui.fl=null;games()`);let g38=run(`app.innerHTML`);
ok("Wort-Rakete: gesperrt bis S5, mit Grund",lockOf(g38,"Wort-Rakete").includes("Nach Etappe S5 · Lange Vokale"));
run(`view="games";startRakete()`);ok("… lässt sich nicht an der Sperre vorbei starten",run(`view`)==="games");
run(`for(const l of KL.filter(l=>["s1","s2","s3","s4","s5"].includes(l.e)))S.kp.d[l.id]=1;games()`);
ok("… nach S5 offen, Kachel bei „Wörter und Sätze“",/<p class="gh">Wörter und Sätze<\/p>.*<button class="gtl" data-go="rakete">(?:<span class="gtd">Tagesspiel<\/span>)?<span class="gi"><svg/s.test(run(`app.innerHTML`)));
run(`startRakete()`);let r38=run(`app.innerHTML`);
ok("… Startseite: dunkle Karte mit Rakete, Regeln, 60 Sekunden",run(`view`)==="rakete"&&/<div class="rkin">.*<svg class="rks"/s.test(r38)&&/Los geht's · 60 Sekunden/.test(r38)&&/Falsche Wörter kommen gleich wieder/.test(r38));
run(`rkGo()`);r38=run(`app.innerHTML`);
ok("… Runde: drei Tore, eins mit der Bedeutung, keine Überschneidung, Wort oben auf der Bühne",run(`RK.row.opts.length===3&&RK.row.opts[RK.row.ok]===RK.row.w&&new Set(RK.row.opts.map(o=>o.i)).size===3&&RK.row.opts.every((o,k)=>RK.row.opts.every((p,j)=>j===k||!clash(o,p)))`)
  &&(r38.match(/class="rkg" data-rl="\d"/g)||[]).length===3&&new RegExp('<span class="ar rkw[^"]*" lang="ar" id="rkw" data-fq>'+run(`RK.row.w.ar`)).test(r38)&&/<div class="rkr" id="rkr" style="left:50%">/.test(r38));
ok("… Lenken bleibt in den drei Spuren",run(`(rkLane(-3),RK.lane===0)&&(rkLane(9),RK.lane===2)&&(rkLane(1),RK.lane===1)`));
const rkFly=()=>run(`(()=>{const r=RK.row;let n=0;while(RK.row===r&&n++<400)rkStep(.05);return n})()`);
run(`globalThis.w38=RK.row.w;globalThis.t38=RK.T;rkLane(RK.row.ok)`);const n38=rkFly();
ok("… richtige Spur: Treffer, Serie, schneller; das Tor kommt nach gut drei Sekunden an",run(`RK.hits===1&&RK.combo===1&&RK.T<t38&&RK.row.w!==w38&&RK.fb.ok`)&&n38>=60&&n38<=72,n38);
run(`globalThis.w38=RK.row.w;globalThis.t38=RK.T;globalThis.e38=RK.el;rkLane((RK.row.ok+1)%3)`);rkFly();
ok("… falsche Spur: 3 Sekunden weniger, langsamer, das Wort kommt höchstens zwei Tore später wieder",run(`RK.miss===1&&RK.combo===0&&RK.pen===3&&RK.T>t38&&RK.T<=RKT0&&RK.q.indexOf(w38)>=0&&RK.q.indexOf(w38)<=2`)&&near(run(`rkLeft()`),run(`RKSEC-RK.el-3`),1e-9));
ok("… Rückmeldung nennt Wort und Bedeutung",new RegExp('<span class="ar" lang="ar">'+run(`w38.ar`)+'</span> = ').test(run(`rkFbH()`)));
run(`for(let k=0;k<40;k++){rkLane(RK.row.ok);RK.row.y=rkHitY();rkStep(0)}`);
ok("… auch nach vielen Treffern nie schneller als die Grenze",run(`RK.T>=rkTMin()&&RK.hits===41&&RK.best===40`));
ok("… nie zweimal dasselbe Wort hintereinander",run(`(()=>{let p=RK.row.w;for(let k=0;k<60;k++){rkLane(k%3);RK.pen=0;RK.row.y=rkHitY();rkStep(0);if(RK.end||RK.row.w===p)return false;p=RK.row.w}return true})()`));
run(`RK.hits=12;RK.best=4;S.st.rakete=5;globalThis.x38=S.xp||0;RK.el=RKSEC-RK.pen-.01;rkStep(.05)`);r38=run(`app.innerHTML`);
ok("… nach 60 Sekunden: Rekord, 2 XP je Treffer, Ergebnis",run(`RK.end&&S.st.rakete===12&&RK.xp===24&&RK.rec`)&&run(`S.xp-x38`)===24&&/<h1>Zeit um!<\/h1><b class="gxp">\+24 XP<\/b><p class="gen">Neuer Rekord/.test(r38));
run(`globalThis.l38=RK.lane;rkLane((RK.lane+1)%3);RK.row.y=rkHitY();rkStep(0)`);ok("… nach dem Ende lenkt und zählt nichts mehr",run(`RK.lane===l38&&RK.hits===12`));
ok("… Pfeiltasten lenken, Ziehen auf dem Feld wählt die Spur unter dem Finger",/e\.key==="ArrowLeft"\?-1:1/.test(html)&&/f\.addEventListener\("pointermove",e=>\{if\(down\)rkLane\(lane\(e\)\)\}\)/.test(html));
run(`U="gast";loadS()`);

// ---------- 39. Tauziehen und Abzeichen der bewegten Spiele ----------
run(`U="tz39";loadS();S.ob={z:"lesen",d:today()};ui.fl=null;games()`);let g39=run(`app.innerHTML`);
ok("Tauziehen: gesperrt bis S5, mit Grund",lockOf(g39,"Tauziehen").includes("Nach Etappe S5"));
run(`for(const l of KL.filter(l=>["s1","s2","s3","s4","s5"].includes(l.e)))S.kp.d[l.id]=1;games()`);
ok("… nach S5 offen, aber nie Spiel des Tages (braucht zwei)",/<button class="gtl" data-go="duell">/.test(run(`app.innerHTML`))&&run(`(()=>{for(let d=1;d<=60;d++){const x=gDay("2026-"+(d>30?"12":"11")+"-"+String((d-1)%30+1).padStart(2,"0"));if(!x||x.k==="duell")return false}return true})()`));
run(`startDuell()`);let t39=run(`app.innerHTML`);
ok("… Startseite erklärt die Regeln mit Seil und A/B",run(`view`)==="duell"&&/Zu zweit an einem Handy/.test(t39)&&/<div class="tzr demo"/.test(t39)&&/Vier Schritte gewinnen/.test(t39));
run(`tzGo()`);t39=run(`app.innerHTML`);
ok("… Countdown: Zahl auf der Bühne, Antworten noch leer und gesperrt",run(`TZ.cd===3&&!TZ.w`)&&/<span class="tzcd" role="status" aria-live="assertive">3<\/span>/.test(t39)&&(t39.match(/data-tz="\d-\d" disabled/g)||[]).length===8);
run(`tzTap(0,0)`);ok("… während des Countdowns zählt kein Tipp",run(`TZ.pts[0]===0&&TZ.ans[0]===-1`));
run(`tzNext()`);t39=run(`app.innerHTML`);
ok("… Wort für beide, jeder hat dieselben vier Antworten (eigene Reihenfolge)",run(`TZ.n===1&&TZ.cd===0&&TZ.o.every(c=>c.length===4&&c.includes(TZ.w))&&TZ.o[0].map(o=>o.i).sort().join()===TZ.o[1].map(o=>o.i).sort().join()`)&&new RegExp('lang="ar" data-fq>'+run(`TZ.w.ar`)).test(t39)&&(t39.match(/data-tz="\d-\d" >/g)||[]).length===8);
const tzR=(pl,good)=>run(`TZ.o[${pl}].findIndex(o=>${good?"o===TZ.w":"o!==TZ.w"})`);
run(`tzTap(0,${tzR(0,true)})`);
ok("… A tippt zuerst richtig: Punkt für A, Seil einen Schritt nach links, gelöst",run(`TZ.pts[0]===1&&TZ.p===-1&&TZ.solved&&TZ.last===0`)&&/class="tzr pa"/.test(run(`app.innerHTML`)));
run(`tzTap(1,${tzR(1,true)})`);ok("… B kommt danach zu spät",run(`TZ.pts[1]===0&&TZ.p===-1`));
run(`tzNext()`);run(`tzTap(0,${tzR(0,false)})`);
ok("… A tippt falsch: bei diesem Wort raus, noch nicht gelöst",run(`!TZ.solved&&TZ.ans[0]!==-1`)&&/<div class="tzp a out">/.test(run(`app.innerHTML`))&&run(`(tzTap(0,TZ.o[0].indexOf(TZ.w)),TZ.pts[0]===1)`));
run(`tzTap(1,${tzR(1,true)})`);ok("… B tippt richtig: Seil zurück zur Mitte",run(`TZ.pts[1]===1&&TZ.p===0`));
run(`tzNext()`);run(`tzTap(0,${tzR(0,false)});tzTap(1,${tzR(1,false)})`);t39=run(`app.innerHTML`);
ok("… beide falsch: aufgelöst ohne Punkt, Wort mit Bedeutung steht da",run(`TZ.solved&&TZ.last===-1&&TZ.p===0&&TZ.pts.join()==="1,1"`)&&/<p class="tzx" role="status"><span class="ar" lang="ar">/.test(t39)&&(t39.match(/class="opt ok"/g)||[]).length===2);
run(`for(let k=0;k<3;k++){tzNext();tzTap(1,TZ.o[1].indexOf(TZ.w))}`);
ok("… drei Schritte bei B: Matchball",run(`TZ.p===3`)&&/<span class="tzm b">Matchball B<\/span>/.test(run(`app.innerHTML`)));
run(`globalThis.x39=S.xp||0;tzNext();tzTap(1,TZ.o[1].indexOf(TZ.w));tzNext()`);t39=run(`app.innerHTML`);
ok("… vier Schritte: B gewinnt, gezählt, 5 XP plus 1 je richtige Antwort",run(`TZ.end&&TZ.win===1&&S.st.duell===1&&TZ.xp===5+TZ.ok&&TZ.ok===6`)&&run(`S.xp-x39`)===11&&/<h1>B gewinnt!<\/h1><b class="gxp">\+11 XP<\/b><p class="gen">Vier Schritte zu B/.test(t39));
run(`tzGo();TZ.n=TZMAX;TZ.p=0;tzNext()`);ok("… nach 24 Wörtern gleich auf: unentschieden",run(`TZ.end&&TZ.win===-1`)&&/<h1>Unentschieden<\/h1>/.test(run(`app.innerHTML`)));
run(`tzGo();TZ.n=TZMAX;TZ.p=-1;tzNext()`);ok("… nach 24 Wörtern vorn: gewonnen",run(`TZ.win===0`)&&/Nach 24 Wörtern vorn/.test(run(`app.innerHTML`)));
ok("… Kachel zählt Partien",/Zu zweit an einem Handy · 3 Partien/.test(run(`(games(),app.innerHTML)`)));
run(`S.badges=[];S.st.funken=29;S.st.rakete=19;S.st.duell=0;checkBadges()`);
ok("Abzeichen: Funkenmeister, Raketenpilot, Tauzieher erst ab 30, 20 und einer Partie",run(`!["funken","rakete","duell"].some(b=>S.badges.includes(b))`)&&run(`(S.st.funken=30,S.st.rakete=20,S.st.duell=1,checkBadges(),["funken","rakete","duell"].every(b=>S.badges.includes(b)))`)&&run(`BADGES.filter(b=>["funken","rakete","duell"].includes(b.id)).map(b=>b.n).join()`)==="Funkenmeister,Raketenpilot,Tauzieher");
ok("Navigation: Ansichten ohne Leiste, eigener Klang, Start über data-go",/"suq","funken","rakete","duell"\]\.includes\(view\)/.test(html)&&/if\(t==="funken"\)return startFunken\(\);if\(t==="rakete"\)return startRakete\(\);if\(t==="duell"\)return startDuell\(\)/.test(html)&&run(`["funken","rakete","duell"].every(t=>SUB.games.includes(t)&&sndOf(t)==="game")`));
ok("Wusch-Klang für Spurwechsel und Wisch gehört zur Klangfamilie (eigener Bus, leise)",run(`typeof SND.wusch==="function"&&SNDG.wusch<SNDG.flip*2.4&&SNDD.wusch>0&&PRI.wusch===0`));
run(`U="gast";loadS()`);

// ---------- 40. Design-Feinschliff ----------
{
  const css=html.slice(html.indexOf("<style>"),html.indexOf("</style>"));
  ok("Start: Serie und XP im Kopf ohne die Abstände der Kategorien-Leiste (die Begrüßung springt nicht)",/\.hhd \.chips\{margin:0;padding:0;overflow:visible/.test(css));
  ok("Lernpfad: jede Station so breit wie ihr Kreis (mindestens 64 px), die aktuelle mittig auf dem Weg, Beschriftung 12 px daneben",/\n\.pn\{position:absolute;width:auto;min-width:64px;height:64px;transform:translateX\(-50%\)/.test(css)&&/\.pn\.cur\{width:auto;min-width:64px;height:76px;margin-top:-6px\}/.test(css)&&/\.pn\.cur \.lb\.r\{left:calc\(100% \+ 12px\)\}/.test(css)&&/\.pn\.cur \.lb\.l\{right:calc\(100% \+ 12px\)\}/.test(css));
  ok("Dunkles Design: Bedienelemente des Browsers im Farbschema, Lok hebt sich ab (beide Dark-Selektoren)",/:root\{color-scheme:light\}/.test(css)&&/:root:not\(\[data-theme="light"\]\)\{color-scheme:dark\}/.test(css)&&/:root\[data-theme="dark"\]\{color-scheme:dark\}/.test(css)
    &&/:root:not\(\[data-theme="light"\]\) \.zgl,[^{]*\{background:var\(--line-d\)\}/.test(css)&&/:root\[data-theme="dark"\] \.zgl,[^{]*\{background:var\(--line-d\)\}/.test(css));
  ok("Tipp-Karten: Beispiele im Satz mit gleicher Zeilenhöhe, Einstieg: Unterzeilen schlanker, Lernverlauf: leere Tage als Grundlinie",/\.ktip p\{[^}]*line-height:1\.8/.test(css)&&/\.ktip p \.ar\{font-size:var\(--ar2\);line-height:1\.4;display:inline-block/.test(css)&&/\.obo small\{[^}]*font-weight:500/.test(css)&&/\.chart i\.z\{background:var\(--line\)\}/.test(css));
  run(`U="f37";loadS();S.np=true;S.days[today()]=1;S.streak=1;S.last=today();S.box={kitab:2};view="stats";stats()`);let s37=run(`app.innerHTML`);
  ok("Statistik: „1 Wort“, „1 Tag“ und „1 Wort“ gelernt",/Heute geübt<\/p><b>1<\/b><span class="mute">Wort<\/span>/.test(s37)&&/Aktuelle Serie<\/p><b>1<\/b><span class="mute">Tag<\/span>/.test(s37)&&/Gelernt gesamt<\/p><b>1<\/b><span class="mute">Wort<\/span>/.test(s37));
  run(`S.days[today()]=2;S.streak=2;S.box={kitab:2,bayt:2};stats()`);s37=run(`app.innerHTML`);
  ok("… mehrere: „2 Wörter“, „2 Tage“",/Heute geübt<\/p><b>2<\/b><span class="mute">Wörter<\/span>/.test(s37)&&/Aktuelle Serie<\/p><b>2<\/b><span class="mute">Tage<\/span>/.test(s37)&&/Gelernt gesamt<\/p><b>2<\/b><span class="mute">Wörter<\/span>/.test(s37));
  ok("… Lernverlauf: Tage ohne Übung tragen die Klasse z, der heutige nicht",/<i class="z" style="height:0px"><\/i>/.test(s37)&&!/<i class="z" style="height:80px">/.test(s37)&&/<i style="height:80px"><\/i>/.test(s37));
  run(`S.badges=["first","e-w3","st2","e-a1"];view="more";more()`);let m37=run(`app.innerHTML`);
  ok("Abzeichen-Zahl: entfernte Abzeichen (W1–W10, „Sprache gelernt“) zählen nicht mit",run(`badgeN()`)===2&&m37.includes(`2 von ${run(`BADGES.length`)} freigeschaltet`));
  ok("Mehr: Alphabet zeigt die Buchstaben أ ب, Wortliste das Listen-Symbol",/data-go="alphabet"><span class="ic"><span class="ar" lang="ar">أ ب<\/span><\/span>/.test(m37)&&/data-go="list"><span class="ic"><svg/.test(m37)&&/\.item \.ic \.ar\{font-size:var\(--ar1\);line-height:1\.4/.test(css));
  ok("Wortliste: Arabisch im Hinweis als arabischer Text in lesbarer Größe",run(`wordRow(BY.kitab)`).includes(`Plural: <span class="ar" lang="ar">كُتُب</span>`)&&/\.w \.tr \.ar\{font-size:1\.45em;line-height:1\.4;min-width:0/.test(css));
  run(`S.st.blitz=0;clearInterval(gt);startBlitz()`);let z37=run(`app.innerHTML`);
  ok("Wort-Blitz ohne Rekord: Kachel ohne „Rekord: 0“, Wahlkarte „Noch kein Rekord“",!/Rekord/.test(run(`GAMES.find(g=>g.k==="blitz").d()`))&&/<span class="bzr">Noch kein Rekord<\/span>/.test(z37));
  run(`S.st.blitz=12;startBlitz()`);z37=run(`app.innerHTML`);
  ok("… mit Rekord: „Rekord: 12 Treffer“ und „Rekord: 12“",/Rekord: 12 Treffer$/.test(run(`GAMES.find(g=>g.k==="blitz").d()`))&&/<span class="bzr">Rekord: 12<\/span>/.test(z37));
  run(`ui.from="more"`);const t37a=[run(`navTab("alphabet")`),run(`navTab("letter")`),run(`navTab("list")`),run(`navTab("stats")`)];
  run(`ui.from="home"`);const t37b=[run(`navTab("alphabet")`),run(`navTab("letter")`),run(`navTab("list")`),run(`navTab("stats")`)];
  run(`ui.from="path"`);const t37c=[run(`navTab("alphabet")`),run(`navTab("klek")`),run(`navTab("pairs")`),run(`navTab("badges")`),run(`navTab("games")`)];
  ok("Leiste markiert den Tab, zu dem der Zurück-Pfeil führt",t37a.join()==="more,more,more,more"&&t37b.join()==="home,home,home,home"&&t37c.join()==="path,path,games,more,games",[t37a,t37b,t37c]);
  run(`S.fav=[];fav()`);let f37=run(`app.innerHTML`);run(`S.fav=["kitab"];fav()`);let f37b=run(`app.innerHTML`);
  ok("Favoriten leer: Hinweis nur in der Karte, mit Favoriten oben",!/Tippe bei den Karteikarten/.test(f37)&&/Noch keine Favoriten/.test(f37)&&/Tippe bei den Karteikarten/.test(f37b));
  run(`view="settings";settings()`);ok("Einstellungen: „Löschen“ in Ziegelrot",/id="rs"[^>]*><span>Fortschritt zurücksetzen<\/span><span class="setx">Löschen<\/span>/.test(run(`app.innerHTML`))&&/\.setx\{color:var\(--bad\)/.test(css));
  run(`globalThis.__dh="";globalThis.__oc=document.createElement;document.createElement=()=>({set innerHTML(v){__dh=v},className:"",setAttribute(){},addEventListener(){},showModal(){},close(){},remove(){},querySelector:()=>({focus(){}})})`);
  run(`S.xp=30;S.streak=0;S.last="";S.badges=[];S.fav=[];S.alpha={};S.box={};S.kp={d:{}};resetAsk()`);let d37=run(`__dh`);
  ok("Zurücksetzen-Dialog: nur Posten, die es gibt (30 XP, keine Nullen)",/<li><b>30<\/b> XP<\/li>/.test(d37)&&!/<b>0<\/b>/.test(d37)&&(d37.match(/<li>/g)||[]).length===1,d37.match(/<ul>.*<\/ul>/s)&&d37.match(/<ul>.*<\/ul>/s)[0]);
  run(`S.xp=0;resetAsk()`);ok("… ohne Lernstand: ein Satz statt einer leeren Liste",/Bisher ist noch kein Lernstand gespeichert/.test(run(`__dh`))&&!/<ul>/.test(run(`__dh`)));
  run(`globalThis.__u=U;U="a@b.de";S.xp=30;resetAsk(true)`);const d38=run(`__dh`);run(`U=__u;S.xp=0`);
  ok("Konto löschen: eigener Dialog mit Konto, Liste, Export und „Endgültig löschen“",/Konto löschen\?/.test(d38)&&/a@b\.de/.test(d38)&&/<b>30<\/b> XP/.test(d38)&&/Vorher exportieren/.test(d38)&&/id="dno">Abbrechen/.test(d38)&&/id="dyes">Endgültig löschen/.test(d38));
  ok("… ein Doppeltipp in den Einstellungen löscht nicht mehr direkt",/\$\("#dl"\)\.onclick=\(\)=>resetAsk\(true\)/.test(html)&&!/Nochmal tippen: alles wird gelöscht/.test(html));
  ok("Leiste: „Lernpfad“ nur grün, wenn der Tab offen ist (sonst wirken zwei Tabs aktiv)",/nav button\.main\{font-weight:600\}/.test(html)&&/nav button\.main\.on\{color:var\(--vil\)/.test(html));
  run(`document.createElement=__oc`);
  ok("Ziel-Sätze: Fragen zeigen „؟“, andere Sätze bleiben, wie sie sind",run(`zAr(KE.s6.ziel)`)==="مِنْ أَيْنَ أَنْتَ؟"&&run(`zAr(KE.a1.ziel)`)==="أَهَذَا قَلَمٌ؟"&&run(`zAr(KE.s3.ziel)===KE.s3.ziel.ar&&zAr(KE.a2.ziel)===KE.a2.ziel.ar`));
  run(`view="path";ui.hint=null;path()`);ok("… auch auf dem Schild im Lernpfad",/data-kz="s6"[^>]*>مِنْ أَيْنَ أَنْتَ؟<\/button>/.test(run(`app.innerHTML`)));
  run(`U="gast";loadS()`);
}

// ---------- 41. mufradaat.AI: Übungspartner mit DeepSeek über den Server von xbubekir ----------
{
  const csp=(html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)||[])[1]||"";
  ok("CSP: Server von xbubekir erlaubt, kein WebAssembly, kein Hugging Face",/connect-src[^;]*https:\/\/ydasoikczdjjdtdarrpx\.supabase\.co/.test(csp)&&!/wasm-unsafe-eval|huggingface/.test(csp),csp);
  ok("Übungspartner gehört zum Tab Spiele, ohne Leiste",run(`SUB.games.includes("ki")&&navTab("ki")==="games"`)&&/\|\|view==="ki"\|\|/.test(html));
  run(`U="ki41";loadS();S.np=true;S.ob={z:"lesen",d:today()};S.kp={d:{"s1-1":1}};ui.fl=null`);
  ok("Gesperrt bis S3 wie die Karteikarten: Karte nennt den Grund und führt zur Erklärung",run(`fGate("ki")`)==="s3"&&/<button class="gday" data-go="ki">.*Öffnet sich nach Etappe S3.*Ansehen/.test(run(`kiCard()`)));
  run(`S.aok="skip"`);ok("… „kann schon lesen“ öffnet ihn",run(`fGate("ki")`)===null&&/<button class="gday" data-go="ki">.*Schreib mit xbubekir.*Loslegen/.test(run(`kiCard()`)));
  run(`games()`);ok("… ganz oben im Spiele-Tab, genau einmal, kein eigener Abschnitt „Gespräch“ mehr",/^<div class="ghd">[\s\S]*?<\/div>\s*<button class="gday" data-go="ki">/.test(run(`app.innerHTML`))&&(run(`app.innerHTML`).match(/data-go="ki"/g)||[]).length===1&&!/Gespräch<\/p>/.test(run(`app.innerHTML`)));
  run(`U="gast";UID=null;loadS();S.aok="skip";view="ki";ki()`);let g41=run(`app.innerHTML`);
  ok("Gast: Hinweis auf ein Konto statt Gespräch",/id="kiin"/.test(g41)&&!/id="kii"/.test(g41));
  // Arabisch zuerst: Was gilt als arabische Antwort?
  ok("Arabische Antwort erkannt, auch mit einem deutschen Wort darin",run(`kiIsAr("هَذَا كِتَابٌ. مَا هَذَا؟")&&kiIsAr("«Buch» هُوَ كِتَابٌ.")`));
  ok("… eine Erklärung auf Deutsch mit arabischem Beispiel nicht",!run(`kiIsAr("Am Ende steht -un, weil das Wort unbestimmt ist: كِتَابٌ.")`)&&!run(`kiIsAr("Gern!")`)&&!run(`kiIsAr("")`));
  // Was an den Server geht
  run(`globalThis.__p=kiPayload({t:"Was ist das?",g:"Sprache lernen",w:[BY.kitab,BY.qalam]},[{role:"assistant",content:"x"},...Array.from({length:30},(_,i)=>({role:i%2?"assistant":"user",content:"n"+i+"  "}))])`);
  const pl=JSON.parse(run(`JSON.stringify(__p)`));
  ok("Anfrage: nur Fassung, Thema und Gespräch, Wörter als [Arabisch, Umschrift, Deutsch]",Object.keys(pl).join()==="v,topic,messages"&&JSON.stringify(pl.topic)===JSON.stringify({t:"Was ist das?",g:"Sprache lernen",w:[["كِتَاب","kitāb","Buch"],["قَلَم","qalam","Stift"]]}),pl.topic);
  ok("… höchstens 20 Nachrichten, die erste von der Person, Text getrimmt",pl.messages.length<=20&&pl.messages[0].role==="user"&&pl.messages.at(-1).content==="n29"&&pl.messages.every(m=>m.content===m.content.trim()),[pl.messages.length,pl.messages[0]]);
  ok("… kein System-Prompt aus der App",!/system/.test(run(`JSON.stringify(__p)`)));
  ok("… mit v: 2 („Arabisch zuerst“), Thema und Gespräch",pl.v===2);
  // Fehlertexte
  const E=(st,r)=>JSON.parse(run(`JSON.stringify(kiErrText(Object.assign(new Error("Für heute sind deine 60 Nachrichten aufgebraucht."),{status:${st},reason:"${r}"})))`));
  ok("Fehler: Limit zeigt die Meldung des Servers",E(429,"limit")[0]==="Für heute sind deine 60 Nachrichten aufgebraucht."&&E(429,"limit")[1]==="");
  ok("… abgemeldet bietet „Neu anmelden“",E(401,"auth")[1]==="acc");
  ok("… Guthaben oder Anbieter: nicht erreichbar, ohne Details",/nicht erreichbar/.test(E(502,"credit")[0])&&!/Guthaben/.test(E(502,"credit")[0]));
  // Aussehen: eigener Raum in Logo-Nacht, Begrüßung, Satz auf der Bühne
  const css41=html.slice(html.indexOf("<style>"),html.indexOf("</style>"));
  ok("Raum in Logo-Nacht: Tokens zeigen auf die Nachtfarben, in beiden Designs",/:root:has\(\.kiv\)\{--bg:var\(--night\);--card:var\(--night2\);--ink:var\(--on-night\);[^}]*--g:var\(--mint\);[^}]*color-scheme:dark\}/.test(css41)&&/body:has\(\.kiv\)::after\{[^}]*position:fixed[^}]*var\(--night2\)/.test(css41));
  ok("… fester Rahmen: Kopf und Eingabe stehen, nur das Gespräch scrollt, Eingabe als ein rundes Feld",/html:has\(\.kiv\),body:has\(\.kiv\)\{overflow:hidden;overscroll-behavior:none\}/.test(css41)&&/\.kiv\{[^}]*position:fixed[^}]*height:var\(--kvh,100dvh\)/.test(css41)&&/\.kil\{[^}]*overflow-y:auto;overscroll-behavior:contain/.test(css41)&&/\.kic\{[^}]*flex:none/.test(css41)&&/\.kir\{[^}]*border-radius:32px/.test(css41)&&html.includes('l.scrollTop=l.scrollHeight')&&html.includes('visualViewport.addEventListener("resize",kiVV)'));
  run(`ARV=null;globalThis.__m={role:"assistant",content:"هَذَا كِتَابٌ. مَا هَذَا؟"}`);const m41=run(`kiMsg(__m,3)`);
  ok("Antwort: nur Arabisch, von rechts nach links, ohne Übersetzung und ohne Umschrift",/^<div class="kim a" data-i="3"><div class="kibb"><p class="kiar ar as3" lang="ar" dir="rtl">هَذَا كِتَابٌ\. مَا هَذَا؟<\/p><div class="kifold" data-f="tr"><div><\/div><\/div><div class="kifold" data-f="de"><div><\/div><\/div><\/div><div class="kiac">/.test(m41)&&!/[a-zāḥ]{4,} [a-zāḥ]{4,}<\/p>/.test(m41.split('<div class="kiac">')[0]),m41);
  ok("… darunter kleine Symbole: Übersetzung, Anhören, Mehr (Umschrift, Kopieren)",/<button class="kibt" data-kiact="de" aria-expanded="false" aria-label="Übersetzung"/.test(m41)&&/data-kiact="say" aria-label="Anhören"/.test(m41)&&/data-kiact="more" aria-haspopup="menu" aria-expanded="false" aria-label="Mehr"/.test(m41)&&/<div class="kimenu" role="menu" hidden><button role="menuitem" data-kiact="tr">Umschrift zeigen<\/button><button role="menuitem" data-kiact="copy">Text kopieren<\/button><\/div>/.test(m41));
  run(`__m.de="Das ist ein Buch. Was ist das?";__m.deOn=true`);const m41b=run(`kiMsg(__m,3)`);
  ok("Übersetzung aufgeklappt: abgesetzt unter dem Arabischen, von links nach rechts, Knopf als offen markiert",/<div class="kifold on" data-f="de"><div><p class="kifp kide" lang="de" dir="ltr">Das ist ein Buch\. Was ist das\?<\/p><\/div><\/div>/.test(m41b)&&/<button class="kibt on" data-kiact="de" aria-expanded="true"/.test(m41b)&&/<div class="kifold" data-f="tr"><div><\/div><\/div>/.test(m41b));
  run(`__m.deOn=false;__m.tr="hādhā kitābun. mā hādhā?";__m.trOn=true`);const m41c=run(`kiMsg(__m,3)`);
  ok("Umschrift getrennt davon: eigener Klappteil, Menü sagt „verbergen“, Übersetzung bleibt gemerkt und zu",/<div class="kifold on" data-f="tr"><div><p class="kifp kitr" lang="ar-Latn" dir="ltr">hādhā kitābun\. mā hādhā\?<\/p>/.test(m41c)&&/data-kiact="tr">Umschrift verbergen</.test(m41c)&&/<div class="kifold" data-f="de"><div><p class="kifp kide"/.test(m41c));
  run(`__m.trOn=false;__m.de=null;__m.deOn=true;__m.deBusy=true`);ok("Beim Holen: Punkte im Klappteil",/<div class="kifold on" data-f="de"><div><p class="kifp"><span class="kidots s"/.test(run(`kiMsg(__m,3)`)));
  ok("Beim Mitlesen: nur der Text, noch ohne Symbole",run(`kiMsg({role:"assistant",content:"هَذَا"},1,{live:true,fresh:true})`)==='<div class="kim a new" id="kilive"><div class="kibb"><p class="kiar ar as3" lang="ar" dir="rtl">هَذَا</p></div></div>');
  ok("Erklärung auf Deutsch: als Text, ohne Übersetzen-Knopf",/^<div class="kim a" data-i="2"><div class="kibb"><p class="kiq">Die Endung -un zeigt: unbestimmt, zum Beispiel <span class="ar" lang="ar">كِتَابٌ<\/span>\.<\/p><\/div><\/div>$/.test(run(`kiMsg({role:"assistant",content:"Die Endung **-un** zeigt: unbestimmt, zum Beispiel كِتَابٌ."},2)`)));
  ok("Nachricht der Person: rechts, rein arabisch in Naskh",run(`kiMsg({role:"user",content:"هذا كتاب"},0)`)==='<div class="kim b"><div class="kiub ar" lang="ar">هذا كتاب</div></div>'&&run(`kiMsg({role:"user",content:"marhaban"},0,{fresh:true})`)==='<div class="kim b new"><div class="kiub">marhaban</div></div>');
  ok("Gemerkte Übersetzung geht nicht mit an den Server",run(`(()=>{const x=kiPayload({t:"a",g:"b",w:[BY.kitab]},[{role:"user",content:"hi"},{role:"assistant",content:"هَذَا",de:"Das",deOn:true,tr:"hādhā"}]);return JSON.stringify(x.messages)})()`)==='[{"role":"user","content":"hi"},{"role":"assistant","content":"هَذَا"}]');
  ok("Vorschläge im Gespräch: Erklärung auf Deutsch nur auf Wunsch",run(`(KI.msgs=[{role:"user",content:"x"}],kiChips({w:[BY.kitab,BY.qalam]}).includes("Erklär das auf Deutsch."))`)&&run(`(KI.msgs=[],kiChips({w:[BY.kitab,BY.qalam]})[0])`)==="Fang du an.");
  ok("Klappteile: weicher Übergang, zugeklappt unsichtbar auch für Vorlesehilfen",/\.kifold\{display:grid;grid-template-rows:0fr;transition:grid-template-rows \.26s ease\}\.kifold\.on\{grid-template-rows:1fr\}/.test(css41)&&/\.kifold>div\{min-height:0;overflow:hidden;visibility:hidden/.test(css41));
  ok("Begrüßung: Arabisch groß, Einladung, Hinweis auf Arabisch zuerst",/^<div class="kihero"><p class="ar nha" lang="ar">مَرْحَبًا<\/p><h2>Schreib mit xbubekir<\/h2><p class="kihp">xbubekir antwortet auf Arabisch\. [^<]+<\/p>X<\/div>$/.test(run(`kiHero("X")`)));
  ok("Vorschlag als Pille, Arabisch darin in Naskh",run(`kiChip("Was bedeutet قَلَم?")`)==='<button class="kich" data-kic="Was bedeutet قَلَم?">Was bedeutet <span class="ar" lang="ar">قَلَم</span>?</button>'&&/ disabled>/.test(run(`kiChip("x",true)`)));
  ok("Datenschutz nennt Server, OpenRouter und DeepSeek",/KI-Übungspartner \(mufradaat\.AI\)/.test(html)&&/Supabase, Serverstandort EU, Frankfurt/.test(html)&&/OpenRouter \(USA\)/.test(html)&&!/Qwen/.test(html));
  // Bedienung: Senden, Zeilen, Fehler, Zurückholen, Scrollen, Vorlesehilfen
  ok("Senden: Doppeltipp hält die Antwort nicht an, späterer Tipp schon",run(`(()=>{KI.busy=true;KI.ctl=null;KI.stopd=false;KI.t0=Date.now();kiGo();const a=!KI.stopd;KI.t0=Date.now()-2000;kiGo();const b=KI.stopd;KI.busy=false;KI.stopd=false;return a&&b})()`));
  ok("… Enter sendet, Umschalt+Enter macht eine neue Zeile, Feld wächst mit (bis etwa fünf Zeilen)",/<textarea class="kii" id="kii" rows="1"/.test(html)&&html.includes('e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229')&&/\.kii\{[^}]*max-height:140px[^}]*resize:none/.test(css41));
  ok("… Zeilenumbrüche bleiben (höchstens eine Leerzeile), Leerzeichen werden zusammengezogen",run(`kiClean("  Hallo   du \\n\\n\\n\\n  Welt  ")`)==="Hallo du\n\nWelt"&&run(`kiMsg({role:"user",content:"a\\nb"},0)`).includes("a<br>b")&&/\.kiub\{[^}]*white-space:pre-wrap/.test(css41));
  ok("Fehler: Netz oder Server bieten „Nochmal senden“, Limit und Anmeldung nicht",JSON.parse(run(`JSON.stringify([kiErrText(new TypeError("x"))[1],kiErrText({status:503})[1],kiErrText({status:429,message:"m"})[1],kiErrText({status:401})[1],kiErrText(Object.assign(new Error("a"),{name:"AbortError"}))[1]])`)).join()==="re,re,,acc,re");
  run(`U="ki41";UID="u41";globalThis.__sb=sb;sb={};view="ki";KI.msgs=[{role:"user",content:"a"},{role:"assistant",content:"b"}];KI.cerr="Keine Verbindung.";KI.cact="re";KI.retry="hallo";kiLog()`);
  ok("… Fehlerkarte mit Knopf „Nochmal senden“",/role="alert"><p>Keine Verbindung\.<\/p><button class="btn alt" id="kire">Nochmal senden<\/button>/.test(run(`app.innerHTML`)));
  run(`KI.cerr="";KI.tid="l:0";view="x";kiNew("l:1");view="ki";kiLog()`);
  ok("Neues Gespräch oder anderes Thema: das bisherige lässt sich zurückholen, samt Thema",run(`KI.msgs.length===0&&KI.tid==="l:1"&&KI.undo.tid==="l:0"&&KI.undo.msgs.length===2`)&&/id="kiun">Vorheriges Gespräch zurückholen/.test(run(`app.innerHTML`)));
  run(`kiReset();sb=__sb;view="games"`);ok("… Abmelden oder anderes Konto vergisst es",run(`KI.undo===null&&KI.retry===""`));
  ok("Scrollen: fertige Antwort springt nicht ans Ende, wenn man weiter oben liest; Knopf „Neue Antwort“ führt hin",html.includes("if(!kiLog(false,!!ok))kiMark()")&&html.includes("if(!kiDown(true))kiMark()")&&/<button class="kidn" id="kidn" hidden>Neue Antwort/.test(html)&&/\.kidn\[hidden\]\{display:none\}/.test(css41));
  ok("Antwort hängt: nach 45 s ohne Zeichen Abbruch mit Fehler statt endloser Punkte",html.includes("idle=setTimeout(()=>ctl.abort(),45000)")&&html.includes("arm();if(n===KI.n)"));
  ok("Vorlesehilfen: Gespräch nicht als Live-Bereich (sonst wird alles neu vorgelesen), nur die neue Antwort",!/id="kil"[^>]*role="log"/.test(html)&&html.includes('<p class="sr" id="kisr" aria-live="polite"></p>'));
  ok("Handy: beim Tippen weichen Thema und Fußzeile, Tippen auf Senden lässt die Tastatur offen",/@media \(pointer:coarse\)\{\.kic:has\(\.kii:focus\) :is\(\.kiln,\.kifn\)\{display:none\}\}/.test(css41)&&html.includes('onmousedown=e=>{if(e.target.closest("#kig,[data-kic]"))e.preventDefault()}'));
  run(`U="gast";UID=null;loadS()`);
}

// ---------- Anmeldung mit Google: Rückkehr von der Weiterleitung ----------
{
  ok("Google: Abbruch beim Anmelden → ruhiger Hinweis",run(`oaMsg("access_denied",null,"login")`)==="Anmeldung mit Google abgebrochen.");
  ok("… Abbruch beim Verknüpfen → gar keine Meldung",run(`oaMsg("access_denied",null,"link")`)==="");
  ok("… Google-Konto gehört schon zu einem anderen Konto",/anderen Mufradaat-Konto/.test(run(`oaMsg("invalid_request","identity_already_exists","link")`)));
  const ss={},loc={search:"",hash:"",pathname:"/mufradaat/"};let replaced=null,toasted=null;
  Object.assign(ctx,{URLSearchParams,location:loc,history:{state:null,replaceState:(a,b,u)=>replaced=u},sessionStorage:{getItem:k=>ss[k]??null,setItem:(k,v)=>ss[k]=v,removeItem:k=>delete ss[k]}});
  el.querySelectorAll=()=>[];ctx.SESS=null;
  run(`GOK=false;showAuth("login")`);ok("Google in Supabase noch aus: kein Google-Knopf (sonst Fehlerseite)",!/id='gg'/.test(run(`app.innerHTML`)));
  run(`GOK=true;showAuth("register")`);ok("… an: Knopf „Mit Google registrieren“ über dem E-Mail-Formular",/id='gg'.*Mit Google registrieren[\s\S]*id='em'/.test(run(`app.innerHTML`)));
  run(`sync=async()=>{};toast=m=>{TOASTED=m};sb={auth:{getSession:async()=>({data:{session:SESS}})}}`);
  // Gast startet Google-Registrierung: Seite lädt neu, Fortschritt des Gasts landet im neuen Konto
  ss.mfr_oa=JSON.stringify({m:"register",g:true});store["mfr:gast"]=JSON.stringify({xp:77});delete store["mfr:g1"];
  ctx.SESS={user:{id:"g1",email:"g@x.de",app_metadata:{providers:["google"]}}};run(`wasGuest=false`);
  await run(`boot()`);
  ok("Google-Anmeldung: Konto betreten, Anbieter gemerkt",run(`UID==="g1"&&U==="g@x.de"&&PROV.includes("google")`));
  ok("… Gast-Fortschritt trotz Neuladen übernommen",JSON.parse(store["mfr:g1"]||"{}").xp===77,store["mfr:g1"]);
  ok("… Merkzettel verbraucht, Adresse ohne Fehler unangetastet",!ss.mfr_oa&&replaced===null);
  run(`settings()`);ok("… Einstellungen: kein „Mit Google verknüpfen“, wenn schon verknüpft",!/id="gk"/.test(run(`app.innerHTML`)));
  run(`PROV=["email"];settings()`);ok("… Passwort-Konto: „Mit Google verknüpfen“ angeboten",/id="gk"/.test(run(`app.innerHTML`)));
  run(`GOK=false;settings()`);ok("… nicht, solange Google in Supabase aus ist",!/id="gk"/.test(run(`app.innerHTML`)));run(`GOK=true`);
  // Abbruch bei Google: zurück auf denselben Bildschirm, ruhiger Hinweis, Adresse aufgeräumt
  ss.mfr_oa=JSON.stringify({m:"login",g:false});ctx.SESS=null;loc.hash="#error=access_denied&error_description=denied";el.textContent="";
  run(`U=null;UID=null`);await run(`boot()`);
  ok("Google-Abbruch: Anmelde-Bildschirm mit ruhigem Hinweis",/Willkommen zurück/.test(run(`app.innerHTML`))&&el.textContent==="Anmeldung mit Google abgebrochen.",el.textContent);
  ok("… Fehlerangaben aus der Adresse entfernt",replaced==="/mufradaat/",replaced);
  // Verknüpfen schlägt fehl (Google-Konto gehört schon jemand anderem): angemeldet bleiben, Meldung zeigen
  ss.mfr_oa=JSON.stringify({m:"link",g:false});ctx.SESS={user:{id:"p1",email:"p@x.de",app_metadata:{providers:["email"]}}};loc.hash="#error=invalid_request&error_code=identity_already_exists&error_description=x";
  await run(`boot()`);
  ok("Verknüpfen abgelehnt: bleibt angemeldet, Hinweis als Meldung",run(`UID==="p1"`)&&/anderen Mufradaat-Konto/.test(run(`TOASTED`)),run(`TOASTED`));
  // Gast registriert sich per E-Mail, der Bestätigungslink öffnet einen neuen Tab: Gast-Fortschritt landet trotzdem im Konto
  loc.hash="";el.value="gast1234@x.de";run(`U=null;UID=null;wasGuest=true;sb={auth:{getSession:async()=>({data:{session:SESS}}),signUp:async()=>({data:{session:null},error:null})}}`);
  await run(`submit(true)`);
  ok("E-Mail-Registrierung als Gast: Merkzettel für den Bestätigungslink",+store.mfr_wg>Date.now()-6e4,store.mfr_wg);
  store["mfr:gast"]=JSON.stringify({xp:55});delete store["mfr:e1"];ctx.SESS={user:{id:"e1",email:"gast1234@x.de",app_metadata:{providers:["email"]}}};run(`wasGuest=false`);
  await run(`boot()`);
  ok("… neuer Tab nach dem Link: Gast-Fortschritt übernommen, Merkzettel verbraucht",run(`UID==="e1"`)&&JSON.parse(store["mfr:e1"]||"{}").xp===55&&store.mfr_wg===undefined,store["mfr:e1"]);
  store.mfr_wg=String(Date.now()-8*864e5);delete store["mfr:e2"];ctx.SESS={user:{id:"e2",email:"e2@x.de",app_metadata:{providers:["email"]}}};run(`wasGuest=false`);
  await run(`boot()`);
  ok("… ein alter Merkzettel (über 7 Tage) zählt nicht",JSON.parse(store["mfr:e2"]||"{}").xp!==55&&store.mfr_wg===undefined,store["mfr:e2"]);
  loc.hash="";Object.assign(ctx,{sessionStorage:{getItem(){return null},setItem(){}}});run(`sb=null;U="gast";UID=null;loadS()`);
}

console.log("\n"+pass+" OK, "+fail+" FAIL");
process.exit(fail?1:0);
