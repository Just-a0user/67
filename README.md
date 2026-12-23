# Text zu Handschrift (für GoodNotes)

Web-App für den iPad-Browser, keine Installation nötig. Text einfügen, Handschrift wählen, fertig: Die App schreibt den Text mit durchgehenden Stiftlinien statt mit einer Schriftart. Deine eigene Handschrift kannst du zusätzlich mit dem Apple Pencil aufnehmen.

## Starten

1. Im Repo auf GitHub: **Settings → Pages → Source: Deploy from a branch → `main` / `(root)`**.
2. Auf dem iPad `https://just-a0user.github.io/67/` in Safari öffnen.
3. Optional: Teilen → **Zum Home-Bildschirm**.

## Benutzung

1. **Text einfügen** und unter „Aussehen" Handschrift, Farbe und Stiftdicke wählen. „Neu würfeln" schreibt den Text noch einmal anders.
2. **Notizbuch schreiben** antippen, dann **Teilen / In GoodNotes öffnen**.
3. In GoodNotes liegt der Text als echte Stiftstriche vor: radieren, mit dem Lasso verschieben, umfärben oder in ein anderes Notizbuch kopieren.

**Eigene Schrift (freiwillig):** Im ersten Tab Zeichen wählen, mit dem Pencil schreiben, „Als Variante speichern", am besten 3 Varianten pro Zeichen. Am Ende der Liste stehen Kombinationen wie `ll`, `ch` oder `ei`, die genau so verwendet werden, wie du sie in einem Zug schreibst. Danach unter „Aussehen" auf „Meine eigene" stellen.

## Hinweise

- **So schreibt die App:** Wortteile entstehen in einem Zug (`ll`, `ff`, `sch`). i-Punkte, t-Striche und Umlautpunkte kommen erst nach dem Wort, `tt` bekommt einen gemeinsamen Querstrich. Kein Buchstabe gleicht dem anderen, Zeilen laufen leicht schief, abwärts drückt der Stift fester als aufwärts. Verbinden ist unter „Aussehen" abschaltbar.
- **Eigene Schrift:** Fehlende Zeichen werden aus der eingebauten Schreibschrift ergänzt.
- Die Handschrift wird im Browser gespeichert (localStorage). Safari und die Home-Bildschirm-App haben getrennte Speicher. Mit „Handschrift sichern" bzw. „Handschrift laden" kannst du sie übertragen.
- **`.goodnotes`-Format:** nicht offiziell dokumentiert. Aufbau nach [goodnotes-digitizer](https://github.com/middleclicker/goodnotes-digitizer) (MIT). Jeder Strich hat eine feste Dicke, der Druck aus der Vorschau wird nicht gespeichert. Falls sich eine Datei nicht öffnen lässt, gibt es als Ersatz den Bild-Export.
- Dateien: `index.html`, `style.css`, `app.js` (Aufnahme, Rendering, Export), `join.js` (Schreib-Logik), `fonts.js` (eingebaute Handschriften, erzeugt mit `tools/build_fonts.py`, Lizenzen in `fonts/LICENSES.md`), `zip.js` (kleiner ZIP-Writer), `goodnotes.js` (schreibt `.goodnotes` mit Stiftstrichen).
