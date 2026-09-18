/* Testy logiki pickera emoji na prawdziwych danych.  node test/test-emoji.js */
const assert = require('assert');
const E = require('../js/emoji.js');
const D = require('../js/emoji-data.js');

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok  ' + name); }

const index = E.makeIndex(D.list);
const bare = (c) => String(c).replace(/\uFE0F/g, '');
const first = (q) => bare((E.search(index, q)[0] || [])[0]);
const has = (q, ch) => E.search(index, q).some(r => bare(r[0]) === bare(ch));

t('dane: grupy bez odcieni jako znakow, sporo emoji', () => {
  assert(D.list.length > 1800);
  assert(!D.list.some(r => r[5] === 2));
  assert.strictEqual(D.groups.length, 9);
});

t('norm: polskie znaki i interpunkcja', () => {
  assert.strictEqual(E.norm('Uśmiechnięta ŁÓDŹ!'), 'usmiechnieta lodz');
});

t('szukanie PL z ogonkami i bez', () => {
  assert(has('serce', '❤️'));
  assert(has('usmiech', '😀'));
  assert(has('uśmiech', '😀'));
});

t('szukanie EN', () => {
  assert(has('heart', '❤️'));
  assert.strictEqual(first('fire'), '🔥');
  assert.strictEqual(first('ogień'), '🔥');
});

t('wiele slow: wszystkie musza pasowac', () => {
  const r = E.search(index, 'czerwone serce');
  assert(r.length > 0);
  assert.strictEqual(bare(r[0][0]), bare('❤️'));
  assert.strictEqual(E.search(index, 'serce xyzqq').length, 0);
});

t('puste zapytanie = brak wynikow, limit dziala', () => {
  assert.strictEqual(E.search(index, '  ').length, 0);
  assert(E.search(index, 'a', 10).length <= 10);
});

t('czeste zapytania maja sensowny pierwszy wynik', () => {
  assert.strictEqual(first('czaszka'), '💀');
  assert.strictEqual(first('skull'), '💀');
  assert.strictEqual(first('kciuk'), '👍');
  assert.strictEqual(first('płacz'), '😢');
});

t('nazwa pliku z hexcode', () => {
  const wave = D.list.find(r => r[1] === '1F44B');
  assert.strictEqual(E.fileName(wave), 'emoji-1F44B.png');
  assert.strictEqual(E.fileName(D.list.find(r => r[1] === '1F600')), 'emoji-1F600.png');
});

t('filterTo zostawia tylko to, co jest w paczce', () => {
  const two = E.filterTo(D.list, ['1F600', '1F525', 'NIE-MA-TAKIEGO']);
  assert.deepStrictEqual(two.map(r => r[1]), ['1F600', '1F525']);
  assert.strictEqual(E.filterTo(D.list, []).length, 0);
  assert.strictEqual(E.filterTo(D.list, D.list.map(r => r[1])).length, D.list.length);
});

t('byChar: ikony grup maja swoje wiersze', () => {
  const m = E.byChar(D.list);
  D.groups.forEach(g => assert(m[E.bare(g.icon)], 'brak wiersza dla ikony grupy ' + g.name));
  assert.strictEqual(m[E.bare('❤️')][1], '2764');
});

t('ostatnio uzyte: na poczatek, bez duplikatow, limit', () => {
  let r = E.pushRecent([], 'A');
  r = E.pushRecent(r, 'B');
  r = E.pushRecent(r, 'A');
  assert.deepStrictEqual(r, ['A', 'B']);
  for (let i = 0; i < 40; i++) r = E.pushRecent(r, 'x' + i);
  assert.strictEqual(r.length, E.RECENT_MAX);
  assert.strictEqual(r[0], 'x39');
  assert.deepStrictEqual(E.pushRecent(null, 'Z'), ['Z']);
});

t('byHex', () => {
  assert.strictEqual(E.byHex(D.list)['1F525'][0], '🔥');
});

// Paczka PNG: generuje ja bin/emoji-pack.js na macOS. Bez niej ekran Emoji nie dziala.
const fs = require('fs'), path = require('path');
const packFile = path.join(__dirname, '..', 'assets', 'emoji', 'pack.js');

if (!fs.existsSync(packFile)) {
  console.log('\nUWAGA: brak assets/emoji/pack.js - testy paczki pominiete.');
  console.log('Wygeneruj ja na macOS: osascript -l JavaScript bin/emoji-pack.js');
} else {
  const P = require(packFile);
  const dir = (size) => path.join(__dirname, '..', 'assets', 'emoji', String(size));

  t('paczka: pokrywa prawie cale dane i nie ma nadmiaru', () => {
    assert.deepStrictEqual(P.sizes, [160]);
    assert(P.hex.length > 1800, 'za malo emoji w paczce: ' + P.hex.length);
    const known = new Set(D.list.map(r => r[1]));
    assert(P.hex.every(h => known.has(h)), 'paczka ma hexcode spoza emoji-data.js');
    assert.strictEqual(new Set(P.hex).size, P.hex.length, 'duplikaty w paczce');
  });

  t('paczka: kazdy wpis ma plik w obu rozmiarach', () => {
    const list = E.filterTo(D.list, P.hex);
    assert.strictEqual(list.length, P.hex.length);
    P.sizes.forEach(size => {
      const missing = list.filter(r => !fs.existsSync(path.join(dir(size), E.fileName(r))));
      assert.strictEqual(missing.length, 0,
        size + ' px: brakuje ' + missing.length + ' plikow, np. ' + (missing[0] || [])[1]);
    });
  });

  t('paczka: na dysku nie ma plikow spoza paczki', () => {
    const want = new Set(E.filterTo(D.list, P.hex).map(r => E.fileName(r)));
    P.sizes.forEach(size => {
      const extra = fs.readdirSync(dir(size)).filter(f => f.endsWith('.png') && !want.has(f));
      assert.strictEqual(extra.length, 0, size + ' px: zbedne pliki, np. ' + extra[0]);
    });
  });

  t('paczka: PNG maja poprawna glowke i rozmiar pikseli', () => {
    const sample = ['1F600', '1F525', '2764', '1F1F5-1F1F1', '1F468-200D-1F469-200D-1F466'];
    P.sizes.forEach(size => sample.forEach(h => {
      const f = path.join(dir(size), 'emoji-' + h + '.png');
      if (!fs.existsSync(f)) return;
      const b = fs.readFileSync(f);
      assert.strictEqual(b.toString('hex', 0, 8), '89504e470d0a1a0a', 'to nie PNG: ' + f);
      assert.strictEqual(b.readUInt32BE(16), size, 'zla szerokosc: ' + f);
      assert.strictEqual(b.readUInt32BE(20), size, 'zla wysokosc: ' + f);
      assert(b.length > 500, 'podejrzanie maly plik: ' + f);
    }));
  });
}

console.log(n + ' testow\nWszystko przeszlo');
