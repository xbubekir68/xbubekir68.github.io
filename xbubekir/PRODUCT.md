# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Genau eine Person: die, der xbubekir gehört. Sie nutzt die App meistens am Handy, installiert auf dem Home-Bildschirm, kurz zwischendurch.

Ihre Aufgaben sind so breit wie der Alltag: Fragen beantworten, Schule und Lernen, Texte schreiben, Dinge erklären, planen, nachdenken und Arabisch lernen (zusammen mit der App Mufradaat). Arabisch ist ein Zweck unter mehreren, kein Kernzweck.

## Product Purpose

xbubekir ist die eine persönliche KI für alles, was ansteht. Die Person spricht immer mit derselben KI und entscheidet selbst, welches Modell gerade dahinter denkt.

Erfolg ist nicht als Kennzahl festgelegt.

## Positioning

**Eine KI, viele Gehirne.** xbubekir bleibt dieselbe Persönlichkeit in derselben Oberfläche, egal ob Gemini oder DeepSeek denkt. Das Modell ist eine Einstellung, nicht das Produkt.

Chats in eigener Hand, geringe Kosten und Arabisch sind echte Eigenschaften, wurden aber ausdrücklich nicht als Unterschied gewählt. Sie stützen die Positionierung und ersetzen sie nicht.

**Powered by xbu.** Nach diesem System laufen alle eigenen Projekte: Eine App bekommt KI-Funktionen, und die übernimmt xbu. Erstes Beispiel ist mufradaat.AI, im Logo „powered by xbu“.

## Operating Context

- Installierbare Web-App ohne native Hülle. Läuft unter https://xbubekir68.github.io/xbubekir/, zusammen mit Mufradaat im selben Repository und auf derselben GitHub-Pages-Seite.
- Gemini, DeepSeek und der Bilddienst (Cloudflare Workers AI) laufen über das eigene xbubekir-Konto. Der Server (Supabase-Projekt „xbubekir“, getrennt von Mufradaat) hält die Schlüssel und lässt nur freigeschaltete Konten aus `public.allowed_users` durch. Eine geprüfte Anmeldung merkt er sich bis zu 5 Minuten, eine Sperre oder Abmeldung wirkt also spätestens nach 5 Minuten.
- Gemini geht wahlweise auch mit eigenem Schlüssel.
- Claude und die eigene Browser-KI (Qwen3, WebLLM) gibt es seit November 2026 nicht mehr. Alte Chats damit lassen sich noch lesen; wählt die Person darin ein Gehirn, geht der Chat damit weiter, sonst beginnt eine neue Nachricht einen neuen Chat.
- Gemini 3.8 Flash ist seit Dezember 2026 durch Gemini Helium (`gemini-helium`) ersetzt, auch in xnotes. Alte Chats mit 3.8 Flash denken beim Öffnen mit Helium weiter; ihre bisherigen Antworten tragen „Gemini 3.8 Flash (früher)“. Der Server leitet Anfragen älterer App-Versionen an 3.8 Flash auf Helium um.
- Google begrenzt die Gratis-Nutzung pro Minute und pro Tag. Solche Grenzen gehören zum normalen Gebrauch.

## Capabilities and Constraints

### Gehirne

| Gehirn | Zugang | Kosten | Besonderheit |
| --- | --- | --- | --- |
| Gemini (Helium, 3.5 Flash-Lite) | Konto oder eigener Schlüssel | kostenlos, mit Limits | Standard |
| DeepSeek, in der Oberfläche „xbu“ (V4.1 Flash) und „xbu.plus“ (V4 Pro) | nur Konto, über OpenRouter | meist unter 0,1 Cent pro Nachricht | Server legt Modelle, Länge und erlaubte Anbieter fest; Websuche mit Quellen (etwa 0,5 Cent pro Suche, höchstens 3 pro Antwort) |

### Funktionen

- xbu vorne, DeepSeek im Hintergrund: Die Oberfläche zeigt den Anbieter als „xbu“, DeepSeek V4.1 Flash als „xbu“ und DeepSeek V4 Pro als „xbu.plus“ (Modellauswahl, Gehirn-Zeile, Chatliste, Einstellungen, Fehlermeldungen). DeepSeek steht nur noch in der Modellinfo der Einstellungen. Die Einstellungen sagen dazu: „xbu basiert auf DeepSeek V4.1 Flash, xbu.plus auf DeepSeek V4 Pro. Beide Modelle stehen unter der MIT-Lizenz. Der Zugriff erfolgt über OpenRouter.“ Technische Modell-IDs, Preise und Chats bleiben gleich.
- Chat mit Markdown-Antworten, Denkblöcken und Anhalten der Antwort. Die Antwort erscheint Zeichen für Zeichen getippt statt in Brocken (mindestens 120 Zeichen pro Sekunde, bei Rückstand schneller, damit sie nie weit hinter dem Netz liegt). „Anhalten“ zeigt den Rest sofort. Im Sprachmodus und bei „weniger Bewegung“ erscheint sie ohne Animation. Die letzte Antwort lässt sich neu erzeugen, eine abgeschnittene fortsetzen. „Kopieren“ liefert Klartext ohne Markdown-Zeichen.
- Gehirn wechseln per Tipp auf die Gehirn-Angabe in der Eingabe-Karte: die Modellauswahl, aufgebaut wie in der Claude-App: runder Schließen-Knopf links, Titel in der Mitte, eine Karte mit allen Modellen (Name, eine Zeile Beschreibung, Häkchen am aktiven, „Anmeldung nötig“ als Marke, wo der Zugang fehlt), darunter „Aufwand“ mit Wert und Pfeil (eigene Unterseite Niedrig, Mittel, Hoch), „Websuche“ als Schalter und „Schlüssel, Konto und mehr“. Ohne Speichern-Knopf. Alles gilt sofort, auch im laufenden Chat: Ein anderes Modell übernimmt den Chat und liest den bisherigen Verlauf als Text mit (Gedankengänge und Denk-Signaturen bekommt nur das Modell, das sie geschrieben hat). Der Wechsel passiert still, ohne Hinweis-Popup. In Chats mit Wechsel steht unter jeder Antwort klein, welches Gehirn sie geschrieben hat. Auch alte Claude-Chats gehen so mit einem heutigen Gehirn weiter.
- Bilder für xbu.plus: DeepSeek V4 Pro sieht keine Bilder. Hängt die Person trotzdem eins an, beschreibt xbu (bei einem Fehler Gemini Helium) es vorher genau als Text, mit wörtlichem Text aus dem Bild, ohne Menschen am Aussehen zu benennen („xbu sieht sich das Bild an …“). Die Beschreibung bleibt an der Nachricht und geht als Text an xbu.plus; xbu.plus weiß, dass es sich auf eine Beschreibung stützt. Nur mit Konto, etwa 0,01 Cent pro Bild.
- Am PC eine Seitenleiste mit Chats nach Datum und Suche, am Handy eine Kopfleiste mit Schublade (auch quer) und die letzten Chats auf dem Startbild.
- Erzeugte Bilder (nur mit Konto): Möchte die Person ein Foto, eine Illustration, ein Gemälde, einen Comic oder ein Hintergrundbild, schreibt das Gehirn einen kurzen Satz und einen ```bild-Block mit einer englischen Bildbeschreibung, davor wahlweise `format: hoch` oder `format: quer` (sonst quadratisch) und `vorlage: foto` (die Fotos der letzten Nachricht mit Fotos) oder `vorlage: vorher` (das letzte erzeugte Bild im Chat, zum Ändern). Ist die Antwort da, holt die App das Bild vom eigenen Server (`server/bild`, FLUX.2 [klein] 4B über Cloudflare Workers AI, 1024×1024 oder 768×1344). Bis dahin steht ein Platzhalter im richtigen Seitenverhältnis da, danach „Als Bild sichern“ (am iPhone übers Teilen-Menü in Fotos), „Anderes Bild“ (neuer Versuch, das alte bleibt bis dahin stehen) und die eingeklappte Bildbeschreibung. Das Bild liegt als JPEG im Chat (`c.bilder`) und kommt so auf alle Geräte; neu erzeugt wird es nur auf Knopfdruck. Ein Block ohne Bild (angehalten, Fehler, ältere Antwort) zeigt „Bild erzeugen“. Kosten: keine, Cloudflare schenkt 10.000 Neurons pro Tag, etwa 95 Bilder (ab 1 Uhr nachts, im Sommer 2 Uhr, wieder voll); danach lehnt Cloudflare ab und die App sagt das.
- Gezeichnete Bilder: Gemini und DeepSeek können Vektorbilder (SVG) zeichnen, etwa Logos, Icons, Diagramme oder Flaggen, also alles mit genauen Formen oder viel Text. Ein ```svg-Block erscheint als Bild auf hellem Zeichenblatt, mit „Als Bild sichern“ (PNG, am iPhone übers Teilen-Menü in Fotos), „SVG“ und dem eingeklappten Code. Das SVG kommt nur als Bild in die Seite, so kann es kein Skript ausführen und nichts nachladen. Ohne Konto (eigener Gemini-Schlüssel) gibt es nur gezeichnete Bilder.
- Fehler stehen in kurzen Worten mit passenden Knöpfen da, die Originalmeldung eingeklappt darunter.
- Arabisch wird als Arabisch gesetzt: eigene Schrift, größer für die Harakat, rein arabische Absätze von rechts nach links.
- Der Entwurf im Eingabefeld bleibt gespeichert, falls die App zwischendurch zugeht.
- Chats auf allen Geräten: Mit Konto liegen die Chats zusätzlich auf dem eigenen Server (Tabelle `public.chats`, nur das eigene Konto und nur freigeschaltete Konten kommen heran). Die App lädt jede Änderung kurz danach hoch und holt beim Start, beim Zurückkehren und wenn das Netz wieder da ist, was andere Geräte geändert haben. Wurde derselbe Chat auf zwei Geräten geändert, gilt die neuere Fassung. Offline läuft alles weiter und gleicht sich später ab. „Alle Chats löschen“ löscht mit Konto auch auf den anderen Geräten. Ohne Konto (nur eigener Gemini-Schlüssel) bleiben die Chats auf dem Gerät.
- Sprachmodus (Wellen-Knopf im Eingabefeld): sprechen statt tippen, mit jedem Gehirn. In Gemini-Chats läuft er über Gemini Live (gemini-3.8-live, seit 22.11.2026): Der Mikrofon-Ton geht per WebSocket direkt an Google, die gesprochene Antwort kommt sofort als Ton zurück, Erkennen, Denken und Sprechen in einem Schritt. Google erkennt das Ende der Frage selbst (600 ms Pause), Dazwischenreden unterbricht die Antwort, und die Mitschrift beider Seiten landet nach jeder Runde im Chat. Mit Konto stellt der eigene Server dafür einen Kurzzeit-Schlüssel aus (nur eine Sitzung, nur das Live-Modell), mit eigenem Schlüssel geht es direkt. Klappt das erste Verbinden nicht, nimmt die App den bisherigen Weg. Der funktioniert auch in xbu-Chats: Der Browser erkennt die Sprache (Deutsch, Arabisch oder Englisch), die Antwort wird Satz für Satz vorgelesen, schon während sie hereinkommt, danach hört xbubekir wieder zu. Ein Tipp auf den Kreis unterbricht. Der Kreis lebt: Beim Zuhören folgt er der Lautstärke am Mikrofon (nur der Pegel wird gemessen, solange zugehört wird, nichts wird aufgenommen), beim Vorlesen schwingt er mit jedem Wort. Alles landet als normaler Chat. Ein Chat, der im Sprachmodus beginnt, bekommt kurze, vorlesbare Antworten. Vorgelesen wird mit einer Gemini-Stimme (Gemini 3.8 Flash-Lite TTS, sechs weibliche Stimmen, Standard „Sulafat“), der nächste Abschnitt wird schon geholt, während der aktuelle läuft. Ohne Zugang oder nach einem Fehler (etwa Limit erreicht) liest die Gerätestimme weiter. Der erste Ton startet schon am ersten Komma, Stille am Anfang und Ende der Abschnitte wird gekürzt, und zwei Player wechseln sich ab, damit kaum Pausen entstehen. Unten im Sprachmodus steht nach jeder Runde, wie lange Antwort und Stimme gebraucht haben. Stimme mit „Anhören“-Probe und Tempo stehen in den Einstellungen.
- „Über dich“, Name und „Wie xbubekir antworten soll“ fließen in den System-Prompt.
- Selbstbild (`selfPrompt` in `app.js`): Jeder neue Chat bekommt im System-Prompt den Abschnitt „Wer du bist“: alle Gehirne mit Anbieter, Lizenz, Zugang, Kosten, Bildersehen und Websuche (aus `MODELS` gebaut, das aktive markiert), die Hilfsmodelle (Gemini Live, Gemini-Stimme, FLUX.2, xbu für Gedächtnis und Titel), frühere Gehirne, mufradaat.AI, alle Funktionen mit dem Ort in der App und die eigenen Grenzen (keine erfundenen Fähigkeiten, Wissen über fremde Modelle kann veraltet sein). Ändern sich Modelle oder Funktionen, gehört es auch dorthin. Laufende Chats behalten ihren alten System-Prompt.
- Aufwand: Niedrig, Mittel, Hoch (wie lange das Gehirn nachdenkt). Gemini Helium denkt auf derselben Stufe länger als frühere Modelle, darum bekommt es eine Stufe weniger: Niedrig = „minimal“, Mittel = „low“, Hoch = „high“. xnotes fragt Helium auf „low“.
- Helium hängt, Flash-Lite springt ein: Gratis-Anfragen an Helium warten bei Google manchmal lange in der Schlange (gemessen am 22.12.2026: 46 und 63 s bis zum ersten Zeichen). Kommt bei Aufwand Niedrig 5 s, Mittel 10 s oder Hoch 20 s lang nichts, fragt die App zusätzlich Gemini 3.5 Flash-Lite, ebenfalls kostenlos. Wer zuerst schreibt, antwortet, die andere Anfrage wird abgebrochen. Bei Überlastung oder erreichtem Limit springt Flash-Lite sofort ein. Unter der Antwort steht, wer sie geschrieben hat; die nächste Nachricht geht wieder zuerst an Helium.
- Gedächtnis (Einstellungen → Gedächtnis, aus, bis die Person es ausdrücklich einschaltet, nur mit Konto): Nach jeder Antwort prüft xbu (DeepSeek V4.1 Flash über den eigenen Server, egal welches Gehirn den Chat führt) die Nachricht der Person und legt kurze Erinnerungen an, ändert veraltete statt Doppelte anzulegen oder löscht sie, wenn die Person es sagt. Arten: Über dich (person), Wie du Antworten magst (vorliebe), Projekt mit Namen (projekt), Sonstiges (info). Jede Erinnerung hat Quelle (Chat), Zeit und „gesagt“, „vermutet“ oder „von dir eingetragen“. Ein neuer Chat bekommt beim ersten Satz alles über die Person und die Vorlieben, dazu Passendes aus Sonstiges und höchstens ein Projekt, damit sich Projekte nicht vermischen. Die Erinnerungen stehen als markierte Daten in der Anweisung an die KI, nicht als Befehle. Eine Rückmeldung („Gemerkt: …“) zeigt jede Änderung. In den Einstellungen lässt sich alles ansehen, ändern, löschen, selbst eintragen und auf einmal vergessen. Löschen ist echtes Löschen, auch in laufenden Chats. Passwörter und Zugangsdaten kommen nie hinein, Gesundheit, Glauben, Politik und ähnlich Sensibles nur auf ausdrückliche Bitte. Ohne Gedächtnis bleibt „Über dich“ der Ort für Dauerhaftes.
- Kurzzeitgedächtnis ist der laufende Chat: Er geht vollständig an das Gehirn, bis der Server ihn als zu lang ablehnt.
- Als App installierbar. Die Oberfläche lädt auch offline.
- Willkommensseite beim ersten Öffnen ohne Anmeldung (auf diesem Gerät noch nie auf „Anmelden“ getippt, Merker `xb.welcome` im Browser; gespeicherte Einstellungen oder Chats ändern daran nichts): schlank und mittig, kleine Marke `xbu`, „Eine KI. Viele Gehirne.“, ein Satz dazu und die Eingabe-Karte, in die sich Beispielfragen selbst tippen, während das Gehirn darunter wechselt (Gemini, xbu, xbu.plus; bei „weniger Bewegung“ eine stille Frage). Darunter eine Zeile mit Sprachmodus, Gedächtnis, Arabisch und Geräten, dann „Anmelden“ (am Handy unten) und „Mit eigenem Gemini-Schlüssel starten“. Ein Tipp auf die Karte führt ebenfalls zur Anmeldung. Danach geht es direkt zur Anmeldung; „Was ist xbubekir?“ unter „Andere Wege“ holt die Seite zurück.
- Update-Hinweis: Ist eine neue Version da, erscheint oben „Update verfügbar“ mit „Neu starten“. Solange die App offen ist, fragt sie alle 2 Minuten, beim Zurückkehren, wenn das Netz wieder da ist und beim Senden (höchstens alle 30 Sekunden); das holt nur `sw.js`. Der neue Service Worker meldet seine Version, und der Hinweis erscheint nur, wenn sie nicht die der laufenden Seite ist. Nach dem Neuladen ist die Seite schon neu, dann erscheint kein Hinweis. Eine laufende Antwort wird vor dem Neustart angehalten, ihr Text bleibt im Chat. Bricht der Start ab (etwa kurz nach einem Update, wenn der Server schon das neue `app.js`, aber noch das alte `index.html` liefert), lädt die App sich selbst neu, höchstens zweimal, danach steht ein Hinweis da.

### Feste Regeln

- **Der Faden bleibt:** Ein laufender Chat behält Anbieter, Modell und System-Prompt, bis die Person selbst ein anderes Gehirn wählt (seit 08.12.2026 auch mitten im Chat). Dann wechseln Anbieter, Modell, System-Prompt (mit dem ursprünglichen Startdatum) und Werkzeuge gemeinsam, der Verlauf bleibt. Der Internet-Schalter ändert im laufenden DeepSeek-Chat Werkzeug und Websuche-Satz im System-Prompt. Sonst ändern Einstellungen laufende Chats nicht.
- **Datenaussagen je Gehirn:** Einstellungen liegen nur im Browser. Chats liegen im Browser und, mit Konto, auf dem eigenen Supabase-Server, damit sie auf allen Geräten da sind. Nachrichten gehen aber an den jeweiligen Anbieter (Google oder über OpenRouter an DeepSeek). Mit Gedächtnis liegen die Erinnerungen auf dem eigenen Server, und jede Nachricht geht zusätzlich an xbu über OpenRouter. Bei erzeugten Bildern gehen die Bildbeschreibung und gegebenenfalls die Vorlagen (verkleinert auf höchstens 496 px) über den eigenen Server an Cloudflare Workers AI (laut Cloudflare ohne Datenspeicherung).
- **Sprachmodus:** In Gemini-Chats geht dein Ton an Google (Gemini Live), das steht im Sprachmodus selbst. Sonst läuft die Spracherkennung über Server des Browser-Herstellers (Safari: Apple, Chrome: Google, Edge: Microsoft). Der Hinweis dazu steht im Sprachmodus selbst. Mit einer Gemini-Stimme geht zusätzlich der vorgelesene Text an Google (über den eigenen Server oder mit dem eigenen Schlüssel).
- **Gratis-Stufe von Gemini:** Der Hinweis, dass Google Nachrichten je nach Wohnort lesen und nutzen darf, bleibt in der Einrichtung mit eigenem Schlüssel erhalten.
- **DeepSeek über OpenRouter:** keine Datenspeicherung, keine Anbieter mit Sitz in China, keine fp4-Fassungen.
- **Oberfläche nur auf Deutsch.** xbubekir antwortet in der Sprache, in der die Person schreibt.
- **Statische Seite ohne Build-Schritt für die App:** Oberfläche in `index.html`, Logik in `app.js`, SDKs gebündelt in `vendor/`.
- **Jede neue Version zählt `V` in `sw.js` hoch, und `APPV` in `app.js` bekommt denselben Wert** (prüft `tools/update-test.mjs`). Nur eine geänderte `sw.js` erkennt der Browser als Update, sonst kommt kein Update-Hinweis; stimmt `APPV` nicht, erscheint der Hinweis auch nach dem Neuladen.
- **Strenge CSP als Meta-Tag in `index.html`:** Diese Datei geht unverändert live, Ausnahmen nur für die Entwicklung sind deshalb nicht möglich.

### Begriffe

Gehirn (Modellwahl), Modellauswahl, Anbieter, Aufwand, Internet, Schlüssel, Konto, Über dich, Sprachmodus, Gedächtnis, Erinnerung.

### Noch offen

- Gedächtnis, nächste Schritte bei Bedarf: Auswahl über Embeddings (pgvector) statt Wortanfängen, sobald es viele hundert Erinnerungen werden (Grenze jetzt 300); Zusammenhänge zwischen Zielen, Projekten und Lernstand.

- Die Anleitung zum eigenen API-Schlüssel richtet sich an jede Person, obwohl die App nur für eine gedacht ist. Ob sie bleibt, ist nicht entschieden.
- Wie weitere Apps xbu nutzen, folgt dem Beispiel Mufradaat: Für mufradaat.AI gibt es im Projekt „xbubekir AI“ die eigene Edge Function `mufradaat` (DeepSeek V4.1 Flash über OpenRouter, derselbe Schlüssel). Sie prüft Konten von Mufradaat bei dessen eigener Anmeldung, legt die Anweisung an die KI selbst fest und zählt Nachrichten pro Konto und Tag (`public.mufradaat_ai_usage`).

## Brand Commitments

- **Name:** `xbubekir`, immer klein geschrieben.
- **Auftritt:** Logo `xbu`, Schriftzug `xbubekir.ai`, Spruch „Frag. Entdecke. Erreiche mehr.“ (steht nicht mehr auf dem Startbild). Die Oberfläche ist nur dunkel: ruhige, neutrale Flächen, Lila nur als Akzent (Logo, Senden, Fokus, Auswahl). Maßstab für Aufbau und Qualität ist die Claude-App, bewusst gewählt statt eines eigenen Stils (21.11.2026).
- **Stimme:** Duzt, locker, herzlich und ehrlich, „wie ein guter Freund, der sich auskennt“. Beginnt direkt mit der Antwort, ohne Floskeln, belehrt nicht. Kurze Frage, kurze Antwort.
- **Identität:** xbubekir spricht als Ich und nennt das Modell dahinter nur auf Nachfrage, dann aber offen, bei xbu und xbu.plus mit dem echten DeepSeek-Modell. Die Oberfläche zeigt das aktive Gehirn immer als stille Angabe in der Eingabe-Karte.
- **Grenzen:** Sagt, wenn etwas unbekannt oder unsicher ist, und erfindet keine Fakten, Zahlen, Zitate oder Quellen.
- **Arabisch:** Immer mit Harakat, dazu Umschrift und deutsche Bedeutung.
- **Assets:** App-Icons in `icons/`.

## Evidence on Hand

- `app.js` (`PERSONA`): ausführliche Persönlichkeit für Gemini und DeepSeek.
- In der Git-Geschichte (vor dem Entfernen der eigenen KI): `training/persona.json` mit 102 handgeschriebenen Beispielgesprächen für Ton und Grenzen, die beste Quelle für echte Texte, und `training/uebung.json` mit Übungsgesprächen je Mufradaat-Lektion (arabische Sätze ungeprüft). Zurückholen mit `git checkout 2d15023 -- xbubekir/training`.

Es gibt keine Nutzerstimmen, Kennzahlen, Benchmarks oder Presse. Nichts davon darf erfunden werden.

## Product Principles

1. **Eine Stimme, jedes Gehirn.** Wer das Modell wechselt, spricht weiter mit xbubekir. Unterschiede zwischen Modellen zeigen sich in dem, was sie können, nicht darin, wer antwortet.
2. **Für eine Person, nicht für ein Publikum.** Entscheidungen folgen dem täglichen Gebrauch der Besitzerperson, nicht möglichen fremden Nutzern.
3. **Zwischendurch zuerst.** Der kurze Griff zum Handy ist der Normalfall. Was dabei stört, zählt mehr als jede Funktion für lange Sitzungen.
4. **Ehrlich je Gehirn.** Kosten, Datenweg und Grenzen stimmen immer für das Gehirn, das gerade denkt.
5. **Der Faden reißt nicht.** Laufende Gespräche bleiben stabil, auch wenn sich Einstellungen ändern.

## Accessibility & Inclusion

Antworten mischen Deutsch und Arabisch mit Harakat, auch innerhalb eines Satzes. Beides muss am Handy gut lesbar bleiben. Ein formaler Standard ist nicht festgelegt.
