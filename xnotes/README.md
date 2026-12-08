# xnotes

Lern- und Notizen-App, powered by xbu: Aus deinem Material werden gestaltete Lernseiten, auf die du mit dem Apple Pencil schreibst.

**Öffnen:** https://xbubekir68.github.io/xnotes/

## Konto

- **Ein Konto für xbu und xnotes.** Beide nutzen dasselbe Supabase-Projekt und laufen unter derselben Adresse. Wer in xbu angemeldet ist, ist es auch in xnotes, und umgekehrt. Abmelden gilt auf diesem Gerät für beide Apps.
- **Startseite** für alle, die nicht angemeldet sind. Dort kann man sich anmelden, ein Konto erstellen, ein neues Passwort anfordern oder **ohne Konto ausprobieren**. Im Gastmodus bleibt alles im Browser.
- **Freischaltung:** Wie bei xbu sind Cloud und KI nur für Konten in `allowed_users` freigeschaltet. Andere Konten sehen „Noch nicht freigeschaltet“.
- **Cloud-Sync:** Jedes Notizbuch und jede Seite ist eine Zeile in `public.xnotes` (siehe `server/xnotes.sql`). Bei Konflikten gewinnt die neueste Änderung. Abgeglichen wird kurz nach jeder Änderung, alle 60 Sekunden, beim Zurückkehren in den Tab und wenn das Netz wieder da ist. Offline wird lokal weitergearbeitet. Der Punkt oben rechts zeigt den Stand.
- Gast-Notizbücher werden beim ersten Anmelden ins Konto übernommen.

## Was die App kann

- **Mit xbu gestalten:** PDF, PowerPoint (`.pptx`), Fotos von Mitschriften oder Text hochladen. xbu (Gemini über die Supabase-Funktion `gemini`) macht daraus Lernseiten. Das geht als neues Notizbuch oder angehängt ans aktuelle. Folien lassen sich auch ohne KI übernehmen, eine Seite pro Folie.
- **Seite verbessern:** xbu gestaltet die aktuelle Seite neu, die Handschrift wandert mit.
- **Frag dein Notizbuch:** xbu antwortet nur aus deinen Seiten und deinen Textfeldern, mit Links wie „S. 3“ auf die Fundstelle.
- **Seiten aus Blöcken:** Text, Zwischenüberschrift, Merke-Kasten, Tabelle, Liste, Code und Übung mit Schreiblinien.
- **Handschrift hängt am Inhalt:** Jeder Strich und jedes Textfeld ist an einem Block verankert, in Blockbreiten gemessen. Bei „Lernzettel“, neuen Kästen oder ersetzten Seiten wandert alles mit.
- **Werkzeuge:**
  - Füller, Kugelschreiber, Textmarker
  - Radierer (ganze Striche und Textfelder)
  - Klebeband: ziehen deckt ab, antippen deckt auf
  - **Lasso:** auswählen, verschieben, umfärben, kopieren, löschen
  - **Textfeld**
  - **Laserpointer**
  - Farben, Rückgängig und Wiederholen, Zoom
- **Formerkennung:** Am Ende des Strichs kurz halten. Linie, Dreieck, Rechteck, Viereck und Ellipse werden gerade gezogen. Lässt sich unter „Schreiben“ ausschalten.
- **Apple Pencil:** Stift und Maus zeichnen, Finger scrollen. Das lässt sich umschalten.
- **Abfrage vorbereiten:** legt Klebeband über alle markierten Fachbegriffe einer Seite.
- **Verstehen:** Suche im Notizbuch und Karteikarten aus den Merke-Kästen.
- **Ohne xbu:** „Anleitung kopieren“ liefert einen Prompt für Claude oder eine andere KI. Die Markdown-Antwort fügst du über „Markdown einfügen“ ein. Export und Import gehen als `.xnotes.json`.

**Tastatur:**

| Taste | Werkzeug / Aktion |
| --- | --- |
| `P` | Stift |
| `M` | Marker |
| `E` | Radierer |
| `K` | Klebeband |
| `L` | Lasso |
| `T` | Textfeld |
| `R` | Laser |
| `Entf` | Auswahl löschen |
| `⌘Z` / `Strg+Z` | Rückgängig |

## Dateien

| Datei | Inhalt |
| --- | --- |
| `index.html` | Startseite, App, Dialoge |
| `app.css` | Stile in den Farben von xbu |
| `app.js` | Seiten, Zeichnen, Werkzeuge, Speichern |
| `lib.js` | Reine Helfer: Formerkennung, Lasso, `.pptx` lesen, Seite als Markdown. Test: `node xnotes/lib.test.mjs` |
| `xbu.js` | KI: gestalten, verbessern, fragen |
| `konto.js` | Anmeldung, Startseite, Cloud-Sync. Startet die App. |
| `sample.js` | Beispiel-Notizbuch |
| `brand/wortmarke.webp` | Logo im Stil von xbu: das x aus `xbubekir/brand/xbu-x.webp`, „notes“ in Arial kursiv |
| `server/xnotes.sql` | Tabelle und Rechte in Supabase |

## Markdown-Format

```
# Kapitel
## Seitentitel            ← jede ## beginnt eine neue Seite
### Zwischenüberschrift
Absatz mit ==Fachbegriff==, **fett** und `Code`
> **Merke:** Kernaussage  ← Kasten, Titel frei wählbar
| Tabelle | mit | Kopf |
- Liste / 1. nummeriert
Übung (5): Aufgabe        ← Schreibfläche mit 5 Linien
```

## Datenformat

```js
{ id, title, pages: [{
  id, chapter, title, layout: 'buch' | 'zettel', blank,
  blocks: [{ id, type: 'text' | 'heading' | 'callout' | 'list' | 'table' | 'code' | 'exercise', ... }],
  ink:   [{ id, b: blockId, tool: 'pen' | 'marker', color, w, pts: [[x, y, druck], ...] }],
  tapes: [{ id, b: blockId, x, y, w, h, open, auto }],
  texts: [{ id, b: blockId, x, y, fs, color, text }]
}]}
```

`x`, `y`, `w`, `h` und `fs` beziehen sich auf die linke obere Ecke des Blocks und sind in Blockbreiten gemessen. `_t` steht für den Seitentitel, `_page` für die ganze Seite (leere Seiten).

## Noch nicht drin

- MCP-Server für Claude: Notizbuch lesen, Seiten anlegen und ersetzen.
- Einrichtung in Supabase: In Supabase unter Auth → URL Configuration muss `https://xbubekir68.github.io/xnotes/` bei den Redirect URLs stehen. Sonst führen die Links in Bestätigungs- und Passwort-Mails zu xbu.
