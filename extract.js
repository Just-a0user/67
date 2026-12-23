/* Holt aus fremdem Gekritzel eine Handschrift: findet Zeilen auf einer Notizseite, liest sie, prüft die Wörter
 * gegen ein Wörterbuch und schneidet Buchstaben, Kombinationen und ganze Wörter aus den Stiftstrichen heraus.
 * Skizzen, Formeln und Unleserliches fallen dabei durch: genommen wird nur, was sicher gelesen ist.
 *
 * Striche: [[x, y, Druck], ...], y nach unten. Ergebnis im Format von app.js (em, Grundlinie 0.7, kleines x 0.25 hoch).
 */
(function (root) {
  'use strict';

  var BASE = 0.7, XH = 0.25;
  var FLAT = 'acemnorsuvwxz', TALL = 'bdhkl', LOW = 'gpqy', CAPS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', DOTTED = 'ijäöüÄÖÜ', BARRED = 'tf';
  var OPEN = /^[("']+/, CLOSE = /[.,!?:;)"'-]+$/;

  function median(l) { if (!l.length) return null; var s = l.slice().sort(function (a, b) { return a - b; }); return s[s.length >> 1]; }
  function weighted(l) {                                                    // [[Wert, Gewicht]] -> gewichteter Median
    l = l.slice().sort(function (a, b) { return a[0] - b[0]; });
    var half = l.reduce(function (n, e) { return n + e[1]; }, 0) / 2, run = 0;
    for (var i = 0; i < l.length; i++) { run += l[i][1]; if (run >= half) return l[i][0]; }
    return null;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  function box(s) {
    var b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    s.forEach(function (p) { if (p[0] < b.x0) b.x0 = p[0]; if (p[0] > b.x1) b.x1 = p[0]; if (p[1] < b.y0) b.y0 = p[1]; if (p[1] > b.y1) b.y1 = p[1]; });
    return b;
  }
  function join(a, b) { return { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) }; }
  function length(s) { var n = 0; for (var i = 1; i < s.length; i++) n += dist(s[i - 1], s[i]); return n; }
  function dense(s, step) {
    var out = [s[0]];
    for (var i = 1; i < s.length; i++) {
      var a = s[i - 1], b = s[i], n = Math.ceil(dist(a, b) / step);
      for (var j = 1; j <= n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, a[2] + (b[2] - a[2]) * j / n]);
    }
    return out;
  }

  /* ---------- Zeilen finden ---------- */
  function gap(a, b) { return Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1); }

  // Mittlere Höhe der Tinte einer Gruppe nahe einer Stelle: Zeilen dürfen schief laufen
  function level(g, x, u) {
    var near = Infinity, sum = 0, ink = 0;
    g.items.forEach(function (e) { near = Math.min(near, Math.max(0, e.b.x0 - x, x - e.b.x1)); });
    g.items.forEach(function (e) { if (Math.max(0, e.b.x0 - x, x - e.b.x1) <= near + 2.5 * u) { sum += e.y * e.n; ink += e.n; } });
    return sum / ink;
  }

  function touches(a, b, tol) {
    return a.items.some(function (p) { return b.items.some(function (q) { return gap(p.b, q.b) < tol && Math.max(p.b.y0, q.b.y0) - Math.min(p.b.y1, q.b.y1) < tol; }); });
  }

  function group(all, u) {
    var small = [], groups = [];
    all.forEach(function (e) {
      if (e.h > 4.5 * u || e.w > 45 * u) return;                            // Skizze
      if (e.w > 3 * u && e.h < 0.45 * u) return;                            // Unterstreichung
      if (e.h < 0.45 * u) { small.push(e); return; }                        // Punkte und Striche kommen danach dazu
      var g = groups[groups.length - 1];
      if (g && gap(g.b, e.b) < 2.6 * u && Math.abs(level(g, (e.b.x0 + e.b.x1) / 2, u) - e.y) < 0.8 * u) { g.items.push(e); g.b = join(g.b, e.b); g.n += e.n; }
      else groups.push({ items: [e], b: e.b, n: e.n });
    });
    // Nachträge und Bruchstücke derselben Zeile zusammenführen, die passendsten zuerst
    for (var turns = 0; turns < 14; turns++) {
      var pairs = [], used = {};
      groups.sort(function (a, b) { return a.b.y0 - b.b.y0; });
      for (var i = 0; i < groups.length; i++) for (var j = i + 1; j < groups.length; j++) {
        var a = groups[i], b = groups[j];
        if (b.b.y0 > a.b.y1 + u) break;
        if (gap(a.b, b.b) >= 2.6 * u) continue;
        var x = (Math.max(a.b.x0, b.b.x0) + Math.min(a.b.x1, b.b.x1)) / 2, d = Math.abs(level(a, x, u) - level(b, x, u));
        // Ein einzelnes Teil darf weiter weg sein, etwa ein Haken unten, am weitesten, wenn es die Zeile berührt
        var bit = Math.min(a.n, b.n) < 3 * u, lim = !bit ? 0.65 : touches(a, b, 0.1 * u) ? 1.4 : 1.05;
        if (d < lim * u) pairs.push([d, i, j]);
      }
      if (!pairs.length) break;
      pairs.sort(function (p, q) { return p[0] - q[0]; });
      pairs.forEach(function (p) {
        if (used[p[1]] || used[p[2]]) return;
        used[p[1]] = used[p[2]] = true;
        var a = groups[p[1]], b = groups[p[2]];
        a.items = a.items.concat(b.items); a.b = join(a.b, b.b); a.n += b.n; b.gone = true;
      });
      groups = groups.filter(function (g) { return !g.gone; });
    }
    small.forEach(function (e) {
      var best = null, bd = Infinity, cx = (e.b.x0 + e.b.x1) / 2;
      groups.forEach(function (g) {
        if (cx < g.b.x0 - 0.9 * u || cx > g.b.x1 + 0.9 * u) return;
        var near = Infinity;
        g.items.forEach(function (o) { near = Math.min(near, Math.max(0, gap(o.b, e.b)) + Math.max(0, o.b.y0 - e.b.y1, e.b.y0 - o.b.y1) * (e.y > o.b.y1 ? 1.6 : 1)); });
        if (near < bd) { bd = near; best = g; }
      });
      if (best && bd < 1.1 * u) (best.extra = best.extra || []).push(e);
    });
    return groups;
  }

  function findLines(strokes) {
    var items = strokes.map(function (s, i) { var b = box(s); return { s: s, b: b, i: i, w: b.x1 - b.x0, h: b.y1 - b.y0, y: (b.y0 + b.y1) / 2, n: Math.max(0.5, length(s)) }; });
    var u = weighted(items.filter(function (e) { return e.h > 4 && e.h < 130 && e.n < e.h * 40; }).map(function (e) { return [e.h, e.n]; }));
    if (!u) return { unit: 0, lines: [] };
    // Erst grob gruppieren, dann an den Zeilen selbst messen, wie groß geschrieben wird
    var tall = [];
    group(items, u).forEach(function (g) {
      if (g.b.x1 - g.b.x0 < 5 * u) return;
      var win = {};
      g.items.forEach(function (e) { dense(e.s, u / 5).forEach(function (p) { var k = Math.floor((p[0] - g.b.x0) / (5 * u)); (win[k] = win[k] || []).push(p[1]); }); });
      Object.keys(win).forEach(function (k) {
        var l = win[k].sort(function (a, b) { return a - b; });
        if (l.length > 30) tall.push([l[Math.floor(l.length * 0.94)] - l[Math.floor(l.length * 0.06)], l.length]);
      });
    });
    var size = weighted(tall);
    if (size) u = clamp(size * 0.85, 0.75 * u, 2 * u);
    return {
      unit: u,
      lines: group(items, u).map(function (g) { return g.items.concat(g.extra || []).sort(function (a, b) { return a.i - b.i; }).map(function (e) { return e.s; }); })
        .filter(function (l) { return l.reduce(function (n, s) { return n + length(s); }, 0) > 3 * u; })
    };
  }

  /* ---------- Zeile gerade rücken ---------- */
  function sharpness(strokes, bin, f) {
    var h = {}, sum = 0;
    strokes.forEach(function (s) { s.forEach(function (p) { var k = Math.round(f(p) / bin); h[k] = (h[k] || 0) + 1; }); });
    Object.keys(h).forEach(function (k) { sum += h[k] * h[k]; });
    return sum;
  }
  function argmax(from, to, step, f) { var best = from, bv = -Infinity; for (var v = from; v <= to + 1e-9; v += step) { var q = f(v); if (q > bv) { bv = q; best = v; } } return best; }
  function mode(list, width) {
    if (!list.length) return null;
    var best = null, bv = -1;
    list.forEach(function (c) { var v = 0; list.forEach(function (o) { var d = Math.abs(o - c) / width; if (d < 1) v += 1 - d; }); if (v > bv) { bv = v; best = c; } });
    var near = list.filter(function (o) { return Math.abs(o - best) < width; });
    return near.reduce(function (a, b) { return a + b; }, 0) / near.length;
  }
  function geometry(line, u) {
    var pts = line.map(function (s) { return dense(s, u / 12); }), b = pts.map(box).reduce(join), o = [b.x0, b.y1], a = 0;
    if (b.x1 - b.x0 > 5 * u) {
      var tilt = function (t) { return sharpness(pts, u / 8, function (p) { return (p[1] - o[1]) - t * (p[0] - o[0]); }); };
      a = argmax(-0.2, 0.2, 0.02, tilt); a = argmax(a - 0.015, a + 0.015, 0.005, tilt);
    }
    var ang = Math.atan(a), c = Math.cos(ang), n = Math.sin(ang);
    function turn(p) { var x = p[0] - o[0], y = p[1] - o[1]; return [x * c + y * n, y * c - x * n, p[2]]; }
    var flat = pts.map(function (s) { return s.map(turn); });
    var slant = argmax(-0.5, 1.1, 0.05, function (t) { return sharpness(flat, u / 14, function (p) { return p[0] + t * p[1]; }); });
    // Umkehrpunkte: unten häufen sie sich auf der Grundlinie, oben an der Oberkante der kleinen Buchstaben
    var low = [], top = [], eps = 0.12 * u;
    flat.forEach(function (s) {
      var bb = box(s);
      if (bb.y1 - bb.y0 < 0.25 * u) return;
      var dir = 0, hi = s[0][1], lo = s[0][1];
      s.forEach(function (p) {
        if (dir >= 0) { if (p[1] > hi) hi = p[1]; if (p[1] < hi - eps) { low.push(hi); dir = -1; lo = p[1]; } }
        if (dir <= 0) { if (p[1] < lo) lo = p[1]; if (p[1] > lo + eps) { top.push(lo); dir = 1; hi = p[1]; } }
      });
      if (dir > 0) low.push(hi); else top.push(lo);
    });
    var base = mode(low, 0.22 * u);
    if (base === null) return null;
    var t = mode(top.filter(function (y) { return y < base - 0.28 * u && y > base - 1.5 * u; }), 0.2 * u);
    return { turn: turn, slant: slant, base: base, xh: t === null ? 0.6 * u : base - t };
  }

  /* ---------- Wörterbuch ---------- */
  function lexicon(text) {
    var set = Object.create(null), byLen = [];
    text.split('\n').forEach(function (w, i) { if (w && !(w in set)) { set[w] = i; var n = Array.from(w).length; (byLen[n] = byLen[n] || []).push(w); } });
    return { has: function (w) { return w in set; }, byLen: byLen };
  }
  function edits(a, b, max) {
    var prev = [], cur = [];
    for (var j = 0; j <= b.length; j++) prev[j] = j;
    for (var i = 1; i <= a.length; i++) {
      cur[0] = i; var low = i;
      for (j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), prev[j] + 1, cur[j - 1] + 1); if (cur[j] < low) low = cur[j]; }
      if (low > max) return max + 1;
      var t = prev; prev = cur; cur = t;
    }
    return prev[b.length];
  }

  /* ---------- Hauptteil ---------- */
  function create(net, lex, opt) {
    opt = opt || {};
    var combos = opt.combos || [], cand = Object.create(null), habit = { ratio: [], slant: [] }, gaps = [];
    var stats = { lines: 0, words: 0, letters: 0, read: [] };

    function encode(word) { var out = []; for (var i = 0, a = Array.from(word); i < a.length; i++) { var k = net.index[a[i]]; if (!k) return null; out.push(k); } return out; }
    function known(word, extra) {
      var l = word.toLowerCase(), first = word.slice(1);
      if (first !== first.toLowerCase() && word !== word.toUpperCase()) return false;         // GroßKlein-Mischmasch
      return lex.has(l) || (extra && extra[l]) || false;
    }

    // Eine Lesung der Zeile bei gegebener Grundlinie, Höhe und Neigung
    function readAt(line, g, xh, slant, extra) {
      var k = net.XH / xh, px = line.map(function (s) {
        return s.map(function (p) { var q = g.turn(p); return [(q[0] + slant * (q[1] - g.base)) * k, (q[1] - g.base) * k + net.BASE, p[2]]; });
      });
      var b = px.map(box).reduce(join), width = b.x1 - b.x0 + 10;
      if (width > 3000) return null;
      px.forEach(function (s) { s.forEach(function (p) { p[0] += 5 - b.x0; }); });
      var r = root.HWRecognize.run(net, root.HWRecognize.raster(net, px, width)), tok = root.HWRecognize.greedy(r);
      var words = [], cur = null, from = 0;
      tok.forEach(function (e) {
        if (net.chars[e.c - 1] === ' ') { if (cur) { cur.to = e.t; words.push(cur); cur = null; } from = e.t; return; }
        if (!cur) cur = { from: from, to: r.T, tok: [] };
        cur.tok.push(e);
      });
      if (cur) words.push(cur);
      var hit = 0, all = 0;
      words.forEach(function (w) { decide(r, w, extra); var n = w.tok.length; all += n; if (w.ok) hit += n * w.conf; });
      return { r: r, px: px, words: words, score: all ? hit / all : 0, chars: all, xh: xh, slant: slant, dx: 5 - b.x0, k: k };
    }

    // Was steht da? Erst das direkt Gelesene, dann ähnliche Wörter aus dem Wörterbuch.
    function decide(r, w, extra) {
      var raw = w.tok.map(function (e) { return net.chars[e.c - 1]; }).join('');
      w.raw = raw;
      var pre = (raw.match(OPEN) || [''])[0], rest = raw.slice(pre.length), post = (rest.match(CLOSE) || [''])[0], core = rest.slice(0, rest.length - post.length);
      var mean = w.tok.reduce(function (n, e) { return n + Math.log(Math.max(e.p, 1e-4)); }, 0) / w.tok.length, min = Math.min.apply(null, w.tok.map(function (e) { return e.p; }));
      w.conf = Math.exp(mean); w.ok = false; w.text = raw; w.core = core;
      if (!core) return;
      if (/^[0-9]+$/.test(core)) { w.ok = w.conf > 0.85 && min > 0.6; w.kind = 'zahl'; return; }
      if (known(core, extra)) { w.ok = core.length < 4 ? w.conf > 0.8 && min > 0.5 : w.conf > 0.6; w.kind = 'wort'; return; }     // kurze Wörter ergeben sich leicht zufällig
      if (w.conf > 0.97 && min > 0.88 && /^[A-ZÄÖÜ]?[a-zäöüß]{3,}$/.test(core)) { w.ok = true; w.kind = 'unbekannt'; return; }
      var low = core.toLowerCase(), n = low.length;
      if (n < 3 || !/[a-zäöüß]/.test(low)) return;
      var own = root.HWRecognize.align(r, encode(raw), w.from, w.to), max = n < 5 ? 1 : n < 9 ? 2 : 3, list = [];
      if (!own) return;
      for (var l = Math.max(2, n - max); l <= n + max; l++) (lex.byLen[l] || []).concat(extra ? Object.keys(extra).filter(function (x) { return x.length === l; }) : []).forEach(function (c) {
        var d = edits(low, c, max);
        if (d <= max) list.push([d, c]);
      });
      list.sort(function (a, b) { return a[0] - b[0]; });
      var best = null, second = -Infinity;
      list.slice(0, 40).forEach(function (e) {
        var forms = [e[1][0].toUpperCase() + e[1].slice(1), e[1]], top = null;
        forms.forEach(function (f) {
          var code = encode(pre + f + post), a = code && root.HWRecognize.align(r, code, w.from, w.to);
          if (a && (!top || a.score > top.score)) top = { score: a.score, text: pre + f + post, core: f };
        });
        if (!top) return;
        if (!best || top.score > best.score) { second = best ? best.score : -Infinity; best = top; } else if (top.score > second) second = top.score;
      });
      if (!best || best.score < own.score - 1.2 - 0.55 * n || best.score < second + 1.2) return;
      w.text = best.text; w.core = best.core; w.kind = 'korrigiert'; w.ok = true; w.conf = Math.min(w.conf, 0.8);
    }

    function read(line, u, extra) {
      var g = geometry(line, u);
      if (!g) return null;
      var usual = habit.ratio.length > 2 ? median(habit.ratio) * u : null, sl = habit.slant.length > 2 ? median(habit.slant) : null, best = null;
      function attempt(xh, slant) { var t = readAt(line, g, xh, slant, extra); if (t && (!best || t.score > best.score + 0.02)) best = t; }
      var tries = usual ? [usual, g.xh] : [g.xh, g.xh * 0.78, g.xh * 1.28];
      if (usual && Math.abs(g.xh / usual - 1) < 0.12) tries.pop();
      var s0 = sl !== null && Math.abs(g.slant - sl) > 0.25 ? sl : g.slant;
      for (var i = 0; i < tries.length; i++) { attempt(tries[i], s0); if (best && best.score > 0.85) break; }
      if (best && best.score < 0.5 && usual) { attempt(usual * 0.8, s0); attempt(usual * 1.25, s0); }
      if (!best || !best.score) return best && { t: best, g: g };
      // Mit den gelesenen Buchstaben lassen sich Grundlinie und Höhe genau bestimmen. Dann noch einmal lesen.
      var fit = refine(best, g);
      if (fit && (Math.abs(fit.xh / best.xh - 1) > 0.1 || Math.abs(fit.base - g.base) > 0.12 * best.xh)) {
        var g2 = { turn: g.turn, base: fit.base }, again = readAt(line, g2, fit.xh, best.slant, extra);
        if (again && again.score >= best.score - 0.05) { best = again; g = g2; fit = refine(best, g) || fit; }
      }
      return { t: best, g: g, fit: fit };
    }

    /* ---------- Buchstaben ausschneiden ---------- */
    // Schnittstelle im Strich: davor soll alles links, danach alles rechts der Trennlinie liegen
    function cutAt(pts, x, from) {
      var cost = 0, best = Infinity, at = pts.length - 1, k;
      for (k = 0; k < pts.length; k++) if (pts[k][0] < x) cost++;
      for (k = 0; k < pts.length; k++) {
        cost += pts[k][0] < x ? -1 : 1;
        var v = cost + 0.25 * Math.abs(pts[k][0] - x);
        if (k >= from && v < best) { best = v; at = k; }
      }
      return { at: at, cost: best };
    }

    // Berührt ein kleines Stück andere Tinte, ist es kein i-Punkt, sondern Teil des Buchstabens
    function attached(px, id, b) {
      return px.some(function (o, j) {
        if (j === id) return false;
        for (var i = 1; i < o.length; i++) {
          var p = o[i - 1], q = o[i], n = Math.ceil(dist(p, q) / 1.5) || 1;
          if (Math.max(p[0], q[0]) < b.x0 - 1.3 || Math.min(p[0], q[0]) > b.x1 + 1.3 || Math.max(p[1], q[1]) < b.y0 - 1.3 || Math.min(p[1], q[1]) > b.y1 + 1.3) continue;
          for (var k = 0; k <= n; k++) {
            var x = p[0] + (q[0] - p[0]) * k / n, y = p[1] + (q[1] - p[1]) * k / n;
            if (px[id].some(function (e) { return Math.abs(e[0] - x) < 1.3 && Math.abs(e[1] - y) < 1.3; })) return true;
          }
        }
        return false;
      });
    }

    function cutWord(t, w) {
      var r = t.r, code = encode(w.text), a = root.HWRecognize.align(r, code, w.from, w.to, true);
      if (!a || a.at.some(function (e) { return e.t < 0; })) return null;
      var chars = Array.from(w.text), n = chars.length, X = net.XH, edge = [w.from * 2], bad = [false], i;
      for (i = 0; i + 1 < n; i++) {
        var f = a.at[i].t, e = a.at[i + 1].t, best = f, bv = -1;
        for (var q = f; q <= e; q++) { var v = r.cut[q] - 0.02 * Math.abs(q - (f + e) / 2); if (v > bv) { bv = v; best = q; } }
        edge.push(best * 2 + 1); bad.push(r.cut[best] < 0.12);
      }
      edge.push(w.to >= r.T ? 1e6 : w.to * 2); bad.push(false);
      if (w.from === 0) edge[0] = -1e6;
      var part = chars.map(function () { return []; }), shared = [], stray = [];
      function slot(x) { for (var i = 0; i < n; i++) if (x < edge[i + 1]) return i; return n - 1; }
      function centre(i) { return a.at[i].t * 2 + 1; }
      function nearest(x, set, max) {
        var best = -1, bd = max;
        chars.forEach(function (c, i) { if (set.indexOf(c) >= 0) { var d = Math.abs(centre(i) - x); if (d < bd) { bd = d; best = i; } } });
        return best;
      }
      var inside = t.px.map(box).filter(function (b) { var x = (b.x0 + b.x1) / 2; return x >= edge[0] && x < edge[n]; });
      if (!inside.length) return null;
      var ink = inside.reduce(join);
      t.px.forEach(function (s, id) {
        var b = box(s), h = b.y1 - b.y0, wd = b.x1 - b.x0, cx = (b.x0 + b.x1) / 2, own;
        if (cx < edge[0] || cx >= edge[n]) return;
        var up = net.BASE - (b.y0 + b.y1) / 2;                                    // Höhe über der Grundlinie
        // Kleiner Strich weit oben: Querstrich, wenn er über einem t oder f liegt, sonst Punkt
        var home = slot(cx), flat = /[zZTEFGIJ57]/.test(chars[home]) && Math.abs(centre(home) - cx) < 0.6 * X;      // hat selbst waagerechte Striche
        var bar = !flat && wd > 1.2 * h && wd > 0.2 * X && up > 0.6 * X && up < 2 * X ? nearest(cx, BARRED, 0.7 * X) : -1;
        if (bar >= 0) { var i0 = nearest(cx, DOTTED, 0.7 * X); if (i0 >= 0 && Math.abs(centre(i0) - cx) < Math.abs(centre(bar) - cx)) bar = -1; }
        if (bar < 0 && h < 0.55 * X && wd < 0.9 * X && net.BASE - b.y1 > 0.95 * X && !(flat && wd > 1.2 * h) && !attached(t.px, id, b)) {
          own = nearest(cx, DOTTED + '\'"', 1.3 * X);
          if (own < 0) { own = slot(cx); if (/[a-zßA-Z]/.test(chars[own])) stray[own] = true; }     // Punkte über einem a? Dann war es wohl ein ä
          part[own].push({ id: id, s: s, mark: true }); return;
        }
        if (!flat && h < 0.5 * X && wd > 1.4 * h && up > 0.45 * X && up < 2.2 * X) {
          own = bar >= 0 ? bar : nearest(cx, BARRED, Math.max(0.7 * X, wd / 2 + 0.3 * X));
          if (own >= 0) {
            var twin = chars.map(function (c, i) { return i; }).filter(function (i) { return BARRED.indexOf(chars[i]) >= 0 && centre(i) > b.x0 - 0.1 * X && centre(i) < b.x1 + 0.1 * X; });
            if (twin.length > 1) shared.push(twin);
            part[own].push({ id: id, s: s, mark: true }); return;
          }
        }
        // Ein Buchstabe gehört zum Strich, wenn der Strich sein Feld wenigstens zur Hälfte durchquert
        var pts = dense(s, 0.5), reach = {}, min = n, max = -1, main = 0;
        pts.forEach(function (p) { var i = slot(p[0]), e = reach[i] = reach[i] || { n: 0, x0: Infinity, x1: -Infinity }; e.n++; e.x0 = Math.min(e.x0, p[0]); e.x1 = Math.max(e.x1, p[0]); });
        Object.keys(reach).forEach(function (i) { if (!reach[main] || reach[i].n > reach[main].n) main = +i; });
        Object.keys(reach).forEach(function (i) {
          i = +i;
          var wide = Math.min(edge[i + 1], ink.x1) - Math.max(edge[i], ink.x0);
          if (i === main || (reach[i].n >= 8 && reach[i].x1 - reach[i].x0 > 0.45 * wide)) { min = Math.min(min, i); max = Math.max(max, i); }
        });
        // Ragt der Strich deutlich in den Nachbarn und lässt sich dort sauber trennen, gehört das Stück dem Nachbarn
        while (min > 0 && reach[min - 1] && reach[min - 1].n > 1.4 * X && cutAt(pts, edge[min], 0).cost < 0.6 * X) min--;
        while (max < n - 1 && reach[max + 1] && reach[max + 1].n > 1.4 * X && cutAt(pts, edge[max + 1], 0).cost < 0.6 * X) max++;
        if (min === max) { part[min].push({ id: id, s: s }); return; }
        var from = 0;
        for (var i = min; i <= max; i++) {
          var stop = pts.length - 1;
          if (i < max) {
            var hit = cutAt(pts, edge[i + 1], from);
            stop = hit.at;
            if (hit.cost > 1.1 * X) bad[i + 1] = true;                          // 0.5 px pro Punkt
          }
          if (stop - from >= 2) part[i].push({ id: id, s: pts.slice(from, stop + 1), cut: true });
          from = stop;
        }
      });
      return { chars: chars, part: part, bad: bad, edge: edge, shared: shared, stray: stray, p: a.at.map(function (e) { return e.p; }) };
    }

    // Zeilenhöhe aus sicher erkannten Buchstaben
    function refine(t, g) {
      var tops = [], lows = [];
      t.words.forEach(function (w) {
        if (!w.ok) return;
        var c = cutWord(t, w); if (!c) return;
        w.cut = c;
        c.chars.forEach(function (ch, i) {
          var body = c.part[i].filter(function (e) { return !e.mark; });
          if (c.bad[i] || c.bad[i + 1] || c.p[i] < 0.6 || !body.length) return;
          var b = body.map(function (e) { return box(e.s); }).reduce(join);
          if (FLAT.indexOf(ch) >= 0) tops.push(b.y0);
          if ((FLAT + TALL).indexOf(ch) >= 0) lows.push(b.y1);
        });
      });
      if (tops.length < 3 || lows.length < 3) return null;
      var lo = median(lows), hi = median(tops);
      if (lo - hi < 0.5 * net.XH || lo - hi > 1.8 * net.XH) return null;
      return { base: g.base + (lo - net.BASE) / t.k, xh: (lo - hi) / t.k, lo: lo, h: lo - hi };
    }

    // Passt die Form grob zum Zeichen? Fängt falsch Gelesenes ab. Höhen in Vielfachen des kleinen x.
    function plausible(ch, b) {
      var top = b.top, low = b.low, w = b.w;
      if (w > (/[mwMWÄÖÜA-Z—]/.test(ch) ? 3.6 : 2.6)) return false;
      if (FLAT.indexOf(ch) >= 0) return top > 0.65 && top < 1.45 && low > -0.4 && low < 0.35;
      if (TALL.indexOf(ch) >= 0) return top > 1.3 && low > -0.45 && low < 0.4;
      if (LOW.indexOf(ch) >= 0) return top > 0.6 && top < 1.9 && low < -0.2;
      if (CAPS.indexOf(ch) >= 0) return top > 1.22 && top < 3.4 && (low > -0.45 || /[GJQYZ]/.test(ch));
      if (/[0-9]/.test(ch)) return top > 0.8 && top < 3.2 && low > -0.7;
      return top < 3.6;
    }

    function add(key, v) {
      var l = cand[key] = cand[key] || [];
      l.push(v);
      if (l.length > 60) { l.sort(function (a, b) { return b.conf - a.conf; }); l.length = 40; }
    }

    // Teile i..j eines Wortes als Aufnahme in em
    function capture(t, c, fit, i, j) {
      var pieces = [], byId = {}, k;
      for (k = i; k <= j; k++) c.part[k].forEach(function (e) {
        var last = byId[e.id];
        if (last && e.cut) { last.s = last.s.concat(e.s.slice(1)); return; }     // zerschnittener Strich, hier wieder ganz
        e = { id: e.id, s: e.s, mark: e.mark }; byId[e.id] = e; pieces.push(e);
      });
      if (!pieces.length) return null;
      // Erst die Buchstaben, dann Punkte und Querstriche
      pieces.sort(function (a, b) { return (a.mark ? 1 : 0) - (b.mark ? 1 : 0) || a.id - b.id; });
      var f = XH / fit.h, out = pieces.map(function (e) {
        return e.s.map(function (p) { return [(p[0] - t.slant * (p[1] - net.BASE)) * f, BASE + (p[1] - fit.lo) * f, p[2]]; });
      });
      var b = out.map(box).reduce(join);
      out = out.map(function (s) {
        return root.HWStyle.simplify(s, 0.0022).map(function (p) { return [r4(p[0] - b.x0), r4(p[1]), p[2]]; });
      });
      return { strokes: out, w: r4(Math.max(0.03, b.x1 - b.x0)), top: (BASE - b.y0) / XH, low: (BASE - b.y1) / XH, box: b };
    }
    function r4(v) { return Math.round(v * 10000) / 10000; }

    // s und S, w und W sehen gleich aus. Am Wortanfang entscheidet die Höhe.
    function sizeCase(w, c, fit) {
      var i = w.text.indexOf(w.core), ch = c.chars[i];
      if (!/[cosuvwxz]/i.test(ch) || !c.part[i].length || c.bad[i + 1] || (w.core.length > 1 && w.core === w.core.toUpperCase())) return;
      var b = c.part[i].map(function (e) { return box(e.s); }).reduce(join), top = (fit.lo - b.y0) / fit.h;
      var want = top > 1.42 ? ch.toUpperCase() : top < 1.28 ? ch.toLowerCase() : ch;
      if (want === ch) return;
      c.chars[i] = want;
      w.text = c.chars.join('');
      w.core = want + w.core.slice(1);
    }

    function harvest(res) {
      var t = res.t, fit = res.fit;
      if (!fit) return 0;
      var good = t.words.filter(function (w) { return w.ok && w.kind !== 'zahl' && w.core.length >= 3; });
      if (!good.length || t.score < 0.45) return 0;
      var got = 0;
      t.words.forEach(function (w) {
        if (!w.ok) return;
        var c = w.cut || cutWord(t, w); if (!c) return;
        sizeCase(w, c, fit);
        var n = c.chars.length, joint = c.shared.reduce(function (l, s) { return l.concat(s); }, []), valid = c.chars.map(function (ch, i) {
          if (c.bad[i] || c.bad[i + 1] || c.stray[i] || c.p[i] < 0.5 || joint.indexOf(i) >= 0) return false;
          var v = capture(t, c, fit, i, i);
          if (!v) return false;
          var marks = c.part[i].filter(function (e) { return e.mark; });
          if (/[ij]/.test(ch) && !marks.length) return false;
          if (/[äöüÄÖÜ]/.test(ch) && marks.length < 2 && !marks.some(function (e) { var m = box(e.s); return m.x1 - m.x0 > 0.35 * net.XH; })) return false;
          // ohne Punkte und Querstriche messen, die sagen nichts über die Höhe
          var body = c.part[i].filter(function (e) { return !e.mark; });
          var b = (body.length ? body : c.part[i]).map(function (e) { return box(e.s); }).reduce(join);
          if (!plausible(ch, { top: (fit.lo - b.y0) / fit.h, low: (fit.lo - b.y1) / fit.h, w: (b.x1 - b.x0) / fit.h })) return false;
          add(ch, { strokes: v.strokes, w: v.w, conf: c.p[i] * (0.5 + 0.5 * w.conf) });
          got++;
          return true;
        });
        // Kombinationen wie ll, ch, sch: innen darf der Schnitt misslingen, außen nicht
        combos.forEach(function (key) {
          var L = key.length;
          for (var i = w.text.indexOf(key); i >= 0; i = w.text.indexOf(key, i + 1)) {
            if (c.bad[i] || c.bad[i + L] || c.stray.slice(i, i + L).some(Boolean)) continue;
            var p = Math.min.apply(null, c.p.slice(i, i + L));
            if (p < 0.6 || joint.some(function (k) { return k >= i && k < i + L && c.shared.some(function (s) { return s.indexOf(k) >= 0 && s.some(function (q) { return q < i || q >= i + L; }); }); })) continue;
            var v = capture(t, c, fit, i, i + L - 1);
            if (v && v.top < 3.6 && v.low > -2) add(key, { strokes: v.strokes, w: v.w, conf: p * w.conf });
          }
        });
        var at = w.text.indexOf(w.core), len = w.core.length, core = c.p.slice(at, at + len);
        if (w.kind === 'wort' && !c.stray.length && len > 1 && len < 13 && w.conf > 0.85 && Math.min.apply(null, core) > 0.6 && valid.slice(at, at + len).filter(Boolean).length >= len * 0.6) {
          var v = capture(t, c, fit, at, at + len - 1);
          if (v && v.top < 3.6 && v.low > -2) add(w.core, { strokes: v.strokes, w: v.w, conf: w.conf, word: true });
        }
        stats.words++;
      });
      // Wie viel Luft lässt diese Hand zwischen zwei Wörtern?
      t.words.forEach(function (w, i) {
        var v = t.words[i + 1];
        if (!v || !w.ok || !v.ok || /[^A-Za-zÀ-ÿ]/.test(w.text + v.text)) return;
        var mid = (w.to * 2 + v.from * 2) / 2, left = -Infinity, right = Infinity;
        t.px.forEach(function (s) { s.forEach(function (p) {
          if (p[1] > fit.lo + 0.3 * fit.h || p[1] < fit.lo - 1.3 * fit.h) return;
          if (p[0] < mid) left = Math.max(left, p[0]); else right = Math.min(right, p[0]);
        }); });
        if (isFinite(right - left)) gaps.push((right - left) / fit.h * XH);
      });
      stats.letters += got;
      return got;
    }

    async function page(strokes, words, step) {
      var f = findLines(strokes), extra = null;
      if (words && words.length) { extra = Object.create(null); words.forEach(function (w) { if (w.length > 1) extra[w.toLowerCase()] = true; }); }
      for (var i = 0; i < f.lines.length; i++) {
        if (step && await step(i, f.lines.length) === false) return false;
        var res = read(f.lines[i], f.unit, extra);
        if (!res) continue;
        stats.lines++;
        if (harvest(res) > 2 && res.t.score > 0.7) { habit.ratio.push(res.fit.xh / f.unit); habit.slant.push(res.t.slant); if (habit.ratio.length > 25) { habit.ratio.shift(); habit.slant.shift(); } }
        if (opt.debug) stats.read.push(res.t.words.map(function (w) { return w.ok ? w.text : '‹' + w.raw + '›'; }).join(' ') + '  ' + res.t.score.toFixed(2));
      }
      return true;
    }

    /* ---------- Die typischsten Fassungen aussuchen ---------- */
    function cloud(strokes) { var out = []; strokes.forEach(function (s) { dense(s, 0.03).forEach(function (p) { out.push(p); }); }); return out; }
    function near(a, b) { return a.reduce(function (n, p) { var m = Infinity; for (var i = 0; i < b.length; i++) { var d = (p[0] - b[i][0]) * (p[0] - b[i][0]) + (p[1] - b[i][1]) * (p[1] - b[i][1]); if (d < m) m = d; } return n + Math.sqrt(m); }, 0) / a.length; }
    function choose(list, want) {
      list.sort(function (a, b) { return b.conf - a.conf; });
      list = list.slice(0, 24);
      if (list.length > 2) {
        var c = list.map(function (v) { return cloud(v.strokes); });
        list.forEach(function (v, i) {
          var d = c.map(function (o, j) { return i === j ? Infinity : near(c[i], o) + near(o, c[i]); }).sort(function (a, b) { return a - b; });
          v.odd = d.slice(0, Math.max(1, Math.floor(list.length / 2))).reduce(function (a, b) { return a + b; }, 0) / Math.max(1, Math.floor(list.length / 2));
        });
        list.sort(function (a, b) { return a.odd - b.odd; });
        list = list.slice(0, Math.max(2, Math.ceil(list.length * 0.6)));
        // gleichmäßig über die typische Hälfte verteilt, damit die Fassungen sich unterscheiden
        if (list.length > want) list = Array.from({ length: want }, function (_, i) { return list[Math.floor(i * list.length / want)]; });
      }
      return list;
    }

    function finish(limits) {
      limits = Object.assign({ letters: 5, combos: 3, words: 60, perWord: 3 }, limits);
      var out = Object.create(null), scale = [];
      Object.keys(cand).forEach(function (k) { cand[k].forEach(function (v) { v.strokes.forEach(function (s) { s.forEach(function (p) { if (p[2] > 0) scale.push(p[2]); }); }); }); });
      var mid = median(scale);
      function emit(k, want) {
        var l = choose(cand[k], want);
        if (l.length === 1 && l[0].conf < 0.75) return;
        out[k] = l.map(function (v) {
          return { nb: true, w: v.w, strokes: v.strokes.map(function (s) { return s.map(function (p) {
            return [p[0], p[1], mid && p[2] > 0 ? Math.round(clamp((p[2] / mid - 0.55) / 0.9, 0.05, 1) * 100) / 100 : 0.5];     // Umkehrung von pf() in app.js
          }); }) };
        });
      }
      var keys = Object.keys(cand), words = keys.filter(function (k) { return cand[k][0].word && combos.indexOf(k) < 0; });
      keys.filter(function (k) { return Array.from(k).length === 1; }).forEach(function (k) { emit(k, limits.letters); });
      keys.filter(function (k) { return combos.indexOf(k) >= 0; }).forEach(function (k) { emit(k, limits.combos); });
      words.filter(function (k) { return Array.from(k).length > 1 && cand[k].length > 1; }).sort(function (a, b) { return cand[b].length * b.length - cand[a].length * a.length; })
        .slice(0, limits.words).forEach(function (k) { emit(k, limits.perWord); });
      return out;
    }

    return { page: page, finish: finish, stats: stats, candidates: cand, wordGap: function () { return gaps.length > 7 ? clamp(median(gaps), 0.12, 0.7) : null; } };
  }

  root.HWExtract = { create: create, lexicon: lexicon, findLines: findLines };
})(typeof globalThis !== 'undefined' ? globalThis : this);
