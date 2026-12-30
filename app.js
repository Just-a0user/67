(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  /* ---------- Konstanten ---------- */
  var CHARS = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzÄÖÜäöüß0123456789.,!?-:;()"\'/&@+=%€');
  // Häufige Kombinationen, die man in einem Zug schreibt (freiwillig aufnehmen)
  var LIGATURES = ['ll', 'tt', 'ff', 'ss', 'mm', 'nn', 'ch', 'ck', 'sch', 'st', 'sp', 'qu', 'ei', 'ie', 'au', 'en', 'er', 'el', 'le', 'te', 'in', 'an', 'un', 'nd', 'ng', 'th'];

  // Hilfslinien im Schreibfeld, in Anteilen der Feldhöhe (= 1 em)
  var ASC = 0.2, XH = 0.45, BASE = 0.7, DESC = 0.9;
  var SPACE = 0.3;           // Breite eines Leerzeichens in em
  var EXPORT_EM = 240;       // Pixelhöhe der exportierten PNGs
  var STORE_G = 'hw67_glyphs_v1';
  var STORE_S = 'hw67_settings_v1';

  var DEFAULTS = {
    vary: 50, pen: 0.028, color: '#1b2a6b', round: 0, finger: false, words: [],
    size: 90, gnSize: 48, jitter: 50, spacing: 0.05, lineHeight: 0.85, unit: 'letter',
    join: true,
    text: 'Hallo Welt!\nSo sieht meine Handschrift aus. 0123456789'
  };

  /* ---------- Speicher ---------- */
  function load(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (e) { alert('Speichern im Browser ist fehlgeschlagen (Speicher voll oder gesperrt).'); }
  }

  var glyphs = sanitizeGlyphs(load(STORE_G, {}));
  var settings = Object.assign({}, DEFAULTS, { style: Object.keys(glyphs).length ? 'own' : 'script' }, load(STORE_S, {}));
  if (!Array.isArray(settings.words)) settings.words = [];
  // Zeichen, die Textprogramme automatisch einsetzen
  var REPLACE = { '„': '"', '“': '"', '”': '"', '‚': "'", '‘': "'", '’': "'", '–': '-', '—': '-', '…': '...', '\u00a0': ' ', '\t': ' ' };

  function num(v, d) { v = Number(v); return isFinite(v) ? v : d; }

  function sanitizeGlyphs(src) {
    var out = Object.create(null);
    if (!src || typeof src !== 'object') return out;
    Object.keys(src).forEach(function (ch) {
      if (!/^\S{1,24}$/.test(ch) || !Array.isArray(src[ch])) return;
      var list = [];
      src[ch].forEach(function (v) {
        if (!v || !Array.isArray(v.strokes)) return;
        var strokes = [];
        v.strokes.forEach(function (s) {
          if (!Array.isArray(s)) return;
          var pts = [];
          s.forEach(function (p) {
            if (Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])) {
              pts.push([Number(p[0]), Number(p[1]), isFinite(p[2]) ? Number(p[2]) : 0.5]);
            }
          });
          if (pts.length) strokes.push(pts);
        });
        if (strokes.length) {
          var one = { r: v.r, w: Math.max(0.03, num(v.w, 0.3)), strokes: strokes };
          if (v.nb) one.nb = true;                                  // aus einem Notizbuch geholt, nicht im Bogen geschrieben
          if (v.auto) one.auto = true;                              // von der App vorgeschlagen und vom Nutzer übernommen
          list.push(one);
        }
      });
      // Jede Variante gehört zu einer Runde; ältere Aufnahmen kennen noch keine
      var used = {};
      list.forEach(function (v) { if (Number.isInteger(v.r) && v.r >= 0 && v.r < 20 && !used[v.r]) used[v.r] = true; else v.r = null; });
      list.forEach(function (v) { if (v.r === null) { v.r = 0; while (used[v.r]) v.r++; used[v.r] = true; } });
      if (list.length) out[ch] = list;
    });
    return out;
  }

  /* ---------- Zeichnen ---------- */
  function pf(p) { return 0.55 + 0.9 * p; }   // Druck -> Breitenfaktor (0.5 => 1.0)

  // Punkte liegen in em-Einheiten (1 em = Höhe des Schreibfelds)
  function drawStrokes(ctx, strokes, ox, oy, size, color, pen, lwMul) {
    lwMul = lwMul || 1;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokes.forEach(function (s) {
      if (!s.length) return;
      if (s.length === 1) {
        ctx.beginPath();
        ctx.arc(ox + s[0][0] * size, oy + s[0][1] * size, Math.max(0.5, pen * size * pf(s[0][2]) * lwMul / 2), 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      for (var i = 1; i < s.length; i++) {
        var a = s[i - 1], b = s[i];
        ctx.lineWidth = Math.max(0.5, pen * size * pf((a[2] + b[2]) / 2) * lwMul);
        ctx.beginPath();
        ctx.moveTo(ox + a[0] * size, oy + a[1] * size);
        ctx.lineTo(ox + b[0] * size, oy + b[1] * size);
        ctx.stroke();
      }
    });
  }

  /* ======================================================
     1. SCHRIFT AUFNEHMEN
     ====================================================== */
  var WORDS = ['und', 'der', 'die', 'das', 'ist', 'ich', 'nicht', 'ein', 'mit', 'auf', 'für', 'von', 'wir', 'sie', 'zu', 'es', 'dass', 'auch'];
  var profile = null, profileFresh = false;

  // Was die App über die eigene Handschrift gelernt hat (null, solange nichts aufgenommen ist)
  function getProfile() {
    if (!profileFresh) {
      profile = HWStyle.learn(glyphs, HW_FONTS);
      if (profile) {
        var pr = [];
        Object.keys(glyphs).forEach(function (k) { glyphs[k].forEach(function (v) { v.strokes.forEach(function (st) { st.forEach(function (p) { pr.push(p[2]); }); }); }); });
        pr.sort(function (x, y) { return x - y; });
        profile.pressure = pf(pr[pr.length >> 1]);
        profile.derived = {};
      }
      profileFresh = true;
    }
    return profile;
  }

  function ownVariants(ch) {
    if (glyphs[ch]) return glyphs[ch];
    var p = getProfile();
    if (!p) return null;
    if (!(ch in p.derived)) p.derived[ch] = HWStyle.derive(ch, glyphs);
    return p.derived[ch];
  }

  function describe() {
    var p = getProfile();
    if (!p) return 'Noch nichts geschrieben. Schon mit ein paar Buchstaben passt sich der Rest an deine Schrift an.';
    var tilt = p.ownSlant > 0.12 ? 'nach rechts geneigt' : p.ownSlant < -0.12 ? 'nach links geneigt' : 'aufrecht';
    var link = !p.sawJoins ? 'Schreib ein paar Kombinationen oder Wörter, dann lernt die App auch, wie du verbindest'
      : p.connect > 0.7 ? 'du verbindest die Buchstaben' : p.connect < 0.25 ? 'du setzt zwischen Buchstaben ab' : 'du verbindest manche Buchstaben';
    return 'Erkannt: ' + (p.base === 'print' ? 'Druckschrift' : 'Schreibschrift') + ', ' + tilt + (!p.sawJoins ? '. ' : ', ') + link + '.';
  }

  var saveTimer = null;
  function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 500); }
  function saveNow() { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; save(STORE_G, glyphs); } }
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', function () { if (document.hidden) saveNow(); });

  function sheetSections() {
    function pick(re) { return CHARS.filter(function (c) { return re.test(c); }); }
    return [
      { title: 'Kleinbuchstaben', items: pick(/[a-zäöüß]/) },
      { title: 'Großbuchstaben', items: pick(/[A-ZÄÖÜ]/) },
      { title: 'Zahlen', items: pick(/[0-9]/) },
      { title: 'Satzzeichen', items: pick(/[^a-zäöüßA-ZÄÖÜ0-9]/) },
      { title: 'Kombinationen: so, wie du sie sonst auch schreibst', items: LIGATURES },
      { title: 'Häufige Wörter', items: WORDS },
      { title: 'Deine eigenen Wörter', items: customWords(), custom: true }
    ];
  }

  var sheet = HWSheet.create($('sheet'), {
    settings: settings,
    sections: sheetSections,
    get: function (key) { return glyphs[key]; },
    set: function (key, list) {
      var first = !Object.keys(glyphs).length;
      if (list.length) glyphs[key] = list; else delete glyphs[key];
      profileFresh = false;
      if (first && list.length) setSetting('style', 'own');     // wer schreibt, will seine Schrift auch benutzen
      saveSoon();
      sheetStatus();
    },
    removeWord: function (key) {
      settings.words = settings.words.filter(function (w) { return w !== key; });
      save(STORE_S, settings);
      sheet.build();
    },
    draw: function (ctx, strokes, size) { drawStrokes(ctx, strokes, 0, 0, size, settings.color, settings.pen, 1); }
  });

  function customWords() {
    var known = LIGATURES.concat(WORDS, CHARS), out = settings.words.slice();
    Object.keys(glyphs).forEach(function (k) { if (out.indexOf(k) < 0) out.push(k); });
    return out.filter(function (k) { return known.indexOf(k) < 0; });
  }

  function addWords(text) {
    var list = cleanText(text).split(/[^A-Za-zÀ-ÿ]+/).filter(function (w) { return w.length > 1 && w.length <= 14; });
    list.forEach(function (w) { if (settings.words.indexOf(w) < 0 && settings.words.length < 60) settings.words.push(w); });
    save(STORE_S, settings);
    sheet.build();
  }

  function rounds() {
    var n = 5;
    Object.keys(glyphs).forEach(function (k) { glyphs[k].forEach(function (v) { n = Math.max(n, v.r + 1); }); });
    return n;
  }

  function sheetStatus() {
    var done = CHARS.filter(function (c) { return (glyphs[c] || []).some(function (v) { return v.r === settings.round; }); }).length;
    var extra = Object.keys(glyphs).filter(function (k) { return Array.from(k).length > 1; }).length;
    $('progress').textContent = 'Runde ' + (settings.round + 1) + ': ' + done + ' von ' + CHARS.length + ' Zeichen, ' + extra + ' Kombinationen und Wörter';
    $('learned').textContent = describe();
    $('btnDraft').disabled = !Object.keys(glyphs).length;
    $('btnDropRound').hidden = !Object.keys(glyphs).some(function (k) { return glyphs[k].some(suggested); });
  }
  function suggested(v) { return v.auto && v.r === settings.round; }

  function refreshWrite() {
    closeDraft();
    if (settings.round >= rounds()) settings.round = 0;
    var sel = $('round');
    sel.textContent = '';
    for (var i = 0; i < rounds(); i++) sel.appendChild(new Option('Runde ' + (i + 1), i));
    sel.value = settings.round;
    sheet.build();
    sheet.setRound(settings.round);
    sheetStatus();
  }

  $('round').addEventListener('change', function () {
    settings.round = Number(this.value);
    save(STORE_S, settings);
    sheet.setRound(settings.round);
    sheetStatus();
  });
  $('btnUndo').addEventListener('click', function () { sheet.undo(); });
  $('btnAddWord').addEventListener('click', function () { addWords($('newWord').value); $('newWord').value = ''; });
  $('btnTextWords').addEventListener('click', function () { addWords(settings.text); });

  /* ---------- Neue Runde vorschlagen ---------- */
  var MAX_ROUNDS = 20;
  var draft = null;        // { r: Runde, items: { Zeichen: { from, seed, list, touched } } }

  // Vorlage sind nur echte Aufnahmen. Sonst entfernt sich jede Runde weiter von der eigenen Schrift.
  function originals(key) {
    var real = glyphs[key].filter(function (v) { return !v.auto; });
    return real.length ? real : glyphs[key];
  }
  function propose(key) {
    var from = originals(key);
    draft.items[key] = { from: from[Math.floor(Math.random() * from.length)], seed: Math.floor(Math.random() * 1e9) };
    render(key);
  }
  function render(key) {
    var e = draft.items[key], v = HWVary.vary(e.from.strokes, settings.vary / 100, e.seed);
    v.r = 0;
    e.list = [v];
    e.touched = false;
  }
  function draftStatus() {
    var keys = Object.keys(draft.items), n = keys.filter(function (k) { return draft.items[k].list.length; }).length;
    var mine = keys.filter(function (k) { return draft.items[k].touched; }).length;
    $('draftInfo').textContent = n + ' von ' + keys.length + ' werden übernommen' + (mine ? ', ' + mine + ' von dir geändert' : '');
    $('btnDraftOk').disabled = !n;
  }

  var draftSheet = HWSheet.create($('draftSheet'), {
    settings: settings,
    sections: function () {
      return sheetSections().map(function (s) { return { title: s.title, items: s.items.filter(function (k) { return draft.items[k]; }) }; });
    },
    get: function (key) { return draft.items[key].list; },
    set: function (key, list) { draft.items[key].list = list; draft.items[key].touched = true; draftStatus(); },
    reroll: function (key) { propose(key); draftStatus(); },
    draw: function (ctx, strokes, size) { drawStrokes(ctx, strokes, 0, 0, size, settings.color, settings.pen, 1); }
  });

  function closeDraft() {
    draft = null;
    $('draft').hidden = true;
    $('ownSheet').hidden = false;
    $('draftSheet').textContent = '';
  }

  // Selbst Geändertes bleibt beim Neuwürfeln und am Regler stehen
  function untouched() { return Object.keys(draft.items).filter(function (k) { return !draft.items[k].touched; }); }

  $('btnDraft').addEventListener('click', function () {
    var keys = Object.keys(glyphs), r = 0;
    if (!keys.length) return;
    while (keys.some(function (k) { return glyphs[k].some(function (v) { return v.r === r; }); })) r++;
    if (r >= MAX_ROUNDS) { alert('Mehr als ' + MAX_ROUNDS + ' Runden gehen nicht. Lösche zuerst eine vorgeschlagene Runde.'); return; }
    draft = { r: r, items: Object.create(null) };
    keys.forEach(propose);
    $('draftTitle').textContent = 'Vorschlag für Runde ' + (r + 1);
    $('draftAmount').value = settings.vary;
    $('ownSheet').hidden = true;
    $('draft').hidden = false;
    draftSheet.build();
    draftStatus();
    $('draft').scrollIntoView();
  });
  $('btnDraftAll').addEventListener('click', function () { var keys = untouched(); keys.forEach(propose); draftSheet.refresh(keys); });
  $('btnDraftUndo').addEventListener('click', function () { draftSheet.undo(); });
  $('draftAmount').addEventListener('input', function () {
    settings.vary = Number(this.value);
    save(STORE_S, settings);
    var keys = untouched();
    keys.forEach(render);
    draftSheet.refresh(keys);
  });
  $('btnDraftNo').addEventListener('click', function () {
    if (untouched().length < Object.keys(draft.items).length && !confirm('Vorschlag mit deinen Änderungen verwerfen?')) return;
    closeDraft();
    $('btnDraft').scrollIntoView({ block: 'center' });
  });
  $('btnDraftOk').addEventListener('click', function () {
    Object.keys(draft.items).forEach(function (k) {
      var v = draft.items[k].list[0];
      if (v) glyphs[k] = (glyphs[k] || []).concat({ r: draft.r, w: v.w, strokes: v.strokes, auto: true });
    });
    settings.round = draft.r;
    save(STORE_S, settings);
    save(STORE_G, glyphs);
    profileFresh = false;
    setSetting('style', 'own');
    refreshWrite();
    $('btnDraft').scrollIntoView({ block: 'center' });
  });
  $('btnDropRound').addEventListener('click', function () {
    if (!confirm('Die vorgeschlagenen Zeichen aus Runde ' + (settings.round + 1) + ' löschen?')) return;
    Object.keys(glyphs).forEach(function (k) {
      glyphs[k] = glyphs[k].filter(function (v) { return !suggested(v); });
      if (!glyphs[k].length) delete glyphs[k];
    });
    settings.round = 0;
    save(STORE_S, settings);
    save(STORE_G, glyphs);
    profileFresh = false;
    refreshWrite();
  });

  /* ---------- Handschrift aus Notizbüchern holen ---------- */
  var reader = null;

  function importNote(text, bad) { $('importInfo').textContent = text; $('importInfo').classList.toggle('error', !!bad); }
  function importBusy(on) {
    $('importPick').hidden = on;
    $('btnImportStop').hidden = !on;
    $('importBar').hidden = !on;
  }

  // Neues ersetzt früher Eingelesenes. Was im Bogen selbst geschrieben wurde, bleibt.
  function mergeImport(found) {
    var fresh = sanitizeGlyphs(found);
    Object.keys(fresh).forEach(function (k) {
      var own = (glyphs[k] || []).filter(function (v) { return !v.nb; }), used = {};
      own.forEach(function (v) { used[v.r] = true; });
      fresh[k].slice(0, Math.max(0, 5 - own.filter(function (v) { return !v.auto; }).length)).forEach(function (v) {
        v.r = 0; while (used[v.r]) v.r++;
        used[v.r] = true;
        own.push(v);
      });
      glyphs[k] = own;
    });
    profileFresh = false;
    save(STORE_G, glyphs);
    settings.round = 0;
    setSetting('style', 'own');
    refreshWrite();
  }

  function importDone(d) {
    var keys = Object.keys(d.glyphs), single = keys.filter(function (k) { return Array.from(k).length === 1; });
    var errors = d.sum.errors.slice(0, 3).join('. ');
    if (!d.sum.books) { importNote('Das hat nicht geklappt. ' + errors, true); return; }
    if (!d.sum.strokes) { importNote('In den Notizbüchern sind keine Stiftstriche. Reine PDFs und getippter Text helfen hier nicht. ' + errors, true); return; }
    if (single.length < 5) { importNote('Ich konnte zu wenig sicher lesen (' + d.words + ' Wörter). Nimm Notizbücher mit mehr Fließtext, oder schreib unten in die Kästchen.', true); return; }
    if (d.gap) settings.wordGap = d.gap;                 // so weit setzt du Wörter auseinander
    mergeImport(d.glyphs);
    var gaps = CHARS.filter(function (c) { return /[a-zäöüßA-ZÄÖÜ0-9]/.test(c) && !ownVariants(c); }), rest = gaps.length - 16;
    if (rest > 3) gaps = gaps.slice(0, 16).concat('und ' + rest + ' weitere');
    importNote('Fertig: ' + d.words + ' Wörter auf ' + d.sum.pages + (d.sum.pages === 1 ? ' Seite' : ' Seiten') + ' gelesen, daraus ' + single.length + ' Zeichen und ' + (keys.length - single.length) +
      ' Kombinationen und Wörter übernommen. ' + (gaps.length ? 'Nicht gefunden: ' + gaps.join(' ') + '. Die ergänzt die App passend, oder du schreibst sie unten selbst. ' : '') +
      'Schau unten kurz drüber: Ist etwas falsch, tippe auf × und schreib es neu.' + (errors ? ' Übersprungen: ' + errors + '.' : ''));
    $('btnImportUse').hidden = false;
  }

  $('fileNotebooks').addEventListener('change', function () {
    var files = Array.from(this.files);
    this.value = '';
    if (!files.length || reader) return;
    $('btnImportUse').hidden = true;
    importBusy(true);
    importNote('Wird vorbereitet …');
    reader = new Worker('import-worker.js');
    function over() { reader.terminate(); reader = null; importBusy(false); }
    reader.onmessage = function (e) {
      var m = e.data;
      if (m.step) importNote('„' + m.step.book + '“: Seite ' + m.step.pages + ', ' + m.step.words + ' Wörter gelesen, ' + m.step.found + ' verschiedene Zeichen gefunden');
      if (m.done) { over(); importDone(m.done); }
      if (m.error) { over(); importNote(m.error, true); }
    };
    reader.onerror = function (e) { e.preventDefault(); over(); importNote('Das Einlesen ist abgebrochen. Versuch es mit weniger Notizbüchern auf einmal.', true); };
    reader.postMessage({ files: files, combos: LIGATURES });
  });
  $('btnImportStop').addEventListener('click', function () { if (reader) { reader.postMessage({ stop: true }); importNote('Wird abgeschlossen …'); } });
  $('btnImportUse').addEventListener('click', function () { showTab('text'); });

  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }

  $('btnBackup').addEventListener('click', function () {
    download(new Blob([JSON.stringify({ version: 1, glyphs: glyphs })], { type: 'application/json' }), 'meine-handschrift.json');
  });
  $('fileRestore').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(reader.result);
        var g = sanitizeGlyphs(data && data.glyphs);
        var count = Object.keys(g).length;
        if (!count) { alert('In der Datei wurde keine Handschrift gefunden.'); return; }
        if (!confirm(count + ' Zeichen laden? Die aktuelle Handschrift wird ersetzt.')) return;
        glyphs = g;
        profileFresh = false;
        setSetting('style', 'own');
        save(STORE_G, glyphs);
        refreshWrite();
      } catch (err) { alert('Datei konnte nicht gelesen werden.'); }
    };
    reader.readAsText(f);
  });
  $('btnWipe').addEventListener('click', function () {
    if (!confirm('Wirklich die komplette Handschrift löschen?')) return;
    glyphs = Object.create(null);
    profileFresh = false;
    save(STORE_G, glyphs);
    setSetting('style', 'script');
    refreshWrite();
  });

  /* ======================================================
     2. TEXT & EXPORT
     ====================================================== */
  var seed = 1;
  var lastLayout = null;
  var parts = [];      // [{ name, blob, url }]

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function currentOpts() {
    return { jitter: settings.jitter / 100, spacing: settings.spacing, pen: settings.pen, color: settings.color };
  }

  function ownProfile() { return settings.style === 'own' ? getProfile() : null; }

  // Buchstabe aus einer eingebauten Handschrift. "hand" ist die Haltung für das ganze Wort.
  // In der eigenen Schrift wird er in Höhe, Breite und Neigung an die gelernte Hand angepasst.
  function makeBuiltin(ch, rnd, o, hand) {
    var me = ownProfile();
    var font = HW_FONTS[me ? me.base : settings.style] || HW_FONTS.script;
    var g = font[ch] || HW_FONTS.script[ch];
    if (!g) return null;
    var j = o.jitter;
    function r(a) { return (rnd() - 0.5) * 2 * a * j; }
    var sx = hand.scale * (1 + r(0.09)), sy = hand.scale * (1 + r(0.07)), slant = hand.slant + r(0.07), dy = r(0.012);
    var bend = r(0.02), ph = rnd() * 6.283;
    var adv = g[0] / 1000 * sx, minX = Infinity, maxX = -Infinity;
    function place(flat) {
      var out = [];
      for (var i = 0; i < flat.length; i += 2) {
        var x = flat[i] / 1000, h = BASE - flat[i + 1] / 1000;       // Höhe über der Grundlinie
        if (me) {
          var h2 = HWStyle.mapHeight(me, ch, h);
          x = (x - me.refSlant * h) * me.width + me.ownSlant * h2;
          h = h2;
        }
        h *= sy;
        x = x * sx + slant * h + bend * Math.sin(h * 9 + ph);
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        out.push([x, BASE - h + dy, 0.5]);
      }
      return out;
    }
    var body = g[1].map(place), marks = g[2].map(place).map(function (s) {
      var mx = r(0.025), my = r(0.025);                 // i-Punkte sitzen nie genau gleich
      return s.map(function (p) { return [p[0] + mx, p[1] + my, p[2]]; });
    });
    var right = Math.max(0.03, maxX);
    if (me) {                                           // wie eigene Buchstaben: links bündig, gelernter Abstand
      var e = HWStyle.edges(body, me.ownSlant);
      body.concat(marks).forEach(function (s) { s.forEach(function (p) { p[0] -= e[0]; }); });
      maxX -= e[0];
      right = e[1] - e[0];
      adv = right + ownSpacing(o, me);
    } else {
      adv += o.spacing - DEFAULTS.spacing;
    }
    return {
      ch: ch, body: body, marks: marks, strokes: body.concat(marks), builtin: true, chain: hand.chain,
      connect: me ? me.connect : (settings.style === 'print' ? 0 : null),
      w: Math.max(0.03, maxX), right: right, skew: me ? me.ownSlant : 0, lw: 1,
      adv: Math.max(0.03, adv + r(0.012))
    };
  }

  // Gelernter Abstand, der Regler verschiebt ihn nur noch. Ohne Vorbild: Schreibschrift geht nahtlos ineinander über.
  function ownSpacing(o, me) {
    var usual = me.spacing !== null ? me.spacing : (me.base === 'print' ? DEFAULTS.spacing : 0);
    return usual + o.spacing - DEFAULTS.spacing;
  }

  function finish(inst, rnd, o) {
    inst.strokes = inst.strokes.map(function (s) {
      return inst.builtin ? HWJoin.liven(s, rnd, o.jitter) : HWJoin.smooth(s, 0.014);
    });
    inst.x0 = Infinity; inst.x1 = -Infinity;
    inst.strokes.forEach(function (s) { s.forEach(function (p) { inst.x0 = Math.min(inst.x0, p[0]); inst.x1 = Math.max(inst.x1, p[0]); }); });
    return inst;
  }

  // Erzeugt eine zufällig leicht veränderte Kopie eines Buchstabens
  function makeInstance(ch, rnd, o, last, hand) {
    var me = ownProfile();
    var vs = me ? ownVariants(ch) : null;
    if (!vs || !vs.length) return makeBuiltin(ch, rnd, o, hand);
    var idx = Math.floor(rnd() * vs.length);
    if (vs.length > 1 && idx === last[ch]) idx = (idx + 1 + Math.floor(rnd() * (vs.length - 1))) % vs.length;
    last[ch] = idx;
    var v = vs[idx];
    var j = o.jitter;

    var rot = (rnd() - 0.5) * 2 * 0.10 * j;
    var sc = 1 + (rnd() - 0.5) * 2 * 0.08 * j;
    var dy = HWStyle.settle(ch, v.strokes, me) + (rnd() - 0.5) * 2 * 0.018 * j;
    var amp = 0.006 * j;
    var ph1 = rnd() * 6.283, ph2 = rnd() * 6.283;
    var cx = v.w / 2, cy = BASE;
    var cos = Math.cos(rot), sin = Math.sin(rot);

    var maxX = -Infinity;
    var out = v.strokes.map(function (s) {
      return s.map(function (p) {
        var X = (p[0] - cx) * sc, Y = (p[1] - cy) * sc;
        var rx = X * cos - Y * sin + cx;
        var ry = X * sin + Y * cos + cy + dy;
        rx += amp * Math.sin(ry * 14 + ph1);
        ry += amp * Math.sin(rx * 14 + ph2);
        if (rx > maxX) maxX = rx;
        return [rx, ry, p[2]];
      });
    });
    var e = HWStyle.edges(out, me.ownSlant), right = Math.max(0.03, e[1] - e[0]);
    out.forEach(function (s) { s.forEach(function (p) { p[0] -= e[0]; }); });
    return {
      ch: ch,
      strokes: out,
      w: Math.max(0.03, maxX - e[0]), right: right, skew: me.ownSlant,
      lw: (1 + (rnd() - 0.5) * 0.2 * j) / me.pressure,     // Dicke bestimmt der Regler, nicht der Grunddruck
      chain: hand.chain, connect: me.connect,
      adv: right + ownSpacing(o, me) + (rnd() - 0.5) * 0.03 * j
    };
  }

  function cleanText(text) {
    return Array.from(text.normalize('NFC').replace(/\r/g, '')).map(function (c) { return REPLACE[c] || c; }).join('');
  }

  function layout(text, o, maxW) {
    var rnd = mulberry32(seed);
    var last = {};
    var missing = {}, filled = {};
    var combos = ownProfile() ? Object.keys(glyphs).filter(function (k) { return Array.from(k).length > 1; }) : [];
    var lines = [];
    var line = [];
    var x = 0;
    var letters = [];
    var words = [];
    var tilt = 0, sink = 0;

    var me = ownProfile(), space = me && settings.wordGap ? Math.max(0.1, settings.wordGap - ownSpacing({ spacing: DEFAULTS.spacing }, me)) : SPACE;

    // Jede Zeile läuft minimal schief, wie auf unliniertem Papier
    function startLine() {
      x = 0;
      tilt = (rnd() - 0.5) * 0.008 * o.jitter;
      sink = (rnd() - 0.5) * 0.03 * o.jitter;
    }
    function newLine() { lines.push(line); line = []; startLine(); }
    startLine();

    text = cleanText(text);
    text.split('\n').forEach(function (para, pi) {
      if (pi > 0) newLine();
      para.split(/( +)/).forEach(function (tok) {
        if (!tok) return;
        if (/^ +$/.test(tok)) {
          for (var i = 0; i < tok.length; i++) {
            if (x > 0) x += space + (rnd() - 0.5) * 0.04 * o.jitter;
          }
          return;
        }
        var insts = [];
        var hand = {
          slant: (rnd() - 0.5) * 0.08 * o.jitter,
          scale: 1 + (rnd() - 0.5) * 0.08 * o.jitter,
          chain: 6 + Math.floor(rnd() * 9)          // nach so vielen Buchstaben setzt der Stift ab
        };
        HWJoin.tokenize(tok, function () { return true; }, combos).forEach(function (ch) {
          var inst = makeInstance(ch, rnd, o, last, hand);
          if (inst) insts.push(inst); else missing[ch] = true;
          if (inst && ownProfile() && !ownVariants(ch)) filled[ch] = true;
        });
        if (!insts.length) return;
        if (ownProfile()) {                             // Ziffern und Satzzeichen brauchen Luft, auch in Schreibschrift
          var tight = Math.max(0, DEFAULTS.spacing - ownSpacing({ spacing: DEFAULTS.spacing }, ownProfile()));
          insts.forEach(function (a, i) {
            var b = insts[i + 1];
            if (b && !(/[A-Za-zÀ-ÿ]$/.test(a.ch) && /^[A-Za-zÀ-ÿ]/.test(b.ch))) a.adv += tight;
          });
        }
        if (settings.join) insts = HWJoin.joinWord(insts);
        insts.forEach(function (i) { finish(i, rnd, o); });
        var wW = insts.reduce(function (s, i) { return s + i.adv; }, 0);
        if (x > 0 && x + wW > maxW) newLine();
        var wx = 0, items = [];
        insts.forEach(function (inst) {
          if (x > 0 && x + inst.w > maxW) newLine();
          var drift = sink + tilt * x;
          inst.strokes.forEach(function (s) { s.forEach(function (p) { p[1] += drift; }); });
          line.push({ inst: inst, x: x });
          letters.push(inst);
          items.push({ inst: inst, x: wx });
          x += inst.adv;
          wx += inst.adv;
        });
        words.push(items);
      });
    });
    lines.push(line);
    return { lines: lines, letters: letters, words: words, missing: Object.keys(missing), filled: Object.keys(filled) };
  }

  function renderPreview() {
    var cv = $('preview');
    var wrap = $('previewWrap');
    var cssW = Math.max(220, wrap.clientWidth || 600);
    var size = settings.size;
    var margin = Math.round(size * 0.25);
    var o = currentOpts();
    var L = layout(settings.text, o, (cssW - 2 * margin) / size);
    lastLayout = L;

    var lh = settings.lineHeight;
    var cssH = Math.ceil(margin * 2 + (L.lines.length - 1) * lh * size + size);
    var d = window.devicePixelRatio || 1;
    while (cssW * d * cssH * d > 1.6e7 && d > 1) d -= 0.5;
    cv.width = Math.round(cssW * d);
    cv.height = Math.round(cssH * d);
    cv.style.width = cssW + 'px';
    cv.style.height = cssH + 'px';
    var ctx = cv.getContext('2d');
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cssW, cssH);
    L.lines.forEach(function (ln, i) {
      var oy = margin + i * lh * size;
      ln.forEach(function (it) {
        drawStrokes(ctx, it.inst.strokes, margin + it.x * size, oy, size, o.color, o.pen, it.inst.lw);
      });
    });

    var warn = $('missing');
    if (L.missing.length) {
      warn.hidden = false;
      warn.textContent = 'Diese Zeichen gibt es nicht, sie werden übersprungen: ' + L.missing.join(' ');
    } else {
      warn.hidden = true;
    }
    var note = $('filled');
    note.hidden = !L.filled.length && !(settings.style === 'own' && !getProfile());
    note.textContent = L.filled.length
      ? 'Noch nicht von dir geschrieben, an deine Schrift angepasst ergänzt: ' + L.filled.join(' ')
      : 'Du hast noch nichts geschrieben. Bis dahin siehst du die eingebaute Schreibschrift.';
  }

  var previewTimer = null;
  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(function () {
      if (!$('viewText').hidden) renderPreview();
    }, 120);
  }

  /* ---------- Export ---------- */
  function partLabel(unit, items) {
    if (unit === 'letter') {
      var ch = items[0].inst.ch;
      return /^[A-Za-z0-9]+$/.test(ch) ? ch : 'u' + ch.codePointAt(0).toString(16);
    }
    var s = items.map(function (it) { return it.inst.ch; }).join('');
    s = s.replace(/[^A-Za-z0-9]/g, '_').slice(0, 20);
    return s || 'wort';
  }

  var PADX = 0.06, PADY = 0.04;   // Rand um jedes exportierte Teil, in em

  function renderUnit(items, o) {
    var EM = EXPORT_EM, padX = PADX, padY = PADY;
    var minX = Infinity, maxX = -Infinity;
    items.forEach(function (it) {
      minX = Math.min(minX, it.x + it.inst.x0);
      maxX = Math.max(maxX, it.x + it.inst.x1);
    });
    var cv = document.createElement('canvas');
    cv.width = Math.ceil((maxX - minX + 2 * padX) * EM);
    cv.height = Math.ceil((1 + 2 * padY) * EM);
    var ctx = cv.getContext('2d');
    items.forEach(function (it) {
      drawStrokes(ctx, it.inst.strokes, (it.x - minX + padX) * EM, padY * EM, EM, o.color, o.pen, it.inst.lw);
    });
    return new Promise(function (res) {
      cv.toBlob(res, 'image/png');
    });
  }

  function clearParts() {
    parts.forEach(function (p) { URL.revokeObjectURL(p.url); });
    parts = [];
    $('parts').innerHTML = '';
    $('partsActions').hidden = true;
  }

  async function buildParts() {
    if (!lastLayout) renderPreview();
    clearParts();
    var o = currentOpts();
    var unit = settings.unit;
    var units = unit === 'word'
      ? lastLayout.words
      : lastLayout.letters.map(function (inst) { return [{ inst: inst, x: 0 }]; });
    if (!units.length) { $('partsStatus').textContent = 'Nichts zu exportieren. Nimm zuerst Zeichen auf oder gib Text ein.'; return; }

    var btn = $('btnParts');
    btn.disabled = true;
    var box = $('parts');
    for (var i = 0; i < units.length; i++) {
      $('partsStatus').textContent = 'Erzeuge ' + (i + 1) + ' von ' + units.length + ' …';
      var blob = await renderUnit(units[i], o);
      var name = String(i + 1).padStart(3, '0') + '_' + partLabel(unit, units[i]) + '.png';
      var url = URL.createObjectURL(blob);
      parts.push({ name: name, blob: blob, url: url });

      var fig = document.createElement('figure');
      var img = document.createElement('img');
      img.src = url;
      img.alt = name;
      img.draggable = true;
      var cap = document.createElement('figcaption');
      cap.textContent = name;
      fig.appendChild(img);
      fig.appendChild(cap);
      box.appendChild(fig);
      if (i % 10 === 9) await new Promise(function (r) { setTimeout(r, 0); });
    }
    btn.disabled = false;
    $('partsStatus').textContent = units.length + ' Teile bereit.';
    $('partsActions').hidden = false;
  }

  async function downloadZip() {
    if (!parts.length) return;
    var files = [];
    for (var i = 0; i < parts.length; i++) {
      files.push({ name: parts[i].name, data: new Uint8Array(await parts[i].blob.arrayBuffer()) });
    }
    download(new Blob([makeZip(files)], { type: 'application/zip' }), 'handschrift-teile.zip');
  }

  async function shareParts() {
    if (!parts.length) return;
    var files = parts.map(function (p) { return new File([p.blob], p.name, { type: 'image/png' }); });
    if (navigator.canShare && navigator.canShare({ files: files }) && navigator.share) {
      try { await navigator.share({ files: files }); }
      catch (e) { /* abgebrochen */ }
    } else {
      alert('Teilen wird hier nicht unterstützt. Bitte die ZIP-Datei laden.');
    }
  }

  /* ---------- .goodnotes mit echter Tinte ---------- */
  var gnFile = null;   // zuletzt erzeugte Datei { blob, name }

  function rgb(hex) {
    return [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16) / 255; }).concat([1]);
  }

  // Ein Stift hat eine feste Dicke; nur aufgesetzte Punkte sind etwas kräftiger
  function inkWidth(inst, s, o, size) {
    if (inst.builtin) return o.pen * size * (s.length < 6 ? 1.4 : 1);
    var p = s.map(function (q) { return q[2]; }).sort(function (x, y) { return x - y; });
    return o.pen * size * inst.lw * pf(p[p.length >> 1]);
  }

  // Verteilt die Zeilen auf Seiten und liefert je Seite die Stiftstriche in Schreibreihenfolge
  function inkPages(L, o, size) {
    var P = globalThis.GN_PAGE, lh = settings.lineHeight * size, color = rgb(o.color);
    var perPage = Math.max(1, Math.floor((P.bottom - P.top - size) / lh) + 1);
    var pages = [];
    L.lines.forEach(function (ln, i) {
      var n = Math.floor(i / perPage), oy = P.top + (i % perPage) * lh;
      while (pages.length <= n) pages.push([]);
      ln.forEach(function (it) {
        var ox = P.left + it.x * size;
        it.inst.strokes.forEach(function (s) {
          pages[n].push({
            pts: s.map(function (p) { return [ox + p[0] * size, oy + p[1] * size]; }),
            width: inkWidth(it.inst, s, o, size), color: color
          });
        });
      });
    });
    while (pages.length > 1 && !pages[pages.length - 1].length) pages.pop();
    return pages;
  }

  async function pageThumbnail(strokes, color) {
    var P = globalThis.GN_PAGE, cv = document.createElement('canvas');
    cv.width = 386; cv.height = Math.round(386 * P.h / P.w);
    var ctx = cv.getContext('2d'), k = cv.width / P.w;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.scale(k, k);
    ctx.strokeStyle = color;
    ctx.lineCap = ctx.lineJoin = 'round';
    strokes.forEach(function (s) {
      ctx.lineWidth = Math.max(s.width, 1.5);
      ctx.beginPath();
      s.pts.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.stroke();
    });
    var blob = await new Promise(function (res) { cv.toBlob(res, 'image/jpeg', 0.85); });
    return new Uint8Array(await blob.arrayBuffer());
  }

  async function exportGoodnotes() {
    var status = $('gnStatus'), btn = $('btnGn');
    $('gnActions').hidden = true;
    gnFile = null;
    btn.disabled = true;
    try {
      var o = currentOpts(), P = globalThis.GN_PAGE, size = settings.gnSize;
      var pages = inkPages(layout(settings.text, o, (P.right - P.left) / size), o, size);
      var count = pages.reduce(function (n, p) { return n + p.length; }, 0);
      if (!count) { status.textContent = 'Nichts zu schreiben. Gib zuerst Text ein.'; return; }
      var title = settings.text.trim().split(/\s+/).slice(0, 5).join(' ').slice(0, 40) || 'Handschrift';
      var data = buildGoodnotes(title, pages, await pageThumbnail(pages[0], o.color));
      gnFile = { blob: new Blob([data], { type: 'application/octet-stream' }), name: 'handschrift.goodnotes' };
      status.textContent = 'Fertig: ' + count + ' Stiftstriche auf ' + pages.length + (pages.length === 1 ? ' Seite.' : ' Seiten.');
      $('gnActions').hidden = false;
    } catch (err) {
      status.textContent = 'Fehler: ' + (err && err.message ? err.message : err);
    } finally {
      btn.disabled = false;
    }
  }

  $('btnGn').addEventListener('click', exportGoodnotes);
  $('btnGnDownload').addEventListener('click', function () { if (gnFile) download(gnFile.blob, gnFile.name); });
  $('btnGnShare').addEventListener('click', async function () {
    if (!gnFile) return;
    var f = new File([gnFile.blob], gnFile.name, { type: 'application/octet-stream' });
    if (navigator.canShare && navigator.canShare({ files: [f] }) && navigator.share) {
      try { await navigator.share({ files: [f] }); } catch (e) { /* abgebrochen */ }
    } else {
      download(gnFile.blob, gnFile.name);
    }
  });

  $('btnParts').addEventListener('click', buildParts);
  $('btnZip').addEventListener('click', downloadZip);
  $('btnShare').addEventListener('click', shareParts);
  $('btnReroll').addEventListener('click', function () { seed = (Math.random() * 1e9) | 0; renderPreview(); });

  /* ---------- Einstellungen binden ---------- */
  function fmt(k, v) {
    if (k === 'pen') return (Math.round(v * 1000) / 1000).toString();
    if (k === 'jitter') return v + ' %';
    if (k === 'size') return v + ' px';
    if (k === 'gnSize') return v + ' pt';
    return (Math.round(v * 100) / 100).toString();
  }

  function showSetting(k) {
    document.querySelectorAll('[data-set="' + k + '"]').forEach(function (el) {
      if (el.type === 'checkbox') el.checked = !!settings[k]; else el.value = settings[k];
    });
    var out = document.querySelector('[data-val="' + k + '"]');
    if (out) out.textContent = fmt(k, settings[k]);
  }

  function setSetting(k, v) {
    settings[k] = v;
    save(STORE_S, settings);
    showSetting(k);
  }

  document.querySelectorAll('[data-set]').forEach(function (el) {
    var k = el.dataset.set;
    showSetting(k);
    el.addEventListener('input', function () {
      var v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? num(el.value, DEFAULTS[k]) : el.value;
      settings[k] = v;
      save(STORE_S, settings);
      var out = document.querySelector('[data-val="' + k + '"]');
      if (out) out.textContent = fmt(k, v);
      if (k === 'finger') $('sheet').classList.toggle('finger', v);
      schedulePreview();
    });
  });

  /* ---------- Tabs ---------- */
  var sheetWidth = 0;
  function showTab(which) {
    var w = which === 'write';
    $('viewWrite').hidden = !w;
    $('viewText').hidden = w;
    $('tabWrite').classList.toggle('active', w);
    $('tabText').classList.toggle('active', !w);
    sheetWidth = window.innerWidth;
    if (w) refreshWrite(); else renderPreview();
  }
  $('tabWrite').addEventListener('click', function () { showTab('write'); });
  $('tabText').addEventListener('click', function () { showTab('text'); });

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (!$('viewText').hidden) renderPreview();
      else if (window.innerWidth !== sheetWidth) refreshWrite();   // nur beim Drehen, nicht bei jeder Leiste
    }, 150);
  });

  /* ---------- Start ---------- */
  showTab('text');
})();
