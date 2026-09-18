/* Testy logiki narzedzi dodatkowych. Uruchom: node test/test-extras.js
   Beaty: syntetyczny klik (znane momenty) + utwory demo Serato z tagiem BPM,
   jesli sa na dysku. Wymaga ffmpeg. */
var X = require('../js/extras.js');
var cp = require('child_process'), fs = require('fs'), path = require('path');
var fails = 0;

function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name + (detail ? '  (' + detail + ')' : '')); }
  else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails++; }
}

var FFMPEG = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].filter(fs.existsSync)[0] || 'ffmpeg';
var RATE = 11025;

// Te same argumenty, ktorych uzywa panel (extras-ui.js).
function decode(args) {
  var buf = cp.execFileSync(FFMPEG, ['-v', 'error'].concat(args,
    ['-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-']), { maxBuffer: 256 * 1024 * 1024 });
  // Kopia: Buffer z puli Node moze zaczynac sie w polowie 4-bajtowego slowa.
  return new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
}

console.log('Zegar:');
check('0 s', X.clock(0) === '0:00');
check('75.9 s w dol', X.clock(75.9) === '1:15');
check('godzina', X.clock(3725) === '1:02:05', X.clock(3725));

check('liczba mnoga', [1, 2, 5, 12, 22].map(function (n) { return X.plural(n, 'klip', 'klipy', 'klipow'); }).join(',') ===
      '1 klip,2 klipy,5 klipow,12 klipow,22 klipy');

console.log('Rozdzialy:');
var ch = X.chapters([{ sec: 0, name: 'Start' }, { sec: 65, name: 'Budowa' }, { sec: 30.5, name: '' , comment: 'Farma' }], 200);
check('sortowanie i tytul z komentarza', ch.text === '0:00 Start\n0:30 Farma\n1:05 Budowa', JSON.stringify(ch.text));
check('poprawne bez problemow', ch.valid && !ch.problems.length, ch.problems.join('; '));
ch = X.chapters([{ sec: 12, name: 'A' }, { sec: 40, name: 'B' }], 90);
check('dopisuje 0:00 Intro', ch.items[0].title === 'Intro' && ch.valid, ch.text);
ch = X.chapters([{ sec: 0, name: 'A' }, { sec: 5, name: 'B' }, { sec: 50, name: 'C' }], 55);
check('za krotkie rozdzialy wykryte', !ch.valid && ch.problems.length === 2, ch.problems.join('; '));
ch = X.chapters([{ sec: 0, name: 'A' }, { sec: 30.2, name: 'B' }, { sec: 30.7, name: 'C' }, { sec: 60, name: 'D' }], 100);
check('ta sama sekunda - zostaje jeden', ch.items.length === 3 && /zostaje/.test(ch.problems[0]), ch.text);
check('pusto - za malo rozdzialow', !X.chapters([], 100).valid);

console.log('Bloki:');
var b = X.blocks([{ start: 0, end: 10 }, { start: 10, end: 20 }, { start: 5, end: 8 },
                  { start: 25, end: 40 }, { start: 40.5, end: 50 }, { start: 3, end: 3 }], 1);
check('3 bloki z 6 klipow', b.length === 2 && b[0].end === 20 && b[1].start === 25 && b[1].end === 50,
      JSON.stringify(b));
check('prog przerwy', X.blocks([{ start: 0, end: 10 }, { start: 10.5, end: 20 }], 0.4).length === 2);
check('nakladki z roznych torow', X.blocks([{ start: 0, end: 30 }, { start: 5, end: 10 }], 1)[0].clips === 2);

console.log('SFX - wyszukiwanie:');
var files = [
  { name: 'Whoosh Fast 01.wav', rel: 'Transitions/Whoosh Fast 01.wav' },
  { name: 'Hit Metal.wav', rel: 'Impacts/Hit Metal.wav' },
  { name: 'Zażółć.mp3', rel: 'Polskie/Zażółć.mp3' },
  { name: 'Boom.wav', rel: 'Whoosh i impakty/Boom.wav' }
];
check('slowo w nazwie przed sciezka', X.searchSfx(files, 'whoosh').map(function (f) { return f.name; }).join('|') ===
      'Whoosh Fast 01.wav|Boom.wav');
check('wszystkie slowa', X.searchSfx(files, 'fast whoosh').length === 1);
check('bez polskich znakow', X.searchSfx(files, 'zazolc').length === 1);
check('rozszerzenia audio', X.AUDIO_EXT.test('a.WAV') && X.AUDIO_EXT.test('b.aiff') && !X.AUDIO_EXT.test('c.mp4'));

console.log('Beaty - klik 100 BPM z przesunieciem 0.37 s i szumem:');
var tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ptbeat-'));
var clickWav = path.join(tmp, 'click.wav');
// Klik: 30 ms tonu 1 kHz co 0.6 s od 0.37 s, szum -30 dB, 4 s ciszy na koncu.
cp.execFileSync(FFMPEG, ['-v', 'error', '-y', '-f', 'lavfi', '-i',
  "aevalsrc='if(lt(t,20.37),0.8*sin(2*PI*1000*t)*gte(t,0.37)*lt(mod(t-0.37,0.6),0.03),0)+0.03*(random(0)-0.5)':s=44100:d=24",
  clickWav]);
var r = X.detectBeats(decode(['-i', clickWav]), RATE);
var truth = [];
for (var t = 0.37; t < 20.37; t += 0.6) truth.push(t);
var errs = truth.map(function (tt) {
  return Math.min.apply(null, r.beats.map(function (x) { return Math.abs(x - tt); }));
});
var worst = Math.max.apply(null, errs);
check('tempo 100', Math.abs(r.bpm - 100) < 1, r.bpm + ' BPM');
check('kazdy klik trafiony < 15 ms', worst < 0.015, 'najgorszy ' + (worst * 1000).toFixed(1) + ' ms');
check('bez beatow w ciszy na koncu', r.beats.every(function (x) { return x < 20.5; }),
      'ostatni ' + r.beats[r.beats.length - 1].toFixed(2) + ' s');
check('brak dodatkowych', r.beats.length === truth.length, r.beats.length + ' vs ' + truth.length);
// W ciszy miedzy klikami x2 nic nie doda, wiec sprawdzamy korekte w dol.
var slow = X.detectBeats(decode(['-i', clickWav]), RATE, { scale: 0.5 });
var slowGaps = slow.beats.slice(1).map(function (x, i) { return x - slow.beats[i]; });
check('korekta /2', Math.abs(slow.bpm - 50) < 1 && slow.beats.length === 17 &&
      slowGaps.every(function (g) { return Math.abs(g - 1.2) < 0.03; }),
      slow.bpm + ' BPM, ' + slow.beats.length + ' beatow');
check('co 2. beat', X.everyNth(r.beats, 2).length === Math.ceil(r.beats.length / 2));

var silence = X.detectBeats(new Float32Array(RATE * 5), RATE);
check('cisza - zero beatow', silence.beats.length === 0, silence.bpm + ' BPM');

var demoDir = path.join(require('os').homedir(), 'Music/_Serato_/Imported/Serato Demo Tracks');
if (fs.existsSync(demoDir)) {
  console.log('Beaty - utwory demo Serato (60 s od 30. sekundy), tag TBP jako wzorzec:');
  fs.readdirSync(demoDir).filter(function (f) { return /\.mp3$/.test(f); }).forEach(function (f) {
    var file = path.join(demoDir, f);
    var tag = Number(cp.execFileSync(FFMPEG.replace(/ffmpeg$/, 'ffprobe'), ['-v', 'error',
      '-show_entries', 'format_tags=TBP', '-of', 'default=nw=1:nk=1', file]).toString());
    var t0 = Date.now();
    var res = X.detectBeats(decode(['-ss', '30', '-t', '60', '-i', file]), RATE);
    var ms = Date.now() - t0;
    var octave = Math.abs(res.bpm / tag - 1) < 0.02;
    var gaps = res.beats.slice(1).map(function (x, i) { return x - res.beats[i]; });
    var p = 60 / res.bpm;
    var steady = gaps.filter(function (g) { return Math.abs(g - p) < p * 0.1; }).length / gaps.length;
    // Faza: na beatach obwiednia silniejsza niz w polowie miedzy nimi.
    var env = X.onsetEnvelope(decode(['-ss', '30', '-t', '60', '-i', file]));
    var at = function (sec) { var i = Math.round((sec * RATE - 384) / 256), m = 0;
      for (var j = i - 1; j <= i + 1; j++) m = Math.max(m, env[j] || 0); return m; };
    var on = 0, off = 0;
    res.beats.forEach(function (x) { on += at(x); off += at(x + p / 2); });
    check(f.slice(0, 22) + ': ' + tag + ' BPM', octave && steady > 0.9 && on > off * 1.2,
          res.bpm + ' BPM, rowne odstepy ' + Math.round(steady * 100) + '%, beat/offbeat ' +
          (on / off).toFixed(2) + ', ' + res.beats.length +
          ' beatow, analiza ' + ms + ' ms');
  });
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? '\n' + fails + ' bledow' : '\nWszystko przeszlo');
process.exit(fails ? 1 : 0);
