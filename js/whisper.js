/* Lokalna transkrypcja (whisper.cpp): czysta logika bez Premiere i bez DOM.
   Pliki do pobrania per platforma, argumenty whisper-cli i odczyt jego
   JSON-a (-ojf) do postaci jak z Groq: { words, segments }.
   Testy: node test/test-whisper.js */
(function (root) {
  'use strict';

  var VERSION = '1.9.5';
  var BASE = 'https://github.com/mateuszcopik7/astemity-releases/releases/download/whisper-' + VERSION + '/';
  var HF = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/';

  /* Model wspolny dla obu systemow. Adres z numerem commitu - plik pod nim
     sie nie zmieni. sha256 = x-linked-etag z Hugging Face, sprawdzony lokalnie. */
  var MODEL = { id: 'model', name: 'ggml-large-v3-turbo-q8_0.bin', url: HF + 'ggml-large-v3-turbo-q8_0.bin',
                size: 874188075, sha256: '317eb69c11673c9de1e1f0d459b253999804ec71ac4c23c17ecf5fbe24e259a1',
                path: 'ggml-large-v3-turbo-q8_0.bin' };

  /* Programy. size 0 i pusty sha256 = jeszcze nie wydany w astemity-releases.
     unzip: folder, do ktorego idzie zawartosc zipa; path: plik, po ktorym
     poznajemy, ze program jest na miejscu. */
  var PROGRAMS = {
    mac: [
      { id: 'cli', name: 'whisper-cli-macos', url: BASE + 'whisper-cli-macos', size: 16175816,
        sha256: '2ce347bf4f28b210673da85da16cac1997cb3f640093fe6641e4c8f759c3b6fe',
        path: 'whisper-cli', exec: true, gpu: true }
    ],
    win: [
      { id: 'vulkan', name: 'whisper-vulkan-win-x64.zip', url: BASE + 'whisper-vulkan-win-x64.zip', size: 17861524,
        sha256: '1fc366db1a051de3826bf987703a2c2f839e393d2a1858ae7989561aff69a52e',
        unzip: 'vulkan', path: 'vulkan/whisper-cli.exe', gpu: true },
      // Oficjalna paczka ggml-org (b5454 = v1.9.5), kopia w astemity-releases.
      { id: 'cpu', name: 'whisper-bin-x64.zip', url: BASE + 'whisper-bin-x64.zip', size: 8928640,
        sha256: '6ba69e3482d7826214f90a6a9c84ca07782aec1e1d0c6a7c30c994fd5d816ccb',
        unzip: 'cpu', path: 'cpu/Release/whisper-cli.exe', gpu: false }
    ]
  };

  function platform(isWin) { return isWin ? 'win' : 'mac'; }

  // Wszystko do pobrania: programy, potem model (najwiekszy na koniec).
  function files(plat) { return (PROGRAMS[plat] || []).concat([MODEL]); }

  // Programy w kolejnosci proby: najpierw GPU, potem zapasowy CPU.
  function programs(plat) { return PROGRAMS[plat] || []; }

  function totalSize(plat) {
    return files(plat).reduce(function (n, f) { return n + f.size; }, 0);
  }

  // Pliki bez sumy kontrolnej - nie wydane, pobranie niemozliwe.
  function unreleased(plat) {
    return files(plat).filter(function (f) { return !f.sha256; }).map(function (f) { return f.name; });
  }

  /* Watki: przy GPU procesor prawie stoi, 4 wystarcza. Sam procesor:
     wszystkie rdzenie poza dwoma - Premiere zostaje responsywny. */
  function threads(cpus, gpu) {
    cpus = Number(cpus) || 0;
    if (!cpus) return 4;
    return gpu ? Math.min(4, cpus) : Math.max(1, cpus - 2);
  }

  /* o: { model, wav, out (bez .json), lang, threads }.
     -ojf: JSON z tokenami i ich czasami. -np: bez wypisywania tekstu.
     -pp: linie "progress = NN%" na stderr. */
  function args(o) {
    return ['-m', o.model, '-f', o.wav, '-l', o.lang || 'auto', '-t', String(o.threads),
            '-ojf', '-of', o.out, '-np', '-pp'];
  }

  // Linia stderr -> procent albo null.
  function progress(line) {
    var m = /progress\s*=\s*(\d+)\s*%/.exec(String(line));
    return m ? Math.min(100, Number(m[1])) : null;
  }

  function sec(ms) { return Math.round(Number(ms)) / 1000; }

  /* JSON z -ojf -> { text, words, segments, language }.
     Slowo = tokeny od tokenu ze spacja na poczatku; koniec slowa = koniec
     ostatniego tokenu. Tokeny specjalne ([_BEG_], [_TT_150]) pomijane.
     Nowy segment zawsze zaczyna nowe slowo. */
  function parse(data) {
    var segs = (data && data.transcription) || [], words = [], segments = [];
    var i, k, s, toks, t, txt, w;
    for (i = 0; i < segs.length; i++) {
      s = segs[i];
      txt = String(s.text || '').trim();
      if (txt && s.offsets) segments.push({ text: txt, start: sec(s.offsets.from), end: sec(s.offsets.to) });
      toks = s.tokens || [];
      w = null;
      for (k = 0; k < toks.length; k++) {
        t = toks[k];
        txt = String(t.text || '');
        if (!txt || /^\[_/.test(txt) || !t.offsets) continue;
        if (!w || /^\s/.test(txt)) {
          w = { word: txt.trim(), start: sec(t.offsets.from), end: sec(t.offsets.to) };
          words.push(w);
        } else {
          w.word += txt;
          w.end = sec(t.offsets.to);
        }
      }
    }
    words = words.filter(function (x) { return x.word; });
    return {
      text: segments.map(function (x) { return x.text; }).join(' '),
      words: words,
      segments: segments,
      language: (data && data.result && data.result.language) || ''
    };
  }

  root.Whisper = { VERSION: VERSION, MODEL: MODEL, PROGRAMS: PROGRAMS, platform: platform, files: files,
                   programs: programs, totalSize: totalSize, unreleased: unreleased, threads: threads,
                   args: args, progress: progress, parse: parse };
  if (typeof module !== 'undefined') module.exports = root.Whisper;
})(this);
