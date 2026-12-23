# Text zu Handschrift (für GoodNotes)

Web-App für den iPad-Browser, keine Installation nötig. Text einfügen, Handschrift wählen, fertig: Die App schreibt den Text mit durchgehenden Stiftlinien statt mit einer Schriftart. Deine eigene Handschrift kannst du zusätzlich mit dem Apple Pencil aufnehmen.

## Starten

1. Im Repo auf GitHub: **Settings → Pages → Source: Deploy from a branch → `main` / `(root)`**.
2. Auf dem iPad `https://just-a0user.github.io/67/` in Safari öffnen.
3. Optional: Teilen → **Zum Home-Bildschirm**.

## Benutzung

1. **Eigene Schrift (freiwillig):** Zeichen wählen, mit dem Pencil schreiben, „Als Variante speichern". Pro Zeichen mindestens 3 Varianten aufnehmen (A–Z, a–z, ÄÖÜäöüß, 0–9, Satzzeichen). Auf der blauen Linie schreiben, sie ist die Grundlinie.
   Am Ende der Liste stehen Kombinationen wie `ll`, `ch` oder `ei`. Nimmst du sie auf (in einem Zug geschrieben), werden sie genau so verwendet.
2. **Text & Export:** Text einfügen. Mit „Variation" regelst du, wie stark jeder Buchstabe zufällig gekippt, skaliert, verschoben und leicht verwackelt wird. Zusätzlich wird pro Buchstabe zufällig eine der aufgenommenen Varianten gewählt, nie zweimal dieselbe hintereinander.
3. **Einzelteile erzeugen**, dann:
   - **Teilen / In Fotos sichern**: In GoodNotes über *Einfügen → Foto* mehrere Bilder auswählen.
   - **ZIP herunterladen**: In der Dateien-App entpacken, die PNGs in GoodNotes einfügen.
   - Alternativ GoodNotes im Split View öffnen und die Bilder aus der Vorschau per Drag & Drop hineinziehen.

Alle Buchstaben-PNGs haben dieselbe Höhe und dieselbe Grundlinie, damit sie sich leicht ausrichten lassen.

## Hinweise

- **So schreibt die App:** Wortteile entstehen in einem Zug (`ll`, `ff`, `sch`). i-Punkte, t-Striche und Umlautpunkte kommen erst nach dem Wort, `tt` bekommt einen gemeinsamen Querstrich. Kein Buchstabe gleicht dem anderen, Zeilen laufen leicht schief, abwärts drückt der Stift fester als aufwärts. Verbinden ist unter „Aussehen" abschaltbar.
- **Eigene Schrift:** Fehlende Zeichen werden aus der eingebauten Schreibschrift ergänzt.
- **Noch keine echte Tinte:** Die Exporte enthalten Bilder. Die Stiftlinien liegen intern schon als Punkte mit Druck vor, es fehlt nur das Schreiben ins GoodNotes-Strichformat.

- Die Handschrift wird im Browser gespeichert (localStorage). Safari und die Home-Bildschirm-App haben getrennte Speicher. Mit „Handschrift sichern" bzw. „Handschrift laden" kannst du sie übertragen.
- **`.goodnotes`-Export (experimentell):** Button „.goodnotes erzeugen". Das Format ist nicht offiziell dokumentiert. `goodnotes.js` baut die Datei nach dem Muster einer echten GoodNotes-Datei (`goodnotes-template.js`): Seite 2 enthält jeden Buchstaben (oder jedes Wort) als eigenes Bildobjekt. Die Datei wurde strukturell gegen die Vorlage geprüft, aber noch nicht in GoodNotes selbst geöffnet. Öffnet sie sich nicht, den PNG-Export benutzen.
- Dateien: `index.html`, `style.css`, `app.js` (Aufnahme, Rendering, Export), `join.js` (Schreib-Logik), `fonts.js` (eingebaute Handschriften, erzeugt mit `tools/build_fonts.py`, Lizenzen in `fonts/LICENSES.md`), `zip.js` (kleiner ZIP-Writer), `goodnotes.js` + `goodnotes-template.js` (`.goodnotes`-Writer und Vorlage).
