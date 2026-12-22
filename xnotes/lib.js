/* xnotes – reine Hilfsfunktionen ohne Seite (DOM), damit sie sich mit Node prüfen lassen: node xnotes/lib.test.mjs
   Formerkennung, Stiftbreite und Radierer, Punkt im Lasso, ZIP lesen (Folien), Folien als Text, Markdown zu Seiten und zurück, Seite ersetzen, Prüfsumme.
   Auch der Connector für Claude und ChatGPT lädt diese Datei (server/xnotes-mcp). */
(function (root) {
  'use strict';
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function segDist(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
  }
  function box(P) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of P) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  const pathLen = P => P.reduce((s, p, i) => i ? s + dist(P[i - 1], p) : 0, 0);

  // Ramer-Douglas-Peucker: Ecken eines Strichs
  function rdp(P, eps) {
    if (P.length < 3) return P.slice();
    let idx = 0, max = 0;
    for (let i = 1; i < P.length - 1; i++) { const d = segDist(P[i], P[0], P[P.length - 1]); if (d > max) { max = d; idx = i; } }
    if (max <= eps) return [P[0], P[P.length - 1]];
    return rdp(P.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(P.slice(idx), eps));
  }
  // Polygon mit dichten Zwischenpunkten, damit die geglättete Linie (Quadratkurven) gerade Kanten und spitze Ecken behält
  function dense(corners, pr) {
    const out = [];
    for (let i = 0; i < corners.length - 1; i++) {
      const a = corners[i], b = corners[i + 1], n = Math.max(2, Math.ceil(dist(a, b) / 6));
      for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, pr]);
    }
    const L = corners[corners.length - 1];
    out.push([L[0], L[1], pr]);
    return out;
  }

  /* ---------- Stifte wie bei Goodnotes: Füller und Pinselstift werden mit dem Druck breiter ---------- */
  const unit = (v, d) => v != null && Number.isFinite(+v) ? Math.min(1, Math.max(0, +v)) : d;
  // Breite je Punkt. w: Breite bei mittlerem Druck (0,5). o.pen 'pinsel' reagiert stark auf Druck, 'fueller' so stark wie
  // o.sens (0 bis 1); o.tip (0 bis 1) spitzt Anfang und Ende zu.
  function penWidths(P, w, o = {}) {
    const n = P.length, sens = unit(o.sens, .5), tip = unit(o.tip, .5);
    const raw = P.map(q => { const p = unit(q[2], .5); return w * (o.pen === 'pinsel' ? .15 + 1.9 * p : 1 + sens * (1.6 * p - .8)); });
    const W = raw.map((_, i) => { // über fünf Punkte gemittelt, sonst zittert der Rand
      let s = 0, k = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { s += raw[j]; k++; }
      return s / k;
    });
    const len = [0];
    for (let i = 1; i < n; i++) len.push(len[i - 1] + dist(P[i - 1], P[i]));
    const total = len[n - 1], T = Math.min(w * (o.pen === 'pinsel' ? 8 : 4), total / 3), min = 1 - .85 * tip;
    if (T > 0) for (let i = 0; i < n; i++) {
      const x = Math.min(len[i], total - len[i]) / T;
      if (x < 1) W[i] *= min + (1 - min) * x * (2 - x);
    }
    return W;
  }
  // Umriss des Strichs als SVG-Pfad zum Füllen: links hin, runde Spitze, rechts zurück. Geglättet wie die übrigen Striche.
  function strokeOutline(P, w, o) {
    const f = v => Math.round(v * 10) / 10, n = P.length, W = penWidths(P, w, o);
    if (n === 1 || pathLen(P) < .5) {
      const r = f(Math.max(W[0], w * .3) / 2), [x, y] = P[0];
      return `M${f(x - r)} ${f(y)}a${r} ${r} 0 1 0 ${f(2 * r)} 0a${r} ${r} 0 1 0 ${f(-2 * r)} 0Z`;
    }
    const L = [], R = [];
    let tx = 1, ty = 0;
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = dist(a, b), h = W[i] / 2;
      if (l > 1e-6) { tx = (b[0] - a[0]) / l; ty = (b[1] - a[1]) / l; }
      L.push([P[i][0] - ty * h, P[i][1] + tx * h]);
      R.push([P[i][0] + ty * h, P[i][1] - tx * h]);
    }
    R.reverse();
    const side = S => {
      let d = '';
      for (let i = 1; i < S.length - 1; i++) d += `Q${f(S[i][0])} ${f(S[i][1])} ${f((S[i][0] + S[i + 1][0]) / 2)} ${f((S[i][1] + S[i + 1][1]) / 2)}`;
      const e = S[S.length - 1];
      return d + `L${f(e[0])} ${f(e[1])}`;
    };
    const cap = (h, to) => `A${f(h)} ${f(h)} 0 0 0 ${f(to[0])} ${f(to[1])}`;
    return `M${f(L[0][0])} ${f(L[0][1])}` + side(L) + cap(W[n - 1] / 2, R[0]) + side(R) + cap(W[0] / 2, L[0]) + 'Z';
  }
  // Radierer, der nur Teile wegnimmt: Was im Kreis (Mitte c, Radius r) liegt, fällt weg. Gibt die übrigen Stücke zurück
  // ([] = alles weg) oder null, wenn der Kreis den Strich nicht trifft.
  function eraseSplit(P, c, r) {
    if (!P.some((p, i) => (i ? segDist(c, P[i - 1], p) : dist(c, p)) < r)) return null;
    const D = [P[0]]; // nahe am Kreis Zwischenpunkte, damit er auch zwischen weit auseinanderliegenden Punkten schneidet
    for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], k = segDist(c, a, b) < r * 2 ? Math.ceil(dist(a, b) / (r / 3)) : 1;
      for (let j = 1; j < k; j++) D.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k, unit(a[2], .5) + (unit(b[2], .5) - unit(a[2], .5)) * j / k]);
      D.push(b);
    }
    const out = [];
    let cur = [];
    for (const p of D) { if (dist(c, p) < r) { if (cur.length) out.push(cur); cur = []; } else cur.push(p); }
    if (cur.length) out.push(cur);
    if (out.length === 1 && out[0].length === D.length) return null; // nur gestreift, nichts weggefallen
    return out.filter(s => s.length > 1);
  }

  /* Erkennt Linie, Dreieck, Rechteck/Viereck und Ellipse in einem Handstrich [[x, y, druck], …].
     Rückgabe { kind, pts } mit sauberen Punkten oder null, wenn es keine klare Form ist. */
  function recognize(P) {
    if (!P || P.length < 6) return null;
    const b = box(P), diag = Math.hypot(b.w, b.h);
    if (diag < 24) return null;
    const pr = P.reduce((s, p) => s + (p[2] ?? 0.5), 0) / P.length;
    const A = P[0], Z = P[P.length - 1], len = pathLen(P), chord = dist(A, Z);
    // Linie: fast gerade vom Anfang zum Ende
    if (chord > 0.8 * len) {
      const dev = Math.max(...P.map(p => segDist(p, A, Z)));
      if (dev < Math.max(4, chord * 0.07)) return { kind: 'line', pts: dense([A, Z], pr) };
      return null;
    }
    // ab hier nur geschlossene Formen: Ende nahe am Anfang
    if (chord > 0.3 * diag) return null;
    const ring = P.concat([A]);
    let c = rdp(ring, diag * 0.075);
    if (c.length > 2 && dist(c[0], c[c.length - 1]) < diag * 0.2) c = c.slice(0, -1); // Ring schließen
    // fast gerade Zwischenpunkte entfernen (Winkel nahe 180°)
    c = c.filter((p, i) => {
      const a = c[(i - 1 + c.length) % c.length], n = c[(i + 1) % c.length];
      const v1 = [a[0] - p[0], a[1] - p[1]], v2 = [n[0] - p[0], n[1] - p[1]];
      const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1);
      return cos > -0.94;
    });
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, rx = b.w / 2 || 1, ry = b.h / 2 || 1;
    const ellDev = P.reduce((s, p) => s + Math.abs(Math.hypot((p[0] - cx) / rx, (p[1] - cy) / ry) - 1), 0) / P.length;
    if (c.length === 3) return { kind: 'triangle', pts: dense([...c, c[0]], pr) };
    if (c.length === 4) {
      const axis = c.every((p, i) => { const n = c[(i + 1) % 4], ang = Math.abs(Math.atan2(n[1] - p[1], n[0] - p[0]) * 180 / Math.PI) % 90; return ang < 14 || ang > 76; });
      const q = axis ? [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]] : c;
      return { kind: axis ? 'rect' : 'quad', pts: dense([...q, q[0]], pr) };
    }
    if (ellDev < 0.13) {
      const pts = [];
      for (let i = 0; i <= 64; i++) { const t = i / 64 * Math.PI * 2; pts.push([cx + Math.cos(t) * rx, cy + Math.sin(t) * ry, pr]); }
      return { kind: 'ellipse', pts };
    }
    return null;
  }

  function inPoly(pt, poly) { // Punkt im Lasso (gerade-ungerade-Regel)
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], c = poly[j];
      if ((a[1] > pt[1]) !== (c[1] > pt[1]) && pt[0] < (c[0] - a[0]) * (pt[1] - a[1]) / (c[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  }

  /* Gekritzel: dichtes Hin und Her auf der Stelle, mindestens sechs Züge (ein „w“ hat vier). Gibt die zugedeckte Fläche als Vieleck
     zurück oder null. min: kleinste Länge eines Zugs, pad: halbe Strichbreite plus etwas Luft. */
  function scribble(P, min = 14, pad = 4) {
    if (!P || P.length < 12) return null;
    let sx = 0, sy = 0;
    for (let i = 1; i < P.length; i++) { const dx = P[i][0] - P[i - 1][0], dy = P[i][1] - P[i - 1][1]; sx += dx * dx - dy * dy; sy += 2 * dx * dy; }
    const a = Math.atan2(sy, sx) / 2, ux = Math.cos(a), uy = Math.sin(a); // Richtung der Züge
    const T = P.map(p => p[0] * ux + p[1] * uy), S = P.map(p => p[1] * ux - p[0] * uy);
    const span = v => v.reduce((m, x) => Math.max(m, x), -Infinity) - v.reduce((m, x) => Math.min(m, x), Infinity), R = span(T);
    if (R < min) return null;
    const runs = [];
    let from = T[0], ext = T[0], dir = 0;
    for (const t of T) {
      if (!dir) { if (Math.abs(t - from) > R * .25) { dir = Math.sign(t - from); ext = t; } }
      else if ((t - ext) * dir > 0) ext = t;
      else if ((ext - t) * dir > R * .25) { runs.push(Math.abs(ext - from)); from = ext; dir = -dir; ext = t; }
    }
    runs.push(Math.abs(ext - from));
    if (runs.length < 6 || runs.slice().sort((x, y) => x - y)[runs.length >> 1] < R * .5 || span(S) > R * .7 * runs.length) return null;
    // konvexe Hülle, ringsum um pad größer
    const Q = P.flatMap(([x, y]) => [[x - pad, y], [x + pad, y], [x, y - pad], [x, y + pad]]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const half = L => { const h = []; for (const p of L) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) <= (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0])) h.pop(); h.push(p); } h.pop(); return h; };
    return half(Q).concat(half(Q.reverse()));
  }
  // Einmal herum: Ende nahe am Anfang, und dazwischen liegt wirklich Fläche
  function isLoop(P) {
    if (!P || P.length < 6) return false;
    const b = box(P), diag = Math.hypot(b.w, b.h);
    if (diag < 24 || dist(P[0], P[P.length - 1]) > .3 * diag) return false;
    const area = Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    return area > .4 * b.w * b.h && area > .03 * diag * diag;
  }

  /* Kleiner ZIP-Leser für Folien (.pptx sind ZIP-Dateien). Entpackt mit DecompressionStream, ohne Bibliothek.
     Gibt eine Funktion zurück, die eine Datei im ZIP als Text liefert, und die Liste der Namen. */
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let e = u8.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('Keine gültige ZIP-Datei.');
    const count = dv.getUint16(e + 10, true);
    let p = dv.getUint32(e + 16, true);
    const td = new TextDecoder(), files = {};
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP-Verzeichnis beschädigt.');
      const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      files[td.decode(u8.subarray(p + 46, p + 46 + nl))] = { method, size, off };
      p += 46 + nl + xl + cl;
    }
    async function text(name) {
      const f = files[name];
      if (!f) return null;
      const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true);
      const raw = u8.subarray(start, start + f.size);
      if (f.method === 0) return td.decode(raw);
      if (f.method !== 8) throw new Error('Unbekannte Packart in der ZIP-Datei.');
      return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    return { names: Object.keys(files), text };
  }
  const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
  /* Folien als Text: [{ n, lines: [Absatz, …] }], in Folienreihenfolge */
  async function pptxSlides(buf) {
    const z = await unzip(buf);
    const slides = z.names.map(n => (n.match(/^ppt\/slides\/slide(\d+)\.xml$/) || [])[1]).filter(Boolean).map(Number).sort((a, b) => a - b);
    const out = [];
    for (const n of slides) {
      const xml = await z.text(`ppt/slides/slide${n}.xml`);
      const lines = xml.split(/<\/a:p>/).map(par => [...par.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m => unxml(m[1])).join('').trim()).filter(Boolean);
      out.push({ n, lines });
    }
    return out;
  }
  /* Folien ohne KI als Markdown: eine Seite je Folie, erste Zeile als Titel */
  function slidesToMd(slides, title) {
    return `# ${title}\n\n` + slides.map(s => `## ${s.lines[0] || 'Folie ' + s.n}\n\n` + s.lines.slice(1).map(l => '- ' + l).join('\n')).join('\n\n');
  }

  const uid = () => Math.random().toString(36).slice(2, 10);
  const plain = s => String(s).replace(/[`*=]/g, '').replace(/\s+/g, ' ').trim();
  const defPaper = p => p.blank ? 'liniert-schmal' : 'leer'; // so sahen leere Seiten und Inhaltsseiten schon immer aus
  const paperOf = p => p.paper || defPaper(p);
  // Formeln: $$…$$ und \[…\] abgesetzt, \(…\) und $…$ im Satz (siehe app.js, Formeln)
  const MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\((.+?)\\\)|(?<![\\$])\$(?=[^\s$])([^$\n]*?[^\s\\$])\$(?!\d)/g;
  function blockText(b) {
    if (!b) return '';
    if (b.type === 'list') return b.items.join(' ');
    if (b.type === 'table') return [b.head, ...b.rows].flat().join(' ');
    if (b.type === 'callout') return b.title + ' ' + b.text;
    if (b.type === 'mindmap') return b.text.replace(/^\s*- /gm, ''); // die Beschriftungen, eine je Zeile
    return b.text || '';
  }

  /* Ersetzt eine Seite durch eine neu gestaltete Fassung. Striche und Klebeband wandern zum ähnlichsten neuen Block. */
  function replacePage(oldP, newP) {
    const map = {};
    oldP.blocks.forEach((ob, oi) => {
      let best = '_t', score = -1;
      newP.blocks.forEach((nbk, ni) => {
        const a = plain(blockText(ob)).toLowerCase(), c = plain(blockText(nbk)).toLowerCase();
        let s = 1 / (1 + Math.abs(oi - ni));
        if (ob.type === nbk.type) s += 2;
        if (a && c && a.slice(0, 40) === c.slice(0, 40)) s += 4;
        else if (a && c && (c.includes(a.slice(0, 24)) || a.includes(c.slice(0, 24)))) s += 2;
        if (s > score) { score = s; best = nbk.id; }
      });
      map[ob.id] = best;
    });
    const move = o => ({ ...o, b: o.b === '_t' || o.b === '_page' ? o.b : (map[o.b] || '_t') });
    newP.id = oldP.id;
    newP.ink = [...(oldP.ink || []).map(move), ...newP.ink];
    newP.tapes = [...(oldP.tapes || []).map(move), ...newP.tapes];
    newP.texts = [...(oldP.texts || []).map(move), ...(newP.texts || [])];
    newP.blank = !newP.blocks.length;
    return Object.assign(newP, { paper: paperOf(oldP), tint: oldP.tint, landscape: oldP.landscape }); // Papier der alten Seite bleibt
  }

  /* ---------- Markdown → Seiten ---------- */
  function mdToPages(md, fallbackTitle) {
    const L = md.replace(/\r\n?/g, '\n').split('\n');
    const pages = [];
    let page = null, chapter = '';
    const para = [];
    // Inhalt vor der ersten ##-Überschrift bekommt eine eigene Seite mit dem Kapitel als Titel
    const ensure = () => { if (!page) { page = { id: uid(), chapter: '', title: chapter || fallbackTitle || 'Ohne Titel', layout: 'buch', blocks: [], ink: [], tapes: [], texts: [] }; pages.push(page); } };
    const push = b => { ensure(); b.id = uid(); page.blocks.push(b); };
    const flush = () => { if (para.length) { push({ type: 'text', text: para.join(' ') }); para.length = 0; } };
    let i = 0, m;
    while (i < L.length) {
      const l = L[i];
      if (/^\s*$/.test(l)) { flush(); i++; continue; }
      if ((m = l.match(/^#\s+(.+)/))) { flush(); chapter = m[1].trim(); page = null; i++; continue; }
      if ((m = l.match(/^##\s+(.+)/))) { flush(); page = { id: uid(), chapter, title: m[1].trim(), layout: 'buch', blocks: [], ink: [], tapes: [], texts: [] }; pages.push(page); i++; continue; }
      if ((m = l.match(/^#{3,6}\s+(.+)/))) { flush(); push({ type: 'heading', level: 3, text: m[1].trim() }); i++; continue; }
      if (/^\s*```/.test(l)) {
        flush(); const buf = []; i++;
        while (i < L.length && !/^\s*```/.test(L[i])) buf.push(L[i++]);
        i++; push({ type: 'code', text: buf.join('\n') }); continue;
      }
      // Abgesetzte Formel ($$…$$ oder \[…\]) wird ein eigener Absatz, auch wenn sie über mehrere Zeilen geht
      if ((m = l.match(/^\s*(\$\$|\\\[)/))) {
        flush(); const end = m[1] === '$$' ? '$$' : '\\]', buf = [l.trim()];
        let rest = l.slice(l.indexOf(m[1]) + 2);
        i++;
        while (!rest.includes(end) && i < L.length && !/^\s*$/.test(L[i])) { rest = L[i]; buf.push(L[i++].trim()); }
        push({ type: 'text', text: buf.join(' ') }); continue;
      }
      if (/^\s*>/.test(l)) {
        flush(); const buf = [];
        while (i < L.length && /^\s*>/.test(L[i])) buf.push(L[i++].replace(/^\s*>\s?/, ''));
        // Mit Stichpunkten im Kasten bleiben die Zeilen getrennt, sonst wird es ein Absatz
        let text = buf.join(buf.some(x => /^\s*[-*+]\s/.test(x)) ? '\n' : ' ').trim(), title = 'Merke';
        const t = text.match(/^\*\*([^*]+?):?\*\*:?\s*([\s\S]*)$/);
        if (t) { title = t[1].replace(/:$/, ''); text = t[2]; }
        push({ type: 'callout', title, text }); continue;
      }
      if (/^\s*\|/.test(l)) {
        flush(); const rows = [];
        while (i < L.length && /^\s*\|/.test(L[i])) {
          const keep = []; // | in einer Formel ($|x|$) trennt keine Zellen
          const row = L[i++].trim().replace(/^\||\|$/g, '').replace(MATH, f => `\u0000${keep.push(f) - 1}\u0000`)
            .split('|').map(c => c.replace(/\u0000(\d+)\u0000/g, (_, k) => keep[k]).trim());
          if (row.every(c => /^:?-{2,}:?$/.test(c))) continue;
          rows.push(row);
        }
        push({ type: 'table', head: rows.shift() || [], rows }); continue;
      }
      if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
        flush(); const items = []; const ordered = /^\s*\d/.test(l);
        while (i < L.length && /^\s*([-*+]|\d+[.)])\s+/.test(L[i])) items.push(L[i++].replace(/^\s*([-*+]|\d+[.)])\s+/, ''));
        push({ type: 'list', ordered, items }); continue;
      }
      if ((m = l.match(/^\s*(Übung|Aufgabe)\s*(?:\((\d+)\))?\s*:\s*(.+)/i))) {
        flush(); push({ type: 'exercise', text: m[3].trim(), lines: m[2] ? +m[2] : 4 }); i++; continue;
      }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(l)) { flush(); i++; continue; }
      para.push(l.trim()); i++;
    }
    flush();
    return pages;
  }

  /* Seite im xnotes-Markdown, so wie mdToPages sie wieder einliest (für xbu und Export) */
  function pageToMd(p) {
    const out = [`## ${p.title}`];
    for (const b of p.blocks || []) {
      if (b.type === 'heading') out.push(`### ${b.text}`);
      else if (b.type === 'callout') out.push(`> **${b.title}:** ${b.text.replace(/\n/g, '\n> ')}`);
      else if (b.type === 'list') out.push(b.items.map((t, i) => (b.ordered ? `${i + 1}. ` : '- ') + t).join('\n'));
      else if (b.type === 'table') out.push([b.head, b.head.map(() => '---'), ...b.rows].map(r => '| ' + r.join(' | ') + ' |').join('\n'));
      else if (b.type === 'code') out.push('```\n' + b.text + '\n```');
      else if (b.type === 'exercise') out.push(`Übung (${b.lines}): ${b.text}`);
      else if (b.type === 'mindmap') out.push(treeMd(b.tree));
      else out.push(b.text);
    }
    for (const t of p.texts || []) out.push(`(Eigene Notiz: ${t.text})`);
    return out.join('\n\n');
  }

  // Mindmap { t, c: [...] } als eingerückte Liste, für xbu und als Text für ältere App-Versionen
  const treeMd = (t, d = 0) => ['  '.repeat(d) + '- ' + t.t, ...(t.c || []).map(c => treeMd(c, d + 1))].join('\n');

  /* Aussehen neuer Seiten (page.layout): Name für den Nutzer und was die KI dafür anders schreiben soll. Das Bild dazu steht in app.css */
  const STYLES = {
    skript: { name: 'Professionell', prompt: `Aussehen: professionelles Skriptum, wie ein gedrucktes Lehrbuch. Diese Punkte gehen den Regeln oben vor:
- Kapitel und Abschnitte durchnummerieren: „# 1 Kapitelname“, „## 1.1 Seitentitel“, „### 1.1.1 Zwischenüberschrift“.
- Die erste Seite jedes Kapitels heißt genau wie das Kapitel („# 1 Kapitelname“, darunter „## 1 Kapitelname“). Sie beginnt mit den Lernzielen als Kasten: „> **Lernziele:**“, darunter je Ziel eine Zeile „> - Ziel“. Danach eine kurze Einführung.
- Zusammenhängender, sachlicher Fließtext in ganzen Sätzen, etwa 250 Wörter je Seite. Absätze zu einem Begriff beginnen mit ihm in Fett: „**Fixkosten.** Sie fallen immer an.“
- Wichtige Definitionen als „> **Definition:** …“, durchgerechnete Beispiele als „> **Beispiel:** …“. Vergleiche, Zahlen und Zeitabläufe als Tabelle.
- Keine Übung auf jeder Seite. Stattdessen endet jedes Kapitel mit den Seiten „Zusammenfassung“, „Übungsaufgaben“ und „Lösungen“, ebenfalls nummeriert.` },
    notiz: { name: 'Mit Notizplatz', prompt: `Aussehen: Mitschrift für die Vorlesung. Der Text steht links in einer schmalen Spalte, rechts ist linierter Platz für Notizen. Diese Punkte gehen den Regeln oben vor:
- Höchstens etwa 120 Wörter je Seite, dafür mehr Seiten. Folge der Reihenfolge des Materials.
- Kurze Absätze und Stichpunkte, nur schmale Tabellen mit höchstens drei Spalten.
- Keine Übung auf jeder Seite, nur dort, wo das Material eine Aufgabe enthält.` },
    buch: { name: 'Einfach', prompt: '' }
  };

  function hash(s) { // FNV-1a, reicht zum Erkennen geänderter Seiten
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36) + s.length.toString(36);
  }

  const api = { recognize, inPoly, scribble, isLoop, unzip, pptxSlides, slidesToMd, uid, plain, defPaper, paperOf, MATH, blockText, replacePage, mdToPages, pageToMd, treeMd, STYLES, hash, box, rdp, penWidths, strokeOutline, eraseSplit };
  root.XLib = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
