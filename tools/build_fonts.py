#!/usr/bin/env python3
"""Baut fonts.js aus Einlinien-Schriften (SVG-Fonts aus dem npm-Paket "hersheytext").

Aufruf: python3 tools/build_fonts.py <pfad>/hersheytext/svg_fonts > fonts.js

Ergebnis je Zeichen: [Vorschub, [Hauptstriche...], [Zusatzstriche...]], jeder Strich flach als
[x, y, x, y, ...] in Tausendstel em, y nach unten, Grundlinie bei 700 (wie das Schreibfeld in app.js).
Zusatzstriche (i-Punkte, t-Striche, Umlaute) werden erst nach dem ganzen Wort geschrieben.
"""
import json
import math
import re
import sys
import xml.etree.ElementTree as ET

NS = {'s': 'http://www.w3.org/2000/svg'}
STYLES = [  # Schlüssel, Datei, Skalierung (Schrifteinheiten -> Tausendstel em)
    ('script', 'HersheyScript1', 0.72),
    ('allure', 'EMSAllure', 0.70),
    ('print', 'EMSReadability', 0.68),
]


def flatten(d):
    toks = re.findall(r'[A-DF-Za-df-z]|-?\d*\.?\d+(?:e[-+]?\d+)?', d or '')
    i, subs, cmd, cur = 0, [], None, None

    def point():
        nonlocal i
        i += 2
        return float(toks[i - 2]), float(toks[i - 1])

    while i < len(toks):
        if toks[i].isalpha():
            cmd = toks[i]
            i += 1
        if cmd == 'M':
            cur = point()
            subs.append([cur])
            cmd = 'L'
        elif cmd == 'L':
            cur = point()
            subs[-1].append(cur)
        elif cmd == 'C':
            a, b, c = point(), point(), point()
            for k in range(1, 9):
                u, v = k / 8, 1 - k / 8
                subs[-1].append(tuple(v**3 * cur[j] + 3*v*v*u * a[j] + 3*v*u*u * b[j] + u**3 * c[j] for j in (0, 1)))
            cur = c
        elif cmd == 'Z':
            subs[-1].append(subs[-1][0])
        else:
            raise SystemExit('Unbekannter Pfadbefehl ' + cmd)
    return subs


def seg_dist(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    l2 = dx * dx + dy * dy
    t = max(0, min(1, ((p[0]-a[0])*dx + (p[1]-a[1])*dy) / l2)) if l2 else 0
    return math.hypot(p[0] - a[0] - t*dx, p[1] - a[1] - t*dy)


def on_ink(p, q, strokes, tol):
    """Liegt die Strecke p-q komplett auf schon geschriebener Tinte? Dann muss niemand absetzen."""
    segs = [(s[k-1], s[k]) for s in strokes for k in range(1, len(s))]
    for k in range(11):
        t = k / 10
        m = (p[0] + (q[0]-p[0])*t, p[1] + (q[1]-p[1])*t)
        if min(seg_dist(m, a, b) for a, b in segs) > tol:
            return False
    return True


def size(s):
    xs, ys = [p[0] for p in s], [p[1] for p in s]
    return max(max(xs) - min(xs), max(ys) - min(ys))


def convert(ch, subs, adv, style):
    body, marks = [], []
    accented = ch in 'iìíîïjäöüÄÖÜ!?.:;,' or len(ch) == 1 and ord(ch) > 0xBF
    for n, s in enumerate(subs):
        if size(s) < 75 and math.dist(s[0], s[-1]) < 1:                     # kleiner Kreis = Punkt
            cx, cy = sum(p[0] for p in s[:-1]) / (len(s)-1), sum(p[1] for p in s[:-1]) / (len(s)-1)
            s = [(cx, cy), (cx + 8, cy - 10)]
        small = size(s) < 90
        if (small and accented) or (ch == 't' and len(s) == 2) or (ch == 'x' and n == 1):
            marks.append(s)
        else:
            body.append(s)
    if not body:
        body, marks = marks, []
    if style == 'allure' and ch in 'oòóôõö':                   # Schnörkel im Bauch macht aus "o" ein "a"
        body = body[:1]
    # Allure zeichnet einige Buchstaben rückwärts
    if style == 'allure' and len(body) == 1 and ch.isalpha() and ch.islower():
        s = body[0]
        if abs(s[0][1] - 183) < 5 and abs(s[0][0] - adv + 32) < 15 and abs(s[-1][1] - 183) > 5:
            body = [s[::-1]]
    # Druckschrift: senkrechte Striche von oben nach unten schreiben
    if style == 'print':
        body = [s[::-1] if len(s) == 2 and s[1][1] > s[0][1] + 50 else s for s in body]
    merged = []
    for s in body:
        if merged and on_ink(merged[-1][-1], s[0], merged + body, 14):
            merged[-1] = merged[-1] + (s[1:] if s[0] == merged[-1][-1] else s)
        else:
            merged.append(list(s))
    return merged, marks


def pack(s, k):
    out = []
    for x, y in s:
        p = [round(x * k), round(700 - y * k)]
        if out[-2:] != p:
            out += p
    return out


def main(folder):
    fonts = {}
    for key, name, k in STYLES:
        font = ET.parse(f'{folder}/{name}.svg').getroot().find('.//s:font', NS)
        glyphs = {}
        for e in font.findall('s:glyph', NS):
            ch, subs = e.get('unicode'), flatten(e.get('d'))
            if not ch or len(ch) != 1 or not subs:
                continue
            adv = float(e.get('horiz-adv-x') or font.get('horiz-adv-x'))
            body, marks = convert(ch, subs, adv, key)
            glyphs[ch] = [round(adv * k), [pack(s, k) for s in body], [pack(s, k) for s in marks]]
        fonts[key] = glyphs
    print('/* Erzeugt von tools/build_fonts.py, nicht von Hand ändern. Lizenzen: fonts/LICENSES.md */')
    print('globalThis.HW_FONTS = {')
    for key, glyphs in fonts.items():
        print(f'{json.dumps(key)}: {{')
        for ch, g in glyphs.items():
            print(f'{json.dumps(ch, ensure_ascii=False)}:{json.dumps(g, separators=(",", ":"))},')
        print('},')
    print('};')


if __name__ == '__main__':
    main(sys.argv[1])
