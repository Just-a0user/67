# Text zu Handschrift (für GoodNotes)

Web-App für den iPad-Browser, keine Installation nötig. Text einfügen, Handschrift wählen, fertig: Die App schreibt den Text mit durchgehenden Stiftlinien statt mit einer Schriftart. Oder sie lernt deine eigene Handschrift.

## Starten

1. Im Repo auf GitHub: **Settings → Pages → Source: Deploy from a branch → `main` / `(root)`**.
2. Auf dem iPad `https://just-a0user.github.io/67/` in Safari öffnen.
3. Optional: Teilen → **Zum Home-Bildschirm**.

## Benutzung

1. **Text einfügen** und unter „Aussehen" Handschrift, Farbe, Stiftdicke, Schriftgröße und Papier (blanko, liniert 8 mm, kariert 5 mm) wählen. Die Vorschau zeigt die echten A4-Seiten mit denselben Umbrüchen wie das Notizbuch. Einrückungen, Aufzählungen und Zeichen wie § → √ π ≤ ² bleiben erhalten. „Neu würfeln" schreibt den Text noch einmal anders.
2. **Notizbuch schreiben** antippen, dann **Teilen / In GoodNotes öffnen**.
3. In GoodNotes liegt der Text als echte Stiftstriche vor: radieren, mit dem Lasso verschieben, umfärben oder in ein anderes Notizbuch kopieren.

## Deine eigene Handschrift

Am schnellsten geht es **aus deinen Notizbüchern**:

1. In GoodNotes die Dokumente auswählen, im Format **GoodNotes** exportieren und in „Dateien" sichern. Auch eine `.zip` mit vielen Notizbüchern geht.
2. Im Tab **Meine Handschrift** auf **Notizbücher auswählen** tippen und alle Dateien markieren.
3. Die App liest mit, was du geschrieben hast, prüft die Wörter gegen ein Wörterbuch und schneidet Buchstaben, Kombinationen und ganze Wörter aus deinen Stiftstrichen. Skizzen, Textmarker, Formeln und Unleserliches lässt sie weg.
4. Mit **Alle Proben prüfen** alle Fassungen eines Zeichens nebeneinander ansehen und falsch gelesene antippen. Sie werden dann nicht mehr benutzt.

Alles läuft im Browser, die Notizbücher werden nirgendwohin hochgeladen. Gebraucht wird iPadOS 16.4 oder neuer. PDFs, Fotos und getippter Text enthalten keine Stiftstriche und helfen nicht.

Oder **selbst schreiben**:

1. Im Tab **Meine Handschrift** mit dem Apple Pencil in die Kästchen schreiben. Der Finger scrollt, gespeichert wird von selbst.
2. Auch Kombinationen (`ll`, `ch`) und Wörter ausfüllen: Daraus lernt die App Abstände und ob du verbindest. Sie werden im Text genau so verwendet. Eigene Wörter, zum Beispiel deinen Namen, kannst du unten hinzufügen.
3. Mit Runde 2 und 3 bekommt jedes Zeichen weitere Varianten.

**Neue Runde vorschlagen** macht aus deinen Aufnahmen leicht veränderte Fassungen. Du siehst sie zuerst: ↻ schlägt ein Zeichen neu vor, × lässt es weg, mit dem Stift änderst du es, der Regler bestimmt, wie stark sich alles ändert. Erst **Runde übernehmen** nimmt sie in deine Handschrift auf, bis dahin bleibt der Vorschlag offen. Vorgeschlagene Runden lassen sich wieder löschen.

Du musst nicht alles ausfüllen. Die App misst Neigung, Buchstabenhöhe, Breite, Abstand und Verbindungen und passt fehlende Zeichen daran an. ä, ö, ü und Zeichen wie `:` baut sie aus deinen eigenen.

## Hinweise

- **So schreibt die App:** Wortteile entstehen in einem Zug (`ll`, `ff`, `sch`). i-Punkte, t-Striche und Umlautpunkte kommen erst nach dem Wort, `tt` bekommt einen gemeinsamen Querstrich. Kein Buchstabe gleicht dem anderen, Zeilen laufen leicht schief, abwärts drückt der Stift fester als aufwärts. Verbinden ist unter „Aussehen" abschaltbar.
- Die Handschrift wird im Browser gespeichert (localStorage). Safari und die Home-Bildschirm-App haben getrennte Speicher. Die App erinnert dich ans Sichern. Mit „Handschrift sichern" bzw. „Handschrift laden" kannst du sie übertragen.
- **`.goodnotes`-Format:** nicht offiziell dokumentiert. Aufbau nach [goodnotes-digitizer](https://github.com/middleclicker/goodnotes-digitizer) (MIT) und den Notizen in [notability-goodnotes](https://github.com/jakubfabrici/notability-goodnotes) (MIT). Jeder Strich hat eine feste Dicke, der Druck aus der Vorschau wird nicht gespeichert. Falls sich eine Datei nicht öffnen lässt, gibt es als Ersatz den Bild-Export.
- Dateien: `index.html`, `style.css`, `app.js` (Layout, Vorschau, Export), `sheet.js` (Schreibbogen), `style.js` (lernt die Handschrift), `vary.js` (leicht veränderte Fassungen), `join.js` (Verbinden und Stiftführung), `fonts.js` (eingebaute Handschriften, erzeugt mit `tools/build_fonts.py`, Lizenzen in `fonts/LICENSES.md`), `symbols.js` (Symbole, die den Schriften fehlen), `zip.js` (kleiner ZIP-Writer), `goodnotes.js` (schreibt `.goodnotes` mit Stiftstrichen). Für das Einlesen: `import-worker.js` (läuft im Hintergrund), `notebook.js` (liest `.goodnotes`), `recognize.js` (Schrifterkennung), `extract.js` (findet Zeilen, schneidet Buchstaben aus), `model/` (Netz und Wörterbuch, Herkunft in `model/LICENSES.md`, Training in `tools/train/`).
