# xnotes

Lern- und Notizen-App, powered by xbu: Aus deinem Material werden gestaltete Lernseiten, auf die du mit dem Apple Pencil schreibst.

**Öffnen:** https://xbubekir68.github.io/xnotes/

## Konto

- **Ein Konto für xbu und xnotes.** Beide nutzen dasselbe Supabase-Projekt und laufen unter derselben Adresse. Wer in xbu angemeldet ist, ist es auch in xnotes, und umgekehrt. Abmelden gilt auf diesem Gerät für beide Apps.
- **Startseite** für alle, die nicht angemeldet sind. Dort kann man sich anmelden, ein Konto erstellen, ein neues Passwort anfordern oder **ohne Konto ausprobieren**. Im Gastmodus bleibt alles im Browser. Aufbau und Probierseite: Abschnitt „Startseite“.
- **Freischaltung:** Wie bei xbu sind Cloud und KI nur für Konten in `allowed_users` freigeschaltet. Andere Konten sehen „Noch nicht freigeschaltet“.
- **Cloud-Sync:** Jedes Notizbuch, jede Seite und jede Quelle ist eine Zeile in `public.xnotes` (siehe `server/xnotes.sql`). Bei Konflikten gewinnt die neueste Änderung; die Reihenfolge der Seiten kommt vom Gerät, das zuletzt umsortiert hat. Abgeglichen wird kurz nach jeder Änderung, alle 60 Sekunden, beim Zurückkehren in den Tab und wenn das Netz wieder da ist. Offline wird lokal weitergearbeitet. Rückgängig übersteht den Abgleich, außer für Seiten, die ein anderes Gerät inzwischen geändert hat. Der Punkt oben rechts zeigt den Stand.
- Gast-Notizbücher werden beim ersten Anmelden ins Konto übernommen.
- **Update-Hinweis** wie in xbu: Ist eine neue Version online, erscheint oben „Update verfügbar“ mit „Neu starten“ (speichert vorher alles und lädt neu). Die offene App vergleicht alle 2 Minuten, beim Zurückkehren und wenn das Netz wieder da ist `index.html` auf dem Server mit der, mit der sie gestartet ist (`update.js`). Meist antwortet der Server nur „unverändert“. Darum bei jeder Änderung an Skripten oder Stilen `?v=` in `index.html` hochzählen.
- **Start ohne Netz:** Einmal online geöffnet, startet xnotes auch offline (`sw.js`). Der Service Worker fragt immer zuerst das Netz, damit Updates sofort ankommen, und nimmt ohne Antwort nach 4 Sekunden die letzte vollständige Fassung vom Gerät. Neue Dateien, die `index.html` ohne `?v=` lädt, gehören in die Liste `EXTRA`. Wer angemeldet ist, bleibt es auch offline. xbu und der Abgleich brauchen Netz.

## Ladebildschirm

Beim Öffnen erscheint das violette x von xbu allein in der Mitte, gleitet nach links und gibt dabei „notes“ frei. Beim Ausblenden kommt das Logo leicht näher, darunter steigt die Startseite auf. Ein Ladestrich erscheint erst nach 2 s, also nur bei langsamem Laden.

- Steht sofort da (CSS und Markup direkt in `index.html`), mindestens 1,6 s, damit die Animation einmal ganz läuft. `konto.js` blendet ihn nach dem ersten Zeichnen aus (`xnSplash.hide()`), spätestens nach 8 s geht er von selbst, auch wenn ein Skript hängt.
- Das Logo ist `brand/wortmarke.webp`, zweimal übereinander und verschieden zugeschnitten: getrennt an einer Kante, die so schräg ist wie die Schrift.
- Die Vorführung der Startseite beginnt erst danach (`xnSplash.done`).
- Bei „Bewegung reduzieren“ steht das Logo ruhig da.

## Startseite

Links Überschrift, Text und Anmelden, rechts eine **Probierseite**: eine kleine echte Lernseite („4.5 Huffman-Codierung“), auf die man ohne Konto schreiben kann (`start.js`).

- **Werkzeuge wie im Notizbuch:** Stift (Füller, Breite folgt dem Druck des Apple Pencil, sonst dem Tempo), Textmarker, Klebeband (ziehen deckt ab, antippen deckt auf), Radierer (ganze Striche und Klebeband), drei Farben je Stift und Textmarker, Rückgängig. Gespeichert wird nichts.
- **Vorführung:** Sobald die Seite gut zu sehen ist, führt sie einmal die vier Funktionen vor: xbu gestaltet die Seite Block für Block, Handschrift erscheint (Klammer, Pfeil, Textmarker, Lösung der Übung), Klebeband legt sich auf alle Fachbegriffe und einer wird aufgedeckt, dann fragt jemand das Notizbuch und xbu antwortet mit Fundstelle. Die Karte darunter ist dabei hervorgehoben und füllt sich als Fortschritt. Wer die Seite oder die Leiste berührt, übernimmt: Die Vorführung endet sofort an einem ruhigen Stand.
- **Funktionskarten** („Aus deinem Material“, „Schreiben wie auf Papier“, „Abfragen mit Klebeband“, „Frag dein Notizbuch“) sind Knöpfe: Antippen zeigt die Funktion noch einmal auf der Probierseite.
- Ein Hinweis mittig an der Oberkante sagt, was gerade passiert („Jetzt du: Schreib mit Finger oder Stift“, „Antippen deckt auf“ …).
- **Am Handy** scrollt der Finger über der Probierseite, bis man sie einmal antippt oder ein Werkzeug wählt; danach schreibt er. Auf dem iPad und am Rechner schreibt man sofort.
- Handschrift und Klebeband liegen in einer Zeichenfläche von 400 × 528 Einheiten, der Text der Seite wächst mit ihrer Breite (`cqw`). So bleibt alles bei jeder Größe an seinem Wort. Die Handschrift der Vorführung wird aus einfachen Buchstabenformen erzeugt und an den echten Stellen der Seite gemessen.
- Die Breite der Probierseite richtet sich auch nach der Bildschirmhöhe, damit auf dem iPad quer die Funktionskarten darunter noch zu sehen sind.
- Bei „Bewegung reduzieren“ gibt es keine Vorführung: Die Seite steht gleich fertig da, die Karten zeigen ihren Stand ohne Bewegung.

## Bibliothek

Nach dem Öffnen zeigt xnotes alle Notizbücher, aufgebaut wie die Dokumente-Ansicht von Goodnotes. Beim Öffnen der App steht immer die Bibliothek da, auch wenn vorher ein Notizbuch offen war. Antippen öffnet ein Notizbuch, das Haus oben links führt zurück. Die App merkt sich, auf welcher Seite du warst.

## Kopfzeile im Notizbuch

Aufgebaut wie bei Goodnotes:

- **Tab-Leiste:** steht in der Bibliothek und im Notizbuch an derselben Stelle. Ganz links das Haus als fester Tab: In der Bibliothek ist es aktiv und geht in die Seitenleiste über, noch einmal antippen führt aus Ordnern zu allen Dokumenten. Daneben die offenen Notizbücher als Tabs und im Notizbuch **+** (Notizbuch öffnen, neues Notizbuch, Mit xbu gestalten, Datei importieren). Ein Tab wechselt das Notizbuch, das × schließt ihn (auch mittlere Maustaste). Der Pfeil am aktiven Tab öffnet sein Menü: Umbenennen, Farbe, Favoriten, Verschieben, Duplizieren, Exportieren, Papierkorb. Die Tabs bleiben nach dem Neuladen, aber nur auf diesem Gerät. Rechts zeigt der Punkt den Abgleich.
- **Werkzeugzeile:** links Seitenleiste ein/aus, Suchen, Frag xbu und Gestalten (öffnen und schließen die rechte Leiste), in der Mitte Lasso, Stift, Textmarker, Radierer, Textfeld, Klebeband und Laserpointer, rechts Seite hinzufügen, Exportieren und Mehr.
- **Seite hinzufügen** öffnet die Papierliste unter dem Knopf (am Handy über den ganzen Bildschirm): Farbe und Ausrichtung wählen, Papier antippen, und die Seite kommt hinter die aktuelle. Umrandet ist das Papier der aktuellen leeren Seite, sonst das des Notizbuchs.
- **Schwebende Leisten über der Seite:** Rückgängig/Wiederholen links, in der Mitte die Optionen des Werkzeugs (Einstellungen, drei Stärken, fünf Farben), unten rechts Seite und Zoom. Wie bei Goodnotes: die gewählte Stärke noch einmal antippen öffnet einen Regler, die gewählte Farbe noch einmal antippen eine Palette mit eigener Farbe. Stärken und Farben merkt sich jedes Werkzeug.
- **Gestalten** (rechte Leiste) hat vier Gruppen: was xbu macht, das Aussehen (Professionell, Mit Notizplatz, Einfach oder Lernzettel, für diese Seite oder das ganze Notizbuch), diese Seite (Papier, Merke-Kasten, Abfrage) und das Notizbuch. Was es schon an einem festen Platz gibt, steht dort nicht noch einmal: Seite hinzufügen und Exportieren oben rechts, „Seite löschen“ unter Mehr, Importieren am Plus neben den Tabs.
- **Frag xbu** (rechte Leiste) ist genauso aufgebaut: oben die Frage und die Antworten zu diesem Notizbuch, darunter „Lernen mit xbu“ (Mindmap, Quiz, Audio-Zusammenfassung mit Player), dann die Karteikarten.
- Am Handy wandern Suchen, Gestalten, Seite hinzufügen und Exportieren ins Mehr-Menü. Wird es zu eng, lassen sich die Werkzeuge in der Mitte seitlich schieben.

- **Dokumente:** Ordner und Notizbücher als Raster mit Cover, Name und Datum der letzten Änderung. Ordner lassen sich ineinander schachteln, der Pfad steht über dem Titel.
- **Neu:** Notizbuch, Ordner, Mit xbu gestalten, Datei importieren, Mit Claude/ChatGPT verbinden. Neues landet im Ordner, der gerade offen ist.
- **Neues Notizbuch** wie in Goodnotes: Titel, Umschlag (Etikett, Einfach, Gummiband, Leinen, neun Farben) und Papier. Papier heißt Vorlage, Papierfarbe (Weiß, Gelb, Dunkel) und Hoch- oder Querformat. Vorlagen: Leer, Gepunktet, Liniert schmal, Liniert breit, Kariert, Millimeterpapier, Cornell, Notizblock, Zwei Spalten, Notenlinien, To-do-Liste, Wochenplan, Stundenplan. Das nächste Notizbuch beginnt mit dem zuletzt gewählten Papier.
- **Menü am Namen** (auch Rechtsklick oder lange drücken): Öffnen, Umbenennen, Umschlag und Papier, Farbe, Zu Favoriten, Verschieben, Duplizieren, Als PDF, Sicherungsdatei, In den Papierkorb.
- **Sortieren** nach Datum oder Name, Ordner stehen vorne. **Suchen** findet Notizbücher und Ordner in allen Ordnern.
- **Auswählen:** mehrere Objekte auf einmal verschieben, zu Favoriten machen oder löschen. Am Rechner geht Verschieben auch per Ziehen auf einen Ordner, auf den Pfad oder auf „Dokumente“.
- **Favoriten:** alle Notizbücher und Ordner mit Stern.
- **Konto:** eigener Bereich wie Dokumente, Favoriten und Papierkorb, aufgebaut wie die Einstellungen einer iPhone-App (am Handy der Tab „Konto“, am Rechner der Abgleich-Punkt unten links oder das Zahnrad; im Notizbuch der Punkt oben rechts und „Mehr → Konto und Einstellungen“). Gruppen: Konto (E-Mail, Passwort ändern, xbu öffnen), Abgleich (Status, Jetzt abgleichen), Schreiben (Nur Apple Pencil zeichnet, Formen erkennen; gilt auf diesem Gerät), Bibliothek (Sortieren nach Datum oder Name), Abmelden und Konto löschen. Im Gastmodus stehen oben Konto erstellen und Anmelden.
- **Konto löschen:** fragt nach und lässt erst löschen, wenn man „löschen“ eintippt. Die App ruft `public.delete_my_account()` auf (`server/konto-loeschen.sql`). Der Server löscht das eigene Konto und alles, was daran hängt: Notizbücher (`public.xnotes`), Chats und Gedächtnis von xbu (`public.chats`, `public.memories`) und die Freischaltung (`public.allowed_users`). Danach räumt die App dieses Gerät auf (Speicher des Kontos in xnotes, Chats, Entwurf und Einstellungen von xbu), meldet ab und zeigt die Startseite. Offline oder bei einem Fehler bleibt alles, wie es war.
- **Papierkorb:** Gelöschte Notizbücher bleiben dort, bis du sie endgültig löschst. Ein gelöschter Ordner nimmt seine Notizbücher mit. Direkt nach dem Löschen gibt es „Rückgängig“.
- **Im Notizbuch** (Gestalten): „Papier ändern“ für diese Seite oder alle Seiten, mit Rückgängig. „Notizbuch verwalten“ öffnet dasselbe Menü wie der Name im Tab; „Umschlag und Papier“ ändert dort Titel, Umschlag und das Papier für neue Seiten. Leere Seiten sind nur Papier ohne Überschrift; im Inhaltsverzeichnis heißen sie „Seite 1“, „Seite 2“ usw. Die Ausrichtung wechseln nur Seiten ohne Inhalt, damit nichts Geschriebenes abgeschnitten wird. Auf dunklem Papier wird die schwarze Tinte hell.
- Ordner, Farben, Umschläge, Favoriten und Papierkorb gleichen sich wie die Seiten über das Konto ab.

## Was die App kann

- **Quellen** wie in Gemini Notebook: In der Seitenleiste unter „Quellen“ fügst du PDF, Folien (`.pptx`), Fotos oder Text (`.txt`) hinzu. Das Material bleibt als Text im Notizbuch. PDFs und Fotos liest xbu einmal ab, mit Seitenmarken, Formeln und kurzen Beschreibungen der Abbildungen. Folien und Text gehen ohne KI und ohne Konto. Antippen öffnet die Quelle zum Lesen, dort lassen sich daraus Lernseiten gestalten oder sie wieder entfernen (mit Rückgängig). Pro Quelle bleiben höchstens 400 000 Zeichen. `.md` und `.json` werden wie bisher direkt zu Seiten.
- **Aussehen vor dem Erstellen wählen:** „Mit xbu gestalten“ zeigt drei echte Beispielseiten: **Professionell** (wie ein gedrucktes Skriptum: nummerierte Abschnitte, Lernziele, Definitionen, Zusammenfassung und Lösungen je Kapitel), **Mit Notizplatz** (links Inhalt, rechts Linien) und **Einfach**. Die Wahl bestimmt das Bild (`layout`, `app.css`) und die Vorgaben an die KI (`XLib.STYLES` in `lib.js`, auch für den Connector). Hat das Notizbuch schon Quellen, sind sie im Dialog vorausgewählt. Was nicht auf eine Seite passt, läuft auf einer „(Fortsetzung)“ weiter. Unter „Aussehen“ lässt sich später diese Seite oder das ganze Notizbuch umstellen, als ein Schritt im Verlauf (`setLayout`, `layPages` in `app.js`): Fortsetzungen werden dabei zusammengelegt und neu umbrochen.
- **Mit xbu gestalten:** PDF, PowerPoint (`.pptx`), Fotos von Mitschriften oder Text hochladen. xbu (Gemini über die Supabase-Funktion `gemini`) macht daraus Lernseiten. Das geht als neues Notizbuch oder angehängt ans aktuelle. Folien lassen sich auch ohne KI übernehmen, eine Seite pro Folie. Ist Gemini Helium überlastet oder sein Kontingent aufgebraucht, versucht xbu es kurz darauf noch einmal und antwortet sonst mit Gemini 3.5 Flash-Lite. Das gilt auch für „Seite verbessern“ und „Frag dein Notizbuch“.
- **Mindmap** (unter Frag xbu → Lernen mit xbu): xbu fasst Seiten und Quellen als Mindmap zusammen, mit höchstens 6 Ästen zu je höchstens 5 Unterpunkten. Sie wird eine neue Seite im Querformat hinter der aktuellen, mit dem Kapitel „Mindmap“. Damit wird sie gespeichert und abgeglichen, und du kannst mit dem Stift darauf schreiben. Viele Unterpunkte machen die Schrift kleiner, damit alles auf die Seite passt.
- **Quiz** (ebenda): 10 Fragen mit je vier Antworten aus Seiten und Quellen. Die Antworten werden gemischt. Nach jeder Antwort steht, warum die richtige stimmt, mit Fundstelle („S. 3“ oder der Name der Quelle). Am Ende kommen die Zahl der richtigen Antworten und die verpassten Fragen mit Lösung. Das Quiz wird nicht gespeichert, „Neues Quiz“ stellt neue Fragen.
- **Audio-Zusammenfassung** (ebenda): xbu schreibt aus Seiten und Quellen ein Gespräch wie einen Lern-Podcast, etwa 4 Minuten. Mia erklärt, Ben fragt nach. Danach spricht `gemini-3.8-flash-lite-tts` es mit zwei Stimmen ein (Kore und Puck); kann das Modell keine zwei Stimmen, liest eine alles. Der Player steht unter dem Knopf, mit „Herunterladen“ (WAV) und dem Gesprächstext. Der Ton bleibt **nur auf diesem Gerät** (IndexedDB `xnotes-audio`, je Konto und Notizbuch), Abmelden und Konto löschen räumen ihn weg.
- **Seitenübersicht** (`seiten.js`): Die Seitenzahl unten rechts, „Übersicht“ in der Seitenleiste oder am Handy „Mehr → Seitenübersicht“ zeigt alle Seiten als Miniaturen mit Handschrift. Antippen öffnet die Seite. Ziehen sortiert um, am Rechner sofort, mit Finger oder Stift nach kurzem Halten. „⋯“, Rechtsklick oder Halten öffnet das Menü: Duplizieren, In ein anderes Notizbuch, nach vorn, nach hinten, Löschen. „Auswählen“ macht dasselbe mit mehreren Seiten. Jede Aktion ist ein Schritt für Rückgängig. Tasten: Pfeile wandern, `Alt`+Pfeil verschiebt, `Entf` löscht, `Esc` schließt.
- **Als PDF exportieren** (`pdf.js`): Der Knopf „Exportieren“ oben rechts (am Handy „Mehr → Exportieren“) macht aus dem Notizbuch, einer Seite oder ausgewählten Seiten ein PDF in A4, mit Handschrift, Papier und Textfeldern. Am iPad und Handy öffnet sich danach das Teilen-Menü, am Rechner wird die Datei gespeichert. Der Text lässt sich im PDF durchsuchen, die Handschrift bleibt beim Vergrößern scharf. Klebeband kommt nicht mit, damit nichts verdeckt ist. „Sicherungsdatei“ im selben Menü speichert das Notizbuch als `.xnotes.json` zum Wiedereinlesen.
- **Seite verbessern:** xbu gestaltet die aktuelle Seite neu, die Handschrift wandert mit.
- **Frag dein Notizbuch:** xbu antwortet nur aus deinen Seiten, Textfeldern und Quellen. Fundstellen sind Links: „S. 3“ springt auf die Seite, der Name einer Quelle öffnet sie.
- **Seiten aus Blöcken:** Text, Zwischenüberschrift, Merke-Kasten, Tabelle, Liste, Code und Übung mit Schreiblinien.
- **Handschrift hängt am Inhalt:** Jeder Strich und jedes Textfeld ist an einem Block verankert, in Blockbreiten gemessen. Bei „Lernzettel“, neuen Kästen oder ersetzten Seiten wandert alles mit.
- **Werkzeuge:**
  - **Stift wie bei Goodnotes:** Füller (Breite folgt dem Druck des Apple Pencil, Regler für Druckempfindlichkeit und Spitze), Kugelschreiber (gleich breit), Pinselstift (stark druckempfindlich, spitz zulaufend). Mit Finger oder Maus kommt der Druck aus dem Tempo. Die Einstellungen zeigen einen Probestrich.
  - Textmarker, auf Wunsch mit geraden Linien
  - Radierer in drei Größen: ganze Striche oder nur die Teile unter dem Radierer, auf Wunsch nur Textmarker und danach zurück zum Werkzeug davor
  - Klebeband: ziehen deckt ab, antippen deckt auf
  - **Lasso:** auswählen, verschieben, umfärben, kopieren, löschen
  - **Textfeld**
  - **Laserpointer**
  - Farben, Rückgängig und Wiederholen, Zoom. Auch eine gelöschte Seite kommt mit Rückgängig samt Handschrift zurück, bis du neu lädst oder das Notizbuch wechselst
- **Formerkennung:** Am Ende des Strichs kurz halten. Linie, Dreieck, Rechteck, Viereck und Ellipse werden gerade gezogen. Lässt sich im Menü am Stifttyp ausschalten.
- **Stiftgesten** wie bei Goodnotes, ohne das Werkzeug zu wechseln. Beide lassen sich im Menü am Stifttyp ausschalten:
  - **Kritzeln löscht:** Mit dem Stift dicht über Geschriebenes hin und her fahren (mindestens sechs Züge). Weg ist, was zur Hälfte darunter liegt. Textmarker und Klebeband bleiben. Liegt nichts darunter, bleibt das Gekritzel stehen.
  - **Einkreisen und halten wählt aus** wie das Lasso. Danach ziehen, umfärben, kopieren oder löschen; „Als Kreis“ macht doch einen Kreis daraus. Eckige Rahmen bleiben Formen.
- **Apple Pencil:** Stift und Maus zeichnen, Finger scrollen. Das lässt sich umschalten.
- **Abfrage** (Schalter unter Gestalten): legt Klebeband über alle markierten Fachbegriffe einer Seite und nimmt es wieder weg.
- **Suchen** im Notizbuch findet Titel, Inhalte, Textfelder und Quellen und springt zur Stelle. Handschrift findet sie nicht. **Karteikarten** aus den Merke-Kästen (unter Frag xbu).
- **Mit Claude/ChatGPT verbinden** („Verbindung einrichten“ in der Leiste „Gestalten“, Mehr-Menü, Neu-Menü): xnotes als Connector eintragen, dann liest die KI deine Notizbücher und legt Lernseiten an, siehe „Connector für Claude und ChatGPT“.
- **Mit Claude/ChatGPT gestalten** (Leiste „Gestalten“): Auftrag eintippen, „An Claude“ oder „An ChatGPT“ öffnet die KI mit dem Auftrag und den IDs von Notizbuch und Seite. Abschicken muss man dort selbst (die KI läuft über das eigene Abo), das Ergebnis kommt über Connector und Abgleich zurück.
- **Ohne Verbindung:** Im selben Fenster führt „Markdown einfügen“ zum alten Weg: Anleitung für eine KI kopieren und danach die Markdown-Antwort einfügen. Export und Import gehen als `.xnotes.json`.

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
| `index.html` | Startseite, Bibliothek, App, Dialoge |
| `app.css` | Stile in den Farben und mit den Bewegungs-Tokens von xbu (`--ease-out`, `--t1` bis `--t3`, siehe `xbubekir/DESIGN.md`, Abschnitt Motion) |
| `app.js` | Seiten, Zeichnen, Werkzeuge, Speichern. Oben die gemeinsamen Bausteine: `play`/`rise` (Bewegung), `openDlg`/`closeDlg` (Fenster mit Ausblenden; immer diese statt `showModal`/`close` nehmen), `segThumb` (gleitende Markierung) |
| `library.js` | Bibliothek: Ordner, Notizbücher, Favoriten, Papierkorb, Wechsel ins Notizbuch |
| `seiten.js` | Seitenübersicht. Die Schritte dahinter (`pageStep`, `runPages`: löschen, einfügen, umsortieren, verschieben) stehen in `app.js` |
| `pdf.js` | PDF-Export ohne fremde Bibliothek: Papier und Text als Bild (SVG mit eingebettetem HTML auf ein Canvas), Handschrift als Vektoren, unsichtbarer Text zum Suchen. Kein `window.print()`, weil es in der installierten App auf dem iPad nicht verlässlich ist |
| `lib.js` | Reine Helfer: Formerkennung, Lasso, `.pptx` lesen, Markdown zu Seiten und zurück. Auch der Connector lädt sie. Test: `node xnotes/lib.test.mjs` |
| `xbu.js` | KI: Quellen, gestalten, verbessern, fragen, Mindmap, Quiz, Audio-Zusammenfassung |
| `tests/*.browser.mjs` | Browser-Tests (WebKit) mit nachgestelltem Gemini: `quellen` (Quellen, Frag xbu), `stil` (Aussehen wählen, Seitenumbruch), `studio` (Mindmap, Quiz), `audio` (Audio-Zusammenfassung), `stift` (Stifte, Stärken, Farben, Radierer). Ohne KI: `pdf` (PDF-Export Byte für Byte, Teilen, Abbrechen), `seiten` (Suche, Seite hinzufügen und löschen, Seitenübersicht, Gestalten, Karteikarten, Leiste am Handy), `abgleich` (Cloud-Sync mit nachgestellter Tabelle), `verbinden` (Connector: Fenster und Freigabe), `offline` (Start ohne Netz, mit eigenem Server). Aufruf steht oben in den Dateien |
| `konto.js` | Anmeldung, Startseite, Cloud-Sync. Startet die App. |
| `start.js` | Probierseite und Vorführung auf der Startseite |
| `update.js` | Update-Hinweis: fragt nach einer neuen `index.html`; meldet `sw.js` an |
| `sw.js` | Service Worker: startet die App ohne Netz |
| `sample.js` | Beispiel-Notizbuch |
| `brand/wortmarke.webp` | Logo im Stil von xbu: das x aus `xbubekir/brand/xbu-x.webp`, „notes“ in Arial kursiv |
| `icons/` | App-Icon: Schriftzug „xnotes“ (x violett leuchtend wie bei xbu) mit umgeknickter Seitenecke oben rechts. Die Ecke ist so groß, dass sie ganz in der iPhone-Rundung liegt. Vorlage ist `icon-1024.png`; daraus 180 fürs iPhone, 192/512 für Android, `maskable-512` ohne Ecke für runde Masken, `favicon-64` nur mit dem x |
| `manifest.webmanifest` | Name, Farben und Icons zum Installieren auf dem Home-Bildschirm |
| `server/xnotes.sql` | Tabelle und Rechte in Supabase |
| `server/xnotes-mcp/` | Connector für Claude und ChatGPT (MCP-Server als Supabase Edge Function). Test: `node xnotes/server/xnotes-mcp/test.mjs` |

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
{ id, title, color, folder, fav, trashed, changed, cover, tpl: { paper, tint, landscape },
  sources: [{ id, title, kind: 'pdf' | 'folien' | 'bild' | 'text', text, added }],
  pages: [{
  id, chapter, title, layout: 'buch' | 'zettel', blank, paper, tint, landscape,
  blocks: [{ id, type: 'text' | 'heading' | 'callout' | 'list' | 'table' | 'code' | 'exercise' | 'mindmap', ... }],
  ink:   [{ id, b: blockId, tool: 'pen' | 'marker', color, w, pts: [[x, y, druck], ...], pen?: 'fueller' | 'pinsel', sens?, tip? }], // mit pen: Umriss mit Druckbreite
  tapes: [{ id, b: blockId, x, y, w, h, open, auto }],
  texts: [{ id, b: blockId, x, y, fs, color, text }]
}]}
```

Eine Mindmap ist ein Block `{ type: 'mindmap', tree: { t, c: [{ t, c: [{ t }] }] }, text }`: `t` ist die Beschriftung, `c` die Kinder (höchstens zwei Ebenen unter dem Thema). `text` ist dieselbe Mindmap als eingerückte Liste, damit ältere App-Versionen sie als Text behalten statt sie zu verlieren.

`cover` ist der Umschlag (`etikett`, `einfach`, `band`, `leinen`), `tpl` das Papier für neue Seiten. Auf einer Seite stehen `paper` (Vorlage, etwa `kariert` oder `cornell`), `tint` (`gelb`, `dunkel`) und `landscape` nur, wenn sie vom Standard abweichen: leere Seiten sind sonst „Liniert schmal“, Inhaltsseiten „Leer“, weiß und hochkant. Alte Daten bleiben so unverändert.

Ordner: `{ id, title, color, parent, fav, changed }`. `folder` und `parent` sind Ordner-IDs, leer heißt oberste Ebene. `trashed` ist der Zeitpunkt des Löschens (0 = nicht im Papierkorb), `changed` der der letzten Änderung (ms).

`x`, `y`, `w`, `h` und `fs` beziehen sich auf die linke obere Ecke des Blocks und sind in Blockbreiten gemessen. `_t` steht für den Seitentitel, `_page` für die ganze Seite (leere Seiten).

## Connector für Claude und ChatGPT

Adresse: `https://ydasoikczdjjdtdarrpx.supabase.co/functions/v1/xnotes-mcp`

| Werkzeug | Was es tut |
| --- | --- |
| `list_notebooks` | alle Notizbücher, ohne Papierkorb |
| `search` | Seiten und Quellen, in denen alle Suchwörter vorkommen |
| `fetch` | Notizbuch (`nb:…`), Seite (`pg:…`) oder Quelle (`sq:…`) als Markdown. Handschrift einer Seite kommt als Bild mit, je Block eines (die Function zeichnet die Striche selbst) |
| `add_pages` | neue Seiten hinten in ein Notizbuch oder in ein neues, mit `style` in einem der drei Aussehen (sonst wie das Notizbuch) |
| `replace_page` | eine Seite neu gestalten; Handschrift, Klebeband, eigene Notizen und Papier bleiben, die alte Fassung steht in der Antwort |

Löschen kann der Connector nichts. Was er schreibt, kommt über den normalen Abgleich in die App (offen: innerhalb einer Minute).

- **Anmeldung:** Der OAuth-Server von Supabase stellt die Tokens aus. Er leitet auf `xbubekir/verbinden/` (Site URL des Projekts plus Pfad), das führt zu xnotes, und dort fragt `askGrant` in `konto.js`. Erlauben lassen sich nur Claude und ChatGPT (`AI_ORIGINS`), eine weitere KI braucht dort eine Zeile.
- **Rechte:** Ein solches Token kommt an keine Tabelle, also auch nicht an die Chats oder das Gedächtnis von xbu (`private.xb_allowed()` in `xbubekir/server/chats.sql`). Es gilt nur bei der Function, und die prüft es bei jeder Anfrage. „Trennen“ im Fenster nimmt den Zugriff zurück.
- **Einrichtung in Supabase:** Authentication → OAuth Server einschalten, „Authorization Path“ auf `/verbinden/` setzen, „Dynamic Client Registration“ erlauben (so tragen sich Claude und ChatGPT selbst ein).
- **Bereitstellen:** `lib.js` holt sich die Function beim Bereitstellen aus diesem Repo auf GitHub. Also erst pushen, dann `xnotes-mcp` neu bereitstellen, auch wenn sich nur der Markdown-Leser in `lib.js` geändert hat. Die bereitgestellte Datei ist eine Zeile, die den Stand eines Commits lädt: `import "https://raw.githubusercontent.com/xbubekir68/xbubekir68.github.io/<Commit>/xnotes/server/xnotes-mcp/index.ts";` (`verify_jwt` aus).
- **Name und Logo in Claude:** Der Link im Fenster gibt Claude Name und Adresse mit (`modal=add-custom-connector`). Sonst leitet Claude den Namen aus der Adresse ab. Das Logo nimmt Claude von der Hauptdomain der Adresse, also das von Supabase. Das Logo aus `serverInfo.icons` beachtet Claude noch nicht; bis dahin hilft nur eine eigene Domain.

## Flüssig bleiben

Große Notizbücher sind schnell einige MB. Diese Regeln halten Schreiben, Scrollen, Zoomen und das Ein- und Ausblenden der Leisten flüssig:

- **Handschrift nur in Sichtweite.** Gezeichnet werden sichtbare Seiten und eine Bildschirmhöhe Vorlauf (`inkNear`), nie gezeichnete Seiten danach in Leerlaufpausen (`inkIdle`). `.page` hat `content-visibility: auto`; eine Seite mit offenem Textfeld oder Auswahl bekommt `.hot` und wird immer gerechnet.
- **Breite ändern heißt skalieren, nicht neu zeichnen.** Der Seiteninhalt wächst mit der Seitenbreite (`cqw`). Liegt jeder Block nach dem Zoomen oder Umschalten einer Leiste genau dort, wo er bei gleichmäßiger Skalierung läge (`scaledBy`), bleibt die Zeichnung stehen und skaliert über ihre `viewBox`; nur die Trefferpunkte (`_abs`), Texte und Klebeband werden neu gesetzt. Sonst wird die Seite neu gezeichnet. Pfade liegen in den Einheiten ihrer `viewBox` (`_ink.vw`), das Verschieben mit dem Lasso rechnet darin.
- **Ein Strich wird einmal pro Bild gezeichnet** (`requestAnimationFrame`), der Pfad wächst Stück für Stück, die Lage der Seite wird pro Geste einmal gemessen. Der gerade entstehende Strich liegt in einer eigenen Ebene (`.ink-live`).
- **Speichern ohne Stillstand.** `localStorage.setItem` blockiert, deshalb:
  - Das JSON jeder Seite wird gemerkt, bis sie sich ändert. Jede Änderung an Seiten läuft über `commit()` (merkt den neuen Text gleich mit) oder `save()`: `save(p)` vergisst nur Seite `p`, `save()` ohne Angabe alles. Wer eine Seite ändert, ohne eins davon aufzurufen, speichert sie nicht.
  - Nach einer Änderung entsteht das JSON in Leerlaufpausen, nie während der Stift schreibt (`persistSoon`).
  - Ansicht (Zoom, Leisten, Tabs, Leseposition, offenes Notizbuch) steht in `KEY:ui` und wird mit `saveUI()` gespeichert, der Stand des Abgleichs in `KEY:sync`. Umschalten und Hochladen schreiben also nur ein paar hundert Byte statt aller Notizbücher. Beim Laden gelten diese beiden vor dem großen Eintrag.
- **Kein `backdrop-filter`** über der Seite: Weichzeichnen hinter Leisten kostet bei jedem Strich und jedem Scrollschritt.

## Noch nicht drin

- Einrichtung in Supabase: In Supabase unter Auth → URL Configuration muss `https://xbubekir68.github.io/xnotes/` bei den Redirect URLs stehen. Sonst führen die Links in Bestätigungs- und Passwort-Mails zu xbu.
