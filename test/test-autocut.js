/* Testy logiki auto-cuta. Uruchom: node test/test-autocut.js
   Ostatnia czesc idzie przez prawdziwy ffmpeg na wygenerowanym dzwieku
   o znanym ukladzie mowy i ciszy - sprawdza caly lancuch, nie same funkcje. */
var A = require('../js/autocut.js');
var cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
var fails = 0;

function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name + (detail ? '  (' + detail + ')' : '')); }
  else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails++; }
}
function near(a, b, tol) { return Math.abs(a - b) <= (tol || 0.01); }

console.log('Ustawienia domyslne:');
check('prog -30 dB', A.DEF.db === -30, String(A.DEF.db));
check('prog zawsze na minusie', A.LIMITS.db.min < 0 && A.LIMITS.db.max < 0,
      A.LIMITS.db.min + '..' + A.LIMITS.db.max);
check('domyslny prog miesci sie w zakresie',
      A.DEF.db >= A.LIMITS.db.min && A.DEF.db <= A.LIMITS.db.max);

console.log('Parsowanie:');
var stderrText = [
  '[Parsed_silencedetect_0 @ 0x1] silence_start: 1.999938',
  '[Parsed_silencedetect_0 @ 0x1] silence_end: 5.000063 | silence_duration: 3.000125'
].join('\n');
var meta = ['frame:35   pts:35840   pts_time:2.24',
            'lavfi.silence_start=1.999938',
            'frame:78   pts:79872   pts_time:4.992',
            'lavfi.silence_end=5.000063',
            'lavfi.silence_duration=3.000125'].join('\n');

var p1 = A.parse(stderrText), p2 = A.parse(meta);
check('format ze stderr', p1.length === 1 && near(p1[0].start, 2) && near(p1[0].end, 5), JSON.stringify(p1));
check('format z ametadata', p2.length === 1 && near(p2[0].start, 2) && near(p2[0].end, 5), JSON.stringify(p2));
check('oba daja to samo', JSON.stringify(p1) === JSON.stringify(p2));
check('pusto', A.parse('').length === 0 && A.parse(null).length === 0);
check('smieci bez czasow', A.parse('frame:1\nnic tu nie ma').length === 0);

var urwane = A.parse('lavfi.silence_start=8.0', 10);
check('cisza do konca zamknieta na duration', urwane.length === 1 && urwane[0].end === 10, JSON.stringify(urwane));
check('cisza do konca bez duration - pomijana', A.parse('lavfi.silence_start=8.0').length === 0);
var wiele = A.parse('silence_start: 1\nsilence_end: 2\nsilence_start: 5\nsilence_end: 9');
check('dwie ciszki', wiele.length === 2 && wiele[1].start === 5 && wiele[1].end === 9);

console.log('Przyciecie do klatek:');
check('poczatek w gore', near(A.snap(2.15, 30, 1), 65 / 30, 0.0001), String(A.snap(2.15, 30, 1)));
check('koniec w dol', near(A.snap(4.85, 30, -1), 145 / 30, 0.0001), String(A.snap(4.85, 30, -1)));
check('rowna klatka zostaje', A.snap(2, 30, 1) === 2 && A.snap(2, 30, -1) === 2);
check('bez fps nie rusza', A.snap(2.15, 0, 1) === 2.15 && A.snap(2.15, null, -1) === 2.15);

console.log('Plan ciec:');
var r = A.plan([{ start: 2, end: 5 }], { pad: 0.15, minCut: 0.3, duration: 10 });
check('oddech z obu stron', near(r.cuts[0].start, 2.15) && near(r.cuts[0].end, 4.85), JSON.stringify(r.cuts[0]));

r = A.plan([{ start: 2, end: 2.5 }], { pad: 0.15, minCut: 0.3 });
check('za krotkie po oddechu - odpada', r.cuts.length === 0, JSON.stringify(r.cuts));

r = A.plan([{ start: 2, end: 5 }], { pad: 0.15, minCut: 0.3, offset: 60 });
check('przesuniecie o In', near(r.cuts[0].start, 62.15) && near(r.cuts[0].end, 64.85), JSON.stringify(r.cuts[0]));

r = A.plan([{ start: 5, end: 9 }, { start: 1, end: 3 }], { pad: 0, minCut: 0.3 });
check('sortowanie po czasie', r.cuts[0].start === 1 && r.cuts[1].start === 5);

r = A.plan([{ start: 1, end: 5 }, { start: 4, end: 8 }], { pad: 0, minCut: 0.3 });
check('nachodzace scalone', r.cuts.length === 1 && r.cuts[0].start === 1 && r.cuts[0].end === 8, JSON.stringify(r.cuts));

r = A.plan([{ start: 2, end: 5 }], { pad: 0.15, minCut: 0.3, fps: 30, duration: 10 });
check('ciecie lezy na klatkach', near(r.cuts[0].start * 30, Math.round(r.cuts[0].start * 30), 0.001) &&
      near(r.cuts[0].end * 30, Math.round(r.cuts[0].end * 30), 0.001), JSON.stringify(r.cuts[0]));
check('klatki nie zjadaja mowy', r.cuts[0].start >= 2.15 && r.cuts[0].end <= 4.85, JSON.stringify(r.cuts[0]));

check('brak ciszy = brak ciec', A.plan([], { duration: 10 }).cuts.length === 0);
check('domyslne ustawienia dzialaja', A.plan([{ start: 2, end: 5 }], {}).cuts.length === 1);

console.log('Statystyki:');
var st = A.plan([{ start: 2, end: 5 }, { start: 10, end: 12 }], { pad: 0, minCut: 0.3, duration: 100 }).stats;
check('liczba ciec', st.count === 2);
check('wyciety czas', near(st.removed, 5), String(st.removed));
check('dlugosc po cieciu', near(st.after, 95), String(st.after));
check('procent', near(st.percent, 5), String(st.percent));
check('bez duration procent nie wybucha', A.plan([{ start: 2, end: 5 }], { pad: 0 }).stats.percent === 0);

console.log('Zegar:');
check('sekundy', A.clock(65) === '1:05', A.clock(65));
check('godziny', A.clock(3725) === '1:02:05', A.clock(3725));
check('zero', A.clock(0) === '0:00');

console.log('Caly lancuch przez prawdziwy ffmpeg:');
var FFMPEG = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].filter(fs.existsSync)[0] || 'ffmpeg';
var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prtoolkit-cut-'));
var wav = path.join(tmp, 'mowa.wav'), meta2 = path.join(tmp, 'cisza.txt');

/* Uklad: mowa 2 s, CISZA 3 s, mowa 1,5 s, cisza 0,4 s (za krotka),
   mowa 2 s, CISZA 2 s do konca. Razem 10,9 s. */
try {
  cp.execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'sine=frequency=200:duration=2',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=300:duration=1.5',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:duration=0.4',
    '-f', 'lavfi', '-i', 'sine=frequency=250:duration=2',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:duration=2',
    '-filter_complex', '[0][1][2][3][4][5]concat=n=6:v=0:a=1[a]',
    '-map', '[a]', '-ar', '16000', '-ac', '1', wav]);

  var o = { db: -38, minSilence: 1.5, pad: 0.15, minCut: 0.3 };
  cp.execFileSync(FFMPEG, A.args(wav, meta2, o));
  var raw = fs.readFileSync(meta2, 'utf8');
  var sil = A.plan(A.parse(raw, 10.9), { db: o.db, minSilence: o.minSilence, pad: o.pad,
                                         minCut: o.minCut, fps: 30, duration: 10.9 });

  check('dwie ciszki wykryte', sil.cuts.length === 2, JSON.stringify(sil.cuts));
  check('pierwsza to ta 3-sekundowa', sil.cuts[0] && near(sil.cuts[0].start, 2.15, 0.05) &&
        near(sil.cuts[0].end, 4.85, 0.05), JSON.stringify(sil.cuts[0]));
  // Cisza 8,9-10,9 s; z oddechem 9,05-10,75, po przycieciu do klatek 30 fps.
  check('druga siega konca', sil.cuts[1] && near(sil.cuts[1].start, 9.05, 0.05) &&
        near(sil.cuts[1].end, 10.75, 0.05), JSON.stringify(sil.cuts[1]));
  check('cisza 0,4 s pominieta', !sil.cuts.some(function (c) { return c.start > 6 && c.start < 7; }));
  check('wylatuje okolo 4,3 s', near(sil.stats.removed, 4.33, 0.1), sil.stats.removed.toFixed(2) + ' s');
  check('zostaje okolo 6,6 s', near(sil.stats.after, 6.57, 0.1), sil.stats.after.toFixed(2) + ' s');

  /* Najwazniejszy test calego ekranu: ciecie nie moze nachodzic na mowe.
     Mowa siedzi w 0-2, 5-6,5 i 6,9-8,9 s. */
  var mowa = [[0, 2], [5, 6.5], [6.9, 8.9]];
  var kolizja = null;
  sil.cuts.forEach(function (c) {
    mowa.forEach(function (m) {
      if (c.start < m[1] && c.end > m[0]) kolizja = JSON.stringify(c) + ' na ' + JSON.stringify(m);
    });
  });
  check('zadne ciecie nie nachodzi na mowe', !kolizja, kolizja || '');

  // Wyzszy prog lapie wiecej, nizszy mniej - suwak musi realnie dzialac.
  cp.execFileSync(FFMPEG, A.args(wav, meta2, { db: -38, minSilence: 0.3 }));
  var gesto = A.plan(A.parse(fs.readFileSync(meta2, 'utf8'), 10.9),
                     { pad: 0.05, minCut: 0.1, duration: 10.9 });
  check('nizszy prog minimalnej ciszy lapie tez ta krotka', gesto.cuts.length === 3,
        JSON.stringify(gesto.cuts.length));

  /* Kierunek progu. Cisza cyfrowa (-inf dB) nie odroznia progow, wiec
     material ma szum tla - tak jak prawdziwe nagranie z pokoju.
     Mowa 2 s, cisza 3 s, mowa 2 s, cisza 3 s, mowa 2 s, pod spodem szum. */
  var pokoj = path.join(tmp, 'pokoj.wav');
  cp.execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'sine=frequency=200:duration=2',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=300:duration=2',
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=250:duration=2',
    '-f', 'lavfi', '-i', 'anoisesrc=d=12:c=pink:a=0.012:r=44100',
    '-filter_complex', '[0][1][2][3][4]concat=n=5:v=0:a=1[s];' +
                       '[s][5]amix=inputs=2:duration=shortest:normalize=0[a]',
    '-map', '[a]', '-ar', '16000', '-ac', '1', pokoj]);

  function ileCiec(db) {
    cp.execFileSync(FFMPEG, A.args(pokoj, meta2, { db: db, minSilence: 1 }));
    return A.plan(A.parse(fs.readFileSync(meta2, 'utf8'), 12),
                  { pad: 0.15, minCut: 0.3, duration: 12 }).cuts.length;
  }

  var drabina = [-50, -45, -38, -30, -25, -20].map(ileCiec);
  var rosnie = drabina.every(function (n, i) { return i === 0 || n >= drabina[i - 1]; });
  check('wyzszy prog nigdy nie tnie mniej', rosnie, JSON.stringify(drabina));
  check('nisko nie tnie nic, wysoko tnie', drabina[0] === 0 && drabina[drabina.length - 1] > 0,
        '-50 dB: ' + drabina[0] + ' ciec, -20 dB: ' + drabina[drabina.length - 1]);
  check('domyslne -30 dB lapie cisze w nagraniu z szumem', ileCiec(A.DEF.db) === 2,
        String(ileCiec(A.DEF.db)));
} catch (e) {
  check('ffmpeg dostepny', false, String(e.message).split('\n')[0]);
}
fs.rmSync(tmp, { recursive: true, force: true });


/* ---------------------------------------------------------------
   Pomocnicze z host.jsx. Sa czyste (liczby i stringi), wiec da sie
   je sprawdzic w node - wystarczy wczytac plik i wyciagnac funkcje.
   Premiere'owe API nie jest tu potrzebne: host.jsx na poziomie
   glownym tylko deklaruje funkcje i stale.
   --------------------------------------------------------------- */
console.log('\nhost.jsx - czas i zakresy:');
var H = (function () {
  var src = fs.readFileSync(path.join(__dirname, '..', 'jsx', 'host.jsx'), 'utf8');
  var names = ['ptCutTc', 'ptCutOrder', 'ptCutInside', 'ptCutShiftAt', 'ptCutSame',
               'ptCutForms', 'ptCutDet', 'ptCutSnap', 'ptCutEdgeAt', 'ptCutMidIn',
               'PT_TICKS_PER_SEC'];
  return new Function(src + '\nreturn {' + names.map(function (k) { return k + ':' + k; }).join(',') + '};')();
})();
var TPS = H.PT_TICKS_PER_SEC;

check('timecode calej sekundy', H.ptCutTc(65, 30) === '00:01:05:00', H.ptCutTc(65, 30));
check('timecode z klatkami', H.ptCutTc(1.5, 30) === '00:00:01:15', H.ptCutTc(1.5, 30));
check('timecode godzin', H.ptCutTc(3725.2, 25) === '01:02:05:05', H.ptCutTc(3725.2, 25));
check('timecode klatka nie wychodzi poza fps',
      [23.976, 25, 29.97, 30, 50, 59.94, 60].every(function (f) {
        for (var s = 0; s < 4; s += 0.013) {
          var ff = parseInt(H.ptCutTc(s, f).split(':')[3], 10);
          if (!(ff >= 0 && ff < Math.round(f))) return false;
        }
        return true;
      }));
check('bez fps nie ma timecode', H.ptCutTc(5, 0) === null && H.ptCutTc(5, null) === null);

var forms = H.ptCutForms(2 * TPS, 30, 0);
check('postaci czasu: sekundy pierwsze (ta przeszla w Premiere), ticks drugie',
      forms[0][0] === 'secs' && forms[0][1] === '2' &&
      forms[1][0] === 'ticks' && forms[1][1] === String(2 * TPS), forms[0][1] + ' / ' + forms[1][1]);
check('bez zeroPoint nie ma postaci tc0', forms[3][1] === null);
check('z zeroPoint tc0 jest przesuniete',
      H.ptCutForms(2 * TPS, 30, 3600)[3][1] === '01:00:02:00',
      H.ptCutForms(2 * TPS, 30, 3600)[3][1]);
check('wszystkie postaci sa stringami albo null', forms.every(function (f) {
  return f[1] === null || typeof f[1] === 'string';
}));

/* Kratka klatek. Razor w Premiere klei ciecie do klatki, wiec zakresy
   zaokraglamy sami - inaczej brzegi klipow nie zgadzaja sie z zakresami. */
var FR = TPS / 30;
check('czas na klatce zostaje', H.ptCutSnap(2 * TPS, 1 / 30) === 2 * TPS);
check('czas miedzy klatkami idzie do najblizszej',
      H.ptCutSnap(2 * TPS + FR * 0.4, 1 / 30) === 2 * TPS &&
      H.ptCutSnap(2 * TPS + FR * 0.6, 1 / 30) === 2 * TPS + FR);
check('bez fps nie rusza czasu', H.ptCutSnap(12345, 0) === 12345 && H.ptCutSnap(12345, null) === 12345);

var kl = [{ start: 0, end: 3 * TPS }, { start: 3 * TPS, end: 5 * TPS }];
check('granica klipu w punkcie ciecia', H.ptCutEdgeAt(kl, 3 * TPS, FR * 1.5));
check('granica przesunieta o klatke jeszcze lapie', H.ptCutEdgeAt(kl, 3 * TPS + FR, FR * 1.5));
check('granica przesunieta o pol sekundy to pudlo', !H.ptCutEdgeAt(kl, 3.5 * TPS, FR * 1.5));
check('poczatek i koniec toru tez sa granicami',
      H.ptCutEdgeAt(kl, 0, FR * 1.5) && H.ptCutEdgeAt(kl, 5 * TPS, FR * 1.5));
check('pusty tor nie ma zadnej granicy', !H.ptCutEdgeAt([], 3 * TPS, FR * 1.5));

/* Kwalifikacja do usuniecia idzie po SRODKU klipu. Tak wyglada realny przypadek
   z Premiere: razor przyklein brzegi do klatek, wiec klip ciszy jest o klatke
   szerszy niz zakres - poprzedni test na zawieranie odrzucal go i nie usuwal nic. */
var zakresy = [{ start: 1 * TPS, end: 2 * TPS }, { start: 5 * TPS, end: 6 * TPS }];
check('klip dokladnie na zakresie idzie do usuniecia',
      H.ptCutMidIn({ start: 1 * TPS, end: 2 * TPS }, zakresy) === 0);
check('klip o klatke szerszy od zakresu tez',
      H.ptCutMidIn({ start: 1 * TPS - FR, end: 2 * TPS + FR }, zakresy) === 0);
check('klip w drugim zakresie ma swoj numer',
      H.ptCutMidIn({ start: 5 * TPS, end: 6 * TPS }, zakresy) === 1);
check('klip z mowa zostaje', H.ptCutMidIn({ start: 2 * TPS, end: 5 * TPS }, zakresy) === -1);
check('klip wystajacy poza zakres wiekszoscia dlugosci zostaje',
      H.ptCutMidIn({ start: 1.5 * TPS, end: 4 * TPS }, zakresy) === -1);
check('bez zakresow nic nie jest do usuniecia',
      H.ptCutMidIn({ start: 1 * TPS, end: 2 * TPS }, []) === -1);

var kolejnosc = H.ptCutOrder(forms, 'tc').map(function (f) { return f[0]; });
check('sprawdzona postac idzie pierwsza', kolejnosc[0] === 'tc', kolejnosc.join(','));
check('reszta postaci zostaje jako zapas', kolejnosc.length === forms.length &&
      kolejnosc.indexOf('ticks') > 0 && kolejnosc.indexOf('secs') > 0, kolejnosc.join(','));
check('nieznana nazwa nie gubi zadnej postaci',
      H.ptCutOrder(forms, 'nic').length === forms.length);

// Klip 1..5 s, pol klatki zapasu przy 30 fps.
var items = [{ start: 1 * TPS, end: 5 * TPS }, { start: 8 * TPS, end: 9 * TPS }];
var pad = TPS / 60;
check('punkt w srodku klipu nadaje sie do ciecia', H.ptCutInside(items, 3 * TPS, pad));
check('punkt w dziurze nie nadaje sie', !H.ptCutInside(items, 6.5 * TPS, pad));
check('poczatek klipu nie nadaje sie (nie ma czego ciac)', !H.ptCutInside(items, 1 * TPS, pad));
check('koniec klipu nie nadaje sie', !H.ptCutInside(items, 5 * TPS, pad));
check('klatke za poczatkiem juz tak', H.ptCutInside(items, 1 * TPS + TPS / 30, pad));
check('punkt w drugim klipie tez lapie', H.ptCutInside(items, 8.5 * TPS, pad));
check('pusty tor nie ma gdzie ciac', !H.ptCutInside([], 3 * TPS, pad));

var cuts = [{ start: 10 * TPS, end: 12 * TPS }, { start: 20 * TPS, end: 20.5 * TPS }];
check('przed pierwszym cieciem klip stoi', H.ptCutShiftAt(cuts, 5 * TPS) === 0);
check('za pierwszym cieciem jedzie o jego dlugosc',
      H.ptCutShiftAt(cuts, 15 * TPS) === 2 * TPS);
check('za oboma cieciami jedzie o sume',
      H.ptCutShiftAt(cuts, 30 * TPS) === 2.5 * TPS);
check('klip zaczynajacy sie dokladnie na koncu ciecia juz jedzie',
      H.ptCutShiftAt(cuts, 12 * TPS) === 2 * TPS);
check('klip w srodku ciecia nie jedzie (i tak leci do usuniecia)',
      H.ptCutShiftAt(cuts, 11 * TPS) === 0);

check('rowne z dokladnoscia do milisekundy', H.ptCutSame(TPS, TPS + TPS / 2000));
check('roznica pol klatki to za duzo', !H.ptCutSame(TPS, TPS + TPS / 60));
check('NaN nigdy nie jest rowny', !H.ptCutSame(NaN, 0));

check('raport na tor czyta sie jednym rzutem oka',
      H.ptCutDet([{ name: 'V1', items: [1, 2, 3], rz: 4, rm: 1, sh: 2 }])[0] ===
      'V1 klipy=3 rz=4 rm=1 sh=2',
      H.ptCutDet([{ name: 'V1', items: [1, 2, 3], rz: 4, rm: 1, sh: 2 }])[0]);

console.log('Sciezka w filtrze ffmpeg (Windows C:):');
check('dwukropek dysku z podwojna ucieczka', A.filterPath('C:\\Temp\\a.txt') === 'C\\\\:/Temp/a.txt', A.filterPath('C:\\Temp\\a.txt'));
check('zwykla sciezka bez zmian', A.filterPath('/tmp/a.txt') === '/tmp/a.txt');
check('args uzywaja ucieczki', A.args('x.wav', 'C:/t/c.txt', {}).join(' ').indexOf('file=C\\\\:/t/c.txt') > 0);

console.log('Szybka droga - dzwiek z plikow klipow:');
var J = A.sourceJobs([{ path: 'a', start: 0, end: 100, inPoint: 0, speed: 1 },
                      { path: 'a', start: 100, end: 200, inPoint: 300, speed: 1 },
                      { path: 'a', start: 200, end: 210, inPoint: 110, speed: 1 },
                      { path: 'b', start: 0, end: 50, inPoint: 5, speed: 2 }], 0, 1000);
check('bliskie kawalki jednego pliku w jednym przebiegu, odlegle osobno',
      JSON.stringify(J.map(function (j) { return [j.path, j.from, j.to]; })) === '[["a",0,120],["a",300,400],["b",5,105]]',
      JSON.stringify(J));
check('zakres In/Out przycina czytanie',
      JSON.stringify(A.sourceJobs([{ path: 'a', start: 0, end: 100, inPoint: 10, speed: 1 }], 20, 50)
        .map(function (j) { return [j.from, j.to]; })) === '[[30,60]]');
var sa = A.sourceArgs({ path: 'C:/N/x.mp4', from: 12.5, to: 42.5 }, 'o.txt', {});
check('-ss i -t przed -i, jeden strumien, bez obrazu', sa.join(' ').indexOf('-ss 12.500 -t 30.000 -i C:/N/x.mp4 -map 0:a:0 -vn') > 0, sa.join(' '));
// Dwa tory: kamera (mowa 0-10, cisza 10-20, mowa 20-30) i drugi mikrofon, ktory
// mowi w 14-16 - cisza osi to tylko 10-14 i 16-20.
var cl = [{ path: 'cam', start: 0, end: 30, inPoint: 0, speed: 1 }, { path: 'mic', start: 0, end: 30, inPoint: 100, speed: 1 }];
var jj = [{ path: 'cam', from: 0, to: 30, text: 'lavfi.silence_start=10\nlavfi.silence_end=20\n' },
          { path: 'mic', from: 100, to: 130, text: 'lavfi.silence_start=0\nlavfi.silence_end=14\nlavfi.silence_start=16\n' }];
var g = A.sourceSilences(cl, jj, 0, 30, { minSilence: 1.5 });
check('mowa z dwoch torow sie sumuje', JSON.stringify(g) === '[{"start":10,"end":14},{"start":16,"end":20}]', JSON.stringify(g));
g = A.sourceSilences([{ path: 'cam', start: 5, end: 10, inPoint: 0, speed: 1 }],
                     [{ path: 'cam', from: 0, to: 5, text: '' }], 0, 20, { minSilence: 1.5 });
check('puste miejsce osi bez klipu to cisza', JSON.stringify(g) === '[{"start":0,"end":5},{"start":10,"end":20}]', JSON.stringify(g));
g = A.sourceSilences([{ path: 'f', start: 100, end: 120, inPoint: 0, speed: 2 }],
                     [{ path: 'f', from: 0, to: 40, text: 'lavfi.silence_start=10\nlavfi.silence_end=20\n' }], 100, 120, { minSilence: 1.5 });
check('predkosc klipu i poczatek zakresu', JSON.stringify(g) === '[{"start":5,"end":10}]', JSON.stringify(g));
g = A.sourceSilences(cl, [{ path: 'cam', from: 0, to: 30, text: 'lavfi.silence_start=10\nlavfi.silence_end=11\n' },
                          { path: 'mic', from: 100, to: 130, text: 'lavfi.silence_start=0\n' }], 0, 30, { minSilence: 1.5 });
check('za krotka cisza po zsumowaniu wypada', g.length === 0, JSON.stringify(g));

console.log('Kazda sciezka osobno - bez mieszania:');
var gr = A.groupStreams([{ path: 'obs', track: 2, start: 0, inPoint: 0 }, { path: 'obs', track: 1, start: 0, inPoint: 0 },
                         { path: 'obs', track: 1, start: 50, inPoint: 50 }, { path: 'cam', track: 3, start: 0, inPoint: 0 }]);
check('grupa: ten sam plik, poczatek i punkt wejscia, kolejnosc wg toru',
      gr[1].sub === 0 && gr[0].sub === 1 && gr[0].group === 2 && gr[2].group === 1 && gr[3].group === 1,
      JSON.stringify(gr.map(function (c) { return c.track + ':' + c.sub + '/' + c.group; })));
check('proba potrzebna tylko dla grup wieloklipowych', JSON.stringify(A.probesNeeded(gr)) === '[{"path":"obs","n":2}]');
A.applyProbe(gr, 'obs', false);
check('bez drugiego strumienia = kanaly', gr[1].sel === 'c:0' && gr[0].sel === 'c:1' && !gr[2].sel);
var ch = A.sourceInput({ path: 'obs', sel: 'c:1', from: 0, to: 5 }, 'X').join(' ');
check('kanal: strumien 0 i pan na jeden kanal', ch.indexOf('-map 0:a:0') > 0 && ch.indexOf('pan=mono|c0=c1,X') > 0, ch);
var st = A.sourceInput({ path: 'obs', sel: 'a:2', from: 0, to: 5 }, 'X').join(' ');
check('strumien: -map 0:a:2 bez pan', st.indexOf('-map 0:a:2') > 0 && st.indexOf('pan=') < 0, st);
check('osobne przebiegi dla strumieni tego samego pliku',
      A.sourceJobs([{ path: 'f', sel: 'a:0', start: 0, end: 10, inPoint: 0, speed: 1 },
                    { path: 'f', sel: 'a:1', start: 0, end: 10, inPoint: 0, speed: 1 }], 0, 10).length === 2);

console.log('Szybka droga przez prawdziwy ffmpeg (sciezka z dwukropkiem i apostrofem):');
try {
  var dir = path.join(tmp, "Nagrania: O'Brien, 1"), src = path.join(dir, 'kamera.m4a'), outTxt = path.join(dir, 'c:isza.txt');
  fs.mkdirSync(dir, { recursive: true });
  // mowa 4 s, cisza 3 s, mowa 4 s, cisza 3 s, mowa 4 s = 18 s
  cp.execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'sine=frequency=220:duration=18',
    '-af', "volume='if(between(t,4,7)+between(t,11,14),0,1)':eval=frame", '-c:a', 'aac', src]);
  var job = A.sourceJobs([{ path: src, start: 50, end: 62, inPoint: 3, speed: 1 }], 50, 62)[0];
  var t0 = Date.now();
  cp.execFileSync(FFMPEG, A.sourceArgs(job, outTxt, { db: -30, minSilence: 1 }));
  job.text = fs.readFileSync(outTxt, 'utf8');
  var gs = A.sourceSilences([{ path: src, start: 50, end: 62, inPoint: 3, speed: 1 }], [job], 50, 62, { minSilence: 1 });
  check('dwie cisze w miejscach osi (1-4 i 8-11 od poczatku klipu)',
        gs.length === 2 && near(gs[0].start, 1, 0.1) && near(gs[0].end, 4, 0.1) && near(gs[1].start, 8, 0.1) && near(gs[1].end, 11, 0.1),
        JSON.stringify(gs) + ' w ' + (Date.now() - t0) + ' ms');
  // OBS: mikrofon (strumien 0, mowa z pauzami) i gra (strumien 1, bez przerwy) w jednym pliku.
  var obs = path.join(dir, 'obs.mp4');
  cp.execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'sine=f=220:d=20', '-f', 'lavfi', '-i', 'sine=f=500:d=20', '-filter_complex',
    "[0]volume='if(between(mod(t,10),6,10),0,1)':eval=frame[m];[1]volume=0.5[g]", '-map', '[m]', '-map', '[g]', '-c:a', 'aac', obs]);
  var oc = A.groupStreams([{ path: obs, track: 1, start: 0, end: 20, inPoint: 0, speed: 1 },
                           { path: obs, track: 2, start: 0, end: 20, inPoint: 0, speed: 1 }]);
  var pr = A.probesNeeded(oc)[0], okStream = true;
  try { cp.execFileSync(FFMPEG, A.probeArgs(pr.path, pr.n - 1), { stdio: 'ignore' }); } catch (e) { okStream = false; }
  A.applyProbe(oc, obs, okStream);
  var mic = oc.filter(function (c) { return c.track === 1; }), oj = A.sourceJobs(mic, 0, 20);
  cp.execFileSync(FFMPEG, A.sourceArgs(oj[0], outTxt, { db: -30, minSilence: 1 }));
  oj[0].text = fs.readFileSync(outTxt, 'utf8');
  var os = A.sourceSilences(mic, oj, 0, 20, { minSilence: 1 });
  check('OBS: sam mikrofon, gra z drugiego strumienia nie zaslania pauz',
        okStream && os.length === 2 && near(os[0].start, 6, 0.1) && near(os[1].end, 20, 0.1), JSON.stringify(os));
} catch (e) {
  check('ffmpeg na pliku zrodlowym', false, String(e.message || e).split('\n')[0]);
}

console.log('\nptSeqSetOut na atrapie (Out po cieciu w In/Out):');
(function () {
  var TPS2 = 254016000000;
  function T() { this._t = 0; }
  Object.defineProperty(T.prototype, 'seconds', { get: function () { return this._t / TPS2; }, set: function (v) { this._t = Math.round(v * TPS2); } });
  Object.defineProperty(T.prototype, 'ticks', { get: function () { return String(this._t); } });
  function run(accept) {
    var out = 120, seq = { end: String(200 * TPS2), timebase: String(TPS2 / 25),
      getInPointAsTime: function () { var t = new T(); t.seconds = 60; return t; },
      getOutPointAsTime: function () { var t = new T(); t.seconds = out; return t; },
      setOutPoint: function (v) {
        if (accept === 'ticks' && typeof v === 'string') out = Number(v) / TPS2;
        if (accept === 'secs' && typeof v === 'number') out = v;
        if (accept === 'time' && v instanceof T) out = v.seconds;
      } };
    var src = fs.readFileSync(path.join(__dirname, '..', 'jsx', 'host.jsx'), 'utf8');
    var f = new Function('app', 'Time', src + '\nreturn ptSeqSetOut;')({ project: { activeSequence: seq } }, T);
    return JSON.parse(f(100.4));
  }
  var r1 = run('secs'), r2 = run('ticks'), r3 = run('time'), r4 = run('none');
  check('Out w sekundach', r1.ok && r1.how === 'secs' && Math.abs(r1.out - 100.4) < 1e-6, JSON.stringify(r1));
  check('Out w tickach (sekundy zignorowane)', r2.ok && r2.how === 'ticks', JSON.stringify(r2));
  check('Out jako Time', r3.ok && r3.how === 'time', JSON.stringify(r3));
  check('nic nie przeszlo - blad, nie cisza', !r4.ok && r4.notes.length === 3, JSON.stringify(r4));
})();

console.log(fails ? '\n' + fails + ' bledow' : '\nWszystko przeszlo');
process.exit(fails ? 1 : 0);
