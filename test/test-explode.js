// node test/test-explode.js
var assert = require('assert');
var E = require('../js/explode.js');
var n = 0;
function t(name, fn) { fn(); n++; }

t('alfa: przezroczyste, pol, pelne, ramka', function () {
  var w = 4, h = 3, d = new Uint8ClampedArray(w * h * 4);
  d[(1 * w + 1) * 4 + 3] = 255; d[(2 * w + 2) * 4 + 3] = 128;
  var r = E.alphaStats(d, w, h);
  assert.deepStrictEqual([r.clear, r.partial, r.solid], [10, 1, 1]);
  assert.deepStrictEqual(r.box, { x: 1, y: 1, w: 2, h: 2 });
  assert.strictEqual(E.alphaStats(new Uint8ClampedArray(16), 2, 2).box, null);
});
// Maska z rysunku: '#' = pelny tusz, '.' = slaba poswiata (alfa 8), reszta pusta.
function mask(rows) {
  var w = rows[0].length, h = rows.length, d = new Uint8ClampedArray(w * h * 4);
  rows.forEach(function (r, y) {
    for (var x = 0; x < w; x++) d[(y * w + x) * 4 + 3] = r[x] === '#' ? 255 : r[x] === '.' ? 8 : 0;
  });
  return { d: d, w: w, h: h };
}
function inks(m, unit) {
  return E.segment(m.d, m.w, m.h, unit).map(function (p) { return [p.line, p.ink.x, p.ink.y, p.ink.w, p.ink.h]; });
}
var TWO_LINES = [
  '                    ',
  ' ## #  ###          ',
  ' ## #  ###   #  ##  ',
  ' ## #  ###   #  ##  ',
  ' ## #  ###   #  ##  ',
  '                    ',
  '                    ',
  '  #     #           ',
  '                    ',
  '  #  ## #  ##       ',
  '  #  ## #  ##       ',
  '  #  ## #  ##       ',
  '                    '
];

t('segment: pusta klatka', function () {
  var m = mask(['    ', '    ']);
  assert.deepStrictEqual(E.segment(m.d, m.w, m.h, 'words'), []);
});
t('segment: litery, kropki dolaczone do linii', function () {
  assert.deepStrictEqual(inks(mask(TWO_LINES), 'letters'), [
    [0, 1, 1, 2, 4], [0, 4, 1, 1, 4], [0, 7, 1, 3, 4], [0, 13, 2, 1, 3], [0, 16, 2, 2, 3],
    [1, 2, 7, 1, 5], [1, 5, 9, 2, 3], [1, 8, 7, 1, 5], [1, 11, 9, 2, 3]
  ]);
});
t('segment: slowa po przerwie >= 0.2 wysokosci linii', function () {
  // Linia 10 px: prog 2 px. Przerwa 1 px laczy litery, 2 px dzieli slowa.
  var row = '#.#..#..#', rows = [];
  for (var i = 0; i < 10; i++) rows.push(row.replace(/\./g, ' '));
  assert.deepStrictEqual(inks(mask(rows), 'words'), [[0, 0, 0, 3, 10], [0, 5, 0, 1, 10], [0, 8, 0, 1, 10]]);
  assert.strictEqual(inks(mask(rows), 'letters').length, 4);
});
t('segment: ciecia pokrywaja klatke bez nakladania', function () {
  var m = mask(TWO_LINES), seen = new Uint8Array(m.w * m.h);
  E.segment(m.d, m.w, m.h, 'letters').forEach(function (p) {
    for (var y = p.cut.y; y < p.cut.y + p.cut.h; y++)
      for (var x = p.cut.x; x < p.cut.x + p.cut.w; x++) seen[y * m.w + x]++;
  });
  // Kazdy wiersz linii pokryty w calosci; nic dwa razy.
  assert.ok(Array.prototype.every.call(seen, function (v) { return v <= 1; }));
  assert.strictEqual(Array.prototype.filter.call(seen, function (v) { return v === 1; }).length, m.w * m.h);
});
t('segment: slaba poswiata nie skleja slow, ale zostaje w cieciu', function () {
  var m = mask(['##....##', '##....##', '##....##']);
  var r = E.segment(m.d, m.w, m.h, 'words');
  assert.strictEqual(r.length, 2);
  assert.deepStrictEqual([r[0].cut.x, r[0].cut.w, r[1].cut.x, r[1].cut.w], [0, 4, 4, 4]);
});

console.log('test-explode: ' + n + ' OK');
