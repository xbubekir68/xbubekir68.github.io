/* xnotes – Startseite: Probierseite und Vorführung
   Rechts neben dem Text liegt eine echte kleine Lernseite. Man schreibt mit Finger, Apple Pencil oder Maus darauf:
   Stift (Füller mit Druck wie im Notizbuch), Textmarker, Klebeband, Radierer, Rückgängig.
   Beim ersten Zeigen führt die Seite einmal die vier Funktionen vor; die Karte darunter zeigt, was gerade läuft.
   Jede Berührung der Seite oder der Leiste beendet die Vorführung, ein Tipp auf eine Karte zeigt diese Funktion noch einmal.
   Koordinaten: viewBox 400 × 528, eine Einheit ist 1/400 der Seitenbreite. Der Text wächst mit der Breite (cqw),
   Handschrift und Klebeband bleiben deshalb bei jeder Größe an ihrem Wort.
   Braucht aus app.js: $, $$, calm, play, rise, strokeD; aus lib.js: XLib.strokeOutline. */
(() => {
  'use strict';
  const start = $('#start'), demo = $('#demo'), mock = $('#mock'), svg = $('#mockInk');
  if (!start || !demo || !mock || !svg) return;
  const NS = 'http://www.w3.org/2000/svg', W = 400, H = 528;
  const G = { mk: $('.m-mk', svg), tp: $('.m-tp', svg), pn: $('.m-pn', svg), lv: $('.m-lv', svg) };
  const chip = $('#mockChip'), bar = $('#demoBar'), sws = $('#demoSws'), undoBtn = $('#demoUndo');
  const ask = $('#mockAsk'), askQ = $('#mockQ'), askA = $('#mockA'), box = $('#mockBox');
  const cards = $$('.st-feats [data-scene]');
  const coarse = matchMedia('(pointer: coarse)'), small = matchMedia('(max-width: 560px)');
  const PEN = { pen: 'fueller', sens: .55, tip: .5 }; // wie der Füller im Notizbuch
  const COLORS = {
    pen: [['#1F1D24', 'Schwarz'], ['#1F4FBF', 'Blau'], ['#C62828', 'Rot']],
    marker: [['#FFD640', 'Gelb'], ['#7FE0A0', 'Grün'], ['#FF9EC4', 'Pink']],
  };
  const WIDTH = { pen: 2.3, marker: 13 };
  const st = { tool: 'pen', color: { pen: COLORS.pen[0][0], marker: COLORS.marker[0][0] }, strokes: [], tapes: [], undo: [], auto: null };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  /* ---------- Zeichnen ---------- */
  function paint(s, n) {
    if (!st.strokes.includes(s)) return;
    const P = n == null ? s.pts : s.pts.slice(0, Math.max(1, n));
    if (!s.el) {
      s.el = document.createElementNS(NS, 'path');
      if (s.tool === 'marker') {
        Object.entries({ fill: 'none', stroke: s.color, 'stroke-width': s.w, 'stroke-opacity': .45, 'stroke-linecap': 'butt', 'stroke-linejoin': 'round' }).forEach(([k, v]) => s.el.setAttribute(k, v));
        G.mk.append(s.el);
      } else { s.el.setAttribute('fill', s.color); G.pn.append(s.el); }
    }
    s.el.setAttribute('d', s.tool === 'marker' ? strokeD(P) : XLib.strokeOutline(P, s.w, PEN));
  }
  function tapeEl(t) {
    const r = t.el = document.createElementNS(NS, 'rect');
    Object.entries({ x: t.x, y: t.y, width: t.w, height: t.h, rx: 2, fill: 'url(#mockTapeFill)', stroke: 'rgba(31,29,36,.14)', 'stroke-width': .6 }).forEach(([k, v]) => r.setAttribute(k, v.toFixed ? +v.toFixed(1) : v));
    r.setAttribute('class', 'm-tape' + (t.open ? ' open' : ''));
    G.tp.append(r);
    return r;
  }
  const isStroke = o => 'pts' in o;
  function add(o) {
    if (isStroke(o)) { if (!st.strokes.includes(o)) st.strokes.push(o); paint(o); }
    else { if (!st.tapes.includes(o)) st.tapes.push(o); if (!o.el) tapeEl(o); }
  }
  function remove(o) {
    const list = isStroke(o) ? st.strokes : st.tapes, i = list.indexOf(o);
    if (i >= 0) list.splice(i, 1);
    o.el?.remove(); o.el = null;
  }
  function toggleTape(t) { t.open = !t.open; t.el?.classList.toggle('open', t.open); }
  function pushUndo(a) { st.undo.push(a); if (st.undo.length > 60) st.undo.shift(); undoBtn.disabled = false; }
  function undo() {
    const a = st.undo.pop();
    if (a) a.items.forEach(a.type === 'add' ? remove : add);
    undoBtn.disabled = !st.undo.length;
  }

  /* ---------- Maße der Seite in Einheiten ---------- */
  function rects(el) {
    const m = mock.getBoundingClientRect(), k = W / m.width;
    return [...el.getClientRects()].map(r => ({ x: (r.left - m.left) * k, y: (r.top - m.top) * k, w: r.width * k, h: r.height * k }));
  }

  /* ---------- Handschrift der Vorführung: aus einfachen Buchstabenformen, leicht zittrig und schräg wie mit der Hand ---------- */
  function rng(seed) {
    return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function catmull(P, n = 8) {
    const out = [];
    for (let i = 0; i < P.length - 1; i++) {
      const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
      for (let j = 0; j < n; j++) {
        const t = j / n, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map(k => .5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3)));
      }
    }
    out.push(P[P.length - 1].slice());
    return out;
  }
  function densify(P, step) {
    const out = [P[0]];
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], n = Math.max(1, Math.ceil(dist(a, b) / step));
      for (let j = 1; j <= n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
    }
    return out;
  }
  // Druck schwillt in der Mitte des Strichs an, dazu ein leichtes, langsames Zittern
  function inked(P, R, wob) {
    const n = P.length, f = .25 + R() * .2, ph = R() * 6;
    return P.map((p, i) => [p[0] + Math.sin(i * f + ph) * wob, p[1] + Math.cos(i * f * .8 + ph) * wob, .46 + .24 * Math.sin(Math.PI * i / Math.max(1, n - 1)) + (R() - .5) * .05]);
  }
  const OVAL = Array.from({ length: 27 }, (_, i) => { const a = -Math.PI / 2 - i / 26 * Math.PI * 2.08, r = 1 - .05 * i / 26; return [.23 + .23 * r * Math.cos(a), .5 + .5 * r * Math.sin(a)]; });
  // Buchstaben: Höhe 1 (oben 0, Grundlinie 1), Breite w in Höhen; c = runde Linie durch die Punkte
  const GLYPHS = {
    A: { w: .6, s: [[[0, 1], [.3, 0], [.6, 1]], [[.13, .64], [.48, .64]]] },
    N: { w: .55, s: [[[0, 1], [0, 0], [.55, 1], [.55, 0]]] },
    S: { w: .5, c: 1, s: [[[.48, .16], [.32, .01], [.08, .08], [.06, .32], [.3, .5], [.48, .7], [.42, .94], [.18, 1], [0, .86]]] },
    '=': { w: .46, s: [[[0, .42], [.46, .4]], [[0, .7], [.46, .68]]] },
    0: { w: .46, s: [OVAL] },
    1: { w: .26, s: [[[0, .24], [.22, 0], [.22, 1]]] },
    '→': { w: .8, s: [[[0, .56], [.78, .56]], [[.5, .3], [.8, .56], [.5, .82]]] },
  };
  function hand(text, x, base, h, color, R) {
    const out = [];
    let wait = 0;
    for (const ch of text) {
      if (ch === ' ') { x += .38 * h; wait += 110; continue; }
      const g = GLYPHS[ch];
      if (!g) continue;
      const sx = 1 + (R() - .5) * .1, dy = (R() - .5) * .08 * h;
      const map = ([px, py]) => [x + px * h * sx + (1 - py) * h * .14, base - h + py * h + dy];
      g.s.forEach((s, i) => out.push({
        tool: 'pen', color, w: 1.9, auto: true, pause: i ? 30 : 70 + wait,
        pts: inked(densify((g.c ? catmull(s) : s).map(map), 1.1), R, h * .012),
      }));
      wait = 0;
      x += (g.w * sx + .2) * h;
    }
    return out;
  }
  // Was die Vorführung auf die Seite schreibt: Textmarker, Klammer am Merke-Kasten, Pfeil am Absatz, Lösung der Übung
  function makeAuto() {
    removeAuto();
    if (!mock.getClientRects().length) return []; // Startseite verborgen: nichts zu messen, später noch einmal
    const R = rng(7), list = [];
    for (const r of rects($('[data-mk]', mock))) {
      const y = r.y + r.h * .56, n = Math.max(2, Math.round(r.w / 5));
      list.push({ tool: 'marker', color: '#7FE0A0', w: r.h * .78, auto: true, pause: 120, speed: .7,
        pts: Array.from({ length: n + 1 }, (_, i) => [r.x - 1 + (r.w + 2) * i / n, y + Math.sin(i / n * Math.PI) * .8 - i / n * .6, .5]) });
    }
    const b = rects(box)[0];
    if (b) list.push({ tool: 'pen', color: '#C62828', w: 2.3, auto: true, pause: 220,
      pts: inked(densify(catmull([[b.x - 6, b.y + 4], [b.x - 12, b.y + b.h * .3], [b.x - 13.5, b.y + b.h * .55], [b.x - 11.5, b.y + b.h * .8], [b.x - 6, b.y + b.h - 3]]), 1.1), R, .25) });
    const pa = $('[data-arrow]', mock), p = rects(pa)[0];
    if (p) {
      const lh = parseFloat(getComputedStyle(pa).lineHeight) * W / mock.getBoundingClientRect().width || 21, cy = p.y + lh / 2;
      list.push({ tool: 'pen', color: '#C62828', w: 2.3, auto: true, pause: 180,
        pts: inked(densify([[p.x - 16, cy - 6], [p.x - 8, cy], [p.x - 16, cy + 6]], 1.1), R, .2) });
    }
    const L = rects($('.mock-lines', mock))[0];
    if (L) {
      const row = L.h / 2, h = Math.min(16, row * .5);
      list.push(...hand('A=0  N=10  S=11', L.x + 9, L.y + row - row * .24, h, '#1F4FBF', R));
      list.push(...hand('→ 010010011', L.x + 9, L.y + 2 * row - row * .24, h, '#1F4FBF', R));
    }
    st.auto = list;
    list.forEach(s => st.strokes.push(s));
    return list;
  }
  function removeAuto() { (st.auto || []).forEach(remove); st.auto = null; }
  function showAuto() { if (!st.auto) makeAuto(); st.auto.forEach(s => paint(s)); }
  async function drawAuto(t) {
    for (const s of makeAuto()) {
      if (s.pause) { await sleep(s.pause); if (!alive(t)) return; }
      let len = 0;
      for (let i = 1; i < s.pts.length; i++) len += dist(s.pts[i - 1], s.pts[i]);
      const dur = Math.max(70, len / (s.speed || .42)), t0 = performance.now();
      await new Promise(res => {
        const step = now => {
          if (!alive(t)) return res();
          const f = Math.min(1, (now - t0) / dur);
          paint(s, Math.ceil(f * s.pts.length));
          if (f < 1) requestAnimationFrame(step); else res();
        };
        requestAnimationFrame(step);
      });
      if (!alive(t)) return;
    }
  }

  /* ---------- Klebeband auf den Fachbegriffen ---------- */
  function setTapes(kind, animate) {
    st.tapes.filter(t => t.auto).forEach(remove);
    const terms = kind === 'all' ? $$('mark.term', mock) : $$('[data-tape]', mock);
    terms.forEach((el, i) => {
      const r = rects(el)[0];
      if (!r) return;
      const t = { x: r.x - 2, y: r.y - 1, w: r.w + 4, h: r.h + 2, open: false, auto: true };
      add(t);
      if (animate) play(t.el, [{ transform: 'scaleX(0)' }, { transform: 'none' }], 380, { delay: i * 150, fill: 'backwards' });
    });
  }
  function tapAt(x, y) {
    const d = document.createElement('span');
    d.className = 'm-tap';
    Object.assign(d.style, { left: x / W * 100 + '%', top: y / H * 100 + '%' });
    mock.append(d);
    const a = play(d, [{ transform: 'scale(.4)', opacity: 1 }, { transform: 'scale(1.5)', opacity: 0 }], 650);
    if (a) a.onfinish = () => d.remove(); else d.remove();
  }

  /* ---------- Frag dein Notizbuch ---------- */
  const Q = 'Warum geht bei Huffman nichts verloren?';
  const A = 'Weil kein Code der Anfang eines anderen ist. So lässt sich jede Bitfolge eindeutig zurücklesen.';
  function answer() {
    askA.className = 'ma-a';
    askA.textContent = A;
    const ref = document.createElement('button');
    ref.type = 'button'; ref.className = 'pref'; ref.textContent = 'S. 4';
    ref.title = 'Zur Fundstelle'; ref.setAttribute('aria-label', 'Fundstelle: Seite 4, Merke-Kasten');
    ref.onclick = () => { flashBox(); say('Steht im Merke-Kasten auf S. 4'); };
    askA.append(' ', ref);
  }
  function fillAsk() { ask.hidden = false; askQ.textContent = Q; answer(); }
  function hideAsk() { ask.hidden = true; }
  function flashBox() { box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash'); }
  $('#mockAskX').onclick = () => { target.ask = false; hideAsk(); say(idle()); };

  /* ---------- Hinweis oben an der Seite ---------- */
  let said = chip.innerHTML;
  function say(html) {
    if (html === said) return;
    said = chip.innerHTML = html;
    chip.classList.remove('swap'); void chip.offsetWidth; chip.classList.add('swap');
  }
  const idle = () => small.matches && coarse.matches && !demo.classList.contains('armed') ? 'Tippe auf die Seite und schreib los'
    : coarse.matches ? 'Jetzt du: Schreib mit Finger oder Stift' : 'Jetzt du: Schreib mit der Maus auf die Seite';
  const TOOL_HINT = { pen: 'Füller: Die Breite folgt dem Druck', marker: 'Textmarker: über Text ziehen', tape: 'Klebeband: über Text ziehen, antippen deckt auf', eraser: 'Radierer: über Striche wischen' };

  /* ---------- Werkzeugleiste ---------- */
  function renderSws() {
    const tool = st.tool === 'marker' ? 'marker' : 'pen';
    sws.classList.toggle('off', st.tool === 'tape' || st.tool === 'eraser');
    sws.replaceChildren(...COLORS[tool].map(([c, name]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'sw'; b.style.setProperty('--c', c);
      b.setAttribute('aria-label', name); b.title = name;
      b.setAttribute('aria-pressed', String(st.color[tool] === c));
      b.onclick = () => { userTouch(); st.color[tool] = c; renderSws(); };
      return b;
    }));
  }
  function setTool(tool) {
    st.tool = tool;
    $$('[data-dtool]', bar).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.dtool === tool)));
    ['pen', 'marker', 'tape', 'eraser'].forEach(x => demo.classList.toggle('t-' + x, x === tool));
    renderSws();
  }
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-dtool]');
    if (!b) return;
    userTouch();
    demo.classList.add('armed');
    setTool(b.dataset.dtool);
    say(TOOL_HINT[b.dataset.dtool]);
  });
  undoBtn.onclick = () => { userTouch(); undo(); };

  /* ---------- Vorführung ---------- */
  let run = 0, touring = false, inView = false, started = false;
  const target = { ink: false, ask: false };
  const alive = t => t === run && !start.hidden;
  // Alles, was gerade läuft, sofort an sein Ziel: Blöcke sichtbar, Bewegungen fertig, Handschrift ganz
  function settle() {
    $$('.pre', mock).forEach(el => el.classList.remove('pre'));
    svg.classList.remove('pre');
    mock.getAnimations?.({ subtree: true }).forEach(a => { try { a.finish(); } catch (e) { a.cancel(); } });
    if (target.ink) showAuto();
    if (target.ask) fillAsk(); else hideAsk();
  }
  function pressCard(name, ms = 0) {
    for (const b of cards) {
      const on = b.dataset.scene === name, art = b.closest('article'), prog = $('.st-prog', art);
      b.setAttribute('aria-pressed', String(on));
      art.classList.toggle('on', on);
      if (on) { prog.style.setProperty('--dur', ms + 'ms'); prog.classList.add('run'); void prog.offsetWidth; prog.classList.remove('run'); }
    }
  }
  const SCENES = {
    async material(t) {
      target.ask = false; hideAsk();
      setTapes('default');
      say('<span class="wait"><i>x</i>bu gestaltet Skript.pdf …</span>');
      if (calm.matches) { say('<i>x</i>bu hat 6 Seiten gestaltet'); return; }
      const blocks = $$('.mb', mock);
      blocks.forEach(b => b.classList.add('pre'));
      svg.classList.add('pre');
      await sleep(650); if (!alive(t)) return;
      for (const b of blocks) {
        b.classList.remove('pre'); rise(b, 420);
        await sleep(140); if (!alive(t)) return;
      }
      await sleep(200); if (!alive(t)) return;
      svg.classList.remove('pre');
      play(svg, [{ opacity: 0 }, { opacity: 1 }], 420);
      say('<i>x</i>bu hat 6 Seiten gestaltet');
    },
    async schreiben(t) {
      target.ask = false; target.ink = true; hideAsk();
      setTool('pen');
      say('Füller, Textmarker, Formen – wie auf Papier');
      if (calm.matches) showAuto(); else await drawAuto(t);
      if (!alive(t)) return;
      say(idle());
    },
    async abfragen(t) {
      target.ask = false; target.ink = true; hideAsk(); showAuto();
      setTool('tape');
      say('Abfrage vorbereitet: Klebeband auf jedem Fachbegriff');
      setTapes('all', true);
      await sleep(1700); if (!alive(t)) return;
      const tp = st.tapes.filter(x => x.auto)[1];
      if (tp) { tapAt(tp.x + tp.w / 2, tp.y + tp.h / 2); toggleTape(tp); }
      say('Antippen deckt auf');
    },
    async fragen(t) {
      target.ink = true; showAuto();
      setTapes('default');
      target.ask = true;
      ask.hidden = false; askQ.textContent = ''; askA.textContent = '';
      rise(ask, 340);
      say('<i>x</i>bu antwortet nur aus deinen Seiten');
      await sleep(350); if (!alive(t)) return;
      if (calm.matches) { fillAsk(); flashBox(); return; }
      for (let i = 1; i <= Q.length; i++) { askQ.textContent = Q.slice(0, i); await sleep(26); if (!alive(t)) return; }
      askA.className = 'ma-a wait'; askA.textContent = 'xbu sucht in deinen Seiten …';
      await sleep(1000); if (!alive(t)) return;
      answer(); rise(askA, 300);
      await sleep(700); if (!alive(t)) return;
      flashBox();
      say('…und zeigt, wo es steht');
    },
  };
  const TOUR = [['material', 4200], ['schreiben', 7200], ['abfragen', 5200], ['fragen', 7200]];
  async function tour() {
    const t = ++run;
    touring = true;
    for (const [name, ms] of TOUR) {
      pressCard(name, ms);
      const t0 = performance.now();
      await SCENES[name](t);
      if (alive(t)) await sleep(ms - (performance.now() - t0));
      if (!alive(t)) { if (t === run) touring = false; return; }
    }
    touring = false;
    endTour();
  }
  // Ruhiger Stand: Seite fertig, Handschrift da, Klebeband auf einem Begriff, Stift gewählt
  function endTour() {
    target.ask = false; target.ink = true;
    settle();
    setTapes('default');
    pressCard(null);
    setTool('pen');
    say(idle());
  }
  // Wer die Seite oder die Leiste anfasst, übernimmt: Die Vorführung endet sofort an diesem ruhigen Stand
  function userTouch() {
    if (!touring) return;
    run++; touring = false;
    endTour();
  }
  function playScene(name) {
    const t = ++run;
    touring = false;
    settle();
    st.undo.length = 0; undoBtn.disabled = true;
    pressCard(name);
    if (!inView) demo.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' });
    SCENES[name](t);
  }
  cards.forEach(b => b.addEventListener('click', () => playScene(b.dataset.scene)));

  /* ---------- Schreiben mit Finger, Stift oder Maus ---------- */
  let g = null, box0 = null;
  const toU = e => [(e.clientX - box0.left) * W / box0.width, (e.clientY - box0.top) * W / box0.width, e.pointerType === 'pen' ? (e.pressure || .5) : .5];
  const tapeAt = p => [...st.tapes].reverse().find(t => p[0] >= t.x && p[0] <= t.x + t.w && p[1] >= t.y && p[1] <= t.y + t.h);
  function segDist(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    const k = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy);
  }
  function eraseAt(p) {
    for (const s of [...st.strokes]) {
      const r = 9 + s.w / 2;
      if (s.pts.some((q, i) => (i ? segDist(p, s.pts[i - 1], q) : dist(p, q)) < r)) { remove(s); g.erased.push(s); }
    }
    const t = tapeAt(p);
    if (t) { remove(t); g.erased.push(t); }
  }
  function live() {
    g.raf = 0;
    if (g.tool === 'pen' || g.tool === 'marker') {
      if (!g.el) {
        g.el = document.createElementNS(NS, 'path');
        if (g.tool === 'marker') Object.entries({ fill: 'none', stroke: g.color, 'stroke-width': WIDTH.marker, 'stroke-opacity': .45, 'stroke-linecap': 'butt', 'stroke-linejoin': 'round' }).forEach(([k, v]) => g.el.setAttribute(k, v));
        else g.el.setAttribute('fill', g.color);
        G.lv.append(g.el);
      }
      g.el.setAttribute('d', g.tool === 'marker' ? strokeD(g.pts) : XLib.strokeOutline(g.pts, WIDTH.pen, PEN));
    } else if (g.tool === 'tape') {
      const a = g.start, b = g.pts[g.pts.length - 1];
      if (!g.el) { g.el = document.createElementNS(NS, 'rect'); g.el.setAttribute('class', 'm-tape'); g.el.setAttribute('fill', 'url(#mockTapeFill)'); g.el.setAttribute('rx', 2); G.lv.append(g.el); }
      Object.entries({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), width: Math.abs(b[0] - a[0]), height: Math.abs(b[1] - a[1]) }).forEach(([k, v]) => g.el.setAttribute(k, v.toFixed(1)));
    }
  }
  mock.addEventListener('pointerdown', e => {
    if (e.button > 0 || g || e.target.closest('.mock-ask')) return;
    userTouch();
    if (target.ask) { target.ask = false; hideAsk(); }
    box0 = mock.getBoundingClientRect();
    const pt = toU(e);
    // Am Handy scrollt der Finger über der Seite, bis man sie einmal antippt
    if (e.pointerType === 'touch' && small.matches && !demo.classList.contains('armed')) { g = { id: e.pointerId, arm: true, start: pt, moved: false, t0: performance.now() }; return; }
    e.preventDefault();
    try { mock.setPointerCapture(e.pointerId); } catch (err) { /* schon losgelassen */ }
    g = { id: e.pointerId, tool: st.tool, color: st.color[st.tool], pts: [[...pt, performance.now()]], start: pt, moved: false, t0: performance.now(), tape: tapeAt(pt), sim: e.pointerType !== 'pen', erased: [] };
    if (g.tool === 'eraser') eraseAt(pt);
  });
  mock.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    if (g.arm) { if (dist(toU(e), g.start) > 4) g.moved = true; return; }
    const evs = e.getCoalescedEvents?.() || [];
    for (const ev of evs.length ? evs : [e]) {
      const pt = toU(ev), last = g.pts[g.pts.length - 1], step = dist(pt, last);
      if (step < .7) continue;
      pt[3] = performance.now();
      if (g.sim) pt[2] = last[2] + (Math.min(.8, Math.max(.25, .8 - step / Math.max(4, pt[3] - last[3]) * .3)) - last[2]) * .3; // schnell: dünner
      g.pts.push(pt);
      if (!g.moved && dist(pt, g.start) > 4) g.moved = true;
      if (g.tool === 'eraser') eraseAt(pt);
    }
    if (g.tool !== 'eraser') g.raf ||= requestAnimationFrame(live);
  });
  function end(e, cancelled) {
    if (!g || e.pointerId !== g.id) return;
    const isTap = !g.moved && performance.now() - g.t0 < 400;
    if (g.arm) {
      if (!cancelled && isTap) {
        demo.classList.add('armed');
        const t = tapeAt(g.start);
        if (t) toggleTape(t); else say('Jetzt schreibt dein Finger auf der Seite');
      }
      g = null; return;
    }
    cancelAnimationFrame(g.raf);
    g.el?.remove();
    if (!cancelled) {
      if (isTap && g.tape && g.tool !== 'eraser') toggleTape(g.tape); // Aufdecken ist kein Rückgängig-Schritt, wie im Notizbuch
      else if (g.tool === 'pen' || g.tool === 'marker') {
        const s = { tool: g.tool, color: g.color, w: WIDTH[g.tool], pts: g.pts.map(p => p.slice(0, 3)) };
        add(s); pushUndo({ type: 'add', items: [s] });
      } else if (g.tool === 'tape') {
        const a = g.start, b = g.pts[g.pts.length - 1], t = { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]), open: false };
        if (t.w > 8 && t.h > 5) { add(t); pushUndo({ type: 'add', items: [t] }); }
      }
      if (g.erased.length) pushUndo({ type: 'remove', items: g.erased });
    } else g.erased.forEach(add);
    g = null;
  }
  mock.addEventListener('pointerup', e => end(e, false));
  mock.addEventListener('pointercancel', e => end(e, true));
  mock.addEventListener('contextmenu', e => e.preventDefault());
  start.addEventListener('scroll', () => {
    start.classList.toggle('scrolled', start.scrollTop > 4);
    if (g) box0 = mock.getBoundingClientRect();
  }, { passive: true });

  /* ---------- Start: beim ersten Zeigen einmal vorführen ---------- */
  bar.hidden = false;
  setTool('pen');
  let stale = false; // Startseite war zwischendurch weg (angemeldet, Gastmodus): beim nächsten Zeigen ruhig neu ordnen
  new MutationObserver(() => { if (start.hidden && started) { run++; touring = false; stale = true; } })
    .observe(start, { attributes: true, attributeFilter: ['hidden'] });
  const io = new IntersectionObserver(es => {
    for (const en of es) {
      inView = en.intersectionRatio > .5;
      // erst vorführen, wenn man die Seite gut sieht (auch auf niedrigen Bildschirmen, wo sie nie zur Hälfte hineinpasst)
      const seen = en.isIntersecting && (en.intersectionRatio >= .35 || en.intersectionRect.height > (en.rootBounds?.height || innerHeight) * .5);
      if (!seen) continue;
      if (!started) {
        started = true;
        if (calm.matches) endTour(); else tour();
      } else if (stale) { stale = false; endTour(); }
    }
  }, { threshold: [0, .2, .35, .5, .75] });
  (window.xnSplash ? window.xnSplash.done : Promise.resolve()).then(() => io.observe(demo)); // Vorführung erst nach dem Ladebildschirm
})();
