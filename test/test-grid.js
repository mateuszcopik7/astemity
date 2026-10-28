/* Testy logiki gridu.  node test/test-grid.js */
const assert = require('assert');
const G = require('../js/grid.js');

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok  ' + name); }

const HD = { w: 1920, h: 1080 }, VERT = { w: 1080, h: 1920 };
const OPTS = { gap: 24, margin: 48 };
const many = (k, it) => Array.from({ length: k }, () => it);
const labels = (items, fr, o) => G.suggest(items, fr, o || OPTS).map(l => l.label);
const near = (a, b) => Math.abs(a - b) < 0.01;

// Kazdy uklad: w kadrze z marginesem, bez nakladania, odstep zachowany, proporcje nietkniete.
// Obraz w obrazie z definicji naklada okna na element 1 - sprawdzany osobno.
const rectsOf = (items, l, crop) => l.slots.map((s, i) => G.place(items[i], s, !!crop).rect);
function valid(items, fr, o, l) {
  const m = o.margin, eps = 0.01, rects = rectsOf(items, l, o.crop);
  if (l.type === 'pip') return;
  rects.forEach((q, i) => {
    assert(q.x >= m - eps && q.y >= m - eps, l.key + ': poza marginesem');
    assert(q.x + q.w <= fr.w - m + eps && q.y + q.h <= fr.h - m + eps, l.key + ': poza kadrem');
    if (!o.crop) assert(near(q.w / q.h, G.aspect(items[i])), l.key + ': zmienione proporcje');
    rects.forEach((p, j) => {
      if (j <= i) return;
      const sepX = Math.max(p.x - (q.x + q.w), q.x - (p.x + p.w));
      const sepY = Math.max(p.y - (q.y + q.h), q.y - (p.y + p.h));
      assert(Math.max(sepX, sepY) >= o.gap - eps, l.key + ': pola ' + i + ' i ' + j + ' blizej niz odstep');
    });
  });
}

t('podzialy: 2^(n-1) wariantow, suma sie zgadza', () => {
  assert.strictEqual(G.splits(5).length, 16);
  assert.strictEqual(G.splits(12).length, 2048);
  assert(G.splits(5).every(s => s.reduce((a, b) => a + b) === 5));
  assert(G.splits(5).some(s => s.join() === '3,2'));
});

t('przyklad: 5 x 800x200 w 1920x1080 - jest 3 + 2', () => {
  const l = labels(many(5, { w: 800, h: 200 }), HD);
  assert.strictEqual(l.length, 8);
  assert(l.some(x => /3 \+ 2$/.test(x)), l.join(' | '));
});

t('4 x 16:9 w 16:9 - najlepszy 2 + 2, bez duplikatow', () => {
  const l = labels(many(4, HD), HD);
  assert.strictEqual(l[0], 'Rzedy 2 + 2');
  assert(!l.includes('Kolumny 2 + 2'), 'ten sam uklad dwa razy: ' + l.join(' | '));
});

t('pionowa sekwencja: banery ukladaja sie w kolumne', () => {
  assert.strictEqual(labels(many(5, { w: 800, h: 200 }), VERT)[0], '1 kolumna');
  assert.strictEqual(labels(many(2, HD), VERT)[0], '1 kolumna');
});

t('kazda propozycja jest poprawna geometrycznie', () => {
  const sets = [
    [many(5, { w: 800, h: 200 }), HD],
    [[HD, { w: 800, h: 200 }, VERT, { w: 1024, h: 1024 }, HD], HD],
    [many(12, HD), VERT],
    [[{ w: 720, h: 480, par: 0.9 }, HD, { w: 500, h: 1500 }], HD]
  ];
  sets.forEach(([items, fr]) => {
    [OPTS, { gap: 24, margin: 48, crop: true }].forEach(o => {
      const all = G.analyze(items, fr, o);
      assert(all.length > 0);
      all.forEach(l => valid(items, fr, o, l));
    });
  });
});

t('typy: w "wszystkich" najlepszy z kazdego typu', () => {
  const types = G.suggest([HD, { w: 800, h: 200 }, VERT, { w: 1024, h: 1024 }, HD], HD, OPTS)
    .map(l => l.type);
  G.TYPES.forEach(x => assert(types.includes(x), x));
});

t('filtr: tylko wybrany typ, do 12, bez powtorzonej geometrii', () => {
  const items = many(6, HD), all = G.analyze(items, HD, OPTS);
  G.TYPES.forEach(type => {
    const l = G.pick(all, type);
    assert(l.length > 0 && l.length <= 12, type + ' ' + l.length);
    assert(l.every(x => x.type === type), type);
  });
  const c = G.counts(all);
  assert.strictEqual(c.mosaic, G.pick(all, 'mosaic').length);
  assert(G.pick(all, 'hero').length > 1, 'wiecej wariantow niz w "wszystkich"');
});

t('duzy + male: glowne pole co najmniej 2x wieksze od kazdego', () => {
  const items = many(5, HD);
  G.pick(G.analyze(items, HD, OPTS), 'hero').forEach(l => {
    const a = l.slots.map(q => q.w * q.h), big = a[l.main];
    a.forEach((x, i) => { if (i !== l.main) assert(x * 2 <= big + 1e-6, l.label); });
  });
});

t('mozaika: pola wypelnione dokladnie, od 8 elementow tez jest', () => {
  [5, 8, 12].forEach(n => {
    const items = many(n, HD), l = G.pick(G.analyze(items, HD, OPTS), 'mosaic');
    assert(l.length > 0, n + ' el.');
    l.forEach(x => rectsOf(items, x).forEach((q, i) => assert(near(q.w, x.slots[i].w) && near(q.h, x.slots[i].h))));
  });
});

t('obraz w obrazie: element 1 na caly kadr, okna w marginesie i rozlaczne', () => {
  const items = [HD, HD, VERT, { w: 800, h: 200 }];
  ['br', 'tl', 'b', 'r'].forEach(w => {
    const l = G.layout(items, HD, OPTS, 'pip:' + w);
    assert.deepStrictEqual(l.slots[0], { x: 0, y: 0, w: 1920, h: 1080 });
    const win = l.slots.slice(1);
    win.forEach((q, i) => {
      assert(q.x >= 48 - 0.01 && q.y >= 48 - 0.01 && q.x + q.w <= 1872.01 && q.y + q.h <= 1032.01, w);
      win.slice(i + 1).forEach(p => assert(p.x >= q.x + q.w - 0.01 || q.x >= p.x + p.w - 0.01 ||
                                           p.y >= q.y + q.h - 0.01 || q.y >= p.y + p.h - 0.01, w + ' nakladanie'));
    });
  });
  assert.strictEqual(G.layout(many(5, HD), HD, OPTS, 'pip:br'), null, 'rog miesci 3 okna');
  const c = G.layout(items, HD, { gap: 24, margin: 48, crop: true }, 'pip:b');
  c.slots.slice(1).forEach(q => assert(near(q.w / q.h, 16 / 9), 'z kadrowaniem okna w proporcjach kadru'));
});

t('jeden element: wysrodkowany w marginesie', () => {
  const l = G.suggest([VERT], HD, OPTS);
  assert.strictEqual(l.length, 1);
  const q = l[0].slots[0];
  assert(near(q.h, 1080 - 96) && near(q.x + q.w / 2, 960));
});

t('siatka: ostatni rzad wysrodkowany', () => {
  const l = G.layout(many(5, HD), HD, OPTS, 'grid:3');
  assert.strictEqual(l.label, 'Siatka 3 + 2');
  const top = l.slots.slice(0, 3), bottom = l.slots.slice(3);
  const mid = r => (Math.min(...r.map(q => q.x)) + Math.max(...r.map(q => q.x + q.w))) / 2;
  assert(near(mid(top), HD.w / 2) && near(mid(bottom), HD.w / 2));
});

t('rzedy: rowna wysokosc w rzedzie, rzad wypelnia szerokosc', () => {
  const items = [HD, { w: 800, h: 200 }, { w: 1024, h: 1024 }];
  const l = G.layout(items, { w: 1920, h: 5000 }, OPTS, 'rows:3');
  const r = l.slots;
  assert.strictEqual(l.label, '1 rzad');
  assert(near(r[0].h, r[1].h) && near(r[1].h, r[2].h));
  assert(near(r[0].x, 48) && near(r[2].x + r[2].w, 1920 - 48));
  assert(near(r[1].x - (r[0].x + r[0].w), 24));
});

t('za duzy margines albo odstep - brak ukladu, bez wyjatku', () => {
  assert.strictEqual(G.layout(many(2, HD), HD, { gap: 0, margin: 600 }, 'rows:2'), null);
  assert.strictEqual(G.layout(many(3, HD), HD, { gap: 2000, margin: 0 }, 'rows:3'), null);
  assert.deepStrictEqual(G.suggest([], HD, OPTS), []);
  assert.deepStrictEqual(G.suggest(many(13, HD), HD, OPTS), []);
});

t('klucz spoza liczby elementow albo uszkodzony - null', () => {
  assert.strictEqual(G.layout(many(4, HD), HD, OPTS, 'rows:3-2'), null);
  assert.strictEqual(G.layout(many(2, HD), HD, OPTS, 'grid:3'), null);
  ['t:H(..', 't:H(.)', 't:H(.H(..))', 't:X(..)', 'pip:zz', 'cos'].forEach(k =>
    assert.strictEqual(G.layout(many(2, HD), HD, OPTS, k), null, k));
  const l = G.layout(many(5, HD), HD, OPTS, 'rows:3-2');
  assert.strictEqual(l.key, 't:V(H(...)H(..))');
  assert.strictEqual(G.layout(many(5, HD), HD, OPTS, l.key).label, 'Rzedy 3 + 2');
});

t('kadrowanie: element wypelnia pole, przyciecie i pozycja sie zgadzaja', () => {
  const it = { w: 1920, h: 1080 }, slot = { x: 100, y: 100, w: 500, h: 500 };
  const c = G.place(it, slot, true);
  assert(near(c.scale, 500 / 1080 * 100));
  const dw = 1920 * 500 / 1080;
  assert(near(c.crop.l, (dw - 500) / 2 / dw * 100) && near(c.crop.l, c.crop.r));
  assert.strictEqual(c.crop.t, 0);
  assert(near(c.x, 350) && near(c.y, 350));
  assert.deepStrictEqual(c.rect, slot);
  // Kadr przy lewym brzegu: nic nie ucina z lewej, obraz przesuniety w prawo.
  const l = G.place(it, slot, true, { x: -1, y: 0 });
  assert.strictEqual(l.crop.l, 0);
  assert(near(l.crop.r, (dw - 500) / dw * 100));
  assert(near(l.x - dw / 2, 100));
  // Bez kadrowania: element w polu, wysrodkowany.
  const f = G.place(it, slot, false);
  assert.strictEqual(f.crop, null);
  assert(near(f.rect.w, 500) && near(f.rect.y, 350 - f.rect.h / 2));
});

t('edycja: przyciaganie do srodka kadru i do odstepu od pola', () => {
  const g = G.guides(HD, [{ x: 100, y: 100, w: 400, h: 300 }], 48, 24);
  const a = G.snapMove({ x: 755, y: 600, w: 400, h: 200 }, g, 8);
  assert(near(a.rect.x + 200, 960) && a.lines.x === 960);
  const b = G.snapMove({ x: 520, y: 700, w: 100, h: 100 }, g, 8);
  assert(near(b.rect.x, 524), 'odstep 24 od prawego brzegu pola: ' + b.rect.x);
  const c = G.snapMove({ x: 755, y: 600, w: 400, h: 200 }, g, -1);
  assert(near(c.rect.x, 755) && c.lines.x === null, 'Alt - bez przyciagania');
});

t('edycja: skalowanie za naroznik, proporcje i minimum', () => {
  const r = { x: 100, y: 100, w: 400, h: 200 };
  const a = G.resize(r, 'se', { x: 900, y: 350 }, true, null, 0).rect;
  assert(near(a.x, 100) && near(a.w, 800) && near(a.h, 400), 'wieksza zmiana wygrywa');
  const b = G.resize(r, 'nw', { x: 300, y: 250 }, false, null, 0).rect;
  assert.deepStrictEqual(b, { x: 300, y: 250, w: 200, h: 50 });
  const c = G.resize(r, 'se', { x: 0, y: 0 }, true, null, 0).rect;
  assert(c.w >= G.MIN && c.h >= G.MIN && near(c.w / c.h, 2));
  const s = G.scaleAround(r, 0.5);
  assert.deepStrictEqual(s, { x: 200, y: 150, w: 200, h: 100 });
});

t('edycja: przesuniecie kadru w granicach -1..1', () => {
  const p = G.panBy({ x: 0, y: 0 }, { x: 200, y: 0 }, 50, 30);
  assert(near(p.x, -0.5) && p.y === 0);
  assert.strictEqual(G.panBy({ x: 0.9, y: 0 }, { x: 200, y: 0 }, -500, 0).x, 1);
});

t('presety: ulamki kadru, przeniesienie na inny rozmiar, walidacja', () => {
  const slots = [{ x: 96, y: 54, w: 960, h: 540 }, { x: 1100, y: 600, w: 480, h: 270 }];
  const p = G.toPreset('Test', HD, slots, [{ x: 0.5, y: 0 }], true);
  assert.strictEqual(p.count, 2);
  assert.deepStrictEqual(p.slots[0], { x: 0.05, y: 0.05, w: 0.5, h: 0.5 });
  assert.deepStrictEqual(p.pans[1], { x: 0, y: 0 });
  const back = G.fromPreset(p, HD);
  back.forEach((q, i) => ['x', 'y', 'w', 'h'].forEach(k => assert(near(q[k], slots[i][k]))));
  assert(near(G.fromPreset(p, { w: 3840, h: 2160 })[1].w, 960));
  assert(G.validPreset(JSON.parse(JSON.stringify(p))));
  [null, {}, Object.assign({}, p, { name: '' }), Object.assign({}, p, { count: 3 }),
   Object.assign({}, p, { slots: [{ x: 0, y: 0, w: 0, h: 1 }, p.slots[1]] }),
   Object.assign({}, p, { slots: [{ x: 'a', y: 0, w: 1, h: 1 }, p.slots[1]] })]
    .forEach((x, i) => assert(!G.validPreset(x), 'zly preset ' + i));
});

t('ruch: srodek pola i skala wzgledem pikseli zrodla', () => {
  const m = G.motion({ w: 800, h: 200 }, { x: 100, y: 50, w: 400, h: 100 });
  assert.deepStrictEqual(m, { x: 300, y: 100, scale: 50 });
  assert(near(G.motion({ w: 720, h: 480, par: 0.9 }, { x: 0, y: 0, w: 648, h: 480 }).scale, 100));
});

t('uklad z osi: Ruch i Przyciecie na pole, pan i jednostki', () => {
  const cam = { w: 1920, h: 1080 };
  // px, srodkowy punkt zaczepienia, skala 50 = prawa polowa kadru
  let p = G.fromPose(cam, { pos: [1440, 540], scale: 50, anchor: [960, 540], crop: null }, HD);
  assert.deepStrictEqual(p.slot, { x: 960, y: 270, w: 960, h: 540 });
  assert(!p.cropped);
  assert.deepStrictEqual(p.pan, { x: 0, y: 0 });
  assert.deepStrictEqual(p.notes, []);
  // Pozycja i zaczepienie znormalizowane, bez zaczepienia = srodek
  const q = G.fromPose(cam, { pos: [0.75, 0.5], scale: 50, anchor: [0.5, 0.5] }, HD);
  assert.deepStrictEqual(q.slot, p.slot);
  assert.deepStrictEqual(G.fromPose(cam, { pos: [0.75, 0.5], scale: 50 }, HD).slot, p.slot);
  // Przyciecie 10% z lewej i 30% z prawej: pole wezsze, pan w strone mniejszego ciecia
  p = G.fromPose(cam, { pos: [480, 540], scale: 50, crop: [10, 0, 30, 0] }, HD);
  ['x', 'y', 'w', 'h'].forEach(k => assert(near(p.slot[k], { x: 96, y: 270, w: 576, h: 540 }[k]), k));
  assert(p.cropped);
  assert(near(p.pan.x, -0.5) && p.pan.y === 0);
  // place() z tym polem i panem odtwarza to samo Przyciecie
  const back = G.place(cam, p.slot, true, p.pan);
  assert(near(back.crop.l, 10) && near(back.crop.r, 30) && near(back.scale, 50));
  // Zaczepienie w rogu przesuwa pole
  p = G.fromPose({ w: 800, h: 200 }, { pos: [100, 100], scale: 100, anchor: [0, 0] }, HD);
  assert.deepStrictEqual(p.slot, { x: 100, y: 100, w: 800, h: 200 });
  // Proporcja piksela
  p = G.fromPose({ w: 720, h: 480, par: 0.9 }, { pos: [960, 540], scale: 100, anchor: [360, 240] }, HD);
  assert(near(p.slot.w, 648) && near(p.slot.x, 960 - 324));
  // Uwagi i bledy
  p = G.fromPose(cam, { pos: [960, 540], scale: 50, scaleW: 60, rot: 15 }, HD);
  assert.strictEqual(p.notes.length, 2);
  assert(near(p.slot.w, 1152));
  assert(G.fromPose(cam, { pos: [960, 540], scale: 0 }, HD).error);
  assert(G.fromPose(cam, { pos: [960, 540], scale: 50, crop: [50, 0, 50, 0] }, HD).error);
});

t('uklad z osi: kolejnosc czytania rzedami', () => {
  const r = (x, y) => ({ x, y, w: 400, h: 300 });
  assert.deepStrictEqual(G.readingOrder([r(1000, 600), r(500, 40), r(50, 60), r(80, 620)]), [2, 1, 3, 0]);
  assert.deepStrictEqual(G.readingOrder([r(0, 0)]), [0]);
  // Duze pole po lewej i dwa male obok - duze pierwsze, male z gory na dol
  assert.deepStrictEqual(G.readingOrder([{ x: 1000, y: 560, w: 800, h: 450 }, { x: 1000, y: 60, w: 800, h: 450 },
                                         { x: 40, y: 50, w: 900, h: 980 }]), [2, 1, 0]);
});

t('siatka: komorki w marginesie z odstepem, dopasowanie pola', () => {
  const c = G.cells(HD, 48, 24, 3, 3);
  assert.strictEqual(c.cols.length, 3);
  assert(near(c.cols[0].a, 48) && near(c.cols[2].b, 1920 - 48));
  assert(near(c.cols[1].a - c.cols[0].b, 24) && near(c.rows[1].a - c.rows[0].b, 24));
  assert.strictEqual(c.x.length, 6);
  // pole miedzy komorkami trafia na najblizsze: kolumny 1-2, rzad 0
  const f = G.fitCells({ x: 700, y: 60, w: 1100, h: 300 }, c);
  assert(near(f.x, c.cols[1].a) && near(f.x + f.w, c.cols[2].b) && near(f.y, c.rows[0].a) && near(f.y + f.h, c.rows[0].b));
  // male pole = co najmniej jedna komorka
  const one = G.fitCells({ x: 1500, y: 900, w: 5, h: 5 }, c);
  assert(near(one.w, c.cols[0].b - c.cols[0].a) && near(one.h, c.rows[0].b - c.rows[0].a));
  // odstep wiekszy niz miejsce - komorki dalej dodatnie
  assert(G.cells({ w: 200, h: 100 }, 10, 500, 6, 4).cols.every(k => k.b > k.a));
});

t('zamiana: nowa tablica, oryginal nietkniety', () => {
  const a = [1, 2, 3], b = G.swap(a, 0, 2);
  assert.deepStrictEqual(b, [3, 2, 1]);
  assert.deepStrictEqual(a, [1, 2, 3]);
});

t('przeniesienie: w dol i w gore, oryginal nietkniety', () => {
  const a = [1, 2, 3, 4];
  assert.deepStrictEqual(G.move(a, 0, 2), [2, 3, 1, 4]);
  assert.deepStrictEqual(G.move(a, 3, 1), [1, 4, 2, 3]);
  assert.deepStrictEqual(G.move(a, 2, 2), [1, 2, 3, 4]);
  assert.deepStrictEqual(a, [1, 2, 3, 4]);
});

t('wydajnosc: kazda liczba elementow ponizej 150 ms', () => {
  const mix = [HD, VERT, { w: 800, h: 200 }, { w: 1024, h: 1024 }];
  for (let n = 1; n <= 12; n++) {
    const t0 = Date.now();
    G.analyze(Array.from({ length: n }, (_, i) => mix[i % 4]), HD, OPTS);
    assert(Date.now() - t0 < 150, n + ' el.: ' + (Date.now() - t0) + ' ms');
  }
});

// --- Rozsuniecie (jednorazowy odstep) ---
const R = (x, y, w, h) => ({ x, y, w, h });
const mid = rs => { const b = { x0: Math.min(...rs.map(r => r.x)), x1: Math.max(...rs.map(r => r.x + r.w)), y0: Math.min(...rs.map(r => r.y)), y1: Math.max(...rs.map(r => r.y + r.h)) }; return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; };

t('rozsuniecie: rzad - kazda szczelina +40, srodek zostaje', () => {
  const row = [R(100, 400, 500, 300), R(610, 400, 500, 300), R(1120, 400, 500, 300)];
  const o = G.spread(row, HD, 48, 40, 0);
  assert(near(o[1].x - (o[0].x + o[0].w), 50) && near(o[2].x - (o[1].x + o[1].w), 50));
  assert(near(mid(o)[0], mid(row)[0]) && o.every((r, i) => r.y === row[i].y && r.w === row[i].w));
});

t('rozsuniecie: 0 i 0 nic nie zmienia, ujemne zbliza', () => {
  const row = [R(100, 400, 500, 300), R(700, 400, 500, 300)];
  assert.deepStrictEqual(G.spread(row, HD, 48, 0, 0), row);
  const o = G.spread(row, HD, 48, -60, 0);
  assert(near(o[1].x - (o[0].x + o[0].w), 40));
});

t('rozsuniecie: siatka 3+2 - rzedy dalej wysrodkowane, szczeliny w obu osiach', () => {
  const l = { slots: [R(340, 200, 400, 225), R(760, 200, 400, 225), R(1180, 200, 400, 225), R(550, 445, 400, 225), R(970, 445, 400, 225)] };
  const o = G.spread(l.slots, HD, 48, 30, 25);
  const top = o.slice(0, 3), bot = o.slice(3);
  assert(near(mid(top)[0], 960) && near(mid(bot)[0], 960), 'rzedy na srodku');
  assert(near(top[1].x - (top[0].x + top[0].w), 50) && near(bot[1].x - (bot[0].x + bot[0].w), 50));
  assert(near(bot[0].y - (top[0].y + top[0].h), 45), 'odstep pionowy');
});

t('rozsuniecie: duzy z lewej i dwa z prawej - prawa kolumna odjezdza, duzy stoi w pionie', () => {
  const s = [R(100, 100, 1000, 880), R(1124, 100, 700, 428), R(1124, 552, 700, 428)];
  const o = G.spread(s, HD, 48, 40, 30);
  assert(near(o[1].x - (o[0].x + o[0].w), 64) && near(o[2].x, o[1].x));
  assert(near(o[0].y, 100) && near(o[2].y - (o[1].y + o[1].h), 54));
});

t('rozsuniecie: kolumny 2 i 3 - prawa kolumna o krok, nie o dwa', () => {
  const s = [R(100, 100, 800, 430), R(100, 550, 800, 430), R(920, 100, 800, 280), R(920, 400, 800, 280), R(920, 700, 800, 280)];
  const o = G.spread(s, HD, 48, 50, 0);
  assert(o.slice(2).every(r => near(r.x - (o[0].x + o[0].w), 70)));
});

t('rozsuniecie: wyjscie poza kadr - zmniejszenie, wszystko w kadrze bez marginesu', () => {
  const l = G.layout(many(4, { w: 1920, h: 1080 }), HD, OPTS, 'grid:2');
  const o = G.spread(l.slots, HD, 48, 200, 150), b = { x0: Math.min(...o.map(r => r.x)), x1: Math.max(...o.map(r => r.x + r.w)), y0: Math.min(...o.map(r => r.y)), y1: Math.max(...o.map(r => r.y + r.h)) };
  assert(b.x0 >= 48 - 0.01 && b.x1 <= 1920 - 48 + 0.01 && b.y0 >= 48 - 0.01 && b.y1 <= 1080 - 48 + 0.01, JSON.stringify(b));
  assert(near(o[0].w / o[0].h, l.slots[0].w / l.slots[0].h), 'proporcje pol');
  assert(o[1].x - (o[0].x + o[0].w) > l.slots[1].x - (l.slots[0].x + l.slots[0].w), 'odstep wiekszy');
});

console.log('\n' + n + ' testow OK');
