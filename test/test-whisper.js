/* Testy logiki lokalnej transkrypcji. Uruchom: node test/test-whisper.js
   whisper-sample.json to poczatek prawdziwego wyniku whisper-cli -ojf
   (v1.9.5, large-v3-turbo q8_0, polski Minecraft). */
var W = require('../js/whisper.js');
var S = require('../js/subs.js');
var sample = require('./whisper-sample.json');
var fails = 0;

function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name + (detail ? '  (' + detail + ')' : '')); }
  else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails++; }
}

console.log('Odczyt JSON z whisper-cli:');
var r = W.parse(sample);
var list = r.words.map(function (w) { return w.word; }).join(' ');
check('slowa sklejone z tokenow', list === 'Oraz na opatę. Zobaczymy. Zbieramy piece. Crafting.', list);
check('bez tokenow specjalnych', !/\[_/.test(list));
check('poczatek i koniec slowa z pierwszego i ostatniego tokenu',
      r.words[0].start === 0 && r.words[0].end === 0.2 && r.words[2].start === 0.61 && r.words[2].end === 1.31,
      JSON.stringify(r.words[2]));
check('segmenty z czasami w sekundach', r.segments.length === 3 && r.segments[1].start === 2.58 && r.segments[1].end === 3.38,
      JSON.stringify(r.segments[1]));
check('jezyk z wyniku', r.language === 'pl');
check('czasy rosna', r.words.every(function (w, i) { return w.end >= w.start && (!i || w.start >= r.words[i - 1].start); }));

var nowy = W.parse({ transcription: [
  { text: ' Ala', offsets: { from: 0, to: 500 }, tokens: [{ text: ' Ala', offsets: { from: 0, to: 500 } }] },
  { text: 'ma', offsets: { from: 600, to: 900 }, tokens: [{ text: 'ma', offsets: { from: 600, to: 900 } }] }] });
check('nowy segment = nowe slowo, nawet bez spacji', nowy.words.length === 2 && nowy.words[1].word === 'ma');
check('puste i zle wejscie bez wyjatku', W.parse(null).words.length === 0 && W.parse({}).segments.length === 0);

console.log('Zgodnosc z napisami (js/subs.js):');
var built = S.build(r, S.opts({ mode: 'words', words: 3 }), 0);
check('Subs.build robi napisy ze slow', built.kind === 'words' && built.caps.length > 0, built.caps.length + ' napisow');
check('SRT ma polskie znaki', /opatę/.test(built.srt));

console.log('Argumenty whisper-cli:');
var a = W.args({ model: '/m/model.bin', wav: '/t/a b.wav', out: '/t/wynik', lang: 'pl', threads: 4 });
check('model, plik, jezyk, watki', a.join(' ') === '-m /m/model.bin -f /t/a b.wav -l pl -t 4 -ojf -of /t/wynik -np -pp', a.join(' '));
check('sciezka ze spacja to jeden argument', a.indexOf('/t/a b.wav') === 3);
check('bez jezyka = auto', W.args({ model: 'm', wav: 'w', out: 'o', threads: 2 })[5] === 'auto');

console.log('Postep:');
check('linia postepu', W.progress('whisper_print_progress_callback: progress =  15%') === 15);
check('100%', W.progress('whisper_print_progress_callback: progress = 100%') === 100);
check('inna linia = null', W.progress("output_json: saving output to 'x.json'") === null);

console.log('Watki:');
check('GPU: 4', W.threads(10, true) === 4);
check('GPU na 2 rdzeniach: 2', W.threads(2, true) === 2);
check('CPU: rdzenie minus 2', W.threads(10, false) === 8);
check('CPU na 2 rdzeniach: 1', W.threads(2, false) === 1);
check('nieznana liczba: 4', W.threads(0, false) === 4);

console.log('Pliki do pobrania:');
var mac = W.files('mac'), win = W.files('win');
check('mac: program + model', mac.length === 2 && mac[1] === W.MODEL);
check('win: Vulkan, CPU, model', win.map(function (f) { return f.id; }).join(',') === 'vulkan,cpu,model');
check('programy: najpierw GPU', W.programs('win')[0].gpu && !W.programs('win')[1].gpu);
check('model z przypietego commitu', /\/resolve\/[0-9a-f]{40}\//.test(W.MODEL.url));
check('kazdy plik ma sciezke docelowa', win.concat(mac).every(function (f) { return f.path && f.url && f.name; }));
check('platforma', W.platform(true) === 'win' && W.platform(false) === 'mac');
check('rozmiar sumowany', W.totalSize('win') >= W.MODEL.size + 8928640);
// release.sh nie wyda panelu, ktory nie umie pobrac Whispera (tak wyszlo 0.4.0-0.5.0).
['mac', 'win'].forEach(function (p) {
  check(p + ': wszystkie pliki wydane', W.unreleased(p).length === 0, W.unreleased(p).join(', '));
  check(p + ': kazdy plik ma rozmiar i SHA-256', W.files(p).every(function (f) { return f.size > 0 && /^[0-9a-f]{64}$/.test(f.sha256); }));
});

console.log('Silnik lokalny widoczny w wydaniu:');
var html = require('fs').readFileSync(require('path').join(__dirname, '../index.html'), 'utf8');
var row = /<div[^>]*id="suEngineRow"[^>]*>/.exec(html);
check('wiersz Silnik bez data-test-only i hidden', row && !/data-test-only|hidden/.test(row[0]), row && row[0]);

console.log(fails ? '\n' + fails + ' bledow' : '\nWszystko OK');
process.exit(fails ? 1 : 0);
