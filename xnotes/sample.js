/* Beispiel-Notizbuch: so sehen gestaltete Seiten im xnotes-Format aus.
   Jede Seite besteht aus Blöcken. Handschrift (ink) und Klebeband (tapes) hängen an einem Block (b). */
window.XNOTES_SAMPLE = function () {
  // Rote Klammer am Rand neben dem Merke-Kasten, in Blockbreiten gemessen
  const bracket = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    bracket.push([-0.035 - Math.sin(t * Math.PI) * 0.012, 0.004 + t * 0.12, 0.5]);
  }
  const bang = [[-0.07, 0.04, 0.6], [-0.071, 0.065, 0.6], [-0.072, 0.085, 0.6]];
  const dot = [[-0.072, 0.105, 0.6], [-0.0718, 0.1056, 0.6]];

  return {
    id: 'nb-informatik',
    title: 'Grundlagen Informatik',
    pages: [
      {
        id: 'p-44',
        chapter: 'Kapitel 4 · Codieren und Komprimieren',
        title: '4.4 Bilder und Komprimierung',
        layout: 'buch',
        blocks: [
          { id: 'b1', type: 'text', text: 'Bilder brauchen viel Speicher. ==Lauflängencodierung (RLE)== fasst gleiche, aufeinanderfolgende Pixel zu einem Paar aus Anzahl und Farbe zusammen.' },
          { id: 'b2', type: 'callout', title: 'Merke', text: 'RLE lohnt sich bei großen einfarbigen Flächen. Bei Fotos mit vielen Farbwechseln wird die Datei oft sogar größer.' },
          { id: 'b3', type: 'table', head: ['Verfahren', 'Verlust', 'Typisch für'], rows: [['RLE', '==verlustfrei==', 'Grafiken, Faxe'], ['Huffman', '==verlustfrei==', 'ZIP, PNG'], ['JPEG', '==verlustbehaftet==', 'Fotos']] },
          { id: 'b4', type: 'text', text: 'Beispiel: Die Zeile `WWWWWBBW` wird zu `5W 2B 1W`. Aus 8 Zeichen werden 6.' },
          { id: 'b5', type: 'exercise', text: 'Komprimiere die Zeile `WWWWBBBBBBWW` mit RLE. Wie viele Zeichen sparst du?', lines: 3 }
        ],
        ink: [
          { id: 'i1', b: 'b2', tool: 'pen', color: '#C62828', w: 0.0038, pts: bracket },
          { id: 'i2', b: 'b2', tool: 'pen', color: '#C62828', w: 0.0045, pts: bang },
          { id: 'i3', b: 'b2', tool: 'pen', color: '#C62828', w: 0.0055, pts: dot }
        ],
        tapes: []
      },
      {
        id: 'p-32',
        chapter: 'Kapitel 3 · Zahlensysteme',
        title: '3.2 Zahlensysteme umrechnen',
        layout: 'buch',
        blocks: [
          { id: 'c1', type: 'text', text: 'Computer rechnen im ==Binärsystem== (Basis 2). Weil lange Bitfolgen schwer lesbar sind, schreibt man sie oft im ==Hexadezimalsystem== (Basis 16).' },
          { id: 'c2', type: 'table', head: ['Dezimal', 'Binär', 'Hex'], rows: [['9', '1001', '9'], ['10', '1010', 'A'], ['15', '1111', 'F'], ['16', '1 0000', '10'], ['255', '1111 1111', 'FF']] },
          { id: 'c3', type: 'callout', title: 'Merke', text: 'Eine Hex-Ziffer steht für genau 4 Bit. Darum lässt sich Binär ↔ Hex in Viererblöcken umrechnen.' },
          { id: 'c4', type: 'heading', level: 3, text: 'Restwertmethode: Dezimal → Binär' },
          { id: 'c5', type: 'list', ordered: true, items: ['Zahl durch 2 teilen, den ==Rest== notieren.', 'Mit dem Ergebnis weitermachen, bis 0 übrig bleibt.', 'Reste von unten nach oben lesen.'] },
          { id: 'c6', type: 'exercise', text: 'Rechne 45 ins Binärsystem und ins Hexadezimalsystem um.', lines: 4 }
        ],
        ink: [],
        tapes: []
      },
      {
        id: 'p-51',
        chapter: 'Kapitel 5 · Boolesche Algebra',
        title: '5.1 Grundgatter',
        layout: 'buch',
        blocks: [
          { id: 'd1', type: 'text', text: 'Logische ==Gatter== verknüpfen Wahrheitswerte. 1 steht für wahr, 0 für falsch.' },
          { id: 'd2', type: 'table', head: ['A', 'B', 'AND', 'OR', 'XOR'], rows: [['0', '0', '0', '0', '0'], ['0', '1', '0', '1', '1'], ['1', '0', '0', '1', '1'], ['1', '1', '1', '1', '0']] },
          { id: 'd3', type: 'callout', title: 'Merke', text: '==XOR== ist genau dann 1, wenn die Eingänge verschieden sind. ==NOT== dreht einen einzelnen Wert um.' },
          { id: 'd4', type: 'exercise', text: 'Stelle die Wahrheitstabelle für (A AND B) OR (NOT A) auf.', lines: 5 }
        ],
        ink: [],
        tapes: []
      },
      { id: 'p-notes', chapter: '', title: 'Eigene Notizen', layout: 'buch', blocks: [], blank: true, ink: [], tapes: [] }
    ]
  };
};
