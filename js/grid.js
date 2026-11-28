/* Logika gridu: propozycje rozstawienia N elementow w kadrze sekwencji,
   rozmieszczenie w polach (z kadrowaniem albo bez), przyciaganie przy edycji
   i presety. Czysta - bez DOM i Premiere. Dziala w panelu i w Node (testy).
   Wszystkie wymiary w pikselach sekwencji.

   Uklad = lista pol (slots), jedno na element, w kolejnosci elementow.
   Bez kadrowania element miesci sie w polu w pelnych proporcjach,
   z kadrowaniem wypelnia pole, a nadmiar jest przyciety. */
(function (root) {
  'use strict';

  var MAX = 12;
  var FULL = 7;               // do tylu elementow mozaika sprawdza wszystkie drzewa
  var MIN = 16;               // najmniejszy bok pola przy edycji
  var PIP_AREA = 0.07;        // okno w obrazie: czesc powierzchni kadru
  var TYPES = ['rows', 'cols', 'grid', 'hero', 'mosaic', 'pip'];
  var NAMES = { rows: 'Rzędy', cols: 'Kolumny', grid: 'Siatka', hero: 'Duży + małe',
                mosaic: 'Mozaika', pip: 'W obrazie' };

  function sum(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function area(r) { return r.w * r.h; }

  // Proporcja elementu z uwzglednieniem pikseli nie-kwadratowych.
  function aspect(it) { return it.w * (it.par || 1) / it.h; }

  // Wszystkie podzialy n na kolejne grupy: 5 -> [5], [4,1], [3,2], [3,1,1]...
  function splits(n) {
    var out = [];
    (function go(left, acc) {
      if (!left) { out.push(acc); return; }
      for (var k = left; k >= 1; k--) go(left - k, acc.concat([k]));
    })(n, []);
    return out;
  }

  // ---------------------------------------------------------------
  // Drzewa podzialu
  // ---------------------------------------------------------------
  /* Wezel H ustawia dzieci obok siebie (rowna wysokosc), V jedno pod drugim
     (rowna szerokosc). Lisc = 1, liscie w kolejnosci elementow, orientacje
     na kolejnych poziomach sie zmieniaja. Takie drzewo wypelnia swoj
     prostokat dokladnie, bez kadrowania. Rzedy, kolumny, "duzy + male"
     i mozaika to rozne drzewa. Zapis: "V(H(...)H(..))". */
  // Zapis drzewa liczony raz - drzewa sa trzymane w pamieci podrecznej.
  function str(t) {
    if (t === 1) return '.';
    if (t.k === undefined) t.k = t.o + '(' + t.c.map(str).join('') + ')';
    return t.k;
  }

  function parse(s) {
    var i = 0;
    function node() {
      var ch = s[i++], c = [];
      if (ch === '.') return 1;
      if ((ch !== 'H' && ch !== 'V') || s[i++] !== '(') throw 0;
      while (s[i] !== ')') {
        if (i >= s.length) throw 0;
        var k = node();
        if (k !== 1 && k.o === ch) throw 0;
        c.push(k);
      }
      i++;
      if (c.length < 2) throw 0;
      return { o: ch, c: c };
    }
    try { var t = node(); return i === s.length ? t : null; } catch (e) { return null; }
  }

  function leaves(t) { return t === 1 ? 1 : sum(t.c.map(leaves)); }
  function other(o) { return o === 'H' ? 'V' : 'H'; }

  // Drzewa o n lisciach i korzeniu o, najwyzej depth poziomow wezlow.
  var cache = {};
  function trees(n, o, depth) {
    if (n === 1) return [1];
    var id = n + o + depth;
    if (cache[id]) return cache[id];
    var out = [];
    if (depth >= 1) {
      splits(n).forEach(function (parts) {
        if (parts.length < 2) return;
        var opts = parts.map(function (k) { return trees(k, other(o), depth - 1); });
        (function go(i, acc) {
          if (i === parts.length) { out.push({ o: o, c: acc }); return; }
          opts[i].forEach(function (t) { go(i + 1, acc.concat([t])); });
        })(0, []);
      });
    }
    return (cache[id] = out);
  }

  // Rowne linie: 7 w 3 liniach -> [3, 2, 2]. Drzewo o korzeniu o.
  function even(k, o) {
    var out = [];
    for (var lines = 2; lines <= k; lines++) {
      var c = [], left = k;
      for (var i = lines; i > 0; i--) { c.push(Math.ceil(left / i)); left -= c[c.length - 1]; }
      out.push({ o: o, c: c.map(function (x) {
        return x === 1 ? 1 : { o: other(o), c: new Array(x + 1).join('1').split('').map(Number) };
      }) });
    }
    return out;
  }

  /* Zestaw drzew do sprawdzenia. Powyzej FULL wszystkich jest za duzo
     (n=12: 5 mln), wtedy: rzedy i kolumny, "duzy + male" z rzedow/kolumn
     i mozaika z dwoch blokow o rownych liniach. */
  var candCache = {};
  function candidates(n) {
    if (n === 1) return [];
    if (candCache[n]) return candCache[n];
    var out = [];
    ['V', 'H'].forEach(function (o) {
      if (n <= FULL) { out = out.concat(trees(n, o, n)); return; }
      out = out.concat(trees(n, o, 2));
      trees(n - 1, other(o), 2).forEach(function (t) {
        out.push({ o: o, c: [1, t] }, { o: o, c: [t, 1] });
      });
      for (var k = 2; k <= n - 2; k++) {
        even(k, other(o)).forEach(function (a) {
          even(n - k, other(o)).forEach(function (b) {
            if (a.c.length !== b.c.length) out.push({ o: o, c: [a, b], mosaic: true });
          });
        });
      }
    });
    return (candCache[n] = out);
  }

  /* Szerokosc wezla jest liniowa wzgledem wysokosci: w = A*h + B
     (B to odstepy). Dla lisca A = proporcja, B = 0. */
  function measure(t, asp, at, gap) {
    if (t === 1) return { A: asp[at], B: 0, n: 1 };
    var c = t.c, kids = new Array(c.length), n = 0, g = gap * (c.length - 1), sa = 0, sb = 0, i, m, h = t.o === 'H';
    for (i = 0; i < c.length; i++) {
      m = kids[i] = measure(c[i], asp, at + n, gap);
      n += m.n;
      if (h) { sa += m.A; sb += m.B; } else { sa += 1 / m.A; sb += m.B / m.A; }
    }
    if (h) return { o: t.o, A: sa, B: sb + g, n: n, kids: kids };
    return { o: t.o, A: 1 / sa, B: (sb - g) / sa, n: n, kids: kids };
  }

  function assign(m, x, y, w, h, gap, out) {
    m.w = w;
    m.h = h;
    if (!m.kids) { out.push({ x: x, y: y, w: w, h: h }); return w >= 1 && h >= 1; }
    for (var i = 0, k, d; i < m.kids.length; i++) {
      k = m.kids[i];
      if (m.o === 'H') {
        d = k.A * h + k.B;
        if (!assign(k, x, y, d, h, gap, out)) return false;
        x += d + gap;
      } else {
        d = (w - k.B) / k.A;
        if (!assign(k, x, y, w, d, gap, out)) return false;
        y += d + gap;
      }
    }
    return true;
  }

  // Drzewo w prostokacie W x H, wysrodkowane, przesuniete o off (margines).
  // null = nie miesci sie.
  function fitTree(t, asp, W, H, gap, off) {
    var m = measure(t, asp, 0, gap), o = off || 0;
    var h = Math.min(H, (W - m.B) / m.A), w = m.A * h + m.B, out = [];
    if (!(h > 0 && w > 0)) return null;
    if (!assign(m, o + (W - w) / 2, o + (H - h) / 2, w, h, gap, out)) return null;
    return { m: m, rects: out };
  }

  function balance(values) {
    if (values.length < 2) return 1;
    return Math.min.apply(null, values) / Math.max.apply(null, values);
  }

  var HERO_SIDE = { H0: 'z prawej', H1: 'z lewej', V0: 'pod spodem', V1: 'nad nim' };

  /* Typ drzewa i jego ocena (bez pokrycia kadru).
     Duzy + male: dwa dzieci korzenia, lisc na brzegu co najmniej 2x wiekszy
     od kazdego innego pola. Rzedy/kolumny: korzen z rzedow samych lisci -
     kara za rzedy bardzo roznej wysokosci. Reszta to mozaika. */
  function classify(t, fit) {
    var kids = t.c, m = fit.m, rects = fit.rects;
    if (kids.every(function (k) { return k === 1; })) {
      return { type: t.o === 'H' ? 'rows' : 'cols', label: t.o === 'H' ? '1 rząd' : '1 kolumna', fit: 1 };
    }
    if (kids.length === 2 && (kids[0] === 1 || kids[1] === 1)) {
      var main = kids[0] === 1 ? 0 : rects.length - 1, big = area(rects[main]);
      var rest = rects.filter(function (r, i) { return i !== main; }).map(area);
      if (rest.every(function (a) { return a * 2 <= big; })) {
        var small = kids[main ? 0 : 1];
        var how = small.c.every(function (x) { return x === 1; }) ? String(rest.length)
          : small.c.map(leaves).join('+');
        return { type: 'hero', main: main, fit: balance(rest),
                 label: 'Duży, ' + how + ' ' + HERO_SIDE[t.o + (main ? 1 : 0)] };
      }
    }
    if (kids.every(function (k) { return k === 1 || k.c.every(function (x) { return x === 1; }); })) {
      var rows = t.o === 'V', sizes = m.kids.map(function (k) { return rows ? k.h : k.w; });
      return { type: rows ? 'rows' : 'cols', fit: Math.pow(balance(sizes), 2),
               label: (rows ? 'Rzędy ' : 'Kolumny ') + kids.map(leaves).join(' + ') };
    }
    return { type: 'mosaic', fit: balance(rects.map(area)),
             label: 'Mozaika ' + kids.map(leaves).join(t.o === 'H' ? ' | ' : ' / ') };
  }

  // Stare klucze: "rows:3-2" = rzedy 3 i 2, "cols:2-3" = kolumny.
  function treeOf(key) {
    var p = key.split(':');
    if (p[0] === 't') return parse(p[1] || '');
    var counts = (p[1] || '').split('-').map(Number), o = p[0] === 'rows' ? 'V' : 'H';
    if (counts.some(function (c) { return !(c >= 1); })) return null;
    var line = function (c) { return c === 1 ? 1 : { o: other(o), c: new Array(c + 1).join('1').split('').map(Number) }; };
    return counts.length === 1 ? line(counts[0]) : { o: o, c: counts.map(line) };
  }

  // ---------------------------------------------------------------
  // Siatka i obraz w obrazie
  // ---------------------------------------------------------------
  // Liczby elementow w rzedach siatki: 5 przy 3 kolumnach -> [3, 2].
  function gridRows(n, c) {
    var out = [];
    for (; n > 0; n -= c) out.push(Math.min(c, n));
    return out;
  }

  /* c kolumn z komorkami o jednej proporcji (srednia elementow),
     niepelny ostatni rzad wysrodkowany. Pola = komorki. */
  function cells(asp, c, W, H, gap) {
    var n = asp.length, rws = Math.ceil(n / c);
    var A = Math.exp(sum(asp.map(Math.log)) / n);
    var fw = W - gap * (c - 1), fh = H - gap * (rws - 1);
    if (fw <= 0 || fh <= 0) return null;
    var cw = Math.min(fw / c, fh / rws * A), ch = cw / A;
    var bw = cw * c + gap * (c - 1), bh = ch * rws + gap * (rws - 1);
    var x0 = (W - bw) / 2, y0 = (H - bh) / 2, out = [];
    for (var i = 0; i < n; i++) {
      var row = Math.floor(i / c), col = i % c;
      var inRow = Math.min(c, n - row * c), shift = (c - inRow) * (cw + gap) / 2;
      out.push({ x: x0 + shift + col * (cw + gap), y: y0 + row * (ch + gap), w: cw, h: ch });
    }
    return out;
  }

  var PIP = { br: 'prawy dół', bl: 'lewy dół', tr: 'prawa góra', tl: 'lewa góra',
              b: 'dół', t: 'góra', r: 'prawa', l: 'lewa' };

  /* Element 1 na caly kadr (bez marginesu), reszta jako okna przy brzegu.
     Okna maja rowna powierzchnie; z kadrowaniem - proporcje kadru.
     Rogi ukladaja okna w stos pionowy, najwyzej 3. */
  function pip(asp, where, frame, m, gap, crop) {
    var k = asp.length - 1, fa = frame.w / frame.h, A = PIP_AREA * frame.w * frame.h;
    var corner = where.length === 2, vert = corner || where === 'r' || where === 'l';
    if (k < 1 || (corner && k > 3)) return null;
    var size = asp.slice(1).map(function (a) {
      var r = crop ? fa : a;
      return { w: Math.sqrt(A * r), h: Math.sqrt(A / r) };
    });
    var W = frame.w - 2 * m, H = frame.h - 2 * m;
    var along = sum(size.map(function (s) { return vert ? s.h : s.w; })) + gap * (k - 1);
    var cross = Math.max.apply(null, size.map(function (s) { return vert ? s.w : s.h; }));
    var f = Math.min(1, ((vert ? H : W) - gap * (k - 1)) / (along - gap * (k - 1)), (vert ? W : H) / 2 / cross);
    if (!(f > 0)) return null;
    size = size.map(function (s) { return { w: s.w * f, h: s.h * f }; });
    along = sum(size.map(function (s) { return vert ? s.h : s.w; })) + gap * (k - 1);
    var right = /r/.test(where), bottom = /b/.test(where), out = [{ x: 0, y: 0, w: frame.w, h: frame.h }];
    var pos = vert ? (corner ? (bottom ? frame.h - m : m) : (frame.h - along) / 2)
                   : (frame.w - along) / 2;
    size.forEach(function (s) {
      var r = { w: s.w, h: s.h };
      if (vert) {
        r.x = right ? frame.w - m - s.w : m;
        if (corner && bottom) { r.y = pos - s.h; pos -= s.h + gap; }
        else { r.y = pos; pos += s.h + gap; }
      } else {
        r.y = bottom ? frame.h - m - s.h : m;
        r.x = pos;
        pos += s.w + gap;
      }
      out.push(r);
    });
    return out;
  }

  // ---------------------------------------------------------------
  // Rozmieszczenie elementu w polu
  // ---------------------------------------------------------------
  /* Wynik: rect = widoczna czesc w kadrze, x/y = srodek calego elementu
     (Pozycja w efekcie Ruch), scale w %, crop w % zrodla (L, G, P, D).
     pan (-1..1) przesuwa kadr: -1 = widac lewy/gorny brzeg. */
  function place(it, s, crop, pan) {
    var sw = it.w * (it.par || 1), sh = it.h;
    var k = crop ? Math.max(s.w / sw, s.h / sh) : Math.min(s.w / sw, s.h / sh);
    var dw = sw * k, dh = sh * k;
    if (!crop) {
      var r = { x: s.x + (s.w - dw) / 2, y: s.y + (s.h - dh) / 2, w: dw, h: dh };
      return { rect: r, full: r, x: r.x + dw / 2, y: r.y + dh / 2, scale: k * 100, crop: null };
    }
    var ex = dw - s.w, ey = dh - s.h;
    var l = ex * (1 + clamp((pan && pan.x) || 0, -1, 1)) / 2;
    var t = ey * (1 + clamp((pan && pan.y) || 0, -1, 1)) / 2;
    var pct = function (v, d) { var p = v / d * 100; return p < 1e-4 ? 0 : p; };
    return {
      rect: { x: s.x, y: s.y, w: s.w, h: s.h },
      full: { x: s.x - l, y: s.y - t, w: dw, h: dh },
      x: s.x - l + dw / 2, y: s.y - t + dh / 2, scale: k * 100,
      crop: { l: pct(l, dw), t: pct(t, dh), r: pct(ex - l, dw), b: pct(ey - t, dh) },
      excess: { x: ex, y: ey }
    };
  }

  // Wartosci dla efektu Ruch: srodek w px sekwencji i skala w % (bez kadrowania).
  function motion(item, rect) {
    var p = place(item, rect, false);
    return { x: p.x, y: p.y, scale: p.scale };
  }

  // ---------------------------------------------------------------
  // Uklady
  // ---------------------------------------------------------------
  /* Ocena: ile kadru zajmuja elementy x kara wlasciwa dla typu.
     Pola drzew sa wypelnione dokladnie, wiec pokrycie liczy sie z pol. */
  function finish(key, type, label, slots, fit, items, frame, opts, exact) {
    var rects = exact ? slots : slots.map(function (s, i) { return place(items[i], s, !!opts.crop).rect; });
    var fa = frame.w * frame.h, cover = 0;
    for (var i = 0; i < rects.length; i++) cover += rects[i].w * rects[i].h;
    cover /= fa;
    return { key: key, type: type, label: label, slots: slots,
             score: type === 'pip' ? cover - area(rects[0]) / fa : cover * fit };
  }

  function ctx(items, frame, opts) {
    var m = opts.margin || 0;
    return { items: items, frame: frame, opts: opts, m: m, gap: opts.gap || 0,
             W: frame.w - 2 * m, H: frame.h - 2 * m, asp: items.map(aspect) };
  }

  function offset(c) {
    return function (q) { return { x: q.x + c.m, y: q.y + c.m, w: q.w, h: q.h }; };
  }

  function layoutTree(c, t) {
    var fit = fitTree(t, c.asp, c.W, c.H, c.gap, c.m);
    if (!fit) return null;
    var cls = classify(t, fit);
    // Poza pelnym przegladem mozaika tylko z wlasnego zestawu (reszta to przypadkowe drzewa).
    if (cls.type === 'mosaic' && c.items.length > FULL && !t.mosaic) return null;
    var l = finish('t:' + str(t), cls.type, cls.label, fit.rects, cls.fit,
                   c.items, c.frame, c.opts, true);
    if (cls.main !== undefined) l.main = cls.main;
    return l;
  }

  function layoutOther(c, type, arg) {
    var n = c.items.length, slots;
    if (type === 'grid') {
      if (!(arg >= 2 && arg <= n)) return null;
      slots = cells(c.asp, arg, c.W, c.H, c.gap);
      return slots && finish('grid:' + arg, 'grid', 'Siatka ' + gridRows(n, arg).join(' + '),
                             slots.map(offset(c)), 1, c.items, c.frame, c.opts);
    }
    if (type === 'pip') {
      if (!PIP[arg] || n < 2) return null;
      slots = pip(c.asp, arg, c.frame, c.m, c.gap, !!c.opts.crop);
      return slots && finish('pip:' + arg, 'pip', 'W obrazie, ' + PIP[arg], slots, 1, c.items, c.frame, c.opts);
    }
    if (type === 'one' && n === 1) {
      return finish('one', 'rows', '1 element', fitTree(1, c.asp, c.W, c.H, 0, c.m).rects,
                    1, c.items, c.frame, c.opts, true);
    }
    return null;
  }

  function usable(items, frame, opts) {
    var m = opts.margin || 0;
    return items.length >= 1 && items.length <= MAX && frame.w - 2 * m > 0 && frame.h - 2 * m > 0;
  }

  // Jeden uklad po kluczu ("t:V(H(..)H(..))", "rows:3-2", "grid:3", "pip:br", "one").
  function layout(items, frame, opts, key) {
    if (!usable(items, frame, opts)) return null;
    var c = ctx(items, frame, opts), p = String(key).split(':');
    if (p[0] === 'grid' || p[0] === 'pip' || p[0] === 'one') {
      return layoutOther(c, p[0], p[0] === 'grid' ? Number(p[1]) : p[1]);
    }
    var t = treeOf(key);
    if (!t || t === 1 || leaves(t) !== items.length) return null;
    return layoutTree(c, t);
  }

  // Remis w granicach bledu obliczen to remis.
  function byScore(a, b) {
    var d = b.score - a.score;
    return Math.abs(d) < 1e-9 ? 0 : d;
  }

  // Odcisk geometrii: zbior pol bez kolejnosci, z dokladnoscia do 4 px.
  function sig(l) {
    var out = [], i, q, r = function (v) { return Math.round(v / 4 + 1e-6); };
    for (i = 0; i < l.slots.length; i++) {
      q = l.slots[i];
      out.push(r(q.x) + ',' + r(q.y) + ',' + r(q.w) + ',' + r(q.h));
    }
    return out.sort().join('|');
  }

  // Odcisk bez kolejnosci pol z tych samych zaokraglen co sig: suma i xor
  // skrotow pol. Rozne geometrie moga sie zderzyc - rozstrzyga pelny sig.
  function quickSig(l) {
    var sumH = 0, xorH = 0, i, q, h, r = function (v) { return Math.round(v / 4 + 1e-6); };
    for (i = 0; i < l.slots.length; i++) {
      q = l.slots[i];
      h = (Math.imul(r(q.x), 73856093) ^ Math.imul(r(q.y), 19349663) ^
           Math.imul(r(q.w), 83492791) ^ Math.imul(r(q.h), 50331653)) >>> 0;
      sumH += h;
      xorH ^= h;
    }
    return sumH + ':' + (xorH >>> 0) + ':' + l.slots.length;
  }

  // Ten sam podzial w innej kolejnosci (3+2 i 2+3, duzy z lewej i z prawej).
  function family(l) {
    if (l.key.slice(0, 2) !== 't:') return l.key;
    var canon = function (t) {
      return t === 1 ? '.' : t.o + '(' + t.c.map(canon).sort().join('') + ')';
    };
    return l.type + canon(parse(l.key.slice(2)));
  }

  /* Wszystkie uklady od najlepszego, bez powtorzonych geometrii.
     Liczone raz - filtr typow tylko wybiera z tej listy. */
  function analyze(items, frame, opts) {
    if (!usable(items, frame, opts)) return [];
    var c = ctx(items, frame, opts), n = items.length, all = [], seen = {};
    if (n === 1) all.push(layoutOther(c, 'one'));
    candidates(n).forEach(function (t) {
      var l = layoutTree(c, t);
      if (l) all.push(l);
    });
    for (var k = 2; k <= n; k++) all.push(layoutOther(c, 'grid', k));
    Object.keys(PIP).forEach(function (w) { all.push(layoutOther(c, 'pip', w)); });
    // Sortowanie stabilne: przy remisie wygrywa kolejnosc powyzej (rzedy przed kolumnami).
    // Duplikaty geometrii: szybki odcisk liczbowy, pelny sig tylko przy zgodnosci.
    return all.filter(Boolean).sort(byScore).filter(function (l) {
      var h = quickSig(l), same = seen[h], s, i;
      if (!same) { seen[h] = [l]; return true; }
      s = sig(l);
      for (i = 0; i < same.length; i++) {
        if (typeof same[i] !== 'string') same[i] = sig(same[i]);
        if (same[i] === s) return false;
      }
      same.push(s);
      return true;
    });
  }

  // Powtorzona nazwa (inna geometria) dostaje numer: "Mozaika 3 | 2 (2)".
  function numbered(list) {
    var n = {};
    return list.map(function (l) {
      n[l.label] = (n[l.label] || 0) + 1;
      if (n[l.label] === 1) return l;
      var c = {};
      for (var k in l) c[k] = l[k];
      c.label = l.label + ' (' + n[l.label] + ')';
      return c;
    });
  }

  /* Z listy analyze: jeden typ (do limit sztuk) albo wszystkie - najlepszy
     z kazdego typu + reszta wg oceny (najwyzej PER_TYPE z typu; obraz
     w obrazie raz - jego ocena nie jest porownywalna z reszta),
     z permutacji tego samego podzialu tylko najlepsza. */
  var PER_TYPE = { rows: 2, cols: 2, grid: 2, hero: 2, mosaic: 2, pip: 1 };
  function pick(all, type, limit) {
    var one = type && type !== 'all', seen = {}, per = {}, out = [];
    limit = limit || (one ? 12 : 8);
    if (one) return numbered(all.filter(function (l) { return l.type === type; }).slice(0, limit));
    all = all.filter(function (l) {
      var f = family(l);
      if (seen[f] || seen[l.label]) return false;
      return (seen[f] = seen[l.label] = true);
    });
    TYPES.forEach(function (t) {
      var best = all.filter(function (l) { return l.type === t; })[0];
      if (best) { out.push(best); per[t] = 1; }
    });
    all.forEach(function (l) {
      if (out.length < limit && out.indexOf(l) < 0 && (per[l.type] || 0) < PER_TYPE[l.type]) {
        out.push(l);
        per[l.type] = (per[l.type] || 0) + 1;
      }
    });
    return out.sort(byScore);
  }

  function suggest(items, frame, opts, limit) {
    return pick(analyze(items, frame, opts), opts.type, limit);
  }

  // Ile propozycji ma kazdy typ - do filtra.
  function counts(all) {
    var out = {};
    TYPES.forEach(function (t) { out[t] = Math.min(12, all.filter(function (l) { return l.type === t; }).length); });
    return out;
  }

  // ---------------------------------------------------------------
  // Edycja
  // ---------------------------------------------------------------
  /* Linie przyciagania: brzegi, srodek i margines kadru, brzegi i srodki
     innych pol oraz linie w odleglosci odstepu od nich. */
  function guides(frame, others, margin, gap) {
    var g = { x: [0, margin, frame.w / 2, frame.w - margin, frame.w],
              y: [0, margin, frame.h / 2, frame.h - margin, frame.h] };
    others.forEach(function (r) {
      g.x.push(r.x, r.x + r.w / 2, r.x + r.w, r.x - gap, r.x + r.w + gap);
      g.y.push(r.y, r.y + r.h / 2, r.y + r.h, r.y - gap, r.y + r.h + gap);
    });
    return g;
  }

  /* Siatka pomocnicza do recznego ukladania: cols x rows komorek w kadrze
     bez marginesu, miedzy komorkami odstep - jak kolumny w edytorach stron.
     Linie = poczatki i konce komorek, wiec pole przyciagniete do siatki
     zostawia miedzy soba rowny odstep. */
  function snapCells(frame, margin, gap, cols, rows) {
    var band = function (size, n) {
      var inner = size - 2 * margin, g = n > 1 ? Math.min(gap, inner / (n - 1) / 2) : 0,
          c = (inner - (n - 1) * g) / n, out = [], i;
      for (i = 0; i < n; i++) out.push({ a: margin + i * (c + g), b: margin + i * (c + g) + c });
      return out;
    };
    var cx = band(frame.w, cols), cy = band(frame.h, rows), lines = function (list) {
      var out = [];
      list.forEach(function (c) { out.push(c.a, c.b); });
      return out;
    };
    return { cols: cx, rows: cy, x: lines(cx), y: lines(cy) };
  }

  // Pole na komorkach: lewa krawedz do najblizszego poczatku kolumny, prawa
  // do najblizszego konca nie wczesniej niz ona (min. jedna komorka).
  function fitCells(r, c) {
    var span = function (a, b, list) {
      var i = 0, j, k;
      for (k = 1; k < list.length; k++) if (Math.abs(list[k].a - a) < Math.abs(list[i].a - a)) i = k;
      j = i;
      for (k = i + 1; k < list.length; k++) if (Math.abs(list[k].b - b) < Math.abs(list[j].b - b)) j = k;
      return [list[i].a, list[j].b];
    };
    var sx = span(r.x, r.x + r.w, c.cols), sy = span(r.y, r.y + r.h, c.rows);
    return { x: sx[0], y: sy[0], w: sx[1] - sx[0], h: sy[1] - sy[0] };
  }

  // Najblizsza linia dla ktoregokolwiek z punktow. { d, line } albo null.
  function nearest(points, lines, tol) {
    var best = null;
    points.forEach(function (p) {
      lines.forEach(function (l) {
        var d = l - p;
        if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, line: l };
      });
    });
    return best;
  }

  function snapMove(r, g, tol) {
    var sx = nearest([r.x, r.x + r.w / 2, r.x + r.w], g.x, tol);
    var sy = nearest([r.y, r.y + r.h / 2, r.y + r.h], g.y, tol);
    return {
      rect: { x: r.x + (sx ? sx.d : 0), y: r.y + (sy ? sy.d : 0), w: r.w, h: r.h },
      lines: { x: sx && sx.line, y: sy && sy.line }
    };
  }

  /* Skalowanie za naroznik ('nw', 'ne', 'sw', 'se'), przeciwny stoi w miejscu.
     lock = stale proporcje (bez kadrowania). p = kursor w px sekwencji. */
  function resize(r, corner, p, lock, g, tol) {
    var west = corner[1] === 'w', north = corner[0] === 'n';
    var ax = west ? r.x + r.w : r.x, ay = north ? r.y + r.h : r.y;
    var dx = west ? -1 : 1, dy = north ? -1 : 1, lines = { x: null, y: null };
    var sx = g && nearest([p.x], g.x, tol), sy = g && nearest([p.y], g.y, tol);
    var w = Math.max(MIN, (p.x + (sx ? sx.d : 0) - ax) * dx);
    var h = Math.max(MIN, (p.y + (sy ? sy.d : 0) - ay) * dy);
    if (lock) {
      var a = r.w / r.h, rawW = Math.max(MIN, (p.x - ax) * dx), rawH = Math.max(MIN, (p.y - ay) * dy);
      if (rawW / r.w >= rawH / r.h) { h = w / a; if (sx) lines.x = sx.line; }
      else { w = h * a; if (sy) lines.y = sy.line; }
      if (h < MIN) { h = MIN; w = h * a; }
      if (w < MIN) { w = MIN; h = w / a; }
    } else {
      if (sx) lines.x = sx.line;
      if (sy) lines.y = sy.line;
    }
    return { rect: { x: west ? ax - w : ax, y: north ? ay - h : ay, w: w, h: h }, lines: lines };
  }

  // Przesuniecie kadru o d px sekwencji (przeciaganie obrazu wewnatrz pola).
  function panBy(start, excess, dx, dy) {
    var f = function (v, ex, d) { return ex > 0.5 ? clamp(v - d * 2 / ex, -1, 1) : 0; };
    return { x: f(start.x || 0, excess.x, dx), y: f(start.y || 0, excess.y, dy) };
  }

  // Pole w skali s wokol srodka (pole liczbowe Skala bez kadrowania).
  function scaleAround(r, s) {
    var cx = r.x + r.w / 2, cy = r.y + r.h / 2, w = r.w * s, h = r.h * s;
    return { x: cx - w / 2, y: cy - h / 2, w: w, h: h };
  }

  // ---------------------------------------------------------------
  // Rozsuniecie: jednorazowo wiekszy (albo mniejszy) odstep miedzy polami
  // ---------------------------------------------------------------
  /* Dziala na kazdym ukladzie, tez na presecie i recznym - bez znajomosci
     drzewa. Dla osi X: pole i lezy na prawo od j, gdy nie zachodza na siebie
     w poziomie, a zachodza w pionie (ten sam pas). Krok pola = najdluzszy
     lancuch takich sasiadow po lewej, pole jedzie o dx * krok - kazda
     szczelina miedzy sasiadami rosnie o dx. Potem kazdy pas (pola spiete
     zachodzeniem w pionie) wraca na swoj srodek: rzedy zostaja wysrodkowane,
     tez krotszy ostatni rzad siatki. Os Y tak samo. Gdy calosc wyjdzie poza
     kadr bez marginesu - zmniejszenie wokol srodka kadru, zeby sie zmiescila. */
  var SPREAD_EPS = 0.5;       // px - styk dwoch pol to jeszcze nie zachodzenie

  function overlap(a0, a1, b0, b1) { return Math.min(a1, b1) - Math.max(a0, b0) > SPREAD_EPS; }

  function spreadAxis(rects, d, X) {
    var n = rects.length, a = X ? 'x' : 'y', s = X ? 'w' : 'h', b = X ? 'y' : 'x', t = X ? 'h' : 'w';
    var order = rects.map(function (r, i) { return i; }).sort(function (i, j) { return rects[i][a] - rects[j][a]; });
    var step = new Array(n), out = rects.map(function (r) { return { x: r.x, y: r.y, w: r.w, h: r.h }; });
    var i, j, k, p, q, band, seen = new Array(n), stack, lo0, hi0, lo1, hi1, shift;
    if (!d) return out;
    var cross = function (i, j) { return overlap(rects[i][b], rects[i][b] + rects[i][t], rects[j][b], rects[j][b] + rects[j][t]); };
    for (k = 0; k < n; k++) {
      i = order[k];
      step[i] = 0;
      for (q = 0; q < k; q++) {
        j = order[q];
        if (rects[j][a] + rects[j][s] <= rects[i][a] + SPREAD_EPS && cross(i, j)) step[i] = Math.max(step[i], step[j] + 1);
      }
    }
    for (i = 0; i < n; i++) out[i][a] = rects[i][a] + d * step[i];
    // Pasy: skladowe spojne grafu "zachodza w poprzek osi"; kazdy wraca na swoj srodek.
    for (i = 0; i < n; i++) {
      if (seen[i]) continue;
      band = []; stack = [i]; seen[i] = true;
      while (stack.length) {
        p = stack.pop(); band.push(p);
        for (j = 0; j < n; j++) if (!seen[j] && cross(p, j)) { seen[j] = true; stack.push(j); }
      }
      lo0 = Infinity; hi0 = -Infinity; lo1 = Infinity; hi1 = -Infinity;
      band.forEach(function (m) {
        lo0 = Math.min(lo0, rects[m][a]); hi0 = Math.max(hi0, rects[m][a] + rects[m][s]);
        lo1 = Math.min(lo1, out[m][a]); hi1 = Math.max(hi1, out[m][a] + out[m][s]);
      });
      shift = (lo0 + hi0) / 2 - (lo1 + hi1) / 2;
      band.forEach(function (m) { out[m][a] += shift; });
    }
    return out;
  }

  function bounds(list) {
    var o = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    list.forEach(function (r) {
      o.x0 = Math.min(o.x0, r.x); o.y0 = Math.min(o.y0, r.y);
      o.x1 = Math.max(o.x1, r.x + r.w); o.y1 = Math.max(o.y1, r.y + r.h);
    });
    return o;
  }

  /* Osie liczone niezaleznie od pierwotnych pol (kazda zmienia tylko swoja
     wspolrzedna). Miejsce: kadr bez marginesu, a gdy uklad juz wczesniej
     z niego wystawal - tyle, ile zajmowal. Wieksze = zmniejszenie wokol
     srodka, wystajace bokiem = dosuniecie do srodka. */
  function spread(slots, frame, margin, dx, dy) {
    var X = spreadAxis(slots, dx || 0, true), Y = spreadAxis(slots, dy || 0, false);
    var out = slots.map(function (r, i) { return { x: X[i].x, y: Y[i].y, w: r.w, h: r.h }; });
    if (!frame || !out.length || (!dx && !dy)) return out;
    var m = margin || 0, b0 = bounds(slots), b = bounds(out), k, cx, cy, sx = 0, sy = 0;
    var room = { x0: Math.min(m, b0.x0), y0: Math.min(m, b0.y0),
                 x1: Math.max(frame.w - m, b0.x1), y1: Math.max(frame.h - m, b0.y1) };
    k = Math.min(1, (room.x1 - room.x0) / (b.x1 - b.x0), (room.y1 - room.y0) / (b.y1 - b.y0));
    if (k < 1 - 1e-9) {
      cx = (b.x0 + b.x1) / 2; cy = (b.y0 + b.y1) / 2;
      out = out.map(function (r) { return { x: cx + (r.x - cx) * k, y: cy + (r.y - cy) * k, w: r.w * k, h: r.h * k }; });
      b = bounds(out);
    }
    if (b.x0 < room.x0) sx = room.x0 - b.x0; else if (b.x1 > room.x1) sx = room.x1 - b.x1;
    if (b.y0 < room.y0) sy = room.y0 - b.y0; else if (b.y1 > room.y1) sy = room.y1 - b.y1;
    if (!sx && !sy) return out;
    return out.map(function (r) { return { x: r.x + sx, y: r.y + sy, w: r.w, h: r.h }; });
  }

  // ---------------------------------------------------------------
  // Presety: pola w ulamkach kadru, wiec pasuja do kazdego rozmiaru sekwencji
  // ---------------------------------------------------------------
  function r5(v) { return Math.round(v * 1e5) / 1e5; }

  function toPreset(name, frame, slots, pans, crop) {
    return {
      name: name, count: slots.length, crop: !!crop, frame: { w: frame.w, h: frame.h },
      slots: slots.map(function (s) {
        return { x: r5(s.x / frame.w), y: r5(s.y / frame.h), w: r5(s.w / frame.w), h: r5(s.h / frame.h) };
      }),
      pans: slots.map(function (s, i) {
        var p = pans[i];
        return { x: r5((p && p.x) || 0), y: r5((p && p.y) || 0) };
      })
    };
  }

  function fromPreset(p, frame) {
    return p.slots.map(function (s) {
      return { x: s.x * frame.w, y: s.y * frame.h, w: s.w * frame.w, h: s.h * frame.h };
    });
  }

  // Plik presetow: odrzuca uszkodzone wpisy zamiast wywracac panel.
  function validPreset(p) {
    var num = function (v) { return typeof v === 'number' && isFinite(v); };
    return !!p && typeof p.name === 'string' && p.name.length > 0 &&
      Array.isArray(p.slots) && p.slots.length >= 1 && p.slots.length <= MAX && p.count === p.slots.length &&
      p.slots.every(function (s) { return s && num(s.x) && num(s.y) && num(s.w) && num(s.h) && s.w > 0 && s.h > 0; });
  }

  // ---------------------------------------------------------------
  // Uklad z osi: Ruch i Przyciecie klipu ulozonego recznie w Premiere
  // ---------------------------------------------------------------
  /* pose = { pos: [x, y], scale, scaleW, anchor: [x, y] | null, rot, crop: [l, t, r, b] | null }
     prosto z Premiere. Pozycja i punkt zaczepienia bywaja znormalizowane
     (<= 2) albo w px - ta sama regula co przy zapisie w host.jsx.
     Wynik: pole = widoczna czesc w px sekwencji, pan jak w place(),
     cropped = klip ma niezerowe Przyciecie. null + error = nie da sie. */
  function fromPose(it, pose, frame) {
    var par = it.par || 1, sw = it.w * par, sh = it.h, notes = [];
    var pos = pose.pos, a = pose.anchor, c = pose.crop || [0, 0, 0, 0];
    var ky = pose.scale / 100, kx = (pose.scaleW === undefined || pose.scaleW === null ? pose.scale : pose.scaleW) / 100;
    if (!(ky > 0 && kx > 0)) return { error: 'skala 0' };
    var norm = function (v) { return Math.abs(v[0]) <= 2 && Math.abs(v[1]) <= 2; };
    var px = norm(pos) ? pos[0] * frame.w : pos[0], py = norm(pos) ? pos[1] * frame.h : pos[1];
    var ax = sw / 2, ay = sh / 2;
    if (a) {
      if (norm(a) && it.w > 4 && it.h > 4) { ax = a[0] * sw; ay = a[1] * sh; }
      else { ax = a[0] * par; ay = a[1]; }
    }
    var full = { x: px - ax * kx, y: py - ay * ky, w: sw * kx, h: sh * ky };
    var l = clamp(c[0] || 0, 0, 100), t = clamp(c[1] || 0, 0, 100);
    var r = clamp(c[2] || 0, 0, 100), b = clamp(c[3] || 0, 0, 100);
    var slot = { x: full.x + full.w * l / 100, y: full.y + full.h * t / 100,
                 w: full.w * (100 - l - r) / 100, h: full.h * (100 - t - b) / 100 };
    if (!(slot.w >= 1 && slot.h >= 1)) return { error: 'Przycięcie zakrywa cały obraz' };
    if (Math.abs(kx / ky - 1) > 0.005) notes.push('różne skale szerokości i wysokości - proporcje wzięte z pola');
    if (pose.rot && Math.abs(pose.rot) > 0.01) notes.push('obrót ' + Math.round(pose.rot * 10) / 10 + ' st. pominięty');
    var side = function (p, q) { return p + q > 0.01 ? (p - q) / (p + q) : 0; };
    return { slot: slot, full: full, pan: { x: side(l, r), y: side(t, b) },
             cropped: l + t + r + b > 0.01, notes: notes };
  }

  /* Kolejnosc czytania: rzedami z gory na dol, w rzedzie od lewej.
     Pole wchodzi do rzedu, gdy zaczyna sie wyzej niz polowa najnizszego pola rzedu. */
  function readingOrder(rects) {
    var idx = rects.map(function (r, i) { return i; }).sort(function (a, b) { return rects[a].y - rects[b].y || rects[a].x - rects[b].x; });
    var rows = [], row = null;
    idx.forEach(function (i) {
      var q = rects[i];
      if (row && q.y < row.top + row.h / 2) {
        row.list.push(i);
        row.h = Math.min(row.h, q.h);
      } else {
        row = { top: q.y, h: q.h, list: [i] };
        rows.push(row);
      }
    });
    return [].concat.apply([], rows.map(function (rw) {
      return rw.list.sort(function (a, b) { return rects[a].x - rects[b].x; });
    }));
  }

  function swap(list, i, j) {
    var out = list.slice(), t = out[i];
    out[i] = out[j];
    out[j] = t;
    return out;
  }

  // Element z miejsca i na miejsce j, reszta sie przesuwa.
  function move(list, i, j) {
    var out = list.slice();
    out.splice(j, 0, out.splice(i, 1)[0]);
    return out;
  }

  var api = { MAX: MAX, MIN: MIN, TYPES: TYPES, NAMES: NAMES,
              splits: splits, trees: trees, analyze: analyze, pick: pick, suggest: suggest, counts: counts, layout: layout,
              place: place, motion: motion, swap: swap, move: move, aspect: aspect,
              guides: guides, snapMove: snapMove, resize: resize, panBy: panBy, scaleAround: scaleAround,
              spread: spread, toPreset: toPreset, fromPreset: fromPreset, validPreset: validPreset,
              fromPose: fromPose, readingOrder: readingOrder, cells: snapCells, fitCells: fitCells };
  root.Grid = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(this);
