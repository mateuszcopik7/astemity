/* Exploder - logika czysta: analiza klatki PNG i podzial pikseli na slowa
   albo litery. Bez DOM i bez Premiere. Ekran: explode-ui.js, wstawianie:
   host.jsx. */
(function (root) {
  'use strict';

  /* Kanal alfa klatki RGBA (ImageData.data): ile pikseli przezroczystych,
     polprzezroczystych i pelnych, ramka tego, co widac. Mowi, czy eksport
     klatki zachowal przezroczystosc. */
  function alphaStats(data, w, h) {
    var r = { clear: 0, partial: 0, solid: 0, box: null }, x, y, a, x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        a = data[(y * w + x) * 4 + 3];
        if (a === 0) { r.clear++; continue; }
        if (a === 255) r.solid++; else r.partial++;
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    if (x1 >= 0) r.box = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    return r;
  }

  // Prog podzialu. Piksel jest "tuszem" od tej alfy - slaba poswiata nie
  // skleja slow. Przerwa slowa: kolumny puste na co najmniej WORD_GAP
  // wysokosci linii. Kawalek niski jak kropka nad i (ponizej DOT wysokosci
  // najwyzszej linii) dolacza do najblizszej linii.
  var INK = 16, WORD_GAP = 0.2, DOT = 0.35;

  // Ciagi indeksow, dla ktorych has(i) - [start, end).
  function runs(n, has) {
    var out = [], i, from = -1;
    for (i = 0; i <= n; i++) {
      if (i < n && has(i)) { if (from < 0) from = i; }
      else if (from >= 0) { out.push([from, i]); from = -1; }
    }
    return out;
  }

  // Sasiednie ciagi o przerwie < gap sklejone w jeden.
  function joinRuns(list, gap) {
    return list.reduce(function (out, r) {
      var last = out[out.length - 1];
      if (last && r[0] - last[1] < gap) last[1] = r[1]; else out.push([r[0], r[1]]);
      return out;
    }, []);
  }

  // Granice ciec: srodek przerwy miedzy sasiadami, skraje do 0 i n.
  // Kazdy piksel trafia do dokladnie jednego kawalka.
  function cuts(list, n) {
    return list.map(function (r, i) {
      var a = i === 0 ? 0 : Math.ceil((list[i - 1][1] + r[0]) / 2);
      var b = i === list.length - 1 ? n : Math.ceil((r[1] + list[i + 1][0]) / 2);
      return [a, b];
    });
  }

  /* Podzial klatki RGBA na linie, a w liniach na slowa albo litery, po
     pustych wierszach i kolumnach. Litery stykajace sie pikselami daja
     jeden kawalek. Wynik: kawalki w kolejnosci czytania,
     { line, ink: ramka tuszu, cut: prostokat do wyciecia }. Prostokaty
     cut pokrywaja cala klatke bez nakladania. */
  function segment(data, w, h, unit) {
    var ink = function (x, y) { return data[(y * w + x) * 4 + 3] >= INK; };
    var rowHas = function (y0, y1) {
      return function (x) { for (var y = y0; y < y1; y++) if (ink(x, y)) return true; return false; };
    };
    var lines = runs(h, function (y) { for (var x = 0; x < w; x++) if (ink(x, y)) return true; return false; });
    if (!lines.length) return [];

    // Kropki i ogonki (i, j, z kropka, kreska nad o) dolaczone do sasiedniej linii.
    var tall = Math.max.apply(null, lines.map(function (r) { return r[1] - r[0]; }));
    var small = function (r) { return r[1] - r[0] < tall * DOT; };
    while (lines.length > 1) {
      var k = -1, i;
      for (i = 0; i < lines.length; i++) if (small(lines[i])) { k = i; break; }
      if (k < 0) break;
      var up = k > 0 ? lines[k][0] - lines[k - 1][1] : Infinity;
      var down = k < lines.length - 1 ? lines[k + 1][0] - lines[k][1] : Infinity;
      var j = up <= down ? k - 1 : k + 1;
      lines[Math.min(j, k)] = [Math.min(lines[j][0], lines[k][0]), Math.max(lines[j][1], lines[k][1])];
      lines.splice(Math.max(j, k), 1);
    }

    var lineCuts = cuts(lines, h), out = [];
    lines.forEach(function (ln, li) {
      var cols = runs(w, rowHas(ln[0], ln[1]));
      if (unit !== 'letters') cols = joinRuns(cols, Math.max(1, Math.round((ln[1] - ln[0]) * WORD_GAP)));
      var colCuts = cuts(cols, w);
      cols.forEach(function (c, ci) {
        var ys = runs(ln[1] - ln[0], function (dy) {
          for (var x = c[0]; x < c[1]; x++) if (ink(x, ln[0] + dy)) return true; return false;
        });
        var y0 = ln[0] + ys[0][0], y1 = ln[0] + ys[ys.length - 1][1];
        out.push({
          line: li,
          ink: { x: c[0], y: y0, w: c[1] - c[0], h: y1 - y0 },
          cut: { x: colCuts[ci][0], y: lineCuts[li][0], w: colCuts[ci][1] - colCuts[ci][0], h: lineCuts[li][1] - lineCuts[li][0] }
        });
      });
    });
    return out;
  }

  var api = { alphaStats: alphaStats, segment: segment };
  root.Explode = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(this);
