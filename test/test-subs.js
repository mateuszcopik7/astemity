/* Testy logiki napisow. Uruchom: node test/test-subs.js
   Dane wejsciowe w kazdym tescie maja taki sam kształt jak odpowiedz Groq
   (verbose_json + timestamp_granularities word). */
var S = require('../js/subs.js');
var fails = 0;

function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name + (detail ? '  (' + detail + ')' : '')); }
  else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails++; }
}

// Slowa co 0.4 s, z opcjonalna pauza przed wskazanym indeksem.
// Kształt jak w odpowiedzi API; raw() zostawia go surowym, words() przepuszcza
// przez S.parse, tak jak robi to panel.
function words(list, gapAt) { return S.parse({ words: raw(list, gapAt) }).words; }

function raw(list, gapAt) {
  var t = 0;
  return list.map(function (w, i) {
    if (gapAt && gapAt.indexOf(i) >= 0) t += 1.2;
    var o = { word: w, start: Math.round(t * 1000) / 1000, end: Math.round((t + 0.35) * 1000) / 1000 };
    t += 0.4;
    return o;
  });
}

var ZDANIE = 'dzisiaj pokaze ci jak zrobic napisy w premiere bez zadnej wtyczki'.split(' ');

console.log('Odczyt odpowiedzi API:');
var p = S.parse({ words: raw(ZDANIE) });
check('slowa', p.kind === 'words' && p.words.length === ZDANIE.length, p.words.length + ' slow');
check('segmenty jako zapas', S.parse({ segments: [{ text: 'calosc', start: 0, end: 3 }] }).kind === 'segments');
check('pusta odpowiedz', S.parse({}).kind === 'none');
check('smieci pomijane', S.parse({ words: [{ word: 'ok', start: 0, end: 1 }, { word: '', start: 1, end: 2 },
      { word: 'x', start: 'a', end: 2 }] }).words.length === 1);
check('koniec przed poczatkiem', S.parse({ words: [{ word: 'a', start: 2, end: 1 }] }).words[0].end === 2);

console.log('\nPodzial na slowa:');
var caps = S.group(words(ZDANIE), { mode: 'words', words: 4, sentences: false, minDur: 0 });
check('po 4 slowa', caps.length === 3 && caps[0].words === 4 && caps[1].words === 4,
      caps.map(function (c) { return c.words; }).join('+'));
check('tekst pierwszego', caps[0].text === 'dzisiaj pokaze ci jak', caps[0].text);
check('czas z slow', caps[0].start === 0 && Math.abs(caps[0].end - 1.55) < 1e-9, caps[0].end);
check('jedno slowo na napis', S.group(words(ZDANIE), { mode: 'words', words: 1, minDur: 0 }).length === ZDANIE.length);

console.log('\nPauza i kropka:');
var pauza = S.group(words(ZDANIE, [5]), { mode: 'words', words: 20, gap: 0.6, minDur: 0 });
check('pauza konczy napis', pauza.length === 2 && pauza[0].words === 5, pauza.map(function (c) { return c.words; }).join('+'));
var kropki = S.group(words('to jest zdanie. a to drugie'.split(' ')),
                     { mode: 'words', words: 20, sentences: true, minDur: 0 });
check('kropka konczy napis', kropki.length === 2 && kropki[0].text === 'to jest zdanie.', kropki[0].text);
check('kropka wylaczona', S.group(words('to jest zdanie. a to drugie'.split(' ')),
      { mode: 'words', words: 20, sentences: false, minDur: 0 }).length === 1);
var dlugi = S.group(words(ZDANIE), { mode: 'words', words: 99, maxDur: 2, sentences: false, minDur: 0 });
check('maxDur dzieli', dlugi.length > 1 && dlugi.every(function (c) { return c.end - c.start <= 2.4; }),
      dlugi.length + ' napisow');

console.log('\nPodzial na znaki i linie:');
var ch = S.group(words(ZDANIE), { mode: 'chars', chars: 20, lines: 2, sentences: false, minDur: 0 });
check('limit znakow w linii', ch.every(function (c) { return c.lines.every(function (r) { return r.length <= 20; }); }),
      JSON.stringify(ch[0].lines));
check('do 2 linii', ch.every(function (c) { return c.lines.length <= 2; }));
var one = S.group(words(ZDANIE), { mode: 'chars', chars: 20, lines: 1, sentences: false, minDur: 0 });
check('jedna linia', one.every(function (c) { return c.lines.length === 1; }));
check('wiecej napisow przy 1 linii', one.length > ch.length, one.length + ' > ' + ch.length);
check('slowo nie jest lamane', S.group([{ text: 'nieprawdopodobnie', start: 0, end: 1 }],
      { mode: 'chars', chars: 10, lines: 2 })[0].lines.length === 1);
check('wrap zwraca null gdy nie wchodzi', S.wrap([{ text: 'aaaa' }, { text: 'bbbb' }, { text: 'cccc' }], 5, 2) === null);
check('wszystkie slowa zachowane', ch.map(function (c) { return c.text.replace(/\n/g, ' '); }).join(' ') ===
      ZDANIE.join(' '));

console.log('\nObrobka tekstu:');
var brud = words('yyy no to eee zaczynamy. mhm dobra'.split(' '));
check('wtracenia usuniete', S.clean(brud, { fillers: true }).map(function (w) { return w.text; }).join(' ') ===
      'no to zaczynamy. dobra', S.clean(brud, { fillers: true }).map(function (w) { return w.text; }).join(' '));
check('prawdziwe slowa zostaja', S.clean(words('a on mnie o to nie pytal'.split(' ')),
      { fillers: true }).length === 7);
check('bez interpunkcji', S.clean(brud, { noPunct: true }).map(function (w) { return w.text; }).join(' ') ===
      'yyy no to eee zaczynamy mhm dobra');
check('wielkie litery', S.clean([{ text: 'zażółć', start: 0, end: 1 }], { upper: true })[0].text === 'ZAŻÓŁĆ');
check('domyslnie nic nie rusza', S.clean(brud, {}).map(function (w) { return w.text; }).join(' ') ===
      'yyy no to eee zaczynamy. mhm dobra');

console.log('\nCzasy napisow:');
var krotkie = S.group([{ text: 'hej', start: 0, end: 0.2 }, { text: 'tam', start: 5, end: 5.2 }],
                      { mode: 'words', words: 1, minDur: 0.7 });
check('minDur wydluza', Math.abs(krotkie[0].end - 0.7) < 1e-9, krotkie[0].end);
var cisk = S.group([{ text: 'a', start: 0, end: 0.1 }, { text: 'b', start: 0.3, end: 0.4 }],
                   { mode: 'words', words: 1, gap: 10, minDur: 0.7 });
check('brak nachodzenia', cisk[0].end <= cisk[1].start, cisk[0].end + ' <= ' + cisk[1].start);

console.log('\nSRT:');
check('kod czasu', S.stamp(3725.5) === '01:02:05,500', S.stamp(3725.5));
check('zero', S.stamp(0) === '00:00:00,000');
check('ujemne obcinane', S.stamp(-5) === '00:00:00,000');
var out = S.srt([{ start: 1, end: 2.5, text: 'pierwszy\nnapis' }, { start: 3, end: 4, text: 'drugi' }], 0);
check('struktura', out === '1\n00:00:01,000 --> 00:00:02,500\npierwszy\nnapis\n\n2\n00:00:03,000 --> 00:00:04,000\ndrugi\n',
      JSON.stringify(out));
check('offset In', S.srt([{ start: 0, end: 1, text: 'x' }], 10).indexOf('00:00:10,000 --> 00:00:11,000') > 0);
check('pusto', S.srt([], 0) === '');

console.log('\nCalosc (build):');
var b = S.build({ words: raw(ZDANIE) }, { mode: 'words', words: 5, sentences: false }, 2.5);
check('napisy i srt', b.caps.length === 3 && b.srt.split('\n\n').length === 3, b.caps.length + ' napisow');
check('statystyki', b.stats.count === 3 && b.stats.longestLine > 0, JSON.stringify(b.stats));
check('offset w srt', b.srt.indexOf('00:00:02,500') === 2, b.srt.slice(0, 40));
check('bez slow nie wybucha', S.build({}, {}, 0).caps.length === 0);

console.log('\nUstawienia:');
check('zla wartosc -> domyslna', S.opts({ words: 'abc' }).words === S.DEF.words);
check('zakres przycinany', S.opts({ words: 999 }).words === S.LIMITS.words[1] && S.opts({ chars: 1 }).chars === S.LIMITS.chars[0]);
check('przecinek jako kropka', S.opts({ gap: '0,8' }).gap === 0.8);
check('linie tylko 1 lub 2', S.opts({ lines: 5 }).lines === 2);

console.log('\nNazwa pliku:');
check('z nazwy sekwencji', S.fileName('Odcinek 12', 'pl') === 'Odcinek 12.pl.srt');
check('bez zlych znakow', S.fileName('a/b:c*?', 'en') === 'a-b-c--.en.srt', S.fileName('a/b:c*?', 'en'));
check('pusta nazwa', S.fileName('', 'pl') === 'sekwencja.pl.srt');

console.log('\nStyle:');
var st1 = S.style('word').set, w1 = S.build({ words: raw(['Ala', 'ma', 'kota.']) }, st1, 0).caps;
check('1 slowo: wielkie, bez kropki', w1.length === 3 && w1[2].text === 'KOTA', w1.map(function (c) { return c.text; }).join('|'));
check('1 slowo: trzyma sie do nastepnego', w1[0].end === w1[1].start && w1[1].end === w1[2].start, JSON.stringify(w1.map(function (c) { return [c.start, c.end]; })));
check('styl rozpoznany z ustawien', S.styleOf(st1) === 'word' && S.styleOf(S.style('classic').set) === 'classic' && S.styleOf({ words: 7 }) === '');
var bu = S.build({ words: raw(['raz', 'dwa', 'trzy', 'cztery'], [2]) }, S.style('build').set, 0).caps;
check('narasta: raz / raz dwa, po pauzie nowy napis', bu.map(function (c) { return c.text; }).join('|') === 'raz|raz dwa|trzy|trzy cztery',
      bu.map(function (c) { return c.text; }).join('|'));
check('narasta: krok do nastepnego slowa, bez dziur', bu[0].end === bu[1].start && bu[2].end === bu[3].start, JSON.stringify(bu.map(function (c) { return [c.start, c.end]; })));
check('narasta: SRT ma wpis na kazde slowo', S.build({ words: raw(['a1', 'b2', 'c3']) }, S.style('build').set, 0).srt.split('-->').length === 4);
var hold = S.build({ words: raw(['a1', 'b2', 'c3', 'd4'], [2]) }, { mode: 'words', words: 1, hold: true, minDur: 0 }, 0).caps;
check('hold nie mostkuje pauzy dluzszej niz gap', hold[1].end < hold[2].start && hold[0].end === hold[1].start, JSON.stringify(hold.map(function (c) { return [c.start, c.end]; })));
var cl = S.clips([{ start: 0.01, end: 0.02, lines: ['A'] }, { start: 0.02, end: 1, lines: ['B', 'C'] }, { start: 0.99, end: 2, lines: ['D'] }], 10, 25);
check('mogrt: klatki, offset, min. klatka, bez nakladania, linie \\r', JSON.stringify(cl) ===
      JSON.stringify([{ s: 10, e: 10.04, t: 'A' }, { s: 10.04, e: 11, t: 'B\rC' }, { s: 11, e: 12, t: 'D' }]), JSON.stringify(cl));

console.log('\nDuze wejscie:');
var many = [], i;
for (i = 0; i < 12000; i++) many.push({ word: 'slowo' + i, start: i * 0.4, end: i * 0.4 + 0.35 });
var t0 = Date.now();
var big = S.build({ words: many }, { mode: 'chars', chars: 42, lines: 2 }, 0);
var ms = Date.now() - t0;
check('80 minut mowy pod 300 ms', ms < 300, ms + ' ms, ' + big.caps.length + ' napisow');

console.log(fails ? '\n' + fails + ' bledow' : '\n' + 'Wszystko przeszlo');
process.exit(fails ? 1 : 0);
