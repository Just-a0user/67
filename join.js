/* Verbindet Buchstaben zu einem durchgehenden Strich (z. B. "ll" in einem Zug).
 * Ein "Buchstabe" ist { ch, strokes, w, adv, lw }; Punkte sind [x, y, Druck] in em.
 * Wie beim echten Schreiben kommen i-Punkte, t-Striche und Umlaute erst nach dem Verbinden.
 */
(function (root) {
  'use strict';

  var LOWER = /^[a-zäöüß]+$/;
  var MAX_CHAIN = 5;      // höchstens so viele Buchstaben ohne Absetzen
  var MAX_GAP = 0.65;     // größter Abstand (em), den ein Verbindungsstrich überbrückt

  function len(s) {
    var l = 0;
    for (var i = 1; i < s.length; i++) l += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
    return l;
  }

  // Trennt in Hauptstrich und kleine Zusätze. null, wenn der Buchstabe aus mehreren großen Strichen besteht.
  function split(strokes) {
    var lens = strokes.map(len);
    var m = lens.indexOf(Math.max.apply(null, lens));
    var marks = [];
    for (var i = 0; i < strokes.length; i++) {
      if (i === m) continue;
      if (lens[i] > lens[m] * 0.45) return null;
      marks.push(strokes[i]);
    }
    return { main: strokes[m], marks: marks };
  }

  // Bogen vom Ende des einen zum Anfang des nächsten Buchstabens
  function connector(p, q) {
    var dx = q[0] - p[0];
    var k = Math.max(0.03, Math.abs(dx) * 0.6);
    var c1 = [p[0] + k, p[1]];
    var c2 = [q[0] - k * 0.5, q[1] + (p[1] - q[1]) * 0.35];
    var n = Math.max(4, Math.ceil(Math.hypot(dx, q[1] - p[1]) / 0.02));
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

  // Liefert den verbundenen Buchstaben oder null, wenn es unnatürlich aussähe.
  function join(a, b) {
    if (!LOWER.test(a.ch) || !LOWER.test(b.ch)) return null;
    if (a.ch.length + b.ch.length > MAX_CHAIN) return null;
    var A = split(a.strokes), B = split(b.strokes);
    if (!A || !B || A.main.length < 2 || B.main.length < 2) return null;

    function shift(s) { return s.map(function (p) { return [p[0] + a.adv, p[1], p[2]]; }); }
    var bMain = shift(B.main);
    var p = A.main[A.main.length - 1], q = bMain[0];
    if (q[0] - p[0] < -0.12) return null;                       // müsste weit zurück
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) > MAX_GAP) return null;

    var main = A.main.concat(connector(p, q), bMain);
    return {
      ch: a.ch + b.ch,
      strokes: [main].concat(A.marks, B.marks.map(shift)),
      w: Math.max(a.w, a.adv + b.w),
      adv: a.adv + b.adv,
      lw: (a.lw + b.lw) / 2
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

  root.HWJoin = { join: join, joinWord: joinWord, tokenize: tokenize };
})(typeof globalThis !== 'undefined' ? globalThis : this);
