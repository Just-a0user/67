/* Macht aus einer Aufnahme eine leicht andere Fassung, so wie man denselben Buchstaben nie zweimal gleich schreibt.
 * Alle Striche werden gemeinsam und weich verzogen: Was sich berührt, berührt sich danach auch noch.
 */
(function (root) {
  'use strict';

  var BASE = 0.7;

  function random(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function r4(v) { return Math.round(v * 10000) / 10000; }

  // amount: 0 (gleich) bis 1 (deutlich anders). Gleicher seed heißt gleiche Veränderung.
  function vary(strokes, amount, seed) {
    var rnd = random(seed);
    function r(a) { return (rnd() * 2 - 1) * a * amount; }
    var wide = 1 + r(0.2), high = 1 + r(0.14), lean = r(0.2), press = 1 + r(0.2), waves = [];
    for (var i = 0; i < 3; i++) {
      waves.push({ k: 6.283 / (0.3 + rnd() * 0.6), a: rnd() * 6.283, p: rnd() * 6.283, q: rnd() * 6.283, x: r(0.024), y: r(0.02) });
    }
    var out = strokes.map(function (s) {
      var dot = s.length < 2, ox = dot ? r(0.03) : 0, oy = dot ? r(0.02) : 0;
      return root.HWJoin.smooth(s, 0.014).map(function (p) {
        var up = BASE - p[1], x = p[0] * wide + lean * up + ox, y = BASE - up * high + oy;
        waves.forEach(function (w) {
          var t = (p[0] * Math.cos(w.a) + p[1] * Math.sin(w.a)) * w.k;
          x += w.x * Math.sin(t + w.p);
          y += w.y * Math.sin(t + w.q);
        });
        return [x, y, Math.max(0.05, Math.min(1, p[2] * press))];
      });
    });
    var b = root.HWStyle.box(out);
    return {
      w: r4(Math.max(0.03, b.x1 - b.x0)),
      strokes: out.map(function (s) {
        return root.HWStyle.simplify(s, 0.0022).map(function (p) { return [r4(p[0] - b.x0), r4(p[1]), Math.round(p[2] * 100) / 100]; });
      })
    };
  }

  root.HWVary = { vary: vary };
})(typeof globalThis !== 'undefined' ? globalThis : this);
