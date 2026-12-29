/* Lokalna transkrypcja w Napisach: pobranie programu i modelu, usuniecie,
   uruchomienie whisper-cli. Logika plikow i JSON-a w js/whisper.js.
   Pliki leza w CEP.configDir()/whisper - wspolne dla wszystkich wersji panelu. */
(function (root) {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var POLL_MS = 700;
  var MB = 1000000;              // jak w opisie modelu (874 MB)
  var JOB = 'transkrypcja';      // .wav i .json biezacej transkrypcji w folderze whisper

  var state = { busy: false, job: null, cancelled: false };

  function plat() { return Whisper.platform(CEP.isWin()); }
  function dir() { return CEP.configDir() + '/whisper'; }
  function say(msg, kind) { ExtrasUI.say('statusSubs', msg, kind); }
  function mb(n) { return Math.round(n / MB); }
  function sys() { return { win: CEP.isWin(), systemRoot: CEP.sysEnv().SystemRoot }; }

  // Plik na miejscu: program po istnieniu, model takze po rozmiarze.
  function present(f) {
    var s = CEP.stat(dir() + '/' + f.path);
    return s.exists && (f.unzip || f.exec || s.size === f.size);
  }

  function ready() {
    if (!CEP.available()) return false;
    return present(Whisper.MODEL) && Whisper.programs(plat()).some(present);
  }

  // Ile juz lezy na dysku (z niedokonczonymi .part) - do opisu wiersza.
  function partial() {
    return Whisper.files(plat()).reduce(function (n, f) {
      return n + (present(f) ? f.size : CEP.stat(dir() + '/' + f.name + '.part').size);
    }, 0);
  }

  function show(text) {
    var ok = ready(), got;
    el('suLocalGet').hidden = ok && !state.busy;
    el('suLocalGet').textContent = state.busy ? 'Anuluj' : 'Pobierz';
    el('suLocalDel').hidden = state.busy || (!ok && !partial());
    if (text) { el('suLocalState').textContent = text; return; }
    if (ok) { el('suLocalState').textContent = 'gotowy (' + mb(Whisper.MODEL.size) + ' MB)'; return; }
    got = partial();
    el('suLocalState').textContent = got
      ? 'niepełny (' + mb(got) + ' / ' + mb(Whisper.totalSize(plat())) + ' MB)'
      : 'brak (ok. ' + mb(Whisper.totalSize(plat())) + ' MB)';
  }

  /* Program do konca: { code, err, killed }. Biezacy proces w state.job,
     zeby Anuluj mogl go zabic.
     Zawsze z folderu whisper i z samymi nazwami plikow w argumentach:
     whisper-cli na Windowsie nie otwiera sciezek z polskimi literami
     (C:/Users/Łukasz/...), a caly folder lezy w profilu uzytkownika. */
  function run(file, args, onLine) {
    var p = CEP.spawn(file, args, { onLine: onLine, cwd: dir() });
    if (p.error) return Promise.reject(p.error);
    state.job = p;
    return p.done.then(function (r) {
      state.job = null;
      return { code: r.code, killed: r.killed, err: String(r.err || '').trim().split('\n').pop() };
    });
  }

  // ---------------------------------------------------------------
  // Pobieranie
  // ---------------------------------------------------------------
  /* Jeden plik: curl do .part (z dociaganiem po przerwaniu), SHA-256,
     potem rozpakowanie albo zmiana nazwy. Dopiero wtedy plik "jest". */
  function fetchOne(f, before, total) {
    var part = dir() + '/' + f.name + '.part', timer;
    function bar() {
      var got = before + CEP.stat(part).size;
      show('pobieram ' + Math.min(99, Math.floor(got / total * 100)) + '% (' + mb(got) + ' / ' + mb(total) + ' MB)');
    }
    return Promise.resolve().then(function () {
      if (CEP.stat(part).size === f.size) return { code: 0 };
      timer = setInterval(bar, POLL_MS);
      bar();
      return run(CEP.curlPath(), ['-sS', '-L', '--fail', '-C', '-', '--max-time', '7200', '-o', f.name + '.part', f.url]);
    }).then(function (r) {
      clearInterval(timer);
      if (state.cancelled) throw 'cancel';
      if (r.code !== 0) throw 'Pobieranie ' + f.name + ' przerwane: ' + (r.err || 'curl ' + r.code);
      show('sprawdzam ' + f.name + '...');
      return CEP.sha256File(part);
    }).then(function (sum) {
      var c;
      if (sum !== f.sha256) {
        CEP.removeFile(part);
        throw 'Plik ' + f.name + ' ma zła sumę kontrolna - usunięty. Spróbuj jeszcze raz.';
      }
      if (!f.unzip) {
        CEP.moveFile(part, dir() + '/' + f.path);
        if (f.exec) CEP.makeExecutable(dir() + '/' + f.path);
        return;
      }
      CEP.removeDir(dir() + '/' + f.unzip);
      CEP.makeDir(dir() + '/' + f.unzip);
      c = Update.unzipCmd(sys(), f.name + '.part', f.unzip);
      show('rozpakowuję ' + f.name + '...');
      return run(c.file, c.args).then(function (r) {
        if (r.code !== 0) throw 'Rozpakowanie ' + f.name + ' nie wyszło: ' + (r.err || 'kod ' + r.code);
        if (!CEP.fileExists(dir() + '/' + f.path)) throw 'W ' + f.name + ' nie ma ' + f.path + '.';
        CEP.removeFile(part);
      });
    }).catch(function (e) { clearInterval(timer); throw e; });
  }

  function download() {
    var list = Whisper.files(plat()), total = Whisper.totalSize(plat()), missing = Whisper.unreleased(plat());
    if (state.busy) return;
    if (!CEP.curlPath()) { say('Nie znalazłem programu curl.', 'err'); return; }
    if (missing.length) { say('Program dla tego systemu nie jest jeszcze wydany: ' + missing.join(', ') + '.', 'err'); return; }
    state.busy = true;
    state.cancelled = false;
    CEP.makeDir(dir());
    say('Pobieram model lokalny - ' + mb(total) + ' MB, to potrwa.');
    // Po kolei; pliki juz na miejscu tylko licza sie do postepu.
    list.reduce(function (chain, f, i) {
      var before = list.slice(0, i).reduce(function (n, x) { return n + x.size; }, 0);
      return chain.then(function () {
        if (state.cancelled) throw 'cancel';
        if (!present(f)) return fetchOne(f, before, total);
      });
    }, Promise.resolve()).then(function () {
      state.busy = false;
      show();
      say('Model lokalny gotowy. Napisy liczą się teraz na tym komputerze.', 'ok');
    }).catch(function (e) {
      state.busy = false;
      show();
      if (e === 'cancel') say('Pobieranie przerwane. Pobierz dokończy od miejsca, w którym stanęło.');
      else say(String((e && e.message) || e), 'err');
    });
  }

  function cancel() {
    state.cancelled = true;
    if (state.job) state.job.kill();
  }

  // Dwa klikniecia, jak w Zestawach.
  function remove(btn) {
    if (state.busy || state.job) return;
    if (!btn.classList.contains('confirm')) {
      btn.classList.add('confirm');
      btn.textContent = 'Na pewno?';
      say('Kliknij jeszcze raz, aby usunąć model lokalny (' + mb(Whisper.totalSize(plat())) + ' MB z dysku).');
      setTimeout(function () { btn.classList.remove('confirm'); btn.textContent = 'Usuń'; }, 3000);
      return;
    }
    btn.classList.remove('confirm');
    btn.textContent = 'Usuń';
    CEP.removeDir(dir());
    show();
    say(CEP.fileExists(dir()) ? 'Nie udało się usunąć folderu ' + dir() + '.' : 'Model lokalny usunięty.',
        CEP.fileExists(dir()) ? 'err' : 'ok');
  }

  // ---------------------------------------------------------------
  // Transkrypcja
  // ---------------------------------------------------------------
  /* wav: plik 16 kHz mono, przenoszony do folderu whisper (patrz run).
     Zwraca { words, segments } jak Groq.
     Najpierw program GPU; gdy nie ruszy - zapasowy na procesorze. */
  function transcribe(wav, lang) {
    var progs = Whisper.programs(plat()).filter(present);
    var job = dir() + '/' + JOB + '.wav', json = dir() + '/' + JOB + '.json';
    state.cancelled = false;
    function clean() { CEP.removeFile(job); CEP.removeFile(json); }
    function attempt(i) {
      var p = progs[i], args;
      args = Whisper.args({ model: Whisper.MODEL.path, wav: JOB + '.wav', out: JOB, lang: lang,
                            threads: Whisper.threads(CEP.cpuCount(), p.gpu) });
      return run(dir() + '/' + p.path, args, function (l, k) {
        var pc = k === 'err' ? Whisper.progress(l) : null;
        if (pc !== null) say('Transkrypcja lokalna' + (p.gpu ? '' : ' (procesor)') + ': ' + pc + '%');
      }).then(function (r) {
        if (state.cancelled || r.killed) throw 'Transkrypcja przerwana.';
        if (r.code === 0 && CEP.fileExists(json)) return;
        if (i + 1 < progs.length) {
          say('Karta graficzna nie ruszyła (' + (r.err || 'kod ' + r.code) + ') - liczę na procesorze, wolniej...');
          return attempt(i + 1);
        }
        throw 'whisper-cli: ' + (r.err || 'kod ' + r.code);
      }, function (e) {
        if (i + 1 < progs.length) return attempt(i + 1);
        throw e;
      });
    }
    if (!progs.length || !present(Whisper.MODEL)) return Promise.reject('Brak modelu lokalnego - kliknij Pobierz.');
    clean();                     // stary wynik nie moze udawac nowego
    try { CEP.moveFile(wav, job); } catch (e) { return Promise.reject(e); }
    return attempt(0).then(function () {
      var data = JSON.parse(CEP.readText(json));
      clean();
      return Whisper.parse(data);
    }, function (e) { clean(); throw e; });
  }

  function init() {
    if (!el('suLocalGet')) return;
    el('suLocalGet').onclick = function () { if (state.busy) cancel(); else download(); };
    el('suLocalDel').onclick = function () { remove(this); };
  }

  root.WhisperUI = { ready: ready, show: show, transcribe: transcribe, cancel: cancel,
                     busy: function () { return state.busy || !!state.job; } };
  init();
})(this);
