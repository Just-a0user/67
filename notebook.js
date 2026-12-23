/* Liest die Stiftstriche aus GoodNotes-Notizbüchern (.goodnotes), auch aus einer .zip-Sicherung mit vielen davon.
 * Alles passiert auf dem Gerät. Aus der Datei werden nur die Seiten gelesen, eingebettete PDFs und Bilder bleiben liegen.
 *
 * Aufbau: ZIP -> notes/<Seite> (Protobuf-Datensätze) -> Strich (Feld 7) -> Apple-LZ4 -> TPL-Bild mit den Punkten.
 * Quelle der Formatbeschreibung: docs/ in github.com/jakubfabrici/notability-goodnotes (MIT)
 */
(function (root) {
  'use strict';

  var utf8 = new TextDecoder();

  /* ---------- ZIP ---------- */
  async function bytes(blob, from, to) { return new Uint8Array(await blob.slice(from, to).arrayBuffer()); }

  async function zipEntries(blob) {
    var from = Math.max(0, blob.size - 66000), tail = await bytes(blob, from, blob.size), end = -1;
    var dv = new DataView(tail.buffer);
    for (var i = tail.length - 22; i >= 0; i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error('keine GoodNotes-Datei');
    var size = dv.getUint32(end + 12, true), at = dv.getUint32(end + 16, true);
    if (at === 0xffffffff || size === 0xffffffff || dv.getUint16(end + 10, true) === 0xffff) {      // ZIP64
      var loc = end - 20;
      if (loc < 0 || dv.getUint32(loc, true) !== 0x07064b50) throw new Error('beschädigte Datei');
      var pos = Number(dv.getBigUint64(loc + 8, true)), e64 = new DataView((await bytes(blob, pos, pos + 56)).buffer);
      size = Number(e64.getBigUint64(40, true)); at = Number(e64.getBigUint64(48, true));
    }
    var dir = await bytes(blob, at, at + size), d = new DataView(dir.buffer), out = [], p = 0;
    while (p + 46 <= dir.length && d.getUint32(p, true) === 0x02014b50) {
      var n = d.getUint16(p + 28, true), x = d.getUint16(p + 30, true), c = d.getUint16(p + 32, true);
      var e = {
        name: utf8.decode(dir.subarray(p + 46, p + 46 + n)), flags: d.getUint16(p + 8, true), method: d.getUint16(p + 10, true),
        packed: d.getUint32(p + 20, true), size: d.getUint32(p + 24, true), at: d.getUint32(p + 42, true)
      };
      for (var q = p + 46 + n, stop = q + x; q + 4 <= stop;) {
        var id = d.getUint16(q, true), len = d.getUint16(q + 2, true), f = q + 4;
        if (id === 1) {
          if (e.size === 0xffffffff) { e.size = Number(d.getBigUint64(f, true)); f += 8; }
          if (e.packed === 0xffffffff) { e.packed = Number(d.getBigUint64(f, true)); f += 8; }
          if (e.at === 0xffffffff) e.at = Number(d.getBigUint64(f, true));
        }
        q += 4 + len;
      }
      out.push(e);
      p += 46 + n + x + c;
    }
    return out;
  }

  async function zipRead(blob, e) {
    if (e.flags & 1) throw new Error('mit Passwort geschützt');
    var h = new DataView((await bytes(blob, e.at, e.at + 30)).buffer);
    var from = e.at + 30 + h.getUint16(26, true) + h.getUint16(28, true), raw = blob.slice(from, from + e.packed);
    if (e.method === 0) return raw;
    if (e.method !== 8) throw new Error('unbekannte Kompression');
    if (typeof DecompressionStream === 'undefined') throw new Error('dieses iPadOS ist zu alt (nötig ist 16.4 oder neuer)');
    return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
  }

  /* ---------- Protobuf ---------- */
  function varint(b, s) {
    var v = 0, m = 1, c;
    do { if (s.p >= b.length) throw new Error('Datensatz abgeschnitten'); c = b[s.p++]; v += (c & 127) * m; m *= 128; } while (c & 128);
    return v;
  }
  // -> { Feldnummer: [Wert, ...] }, Wert ist Zahl oder Uint8Array
  function message(b) {
    var out = {}, s = { p: 0 };
    while (s.p < b.length) {
      var t = varint(b, s), f = Math.floor(t / 8), v;
      switch (t & 7) {
        case 0: v = varint(b, s); break;
        case 1: v = b.subarray(s.p, s.p + 8); s.p += 8; break;
        case 2: var n = varint(b, s); v = b.subarray(s.p, s.p + n); s.p += n; break;
        case 5: v = b.subarray(s.p, s.p + 4); s.p += 4; break;
        default: throw new Error('unbekanntes Feld');
      }
      if (!f || s.p > b.length) throw new Error('Datensatz abgeschnitten');
      (out[f] = out[f] || []).push(v);
    }
    return out;
  }
  function records(b) {
    var out = [], s = { p: 0 };
    while (s.p < b.length) { var n = varint(b, s); if (s.p + n > b.length) break; out.push(b.subarray(s.p, s.p + n)); s.p += n; }
    return out;
  }
  function f32(v) { return v && v.length === 4 ? new DataView(v.buffer, v.byteOffset, 4).getFloat32(0, true) : 0; }

  /* ---------- Apple-LZ4 ---------- */
  function lz4(b) {
    var d = new DataView(b.buffer, b.byteOffset, b.length), p = 0, total = 0, q;
    for (q = 0; q + 8 <= b.length && b[q] === 0x62;) {              // Größe vorab bestimmen
      var k = b[q + 3];
      if (k === 0x24) break;
      total += d.getUint32(q + 4, true);
      q += k === 0x31 ? 12 + d.getUint32(q + 8, true) : 8 + d.getUint32(q + 4, true);
    }
    if (total > 5e7) throw new Error('Strich zu groß');
    var out = new Uint8Array(total), o = 0;
    while (p + 8 <= b.length && b[p + 3] !== 0x24) {
      var kind = b[p + 3], size = d.getUint32(p + 4, true);
      if (kind === 0x2d) { out.set(b.subarray(p + 8, p + 8 + size), o); o += size; p += 8 + size; continue; }
      if (kind !== 0x31) throw new Error('unbekannter Block');
      var i = p + 12, stop = i + d.getUint32(p + 8, true);
      while (i < stop) {
        var t = b[i++], lit = t >> 4, len = t & 15, c;
        if (lit === 15) do { c = b[i++]; lit += c; } while (c === 255);
        out.set(b.subarray(i, i + lit), o); o += lit; i += lit;
        if (i >= stop) break;
        var off = b[i] | b[i + 1] << 8; i += 2;
        if (len === 15) do { c = b[i++]; len += c; } while (c === 255);
        if (!off || off > o) throw new Error('beschädigter Strich');
        for (len += 4; len--; o++) out[o] = out[o - off];
      }
      p = stop;
    }
    return out;
  }

  /* ---------- TPL ---------- */
  var WIDTH = { c: 1, j: 2, v: 2, i: 4, u: 4, I: 8, U: 8, f: 8 };
  // Zerlegt das Bild anhand seiner Formatzeile. Felder kommen als { count, step, at } zurück, Einzelwerte als { at }.
  function tpl(b) {
    if (b[0] !== 0x74 || b[1] !== 0x70 || b[2] !== 0x6c || b[3] & 1) throw new Error('unbekanntes Strichformat');
    var end = b.indexOf(0, 8), fmt = utf8.decode(b.subarray(8, end)), d = new DataView(b.buffer, b.byteOffset, b.length);
    var vals = [], p = end + 1, m, re = /A\(S\((\w+)\)\)|A\((\w)\)|(\w)/y;
    for (re.lastIndex = 0; (m = re.exec(fmt));) {
      var inner = m[1] || m[2] || m[3], step = 0;
      for (var i = 0; i < inner.length; i++) { if (!WIDTH[inner[i]]) throw new Error('unbekanntes Strichformat'); step += WIDTH[inner[i]]; }
      if (m[3]) { vals.push({ at: p }); p += step; continue; }
      var n = d.getUint32(p, true);
      vals.push({ count: n, step: step, at: p + 4 });
      p += 4 + n * step;
      if (p > b.length) throw new Error('Strich abgeschnitten');
    }
    return { fmt: fmt, d: d, vals: vals };
  }

  var FLAT = /^vuA\(v\)A\(S\(uu\)\)A\(S\(uuuu\)\)/, RIBBON = /^vu?A\(v\)A\(u\)A\(u\)/, PENCIL = /^vuA\(v\)A\(S\(uuuuu\)\)A\(S\(u{11}\)\)/;

  // -> Liste von Linienzügen aus Punkten [x, y, Druck], Einheit Leinwand (1/132 Zoll)
  function geometry(b) {
    var t = tpl(b), d = t.d, v = t.vals, out = [], cur = null;
    function f(at) { return d.getFloat32(at, true); }
    function pt(x, y, p) { if (cur && isFinite(x) && isFinite(y)) cur.push([x, y, p]); }
    var flat = FLAT.test(t.fmt), pencil = PENCIL.test(t.fmt), ribbon = RIBBON.test(t.fmt);
    if (!flat && !pencil && !ribbon) throw new Error('unbekanntes Strichformat');
    var o = ribbon && t.fmt[1] !== 'u' ? 1 : 2, flags = v[o], starts = v[o + 1], segs = v[o + 2];
    var move = 0, line = 0, k;
    for (k = 0; k < flags.count; k++) if (d.getUint16(flags.at + 2 * k, true) & 1) line++; else move++;
    // Beim Füller stehen lose Zahlen in den Feldern, 3 oder 4 pro Anfang und 6 oder 9 pro Stück
    var sStep = ribbon ? (move ? starts.count * 4 / move : 0) : starts.step, lStep = ribbon ? (line ? segs.count * 4 / line : 0) : segs.step;
    if (move * sStep > starts.count * starts.step || line * lStep > segs.count * segs.step) throw new Error('Strich abgeschnitten');
    if (ribbon && (sStep % 4 || lStep % 4 || (move && sStep < 12) || (line && lStep < 24))) throw new Error('unbekanntes Strichformat');
    var s = starts.at, l = segs.at;
    for (k = 0; k < flags.count; k++) {
      if (!(d.getUint16(flags.at + 2 * k, true) & 1)) {
        cur = []; out.push(cur);
        pt(f(s), f(s + 4), ribbon ? f(s + 8) : pencil ? f(s + 16) : 0);
        s += sStep;
      } else {
        if (flat) {                                      // quadratische Bézierkurve
          var a = cur && cur[cur.length - 1], cx = f(l), cy = f(l + 4), x = f(l + 8), y = f(l + 12);
          if (a) {
            var n = Math.max(1, Math.min(12, Math.ceil((Math.hypot(cx - a[0], cy - a[1]) + Math.hypot(x - cx, y - cy)) / 2)));
            for (var i = 1; i <= n; i++) {
              var q = i / n, w = 1 - q;
              pt(w * w * a[0] + 2 * w * q * cx + q * q * x, w * w * a[1] + 2 * w * q * cy + q * q * y, 0);
            }
          }
        } else if (pencil) {
          pt(f(l + 4), f(l + 8), f(l + 20)); pt(f(l + 24), f(l + 28), f(l + 40));
        } else {
          var half = lStep === 36 ? 12 : lStep / 2;
          pt(f(l), f(l + 4), f(l + 8)); pt(f(l + half), f(l + half + 4), f(l + half + 8));
        }
        l += lStep;
      }
    }
    return out.filter(function (c) { return c.length; });
  }

  /* ---------- Seite ---------- */
  function page(b, note) {
    var strokes = [], at = {}, gone = {}, id = null;
    records(b).forEach(function (rec) {
      var m;
      try { m = message(rec); } catch (e) { note(e.message); return; }
      // Vor jedem Inhalt steht ein Kopf mit Kennung; Feld 3 heißt gelöscht
      if (m[16] || (m[8] && m[9] && m[1])) { id = m[1] ? utf8.decode(m[1][0]) : null; if (m[3] && m[3][0] === 1) gone[id] = true; return; }
      if (!m[7] || !(m[7][0] instanceof Uint8Array)) return;
      try {
        var k = message(m[7][0]), key = k[1] ? utf8.decode(k[1][0]) : String(strokes.length);
        if (k[14]) { gone[key] = true; return; }
        if (gone[key] || k[5] || !k[2]) return;                                // gelöscht, Textmarker
        if (k[9] && k[9][0].length) return;                                    // automatisch gerade gezogene Form
        var ink = k[2][0], parts = geometry(ink[0] === 0x62 ? lz4(ink) : ink), move = k[6] && k[6][0].length ? message(k[6][0]) : null;
        if (!parts.length) return;
        if (move) {
          var dx = f32(move[1] && move[1][0]), dy = f32(move[2] && move[2][0]);
          parts.forEach(function (c) { c.forEach(function (p) { p[0] += dx; p[1] += dy; }); });
        }
        var col = k[4] && k[4][0].length ? message(k[4][0]) : {};
        if (col[4] && f32(col[4][0]) < 0.75) return;                           // durchscheinend, also Textmarker
        var old = at[key];
        if (old !== undefined) strokes[old] = null;                            // die letzte Fassung zählt
        at[key] = strokes.length;
        strokes.push({ id: key, parts: parts });
      } catch (e) { note(e.message); }
    });
    var out = [];
    strokes.forEach(function (s) { if (s && !gone[s.id]) s.parts.forEach(function (c) { out.push(c); }); });
    return out;
  }

  // GoodNotes legt für die Suche ab, was es selbst auf der Seite gelesen hat. Das hilft beim Zuordnen.
  function searchWords(b) {
    var words = {};
    (function walk(x, depth) {
      var m;
      try { m = message(x); } catch (e) { return; }
      Object.keys(m).forEach(function (f) {
        m[f].forEach(function (v) {
          if (!(v instanceof Uint8Array) || !v.length) return;
          var s = null;
          try { s = new TextDecoder('utf-8', { fatal: true }).decode(v); } catch (e) { /* kein Text */ }
          if (s !== null && !/[\u0000-\u0008\u000e-\u001f]/.test(s)) (s.match(/[\p{L}\p{N}]+/gu) || []).forEach(function (w) { words[w] = true; });
          else if (depth < 6) walk(v, depth + 1);
        });
      });
    })(b, 0);
    return Object.keys(words).filter(function (w) { return !/^[0-9A-F]{4,12}$/.test(w); });
  }

  /* files: Dateien aus der Auswahl. each({ name, strokes, words }) wird pro Seite aufgerufen und darf warten;
   * gibt each 'next' zurück, geht es mit dem nächsten Buch weiter, bei 'stop' ist Schluss. share: Anteil des Buchs an allen. -> { books, pages, strokes, errors: [Text] } */
  async function read(files, each) {
    var sum = { books: 0, pages: 0, strokes: 0, errors: [] }, seen = {}, stop = false;
    function fail(name, why) { var t = name + ': ' + why; if (sum.errors.indexOf(t) < 0) sum.errors.push(t); }
    async function open(blob, name, depth, share) {
      var list = await zipEntries(blob), pages = list.filter(function (e) { return /(^|\/)notes\/[^/]+$/.test(e.name) && e.size; });
      var inner = list.filter(function (e) { return /\.(goodnotes|zip)$/i.test(e.name) && !/(^|\/)(__MACOSX\/|\._)/.test(e.name); });
      if (!pages.length && !inner.length) {
        if (list.some(function (e) { return /index\.notes\.pb$/.test(e.name); })) { sum.books++; return; }
        throw new Error('keine GoodNotes-Datei');
      }
      if (pages.length) {
        sum.books++;
        for (var i = 0; i < pages.length && !stop; i++) {
          try {
            var raw = new Uint8Array(await (await zipRead(blob, pages[i])).arrayBuffer());
            var strokes = page(raw, function (why) { fail(name, why); });
            if (!strokes.length) continue;
            var twin = strokes.length + ':' + strokes[0][0] + ':' + strokes[strokes.length - 1][0];     // doppelt ausgewählte Seite
            if (seen[twin]) continue;
            seen[twin] = true;
            var other = list.filter(function (e) { return e.name === pages[i].name.replace(/notes\/([^/]+)$/, 'search/$1'); })[0], words = [];
            if (other && other.size) try { words = searchWords(new Uint8Array(await (await zipRead(blob, other)).arrayBuffer())); } catch (e) { /* nur eine Hilfe */ }
            sum.pages++; sum.strokes += strokes.length;
            var go = await each({ book: name, share: share, strokes: strokes, words: words });
            if (go === 'stop') stop = true;
            if (go === 'next') break;
          } catch (e) { fail(name, e.message); }
        }
      }
      if (depth < 3) for (var j = 0; j < inner.length && !stop; j++) await one(function (n) { return zipRead(blob, n); }.bind(null, inner[j]), inner[j].name.split('/').pop(), depth + 1, share / inner.length);
    }
    async function one(get, name, depth, share) {
      try { await open(await get(), name.replace(/\.(goodnotes|zip)$/i, ''), depth, share); } catch (e) { fail(name, e.message); }
    }
    for (var i = 0; i < files.length && !stop; i++) await one(async function (f) { return f; }.bind(null, files[i]), files[i].name, 0, 1 / files.length);
    return sum;
  }

  root.HWNotebook = { read: read, geometry: geometry, lz4: lz4, searchWords: searchWords };
})(typeof globalThis !== 'undefined' ? globalThis : this);
