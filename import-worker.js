/* Liest Notizbücher im Hintergrund, damit die Seite bedienbar bleibt.
 * Hinein: { files, combos } und { stop: true } · Heraus: { step }, { done } oder { error }
 */
/* global importScripts, HWNotebook, HWRecognize, HWExtract */
importScripts('join.js', 'style.js', 'notebook.js', 'recognize.js', 'extract.js');

var ENOUGH = 6000;       // so viele Wörter reichen, verteilt über alle Notizbücher
var stop = false;

async function get(path) {
  var r = await fetch(path);
  if (!r.ok) throw new Error('Die Leseerkennung konnte nicht geladen werden (' + r.status + ').');
  return r;
}

self.onmessage = async function (e) {
  if (e.data.stop) { stop = true; return; }
  try {
    var net = HWRecognize.load(await (await get('model/schrift.bin')).arrayBuffer());
    var lex = HWExtract.lexicon(await (await get('model/woerter.txt')).text());
    var x = HWExtract.create(net, lex, { combos: e.data.combos }), book = null, before = 0, pages = 0, last = 0;
    var tell = function (name) {
      var found = Object.keys(x.candidates).filter(function (k) { return Array.from(k).length === 1; }).length;
      self.postMessage({ step: { book: name, pages: pages, words: x.stats.words, found: found } });
    };
    var sum = await HWNotebook.read(e.data.files, async function (page) {
      if (page.book !== book) { book = page.book; before = x.stats.words; }
      pages++;
      await x.page(page.strokes, page.words, async function () {
        if (Date.now() - last > 200) { last = Date.now(); tell(page.book); await new Promise(function (ok) { setTimeout(ok, 0); }); }
        return !stop;
      });
      if (stop || x.stats.words >= ENOUGH) return 'stop';
      return x.stats.words - before >= Math.max(300, ENOUGH * page.share) ? 'next' : 'more';
    });
    self.postMessage({ done: { glyphs: x.finish(), gap: x.wordGap(), sum: sum, words: x.stats.words, lines: x.stats.lines } });
  } catch (err) { self.postMessage({ error: err.message || String(err) }); }
};
