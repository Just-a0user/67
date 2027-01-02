/* Schreibbogen: alle Zeichen, Kombinationen und Wörter auf einer Seite.
 * Der Stift schreibt, der Finger scrollt, gespeichert wird nach jedem Strich von selbst.
 * Jede Runde ergibt eine weitere Variante pro Kästchen (Feld "r" der Variante).
 */
(function (root) {
  'use strict';

  var LINES = [[0.2, 1, '#e3e8f7'], [0.45, 1, '#cfd8f3'], [0.7, 2, '#9db1ee'], [0.9, 1, '#e3e8f7']];
  var EPS = 0.0022;       // so genau (em) bleiben gespeicherte Linien

  function r4(v) { return Math.round(v * 10000) / 10000; }

  /* api: { sections(), get(key) -> Varianten, set(key, Varianten), removeWord(key), draw(ctx, strokes, size), settings, reroll(key)?, cleared(key)? } */
  function create(box, api) {
    var cells = [], history = [], active = null, penDown = false, round = 0;

    function cellHeight() { return Math.max(96, Math.min(132, box.clientWidth / 5.5)); }
    function widthEm(key) {
      var n = Array.from(key).length;
      return n === 1 ? (/[A-ZÄÖÜmw@%&]/.test(key) ? 1 : 0.8) : Math.min(0.55 + 0.38 * n, (box.clientWidth - 4) / cellHeight());
    }

    // Merkt sich die Fassungen eines Zeichens vor der Änderung. Gilt auch nach Drehen und Rundenwechsel.
    function remember(key) {
      history.push({ key: key, round: round, list: (api.get(key) || []).slice() });
      if (history.length > 200) history.shift();
    }

    function paint(cell) {
      var ctx = cell.cv.getContext('2d'), d = cell.dpr, h = cell.h, w = cell.w;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      LINES.forEach(function (l) {
        ctx.strokeStyle = l[2]; ctx.lineWidth = l[1];
        ctx.beginPath(); ctx.moveTo(0, l[0] * h); ctx.lineTo(w, l[0] * h); ctx.stroke();
      });
      api.draw(ctx, cell.strokes, h);
      cell.el.classList.toggle('filled', cell.strokes.length > 0);
    }

    function read(cell) {
      var v = (api.get(cell.key) || []).filter(function (e) { return e.r === round; })[0];
      var ox = v ? Math.max(0.04, (cell.w / cell.h - v.w) / 2) : 0;
      cell.strokes = v ? v.strokes.map(function (s) {
        return root.HWJoin.smooth(s.map(function (p) { return [p[0] + ox, p[1], p[2]]; }), 0.014);
      }) : [];
    }

    function store(cell) {
      var list = (api.get(cell.key) || []).filter(function (e) { return e.r !== round; });
      if (cell.strokes.length) {
        var b = root.HWStyle.box(cell.strokes);
        list.push({
          r: round, w: r4(Math.max(0.03, b.x1 - b.x0)),
          strokes: cell.strokes.map(function (s) {
            return root.HWStyle.simplify(s, EPS).map(function (p) { return [r4(p[0] - b.x0), r4(p[1]), Math.round(p[2] * 100) / 100]; });
          })
        });
      }
      api.set(cell.key, list);
    }

    /* ---------- Stift ---------- */
    function add(e) {
      var c = active.cell, r = c.cv.getBoundingClientRect(), s = active.stroke;
      var x = (e.clientX - r.left) / r.height, y = (e.clientY - r.top) / r.height;
      var p = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5, last = s[s.length - 1];
      if (!last || Math.hypot(x - last[0], y - last[1]) >= 0.004) s.push([x, y, p]);
    }
    function writes(e) { return e.pointerType !== 'touch' || api.settings.finger; }

    function bind(cell) {
      var cv = cell.cv;
      cv.addEventListener('pointerdown', function (e) {
        if (!writes(e) || active || e.button > 0) return;
        penDown = true;
        e.preventDefault();
        try { cv.setPointerCapture(e.pointerId); } catch (err) { /* nicht überall möglich */ }
        active = { id: e.pointerId, cell: cell, stroke: [] };
        remember(cell.key);
        cell.strokes.push(active.stroke);
        add(e);
        paint(cell);
      });
      cv.addEventListener('pointermove', function (e) {
        if (!active || active.id !== e.pointerId || active.cell !== cell) return;
        e.preventDefault();
        var list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
        if (list.length) list.forEach(add); else add(e);
        paint(cell);
      });
      function end(e) {
        if (!active || active.id !== e.pointerId) return;
        active = null; penDown = false;
        paint(cell);
        store(cell);
      }
      cv.addEventListener('pointerup', end);
      cv.addEventListener('pointercancel', end);
      cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      // Finger darf scrollen, der Stift nicht: Safari meldet ihn hier als "stylus"
      ['touchstart', 'touchmove'].forEach(function (t) {
        cv.addEventListener(t, function (e) {
          var stylus = Array.prototype.some.call(e.changedTouches, function (c) { return c.touchType === 'stylus'; });
          if ((penDown || stylus) && e.cancelable) e.preventDefault();
        }, { passive: false });
      });
    }

    /* ---------- Aufbau ---------- */
    function makeCell(key, custom) {
      var el = document.createElement('div'), head = document.createElement('div'), name = document.createElement('b');
      var del = document.createElement('button'), cv = document.createElement('canvas');
      var h = Math.round(cellHeight()), w = Math.round(widthEm(key) * h), dpr = Math.min(root.devicePixelRatio || 1, 2);
      el.className = 'cell' + (custom ? ' custom' : '');
      el.dataset.key = key;
      name.textContent = key;
      del.type = 'button'; del.textContent = '×';
      del.setAttribute('aria-label', key + ' leeren');
      cv.width = w * dpr; cv.height = h * dpr;
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
      head.appendChild(name);
      if (api.reroll) {
        var dice = document.createElement('button');
        dice.type = 'button'; dice.className = 'reroll'; dice.textContent = '↻';
        dice.setAttribute('aria-label', key + ' neu vorschlagen');
        dice.addEventListener('click', function () { remember(key); api.reroll(key); refresh(cell); });
        head.appendChild(dice);
      }
      head.appendChild(del);
      el.appendChild(head); el.appendChild(cv);
      var cell = { key: key, el: el, cv: cv, w: w, h: h, dpr: dpr, strokes: [] };
      del.addEventListener('click', function () {
        if (!cell.strokes.length) { if (custom) api.removeWord(key); return; }
        remember(key);
        cell.strokes = [];
        paint(cell);
        store(cell);
        if (api.cleared) api.cleared(key);
      });
      bind(cell);
      return cell;
    }

    function refresh(cell) {
      read(cell);
      paint(cell);
    }

    function build() {
      box.textContent = '';
      box.classList.toggle('finger', !!api.settings.finger);
      cells = []; active = null; penDown = false;
      api.sections().forEach(function (sec) {
        if (!sec.items.length) return;
        var h = document.createElement('h3'), grid = document.createElement('div');
        h.textContent = sec.title;
        grid.className = 'cells';
        sec.items.forEach(function (key) {
          var cell = makeCell(key, sec.custom);
          read(cell);
          paint(cell);
          cells.push(cell);
          grid.appendChild(cell.el);
        });
        box.appendChild(h); box.appendChild(grid);
      });
    }

    return {
      build: build,
      repaint: function () { cells.forEach(paint); },
      setRound: function (r) {
        round = r;
        cells.forEach(function (c) { read(c); paint(c); });
      },
      refresh: function (keys) { cells.forEach(function (c) { if (keys.indexOf(c.key) >= 0) refresh(c); }); },
      undo: function () {
        var h = history.pop();
        if (!h) return null;
        api.set(h.key, h.list);
        cells.forEach(function (c) { if (c.key === h.key) refresh(c); });
        return h;
      },
      forget: function () { history = []; }
    };
  }

  root.HWSheet = { create: create };
})(typeof globalThis !== 'undefined' ? globalThis : this);
