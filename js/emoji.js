/* Logika pickera emoji: wyszukiwanie PL/EN, ostatnio uzyte, nazwy plikow.
   Czysta - bez DOM i Premiere. Dziala w panelu i w Node (testy).
   Wiersze danych: patrz js/emoji-data.js. */
(function (root) {
  'use strict';

  var CHAR = 0, HEX = 1, PL = 2, EN = 3, TAGS = 4, GROUP = 5;
  var RECENT_MAX = 24;
  var PL_MAP = { 'ą': 'a', 'ć': 'c', 'ę': 'e', 'ł': 'l', 'ń': 'n', 'ó': 'o', 'ś': 's', 'ź': 'z', 'ż': 'z' };

  // "Uśmiechnięta Łódź" -> "usmiechnieta lodz"
  function norm(s) {
    return String(s).toLowerCase().replace(/[ąćęłńóśźż]/g, function (c) { return PL_MAP[c]; })
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }

  // Indeks jednorazowo: nazwy i tagi znormalizowane, slowa otoczone spacjami.
  function makeIndex(list) {
    return list.map(function (r) {
      var pl = norm(r[PL]), en = norm(r[EN]);
      return { row: r, pl: pl, en: en, name: ' ' + pl + ' ' + en + ' ', tags: ' ' + norm(r[TAGS]) + ' ' };
    });
  }

  // Punkty za slowo: w nazwie > w tagach, cale slowo > poczatek slowa > srodek.
  // Kazde slowo zapytania musi pasowac. Nazwa rowna zapytaniu wygrywa.
  function score(it, terms, whole) {
    var total = it.pl === whole || it.en === whole ? 10 : 0, i, t, s;
    for (i = 0; i < terms.length; i++) {
      t = terms[i];
      if (it.name.indexOf(' ' + t + ' ') >= 0) s = 4;
      else if (it.name.indexOf(' ' + t) >= 0) s = 3;
      else if (it.tags.indexOf(' ' + t + ' ') >= 0) s = 2;
      else if (it.tags.indexOf(' ' + t) >= 0) s = 1.5;
      else if (it.name.indexOf(t) >= 0 || it.tags.indexOf(t) >= 0) s = 0.5;
      else return 0;
      total += s;
    }
    return total;
  }

  function search(index, query, limit) {
    var whole = norm(query), terms = whole.split(' ').filter(Boolean);
    if (!terms.length) return [];
    var hits = [], i, s;
    for (i = 0; i < index.length; i++) {
      s = score(index[i], terms, whole);
      if (s) hits.push({ s: s, i: i });
    }
    hits.sort(function (a, b) { return b.s - a.s || a.i - b.i; });   // remis: kolejnosc Apple
    return hits.slice(0, limit || 200).map(function (h) { return index[h.i].row; });
  }

  // Nowe na poczatek, bez duplikatow, max RECENT_MAX. Trzymamy hexcode bazowy.
  function pushRecent(recent, hex) {
    return [hex].concat((recent || []).filter(function (h) { return h !== hex; })).slice(0, RECENT_MAX);
  }

  function byHex(list) {
    var m = {};
    list.forEach(function (r) { m[r[HEX]] = r; });
    return m;
  }

  /* Ten sam emoji raz ma selektor wariantu (FE0F), raz nie - np. ikona grupy
     "\u26BD" kontra wiersz danych "\u26BD\uFE0F". Klucz bez selektora laczy oba. */
  function bare(ch) { return String(ch).replace(/\uFE0F/g, ''); }

  function byChar(list) {
    var m = {};
    list.forEach(function (r) { m[bare(r[CHAR])] = r; });
    return m;
  }

  function fileName(row) {
    return 'emoji-' + row[HEX] + '.png';
  }

  // Panel pokazuje tylko to, co naprawde lezy w paczce PNG (bin/emoji-pack.js).
  function filterTo(list, hexes) {
    var have = {};
    (hexes || []).forEach(function (h) { have[h] = 1; });
    return list.filter(function (r) { return have[r[HEX]] === 1; });
  }

  var api = {
    norm: norm, bare: bare, makeIndex: makeIndex, search: search, filterTo: filterTo,
    pushRecent: pushRecent, byHex: byHex, byChar: byChar, fileName: fileName,
    RECENT_MAX: RECENT_MAX, COL: { CHAR: CHAR, HEX: HEX, PL: PL, EN: EN, TAGS: TAGS, GROUP: GROUP }
  };
  root.Emoji = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(this);
