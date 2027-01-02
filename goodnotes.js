/* Schreibt .goodnotes-Notizbücher mit echter Tinte: jeder Strich ist ein GoodNotes-Stiftstrich,
 * den man radieren, mit dem Lasso verschieben und umfärben kann. Keine Bilder.
 *
 * Das Format ist nicht offiziell dokumentiert. Aufbau der Datensätze nach
 *   https://github.com/middleclicker/goodnotes-digitizer (rust/core/src/goodnotes.rs), MIT,
 *   Copyright (c) 2026 Middleclicker, dort portiert von gnnote
 *   https://github.com/jakubfabrici/notability-goodnotes (MIT).
 * Lizenztext: LICENSE-goodnotes-digitizer.md
 *
 * Alle Koordinaten sind "Canvas"-Einheiten: 132 pro Zoll, Ursprung oben links.
 */
(function (root) {
  'use strict';

  var CANVAS_PER_PT = 132 / 72;
  var PAGE_PT = { w: 595.28, h: 841.89 };         // A4
  var SCHEMA = 24;
  var ELEMENT_MAGIC = 5381;
  var DOC_CONSTANT = '5A53E89E-F4C2-4548-8DD3-E9DF9FB4592E';
  var PAGE_COLOUR = '0a2e122c0a140ddedd5d3f15dedd5d3f1ddedd5d3f250000803f12140d0000803f150000803f1d0000803f250000803f';

  /* ---------- Protobuf ---------- */
  function utf8(s) { return new TextEncoder().encode(s); }
  function cat(list) {
    var total = 0, pos = 0;
    list.forEach(function (b) { total += b.length; });
    var out = new Uint8Array(total);
    list.forEach(function (b) { out.set(b, pos); pos += b.length; });
    return out;
  }
  function varint(n) {
    var v = BigInt(n), out = [];
    while (v >= 0x80n) { out.push(Number(v & 0x7fn) | 0x80); v >>= 7n; }
    out.push(Number(v));
    return Uint8Array.from(out);
  }
  function key(f, w) { return varint(f * 8 + w); }
  function fVar(f, v) { return cat([key(f, 0), varint(v)]); }
  function fBytes(f, b) { return cat([key(f, 2), varint(b.length), b]); }
  function fMsg(f, parts) { return fBytes(f, cat(parts)); }
  function fStr(f, s) { return fBytes(f, utf8(s)); }
  function fNum(f, wire, size, x) {
    var dv = new DataView(new ArrayBuffer(size));
    if (size === 4) dv.setFloat32(0, x, true); else dv.setFloat64(0, x, true);
    return cat([key(f, wire), new Uint8Array(dv.buffer)]);
  }
  function fF32(f, x) { return fNum(f, 5, 4, x); }
  function fF64(f, x) { return fNum(f, 1, 8, x); }
  function records(list) {
    var out = [];
    list.forEach(function (r) { out.push(varint(r.length), r); });
    return cat(out);
  }
  function unhex(s) { return Uint8Array.from(s.match(/../g), function (h) { return parseInt(h, 16); }); }

  /* ---------- Kennungen ---------- */
  function rnd32() { return root.crypto.getRandomValues(new Uint32Array(1))[0]; }
  function uuid() {
    var b = root.crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = Array.from(b, function (x) { return x.toString(16).padStart(2, '0'); }).join('').toUpperCase();
    return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-');
  }
  function clock(version) { return cat([fVar(1, version), fVar(2, rnd32())]); }
  function reg(value) { return cat([value, fBytes(2, clock(1))]); }

  /* ---------- Strichgeometrie ---------- */
  // Dichte Punktfolge -> glatte Kette quadratischer Kurven durch die Mittelpunkte
  function toQuads(pts) {
    var p = [pts[0]];
    for (var i = 1; i < pts.length; i++) {
      var a = p[p.length - 1], b = pts[i], c = pts[i + 1];
      var far = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!c) { if (far > 1e-3) p.push(b); continue; }
      var turn = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
      if (far >= 1.1 || (turn < 0 && far > 0.05)) p.push(b);      // Umkehrpunkte immer behalten
    }
    if (p.length === 1) p.push([p[0][0] + 0.3, p[0][1]]);
    var quads = [];
    if (p.length === 2) {
      quads.push([(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2, p[1][0], p[1][1]]);
    }
    for (var k = 1; k < p.length - 1; k++) {
      var end = k === p.length - 2 ? p[k + 1] : [(p[k][0] + p[k + 1][0]) / 2, (p[k][1] + p[k + 1][1]) / 2];
      quads.push([p[k][0], p[k][1], end[0], end[1]]);
    }
    return { start: p[0], quads: quads };
  }

  // TPL-Abbild: tpl\0, Länge, Format, dann Breite, Segmentarten, Startpunkt, Kurven
  function encodeTpl(geo, width) {
    var fmt = utf8('vuA(v)A(S(uu))A(S(uuuu))vA(f)\0');
    var n = geo.quads.length;
    var size = 8 + fmt.length + 2 + 4 + 4 + 2 * (n + 1) + 4 + 8 + 4 + 16 * n + 2 + 4;
    var out = new Uint8Array(size), dv = new DataView(out.buffer), o = 0;
    function u16(v) { dv.setUint16(o, v, true); o += 2; }
    function u32(v) { dv.setUint32(o, v, true); o += 4; }
    function f32(v) { dv.setFloat32(o, v, true); o += 4; }
    out.set(utf8('tpl\0'), 0); o = 4;
    u32(size);
    out.set(fmt, o); o += fmt.length;
    u16(2); f32(width);
    u32(n + 1); u16(0);
    for (var i = 0; i < n; i++) u16(1);
    u32(1); f32(geo.start[0]); f32(geo.start[1]);
    u32(n);
    geo.quads.forEach(function (q) { q.forEach(f32); });
    u16(1); u32(0);
    return out;
  }

  // Apples LZ4-Rahmen, Blöcke zu 32 KiB, nur Literale (unkomprimiert, aber gültig)
  function appleLz4(data) {
    var out = [];
    for (var s = 0; s < data.length; s += 32768) {
      var chunk = data.subarray(s, s + 32768), n = chunk.length;
      var head = [Math.min(n, 15) << 4];
      if (n >= 15) {
        var rest = n - 15;
        while (rest >= 255) { head.push(255); rest -= 255; }
        head.push(rest);
      }
      var dv = new DataView(new ArrayBuffer(8));
      dv.setUint32(0, n, true);
      dv.setUint32(4, head.length + n, true);
      out.push(utf8('bv41'), new Uint8Array(dv.buffer), Uint8Array.from(head), chunk);
    }
    out.push(utf8('bv4$'));
    return cat(out);
  }

  function colour(c) {
    return cat(c.map(function (v, i) { return v > 0 ? fF32(i + 1, Math.min(1, v)) : new Uint8Array(0); }));
  }

  function strokeRecords(s, order, ids) {
    var element = uuid(), ck = clock(2);
    var meta = cat([
      fStr(1, element), fBytes(2, ck),
      fVar(8, ids.device), fVar(9, ++ids.element), fVar(14, ELEMENT_MAGIC), fVar(16, SCHEMA)
    ]);
    var widthPt = Math.max(0.3, s.width / CANVAS_PER_PT);
    var empty = new Uint8Array(0);
    var body = fMsg(7, [
      fStr(1, element),
      fBytes(2, appleLz4(encodeTpl(toQuads(s.pts), widthPt * 2))),     // gespeichert wird die doppelte Breite in pt
      fBytes(4, colour(s.color)),
      fBytes(6, empty),
      fMsg(7, [fMsg(1, [fVar(1, order), fVar(2, rnd32())])]),
      fBytes(9, empty),
      fBytes(15, ck),
      fBytes(20, empty),
      fVar(21, SCHEMA)
    ]);
    return [meta, body];
  }

  /* ---------- Papier ---------- */
  // Abstand der Linien in Canvas-Einheiten: liniert 8 mm, kariert 5 mm
  var PITCH = { lined: 8 * 132 / 25.4, squared: 5 * 132 / 25.4 };
  var RULE = [0.76, 0.81, 0.91];

  // Linien als [x1, y1, x2, y2]. Vorschau und PDF zeichnen dieselben.
  function paperLines(kind) {
    var d = PITCH[kind], w = PAGE_PT.w * CANVAS_PER_PT, h = PAGE_PT.h * CANVAS_PER_PT, out = [], k;
    if (!d) return out;
    for (k = kind === 'lined' ? 2 : 1; k * d < h - 2; k++) out.push([0, k * d, w, k * d]);
    if (kind === 'squared') for (k = 1; k * d < w - 2; k++) out.push([k * d, 0, k * d, h]);
    return out;
  }

  function paperPdf(w, h, kind) {
    var stream = 'q 1 1 1 rg 0 0 ' + w + ' ' + h + ' re f Q\n';
    var rules = paperLines(kind).map(function (l) {
      var p = l.map(function (v, i) { v /= CANVAS_PER_PT; return (i % 2 ? h - v : v).toFixed(2); });
      return p[0] + ' ' + p[1] + ' m ' + p[2] + ' ' + p[3] + ' l S\n';
    });
    if (rules.length) stream += 'q ' + RULE.join(' ') + ' RG 0.6 w\n' + rules.join('') + 'Q\n';
    var objs = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + w + ' ' + h + '] /Resources << /ProcSet [/PDF] >> /Contents 4 0 R >>',
      '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream'
    ];
    var out = '%PDF-1.4\n', offs = [];
    objs.forEach(function (o, i) { offs.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var xref = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
    offs.forEach(function (o) { out += String(o).padStart(10, '0') + ' 00000 n \n'; });
    out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
    return utf8(out);
  }

  /* ---------- Journal ---------- */
  function buildEvents(doc, title, pages, paper, template, ids) {
    var now = Date.now(), out = [];
    function event(entity, number, parts) { out.push(cat([fStr(1, entity), fMsg(number, parts)])); }
    function stamp() { return cat([fF64(10, now), fStr(11, uuid())]); }
    function pair(first) { return cat([fVar(first, ids.device), fVar(first + 1, ++ids.seq)]); }
    function trio(first) { return cat([pair(first), fVar(first + 2, SCHEMA)]); }
    var empty = new Uint8Array(0);

    event(doc, 30, [                                                   // Dokument
      fStr(1, doc), fBytes(2, reg(fStr(1, title))), fBytes(3, reg(fStr(1, DOC_CONSTANT))),
      fBytes(6, reg(fStr(1, 'P'))), fBytes(7, reg(fStr(1, DOC_CONSTANT))), fStr(9, 'auto'),
      stamp(), pair(13), fBytes(17, empty), fBytes(18, empty), fMsg(19, [fBytes(2, clock(1))]), fVar(20, SCHEMA)
    ]);
    event(paper.id, 6, [                                               // Papier-PDF
      fStr(1, paper.id), fStr(2, paper.id), fVar(5, paper.data.length), fStr(6, doc),
      stamp(), fMsg(12, [fVar(1, 1), fVar(2, 1)]), trio(14)
    ]);
    event(template, 2, [                                               // Seitenvorlage
      fStr(1, doc), fStr(2, template), fStr(4, paper.id), fVar(5, 1), fVar(6, 1),
      fMsg(8, [fF32(1, PAGE_PT.w * CANVAS_PER_PT), fF32(2, PAGE_PT.h * CANVAS_PER_PT)]),
      fStr(9, template + '_a4_1_1 - White'), stamp(),
      fMsg(12, [fBytes(2, clock(1))]), fMsg(13, [fBytes(2, clock(1))]), pair(15),
      fBytes(17, reg(fVar(1, 1))), fMsg(19, [fBytes(2, clock(1))]), fVar(21, SCHEMA)
    ]);
    pages.forEach(function (p, i) {
      var sort = '43' + (i + 1).toString(36).toUpperCase().padStart(4, '0');
      event(p.entity, 54, [
        fStr(1, doc), fStr(2, p.entity), fBytes(3, reg(fStr(1, template))), fBytes(4, reg(fStr(1, sort))),
        stamp(), trio(13), fBytes(17, reg(unhex(PAGE_COLOUR)))
      ]);
    });
    pages.forEach(function (p) {
      event(p.notes, 105, [fVar(1, 1), fStr(2, doc), fStr(4, p.notes), fStr(6, 'auto'), stamp(), trio(13)]);
    });
    event(doc, 10, [fStr(1, doc), fStr(2, pages[0].entity), fStr(3, 'PagingViewServiceUpdater:' + uuid()), stamp(), trio(13)]);
    pages.forEach(function (p) {
      if (p.content.length) event(p.notes, 102, [fStr(1, p.notes), stamp(), trio(13), fStr(16, doc)]);
    });
    return records(out);
  }

  // Seite und zugehörige Notiz unterscheiden sich nur in der letzten Stelle (Notiz = Seite + 1)
  function pageIds() {
    var base = uuid().slice(0, -1), d = rnd32() % 15;
    return { entity: base + d.toString(16).toUpperCase(), notes: base + (d + 1).toString(16).toUpperCase() };
  }

  /* pages: [[{ pts: [[x, y], ...], width, color: [r, g, b, a] }, ...], ...] in Canvas-Einheiten, Farben 0..1
     thumbnail: Uint8Array (JPEG), kind: 'blank', 'lined' oder 'squared' */
  function buildGoodnotes(title, pages, thumbnail, kind) {
    var ids = { device: (BigInt(rnd32() >>> 1) << 32n) | BigInt(rnd32()) | 1n, element: 0, seq: Date.now() };
    var doc = uuid(), template = uuid();
    var paper = { id: uuid(), data: paperPdf(PAGE_PT.w, PAGE_PT.h, kind) };
    var outs = pages.map(function (strokes) {
      var p = pageIds(), recs = [];
      strokes.forEach(function (s, i) { recs = recs.concat(strokeRecords(s, i + 1, ids)); });
      p.content = records(recs);
      return p;
    });
    var files = [
      { name: 'index.search.pb', data: new Uint8Array(0) },
      { name: 'index.notes.pb', data: records(outs.map(function (p) { return cat([fStr(1, p.notes), fStr(2, 'notes/' + p.notes)]); })) }
    ];
    outs.forEach(function (p) { files.push({ name: 'notes/' + p.notes, data: p.content }); });
    files.push(
      { name: 'index.events.pb', data: buildEvents(doc, title, outs, paper, template, ids) },
      { name: 'thumbnail.jpg', data: thumbnail },
      { name: 'index.attachments.pb', data: records([cat([fStr(1, paper.id), fStr(2, 'attachments/' + paper.id)])]) },
      { name: 'attachments/' + paper.id, data: paper.data },
      { name: 'schema.pb', data: fVar(1, SCHEMA) }
    );
    return root.makeZip(files);
  }

  var W = PAGE_PT.w * CANVAS_PER_PT, H = PAGE_PT.h * CANVAS_PER_PT;
  root.GN_PAGE = { w: W, h: H, left: 90, top: 90, right: W - 80, bottom: H - 90 };
  root.GN_PAPER = { pitch: PITCH, lines: paperLines, color: 'rgb(' + RULE.map(function (v) { return Math.round(v * 255); }).join(',') + ')' };
  root.buildGoodnotes = buildGoodnotes;
})(typeof globalThis !== 'undefined' ? globalThis : this);
