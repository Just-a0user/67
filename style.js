/* Lernt aus den aufgenommenen Zeichen, wie jemand schreibt, und passt alles andere daran an:
 * Neigung, Buchstabenhöhen, Breite, Abstand und ob verbunden oder in Druckschrift geschrieben wird.
 *
 * Eigene Aufnahmen: { "a": [{ w, strokes: [[[x, y, Druck], ...], ...], r }], "ll": [...], "und": [...] }
 * Einheit em (Höhe des Schreibfelds), y nach unten, Grundlinie BASE.
 */
(function (root) {
  'use strict';

  var BASE = 0.7;
  var X_HEIGHT = Array.from('acemnorsuvwxz');
  var ASCENDER = Array.from('bdhkl');
  var CAPITAL = Array.from('ABCDEFGHIKLMNOPRSTUVWXZ');
  var DESCENDER = Array.from('gpqy');
  var ON_BASELINE = X_HEIGHT.concat(ASCENDER, CAPITAL, Array.from('it0123456789'));

  function median(list) {
    if (!list.length) return null;
    var s = list.slice().sort(function (a, b) { return a - b; }), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function dist(p, q) { return Math.hypot(q[0] - p[0], q[1] - p[1]); }

  // Punkte weglassen, die auf der Linie zwischen ihren Nachbarn liegen (Douglas-Peucker).
  // Die Rundung kommt beim Schreiben über HWJoin.smooth zurück.
  function simplify(pts, eps) {
    if (pts.length < 3) return pts;
    var keep = [0, pts.length - 1], stack = [[0, pts.length - 1]];
    while (stack.length) {
      var seg = stack.pop(), a = pts[seg[0]], b = pts[seg[1]], best = 0, at = -1;
      var dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      for (var i = seg[0] + 1; i < seg[1]; i++) {
        var t = l2 ? clamp(((pts[i][0] - a[0]) * dx + (pts[i][1] - a[1]) * dy) / l2, 0, 1) : 0;
        var d = Math.hypot(pts[i][0] - a[0] - t * dx, pts[i][1] - a[1] - t * dy);
        if (d > best) { best = d; at = i; }
      }
      if (best > eps) { keep.push(at); stack.push([seg[0], at], [at, seg[1]]); }
    }
    return keep.sort(function (p, q) { return p - q; }).map(function (k) { return pts[k]; });
  }

  function box(strokes) {
    var b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    strokes.forEach(function (s) {
      s.forEach(function (p) {
        b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]);
        b.y0 = Math.min(b.y0, p[1]); b.y1 = Math.max(b.y1, p[1]);
      });
    });
    return b;
  }

  // Linker und rechter Rand entlang der Schriftneigung. So rücken schräge Buchstaben richtig zusammen.
  // Unterlängen zählen nicht mit: Der Bogen von f oder g darf unter den Nachbarn reichen.
  function edges(strokes, slant) {
    function reach(floor) {
      var lo = Infinity, hi = -Infinity;
      strokes.forEach(function (s) {
        s.forEach(function (p) { if (p[1] > floor) return; var x = p[0] - slant * (BASE - p[1]); lo = Math.min(lo, x); hi = Math.max(hi, x); });
      });
      return [lo, hi];
    }
    var e = reach(BASE + 0.06);
    return e[0] <= e[1] ? e : reach(Infinity);
  }

  // Zeichen der eingebauten Schrift als Striche, { body, marks }
  function unpack(g) {
    function pts(flat) {
      var out = [];
      for (var i = 0; i < flat.length; i += 2) out.push([flat[i] / 1000, flat[i + 1] / 1000]);
      return out;
    }
    return { body: g[1].map(pts), marks: g[2].map(pts) };
  }

  // Neigung aus den steilen Strichen: wie weit geht es nach rechts, wenn es nach oben geht
  function slopes(strokes, out) {
    strokes.forEach(function (s) {
      for (var i = 1; i < s.length; i++) {
        var dx = s[i][0] - s[i - 1][0], up = s[i - 1][1] - s[i][1];
        if (Math.abs(up) > 0.02 && Math.abs(dx) < Math.abs(up) * 0.9) out.push([dx / up, Math.abs(up)]);
      }
    });
  }
  function weightedMedian(list) {
    if (!list.length) return null;
    var s = list.slice().sort(function (a, b) { return a[0] - b[0]; });
    var half = s.reduce(function (n, e) { return n + e[1]; }, 0) / 2, run = 0;
    for (var i = 0; i < s.length; i++) { run += s[i][1]; if (run >= half) return s[i][0]; }
  }

  // Gleichmäßig verteilte Punkte im Einheitsfeld, um Buchstabenformen zu vergleichen
  function cloud(strokes) {
    var b = box(strokes), k = 1 / Math.max(b.x1 - b.x0, b.y1 - b.y0, 0.01), out = [];
    strokes.forEach(function (s) {
      for (var i = 0; i < s.length; i++) {
        var p = s[i], q = s[i + 1] || p, n = Math.max(1, Math.ceil(dist(p, q) * k / 0.06));
        for (var j = 0; j < n; j++) {
          out.push([(p[0] + (q[0] - p[0]) * j / n - (b.x0 + b.x1) / 2) * k, (p[1] + (q[1] - p[1]) * j / n - (b.y0 + b.y1) / 2) * k]);
        }
      }
    });
    return out;
  }
  function chamfer(a, b) {
    function one(p, q) {
      return p.reduce(function (sum, u) {
        var m = Infinity;
        for (var i = 0; i < q.length; i++) m = Math.min(m, dist(u, q[i]));
        return sum + m;
      }, 0) / p.length;
    }
    return (one(a, b) + one(b, a)) / 2;
  }

  // Kennzahlen einer Schrift. get(ch) liefert eine Liste von Strichgruppen für das Zeichen.
  function measure(get) {
    function edge(chars, pick) {
      var v = [];
      chars.forEach(function (c) { get(c).forEach(function (s) { v.push(pick(box(s))); }); });
      return median(v);
    }
    var shift = edge(ON_BASELINE, function (b) { return b.y1; });
    shift = shift === null ? 0 : shift - BASE;
    function top(b) { return BASE + shift - b.y0; }
    var sl = [];
    Array.from('abdhiklmnpqrtuyfgjABDEFHIKLMNPRT147').forEach(function (c) { get(c).forEach(function (s) { slopes(s, sl); }); });
    return {
      shift: shift,
      xh: edge(X_HEIGHT, top), asc: edge(ASCENDER, top), cap: edge(CAPITAL, top),
      desc: edge(DESCENDER, function (b) { return b.y1 - BASE - shift; }),
      slant: weightedMedian(sl)
    };
  }

  var fontCache = {};
  function fontMetrics(font, name) {
    if (!fontCache[name]) {
      fontCache[name] = measure(function (c) {
        if (!font[c]) return [];
        return [unpack(font[c]).body];
      });
    }
    return fontCache[name];
  }

  /* Ergebnis: Grundschrift für Lücken, Neigung, Höhenzonen [vorher, nachher], Breite, Abstand, Verbindungsneigung */
  function learn(glyphs, fonts) {
    var singles = Object.keys(glyphs).filter(function (k) { return Array.from(k).length === 1; });
    var multi = Object.keys(glyphs).filter(function (k) { return Array.from(k).length > 1; });
    if (!singles.length && !multi.length) return null;
    var own = measure(function (c) { return (glyphs[c] || []).map(function (v) { return v.strokes; }); });

    // Welche eingebaute Schrift sieht dieser Hand am ähnlichsten? Sie füllt die Lücken.
    var letters = singles.filter(function (c) { return /[a-zA-Z]/.test(c); });
    var base = 'script', bestScore = Infinity;
    if (letters.length) {
      Object.keys(fonts).forEach(function (name) {
        var d = letters.filter(function (c) { return fonts[name][c]; }).map(function (c) {
          return chamfer(cloud(glyphs[c][0].strokes), cloud(unpack(fonts[name][c]).body));
        });
        var score = d.reduce(function (a, b) { return a + b; }, 0) / d.length;
        if (score < bestScore) { bestScore = score; base = name; }
      });
    }

    var font = fonts[base], ref = fontMetrics(font, base);

    // Höhen: bekannte Zonen direkt, unbekannte im Verhältnis der bekannten
    var ratios = ['xh', 'asc', 'cap'].filter(function (k) { return own[k] > 0.03; }).map(function (k) { return own[k] / ref[k]; });
    var scale = clamp(median(ratios) || 1, 0.4, 2);
    function zone(k) { return own[k] > 0.03 ? clamp(own[k], ref[k] * 0.4, ref[k] * 2.2) : ref[k] * scale; }
    var xh = zone('xh'), asc = Math.max(xh * 1.15, zone('asc')), cap = Math.max(xh * 1.1, zone('cap'));

    var ownSlant = clamp(own.slant === null ? ref.slant : own.slant, -0.9, 0.9);
    function breadth(v) { var e = edges(v.strokes, ownSlant); return e[1] - e[0]; }
    var widths = [];
    letters.forEach(function (c) {
      if (!font[c]) return;
      var e = edges(unpack(font[c]).body, ref.slant), w = e[1] - e[0];
      if (w > 0.08) glyphs[c].forEach(function (v) { widths.push(breadth(v) / w); });
    });

    // Aus Kombinationen und Wörtern: Abstand zwischen Buchstaben und wie oft abgesetzt wird
    var gaps = [], joins = [];
    multi.forEach(function (k) {
      var chars = Array.from(k);
      if (!/^[a-zäöüß]+$/.test(k)) return;
      var ws = chars.map(function (c) { return glyphs[c] ? median(glyphs[c].map(breadth)) : null; });
      glyphs[k].forEach(function (v) {
        if (ws.every(function (w) { return w !== null; })) {
          gaps.push((breadth(v) - ws.reduce(function (a, b) { return a + b; }, 0)) / (chars.length - 1));
        }
        var parts = root.HWJoin.split({ strokes: v.strokes }).body.length;
        joins.push(clamp(1 - (parts - 1) / (chars.length - 1), 0, 1));
      });
    });

    return {
      base: base,
      refSlant: ref.slant, ownSlant: ownSlant,
      desc: own.desc > 0.03 ? clamp(own.desc / ref.desc, 0.4, 2) : scale,
      low: [[0, 0], [ref.xh, xh], [ref.asc, asc]],
      high: [[0, 0], [ref.cap, cap]],
      width: clamp(median(widths) || scale, 0.45, 2),
      spacing: gaps.length ? clamp(median(gaps), -0.12, 0.25) : null,
      connect: joins.length ? joins.reduce(function (a, b) { return a + b; }, 0) / joins.length : (base === 'print' ? 0 : null),
      sawJoins: joins.length > 0,
      shift: own.shift
    };
  }

  // Höhe über der Grundlinie von der eingebauten Schrift auf die eigene Hand umrechnen
  function mapHeight(profile, ch, h) {
    if (h < 0) return h * profile.desc;
    var z = /[A-ZÀ-Þ0-9€&%?!()"'/]/.test(ch) ? profile.high : profile.low;
    for (var i = 1; i < z.length; i++) {
      if (h <= z[i][0] || i === z.length - 1) {
        var t = (h - z[i - 1][0]) / (z[i][0] - z[i - 1][0]);
        return z[i - 1][1] + t * (z[i][1] - z[i - 1][1]);
      }
    }
  }

  // Im Kästchen schwebt oder sinkt ein Buchstabe leicht. Zum größten Teil auf die Grundlinie holen.
  function settle(ch, strokes, profile) {
    var dy = -(profile ? profile.shift : 0);
    if (Array.from(ch).every(function (c) { return ON_BASELINE.indexOf(c) >= 0; })) {
      var off = BASE - box(strokes).y1;
      if (Math.abs(off) < 0.25) dy = dy * 0.25 + off * 0.75;
    }
    return dy;
  }

  /* Zeichen, die sich aus eigenen zusammensetzen lassen: ä aus a, : aus . und so weiter */
  function derive(ch, glyphs) {
    function moved(strokes, dx, dy) { return strokes.map(function (s) { return s.map(function (p) { return [p[0] + dx, p[1] + dy, p[2]]; }); }); }
    function pack(strokes) {
      var b = box(strokes);
      return { w: Math.max(0.03, b.x1 - b.x0), strokes: moved(strokes, -b.x0, 0) };
    }
    var small = root.HWSymbols && root.HWSymbols.small[ch];          // x² mit der eigenen 2
    if (small) {
      return glyphs[small[0]] ? glyphs[small[0]].map(function (v) { return pack(root.HWSymbols.shrink(v.strokes, small[1])); }) : null;
    }
    var twin = { ':': ['.', '.', 0, -0.2], ';': [',', '.', 0, -0.2], '"': ["'", "'", 0.08, 0], '=': ['-', '-', 0, -0.09] }[ch];
    if (twin) {
      var a = glyphs[twin[0]], b2 = glyphs[twin[1]];
      if (!a || !b2) return null;
      return a.map(function (v, i) { return pack(v.strokes.concat(moved(b2[(i + 1) % b2.length].strokes, twin[2], twin[3]))); });
    }
    var parts = ch.normalize('NFD');
    if (parts.length !== 2 || parts[1] !== '\u0308' || !glyphs[parts[0]]) return null;
    var dot = [[0, 0, 0.6]];
    ['i', 'j'].some(function (c) {                       // eigener i-Punkt als Vorbild
      var v = glyphs[c] && glyphs[c][0], m = v && root.HWJoin.split(v).marks[0];
      if (!m) return false;
      var b = box([m]);
      if (b.x1 - b.x0 > 0.12 || b.y1 - b.y0 > 0.12) return false;
      dot = m.map(function (p) { return [p[0] - (b.x0 + b.x1) / 2, p[1] - (b.y0 + b.y1) / 2, p[2]]; });
      return true;
    });
    return glyphs[parts[0]].map(function (v) {
      var b = box(v.strokes), c = (b.x0 + b.x1) / 2 + 0.02, y = Math.max(0.05, b.y0 - 0.1), d = Math.max(0.05, Math.min(0.09, (b.x1 - b.x0) * 0.25));
      return pack(v.strokes.concat(moved([dot], c - d, y), moved([dot], c + d, y - 0.01)));
    });
  }

  root.HWStyle = { learn: learn, mapHeight: mapHeight, settle: settle, derive: derive, simplify: simplify, box: box, edges: edges };
})(typeof globalThis !== 'undefined' ? globalThis : this);
