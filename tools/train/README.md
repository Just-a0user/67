# Leseerkennung neu trainieren

`model/schrift.bin` ist ein kleines neuronales Netz (rund 510 000 Gewichte, 8 Bit), das Handschriftzeilen liest. Trainiert ist es nur mit Text in frei lizenzierten Handschrift-Schriften, stark verformt und auf dünne Linien reduziert. Echte Notizen oder persönliche Daten stecken nicht darin.

```
python3 -m venv v && v/bin/pip install numpy pillow scikit-image jax optax wordfreq fonttools brotli
mkdir -p fonts && xargs -P 8 -n 1 bash get.sh < fonts.txt      # Schriften von @fontsource (npm)
v/bin/python gen.py 1 1500 v                                    # Prüfbeispiele aus zurückgehaltenen Schriften
seq 100 123 | xargs -P 4 -I{} v/bin/python gen.py {} 8000       # 192 000 Übungszeilen
v/bin/python train.py 6000                                      # etwa eine Stunde auf 4 Kernen
v/bin/python export.py ../../model/schrift.bin
v/bin/python words.py ../../model/woerter.txt                   # Wörterbuch
```

In `gen.py` steht unter `VAL`, welche Schriften nur zum Prüfen dienen.
