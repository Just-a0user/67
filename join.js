/* Schreibt wie ein Mensch: ganze Wortteile in einem Zug, i-Punkte und t-Striche erst danach.
 * Ein "Buchstabe" ist { ch, strokes, w, adv, lw, body?, marks?, builtin? }; Punkte sind [x, y, Druck] in em.
 */
(function (root) {
  'use strict';

  var LOWER = /^[a-zß-öø-ÿ]+$/;
  var LETTER = /^[A-Za-zÀ-ÖØ-öø-ÿ]+$/;
  var OWN_CHAIN = 5;       // eigene Schrift: höchstens so viele Buchstaben ohne Absetzen
  var OWN_GAP = 0.65;      // größter Abstand (em), den ein Verbindungsstrich überbrückt
  var BUILTIN_GAP = 0.2;
  var TOUCH = 0.09;        // so nah gilt als "schon verbunden"

  function dist(p, q) { return Math.hypot(q[0] - p[0], q[1] - p[1]); }
  function len(s) {
    var l = 0;
    for (var i = 1; i < s.length; i++) l += dist(s[i - 1], s[i]);
    return l;
  }

  // Trennt in Hauptstriche und Zusätze. null, wenn sich das bei einer eigenen Aufnahme nicht sicher sagen lässt.
  function split(inst) {
    if (inst.body) return { body: inst.body, marks: inst.marks };
    var lens = inst.strokes.map(len);
    var m = lens.indexOf(Math.max.apply(null, lens));
    var marks = [];
    for (var i = 0; i < inst.strokes.length; i++) {
      if (i === m) continue;
      if (lens[i] > lens[m] * 0.45) return null;
      marks.push(inst.strokes[i]);
    }
    return { body: [inst.strokes[m]], marks: marks };
  }

  // Bogen vom Ende des einen zum Anfang des nächsten Buchstabens
  function connector(p, q) {
    var dx = q[0] - p[0];
    var k = Math.max(0.03, Math.abs(dx) * 0.6);
    var c1 = [p[0] + k, p[1]];
    var c2 = [q[0] - k * 0.5, q[1] + (p[1] - q[1]) * 0.35];
    var n = Math.max(4, Math.ceil(dist(p, q) / 0.02));
    var out = [];
    for (var i = 1; i < n; i++) {
      var t = i / n, u = 1 - t;
      out.push([
        u * u * u * p[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * q[0],
        u * u * u * p[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * q[1],
        (p[2] * u + q[2] * t) * (1 - 0.3 * Math.sin(Math.PI * t))   // leichter Druck beim Hochziehen
      ]);
    }
    return out;
  }

  // Der Stift trifft den nächsten Buchstaben mitten im Strich (z. B. am Bauch von "a" oder am Stamm von "l").
  // Dann fährt er wie beim Schreiben auf der Linie bis zum Anfang zurück und schreibt von dort los.
  function retrace(p, s) {
    var total = len(s), run = 0, best = null;
    for (var i = 1; i < s.length; i++) {
      var a = s[i - 1], b = s[i], l = dist(a, b);
      if (run > total * 0.6 || run > 0.9) break;
      var t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (l * l))) : 0;
      var m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.5], d = dist(p, m);
      if (!best || d < best.d) best = { d: d, i: i, m: m };
      run += l;
    }
    if (!best || best.d > 0.1) return null;
    return [best.m].concat(s.slice(1, best.i).reverse());
  }

  function isBar(s) {
    var a = s[0], b = s[s.length - 1];
    return Math.abs(b[0] - a[0]) > 0.05 && Math.abs(b[1] - a[1]) < 0.4 * Math.abs(b[0] - a[0]);
  }

  // "tt": ein gemeinsamer Querstrich für beide t
  function mergeBars(aMarks, bMarks) {
    var a = aMarks[aMarks.length - 1], b = bMarks[0];
    if (!a || !b || !isBar(a) || !isBar(b)) return aMarks.concat(bMarks);
    var pts = [a[0], a[a.length - 1], b[0], b[b.length - 1]].sort(function (p, q) { return p[0] - q[0]; });
    var l = pts[0], r = pts[3];
    var bar = [l, [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2 - 0.006, (l[2] + r[2]) / 2], r];
    return aMarks.slice(0, -1).concat([bar], bMarks.slice(1));
  }

  // Liefert den verbundenen Buchstaben oder null, wenn der Stift hier abgesetzt wird.
  function join(a, b) {
    var builtin = !!(a.builtin && b.builtin);
    if (!LETTER.test(a.ch) || !LETTER.test(b.ch)) return null;
    if (a.ch.length + b.ch.length > (builtin ? a.chain : OWN_CHAIN)) return null;
    var A = split(a), B = split(b);
    if (!A || !B || !A.body.length || !B.body.length) return null;
    var aLast = A.body[A.body.length - 1], bFirst = B.body[0];
    if (aLast.length < 2 || bFirst.length < 2) return null;

    function shift(s) { return s.map(function (p) { return [p[0] + a.adv, p[1], p[2]]; }); }
    var next = shift(bFirst);
    var p = aLast[aLast.length - 1], q = next[0], d = dist(p, q);
    var line;
    if (d <= TOUCH && builtin) {
      line = aLast.slice(0, -1).concat([[(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]], next.slice(1));
    } else {
      if (!LOWER.test(a.ch) || !LOWER.test(b.ch)) return null;
      if (q[0] - p[0] < (builtin ? -0.02 : -0.12)) return null;            // müsste zurück
      if (builtin && p[0] < a.w - 0.06) return null;                       // Buchstabe endet nicht rechts
      var back = builtin ? retrace(p, next) : null;
      if (!back && d > (builtin ? BUILTIN_GAP : OWN_GAP)) return null;
      line = back ? aLast.slice(0, -1).concat(back, next) : aLast.concat(connector(p, q), next);
    }

    var body = A.body.slice(0, -1).concat([line], B.body.slice(1).map(shift));
    var bMarks = B.marks.map(shift);
    var marks = /t$/.test(a.ch) && /^t/.test(b.ch) ? mergeBars(A.marks, bMarks) : A.marks.concat(bMarks);
    return {
      ch: a.ch + b.ch,
      body: body,
      marks: marks,
      strokes: body.concat(marks),
      w: Math.max(a.w, a.adv + b.w),
      adv: a.adv + b.adv,
      lw: (a.lw + b.lw) / 2,
      builtin: builtin,
      chain: a.chain
    };
  }

  function joinWord(insts) {
    var out = [];
    insts.forEach(function (inst) {
      var merged = out.length ? join(out[out.length - 1], inst) : null;
      if (merged) out[out.length - 1] = merged; else out.push(inst);
    });
    return out;
  }

  // Zerlegt ein Wort in aufgenommene Kombinationen (längste zuerst) und einzelne Zeichen.
  function tokenize(word, has, ligatures) {
    var chars = Array.from(word), out = [], i = 0;
    var sorted = ligatures.slice().sort(function (x, y) { return y.length - x.length; });
    while (i < chars.length) {
      var found = null;
      for (var k = 0; k < sorted.length; k++) {
        var lig = sorted[k];
        if (has(lig) && chars.slice(i, i + lig.length).join('') === lig) { found = lig; break; }
      }
      out.push(found || chars[i]);
      i += found ? found.length : 1;
    }
    return out;
  }

  /* ---------- Vom Buchstabenskelett zum lebendigen Strich ---------- */

  // Zentripetale Catmull-Rom-Kurve: rundet das Skelett, ohne an Umkehrpunkten zu überschwingen
  function smooth(s, step) {
    if (s.length < 3) {
      var a = s[0], b = s[s.length - 1], m = Math.max(1, Math.ceil(dist(a, b) / step)), r = [];
      for (var q = 0; q <= m; q++) r.push([a[0] + (b[0] - a[0]) * q / m, a[1] + (b[1] - a[1]) * q / m, a[2]]);
      return r;
    }
    var pts = s.filter(function (p, i) { return !i || dist(p, s[i - 1]) > 1e-4; });
    var n = pts.length, out = [pts[0]];
    function ghost(p, o) { return [2 * p[0] - o[0], 2 * p[1] - o[1], p[2]]; }
    for (var i = 0; i < n - 1; i++) {
      var p1 = pts[i], p2 = pts[i + 1];
      var p0 = i ? pts[i - 1] : ghost(p1, p2), p3 = i + 2 < n ? pts[i + 2] : ghost(p2, p1);
      var t1 = Math.sqrt(dist(p0, p1)), t2 = t1 + Math.sqrt(dist(p1, p2)), t3 = t2 + Math.sqrt(dist(p2, p3));
      var k = Math.max(1, Math.ceil(dist(p1, p2) / step));
      for (var j = 1; j <= k; j++) {
        var t = t1 + (t2 - t1) * j / k, pt = [0, 0, p1[2] + (p2[2] - p1[2]) * j / k];
        for (var c = 0; c < 2; c++) {
          var A1 = (p0[c] * (t1 - t) + p1[c] * t) / t1;
          var A2 = (p1[c] * (t2 - t) + p2[c] * (t - t1)) / (t2 - t1);
          var A3 = (p2[c] * (t3 - t) + p3[c] * (t - t2)) / (t3 - t2);
          var B1 = (A1 * (t2 - t) + A2 * t) / t2;
          var B2 = (A2 * (t3 - t) + A3 * (t - t1)) / (t3 - t1);
          pt[c] = (B1 * (t2 - t) + B2 * (t - t1)) / (t2 - t1);
        }
        out.push(pt);
      }
    }
    return out;
  }

  // Glättet, lässt die Hand leicht wandern und berechnet den Druck: abwärts fester, aufwärts leichter.
  function liven(s, rnd, jitter) {
    var out = smooth(s, 0.014), n = out.length, waves = [], i;
    for (i = 0; i < 4; i++) {
      waves.push({ f: 5 + rnd() * 14, px: rnd() * 6.283, py: rnd() * 6.283, a: jitter * 0.0075 * (0.5 + rnd()) });
    }
    var run = 0, prs = [];
    var moved = out.map(function (p, k) {
      if (k) run += dist(out[k - 1], p);
      var x = p[0], y = p[1];
      waves.forEach(function (v) { x += v.a * Math.sin(run * v.f + v.px); y += v.a * Math.sin(run * v.f + v.py); });
      return [x, y, 0.5];
    });
    if (run < 0.05) {                                    // Punkt: kurz und fest aufgesetzt
      moved.forEach(function (p) { p[2] = 1.1; });
      return moved;
    }
    for (i = 0; i < n; i++) {
      var a = moved[Math.max(0, i - 2)], b = moved[Math.min(n - 1, i + 2)], d = dist(a, b) || 1;
      var pr = 0.5 + 0.2 * (b[1] - a[1]) / d;
      if (n > 12) pr *= 0.55 + 0.45 * Math.min(1, i / 4, (n - 1 - i) / 6);   // Ansetzen und Auslaufen
      prs.push(pr);
    }
    for (i = 0; i < n; i++) {
      var sum = 0, cnt = 0;
      for (var k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) { sum += prs[k]; cnt++; }
      moved[i][2] = sum / cnt;
    }
    return moved;
  }

  root.HWJoin = { join: join, joinWord: joinWord, tokenize: tokenize, liven: liven };
})(typeof globalThis !== 'undefined' ? globalThis : this);
