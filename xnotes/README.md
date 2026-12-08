# xnotes – Prototyp

Lern- und Notizen-App: gestaltete Lernseiten aus dem eigenen Material, auf die man mit dem Apple Pencil schreibt. Abgespalten von xbubekir.

**Öffnen:** https://xbubekir68.github.io/xnotes/

## Was der Prototyp kann

Er zeigt den Ablauf der ersten Version: Skript einfügen, gestaltete Seiten erhalten, mit dem Stift darauf schreiben.

- **Seiten aus Blöcken:** Text, Zwischenüberschrift, Merke-Kasten, Tabelle, Liste, Code und Übung mit Schreiblinien. Die Seiten sind editierbar, keine Bilder.
- **Handschrift hängt am Inhalt:** Jeder Strich ist an einem Block verankert und in Blockbreiten gespeichert. Wechselst du auf „Lernzettel“ (zwei Spalten), fügst einen Kasten ein oder ersetzt die Seite, wandern die Notizen mit.
- **Werkzeuge:** Füller (druckempfindlich) und Kugelschreiber, Textmarker, Radierer (ganze Striche), Klebeband (ziehen deckt ab, antippen deckt auf), Farben, Rückgängig und Wiederholen, Zoom.
- **Apple Pencil:** Stift und Maus zeichnen, Finger scrollen. Das lässt sich umschalten, dann zeichnen auch die Finger.
- **Mit Claude gestalten:** „Anleitung für Claude kopieren“ liefert einen Prompt mit dem Seitenformat. Claudes Markdown-Antwort fügst du über „Von Claude einfügen“ ein. Hat eine eingefügte Seite denselben Titel wie eine bestehende, wird diese ersetzt. Die Handschrift geht dabei an den ähnlichsten neuen Block.
- **Abfrage vorbereiten:** legt Klebeband über alle markierten Fachbegriffe einer Seite.
- **Verstehen:** Suche im Notizbuch und Karteikarten aus den Merke-Kästen.
- **Speichern:** im Browser (localStorage). Export und Import als `.xnotes.json`.

Tastatur: `P` Stift, `M` Marker, `E` Radierer, `K` Klebeband, `⌘Z` / `Strg+Z` rückgängig.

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
  tapes: [{ id, b: blockId, x, y, w, h, open, auto }]
}]}
```

`x`, `y`, `w`, `h` sind relativ zur linken oberen Ecke des Blocks und in Blockbreiten gemessen. `_t` steht für den Seitentitel, `_page` für die ganze Seite (leere Seiten).

## Noch nicht drin

- MCP-Server für Claude: Notizbuch lesen, Seite als Bild lesen, Seiten anlegen, Seite ersetzen, Notizbuch in Claude öffnen
- Login und Speicherung in der Cloud
- PDF- und Folien-Import (bisher Markdown, Text und JSON)
- Lasso, Formerkennung, Textfeld, Laserpointer
