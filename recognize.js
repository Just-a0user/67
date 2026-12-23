/* Liest Handschrift: kleines neuronales Netz, das eine Zeile aus Stiftstrichen in Text übersetzt.
 * Läuft komplett im Browser. Die Gewichte liegen in model/schrift.bin (siehe tools/train/).
 *
 * Eingabe: Bild mit H Zeilen, Grundlinie bei BASE, Höhe eines kleinen x = XH Pixel.
 * Ausgabe: pro Spalte (2 Pixel) die Wahrscheinlichkeit jedes Zeichens und wie sicher dort ein Buchstabe endet.
 */
(function (root) {
  'use strict';

  function load(buf) {
    var d = new DataView(buf), n = d.getUint32(0, true);
    var head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = 4 + n + (4 - n % 4) % 4;
    var chars = Array.from(head.chars), layers = {};
    head.layers.forEach(function (l) {
      var size = l.shape.reduce(function (a, b) { return a * b; }, 1), out = l.shape[l.shape.length - 1];
      var scale = new Float32Array(buf.slice(at, at + 4 * out)); at += 4 * out;
      var bias = new Float32Array(buf.slice(at, at + 4 * out)); at += 4 * out;
      var q = new Int8Array(buf, at, size), w = new Float32Array(size); at += size + (4 - size % 4) % 4;
      for (var i = 0; i < size; i++) w[i] = q[i] * scale[i % out];
      layers[l.name] = { w: w, bias: bias, kh: l.shape[0], kw: l.shape[1], cin: l.shape[l.shape.length - 2], cout: out };
    });
    return { chars: chars, index: chars.reduce(function (m, c, i) { m[c] = i + 1; return m; }, Object.create(null)), H: head.H, XH: head.XH, BASE: head.BASE, layers: layers };
  }

  // Bilder als { h, w, c, d } mit d[(y * w + x) * c + k]
  function conv(img, L, dil, valid) {
    var h = valid ? img.h - L.kh + 1 : img.h, w = img.w, ci = L.cin, co = L.cout, out = new Float32Array(h * w * co);
    var ph = valid ? 0 : (L.kh - 1) >> 1, pw = (L.kw - 1) >> 1, W = L.w, D = img.d;
    var acc = new Float64Array(co), used = new Int32Array(ci * L.kh * L.kw), val = new Float64Array(used.length), k, i;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      acc.set(L.bias);
      var n = 0;                                                            // nur Eingänge, die nicht null sind
      for (var ky = 0; ky < L.kh; ky++) {
        var sy = y + ky - ph;
        if (sy < 0 || sy >= img.h) continue;
        for (var kx = 0; kx < L.kw; kx++) {
          var sx = x + (kx - pw) * dil;
          if (sx < 0 || sx >= w) continue;
          var p = (sy * w + sx) * ci, q = (ky * L.kw + kx) * ci * co;
          for (i = 0; i < ci; i++, q += co) if (D[p + i] !== 0) { used[n] = q; val[n++] = D[p + i]; }
        }
      }
      for (i = 0; i + 3 < n; i += 4) {                                      // je vier zusammen ist deutlich schneller
        var a = used[i], b = used[i + 1], c = used[i + 2], d = used[i + 3], va = val[i], vb = val[i + 1], vc = val[i + 2], vd = val[i + 3];
        for (k = 0; k < co; k++) acc[k] += va * W[a + k] + vb * W[b + k] + vc * W[c + k] + vd * W[d + k];
      }
      for (; i < n; i++) for (a = used[i], va = val[i], k = 0; k < co; k++) acc[k] += va * W[a + k];
      var o = (y * w + x) * co;
      for (k = 0; k < co; k++) out[o + k] = acc[k] > 0 ? acc[k] : 0;
    }
    return { h: h, w: w, c: co, d: out };
  }
  function pool(img, ph, pw) {
    var h = Math.floor(img.h / ph), w = Math.floor(img.w / pw), c = img.c, out = new Float32Array(h * w * c);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) for (var a = 0; a < ph; a++) for (var b = 0; b < pw; b++) {
      var p = ((y * ph + a) * img.w + x * pw + b) * c, o = (y * w + x) * c;
      for (var k = 0; k < c; k++) if (img.d[p + k] > out[o + k]) out[o + k] = img.d[p + k];
    }
    return { h: h, w: w, c: c, d: out };
  }

  // -> { T: Spalten, N: Zeichen + 1, p: log-Wahrscheinlichkeiten, cut: Trennstellen 0..1 }
  function run(net, img) {
    var L = net.layers, x = pool(conv(img, L.c1, 1), 2, 2);
    x = pool(conv(x, L.c2, 1), 2, 1);
    x = pool(conv(x, L.c3, 1), 2, 1);
    x = conv(conv(x, L.c4, 1), L.c5, 1, true);
    [1, 2, 4, 1].forEach(function (d, i) {
      var y = conv(x, L['d' + i], d);
      for (var k = 0; k < y.d.length; k++) y.d[k] += x.d[k];
      x = y;
    });
    var O = L.o, N = O.cout - 1, T = x.w, p = new Float32Array(T * N), cut = new Float32Array(T), row = new Float32Array(O.cout);
    for (var t = 0; t < T; t++) {
      row.set(O.bias);
      for (var i = 0; i < x.c; i++) { var v = x.d[t * x.c + i]; if (v !== 0) for (var k = 0; k < O.cout; k++) row[k] += v * O.w[i * O.cout + k]; }
      var max = -Infinity, sum = 0;
      for (k = 0; k < N; k++) if (row[k] > max) max = row[k];
      for (k = 0; k < N; k++) sum += Math.exp(row[k] - max);
      sum = Math.log(sum) + max;
      for (k = 0; k < N; k++) p[t * N + k] = row[k] - sum;
      cut[t] = 1 / (1 + Math.exp(-row[N]));
    }
    return { T: T, N: N, p: p, cut: cut };
  }

  /* Striche in Pixelkoordinaten zeichnen: gleichmäßig dünne Linie, so wie beim Training */
  function raster(net, strokes, width) {
    var H = net.H, W = Math.ceil(width / 2) * 2, W2 = W * 2, fine = new Uint8Array(H * 2 * W2), im = new Float32Array(H * W), out = new Float32Array(H * W);
    function dot(x, y) { var a = Math.round(x * 2), b = Math.round(y * 2); if (a >= 0 && b >= 0 && a < W2 && b < H * 2) fine[b * W2 + a] = 1; }
    strokes.forEach(function (s) {
      if (s.length === 1) dot(s[0][0], s[0][1]);
      for (var i = 1; i < s.length; i++) {
        var a = s[i - 1], b = s[i], n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * 2));
        for (var j = i === 1 ? 0 : 1; j <= n; j++) dot(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n);
      }
    });
    function put(x, y, v) { if (x < W && y < H) im[y * W + x] += v; }
    for (var y = 0; y < H * 2; y++) for (var x = 0; x < W2; x++) if (fine[y * W2 + x]) {
      var X = x >> 1, Y = y >> 1, fx = (x & 1) / 2, fy = (y & 1) / 2;
      put(X, Y, (1 - fx) * (1 - fy)); put(X + 1, Y, fx * (1 - fy)); put(X, Y + 1, (1 - fx) * fy); put(X + 1, Y + 1, fx * fy);
    }
    for (var i = 0; i < im.length; i++) if (im[i] > 1.2) im[i] = 1.2;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var o = y * W + x, m = Math.max(x ? im[o - 1] : 0, x < W - 1 ? im[o + 1] : 0, y ? im[o - W] : 0, y < H - 1 ? im[o + W] : 0);
      out[o] = Math.min(1, im[o] + 0.3 * m);
    }
    return { h: H, w: W, c: 1, d: out };
  }

  // Wahrscheinlichste Zeichenfolge -> [{ c: Index, t: Spalte, p: Sicherheit }]
  function greedy(r) {
    var out = [], prev = 0;
    for (var t = 0; t < r.T; t++) {
      var best = 0, o = t * r.N;
      for (var k = 1; k < r.N; k++) if (r.p[o + k] > r.p[o + best]) best = k;
      if (best && best !== prev) out.push({ c: best, t: t, p: Math.exp(r.p[o + best]) });
      else if (best && Math.exp(r.p[o + best]) > out[out.length - 1].p) { out[out.length - 1].t = t; out[out.length - 1].p = Math.exp(r.p[o + best]); }
      prev = best;
    }
    return out;
  }

  // Wie gut passt eine Zeichenfolge auf die Spalten from..to? Mit path auch, wo jedes Zeichen sitzt.
  function align(r, seq, from, to, path) {
    var S = seq.length * 2 + 1, T = to - from, N = r.N, a = new Float64Array(S).fill(-Infinity), b = new Float64Array(S), back = path ? new Int8Array(S * T) : null;
    if (T < seq.length) return null;
    a[0] = r.p[from * N]; if (S > 1) a[1] = r.p[from * N + seq[0]];
    for (var t = 1; t < T; t++) {
      var o = (from + t) * N;
      for (var s = 0; s < S; s++) {
        var c = s & 1 ? seq[s >> 1] : 0, best = a[s], step = 0;
        if (s > 0 && a[s - 1] > best) { best = a[s - 1]; step = 1; }
        if (s > 1 && c && c !== seq[(s >> 1) - 1] && a[s - 2] > best) { best = a[s - 2]; step = 2; }
        b[s] = best + r.p[o + c];
        if (back) back[t * S + s] = step;
      }
      var x = a; a = b; b = x;
    }
    var end = S > 1 && a[S - 2] > a[S - 1] ? S - 2 : S - 1;
    if (!isFinite(a[end])) return null;
    if (!path) return { score: a[end] };
    var at = seq.map(function () { return { t: -1, p: -Infinity }; });
    for (t = T - 1, s = end; t >= 0; t--) {
      if (s & 1) { var v = r.p[(from + t) * N + seq[s >> 1]]; if (v > at[s >> 1].p) at[s >> 1] = { t: from + t, p: v }; }
      if (t) s -= back[t * S + s];
    }
    at.forEach(function (e) { e.p = Math.exp(e.p); });
    return { score: a[end], at: at };
  }

  root.HWRecognize = { load: load, run: run, raster: raster, greedy: greedy, align: align };
})(typeof globalThis !== 'undefined' ? globalThis : this);
