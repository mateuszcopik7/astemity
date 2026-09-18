/* Ekran Napisy: eksport dzwieku z sekwencji, transkrypcja w Groq,
   zlozenie napisow (js/subs.js) i wstawienie ich na nowa sciezke.
   Klucz API lezy w pliku .env w folderze panelu - nie w kodzie. */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var esc = ExtrasUI.esc;
  var segment = ExtrasUI.segment;
  var P = function (n, one, few, many) { return Extras.plural(n, one, few, many); };

  var K = { scope: 'prtoolkit.subsScope', lang: 'prtoolkit.subsLang', model: 'prtoolkit.subsModel',
            mode: 'prtoolkit.subsMode', words: 'prtoolkit.subsWords', chars: 'prtoolkit.subsChars',
            lines: 'prtoolkit.subsLines', fillers: 'prtoolkit.subsFillers',
            noPunct: 'prtoolkit.subsNoPunct', upper: 'prtoolkit.subsUpper' };

  var API = 'https://api.groq.com/openai/v1/audio/transcriptions';
  var ENV_FILE = '.env';
  var LIMIT_MB = 24;            // Groq przyjmuje 25 MB na plik (konto free)
  var POLL_MS = 700;            // jak czesto sprawdzamy plik eksportu
  var EXPORT_WAIT = 15 * 60 * 1000;
  var CURL_WAIT = 15 * 60 * 1000;

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function store(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {}
  }

  var state = {
    info: null,
    busy: false,
    scope: load(K.scope, 'all'),
    lang: load(K.lang, 'pl'),
    model: load(K.model, Subs.MODELS[0].id),
    mode: load(K.mode, Subs.DEF.mode),
    lines: load(K.lines, Subs.DEF.lines)
  };

  function say(msg, kind) { ExtrasUI.say('statusSubs', msg, kind); }
  function dump(label, v) { el('suDump').textContent = label + '\n' + JSON.stringify(v, null, 1); }

  function notes(list) {
    el('suNotes').innerHTML = (list || []).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');
  }

  function clock(sec) {
    var s = Math.max(0, Math.round(sec));
    return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
  }

  // ---------------------------------------------------------------
  // Pliki: Node, a bez niego wbudowane cep.fs
  // ---------------------------------------------------------------
  function fs() { return CEP.node(); }
  function cfs() { return window.cep && window.cep.fs; }
  function noFs() { return 'Brak dostepu do plikow - ' + CEP.restartHint() + '.'; }

  function stat(path) {
    var req = fs(), c, r;
    if (req) {
      try { return { exists: true, size: req('fs').statSync(path).size }; }
      catch (e) { return { exists: false, size: 0 }; }
    }
    c = cfs();
    if (!c) return { exists: false, size: 0 };
    r = c.stat(path);
    if (r.err) return { exists: false, size: 0 };
    return { exists: true, size: Number(r.data.size) || 0 };
  }

  function readText(path) {
    var req = fs(), c, r;
    if (req) return req('fs').readFileSync(path, 'utf8');
    c = cfs();
    if (!c) throw noFs();
    r = c.readFile(path);
    if (r.err) throw 'Nie moge odczytac pliku (cep.fs ' + r.err + '): ' + path;
    return r.data;
  }

  // Najpierw plik tymczasowy - przerwany zapis nie zostawia polowy SRT.
  function writeText(path, txt) {
    var req = fs(), c, r;
    if (req) {
      req('fs').writeFileSync(path + '.tmp', txt, 'utf8');
      req('fs').renameSync(path + '.tmp', path);
      return;
    }
    c = cfs();
    if (!c) throw noFs();
    r = c.writeFile(path, txt);
    if (r.err) throw 'Nie udalo sie zapisac pliku (cep.fs ' + r.err + '): ' + path;
  }

  function removeFile(path) {
    var req = fs(), c;
    try {
      if (req) { req('fs').unlinkSync(path); return; }
      c = cfs();
      if (c) c.deleteFile(path);
    } catch (e) {}
  }

  function tmpPath(tag, ext) {
    // Premiere podaje folder tymczasowy po swojemu (na Windowsie z backslashami).
    var dir = CEP.slash((state.info && state.info.tempDir) || CEP.tempDir());
    return dir.replace(/\/+$/, '') + '/prtoolkit-' + tag + '-' + Date.now() + '.' + ext;
  }

  // curl: macOS ma go w /usr/bin, Windows 10 i nowszy w System32.
  function curlPath() {
    var e = CEP.sysEnv();
    return CEP.resolveBin('curl', CEP.isWin()
      ? [CEP.slash(e.SystemRoot || 'C:/Windows') + '/System32/curl.exe']
      : ['/usr/bin/curl']);
  }

  // ---------------------------------------------------------------
  // Klucz API
  // ---------------------------------------------------------------
  function apiKey() {
    var path = CEP.extensionPath() + '/' + ENV_FILE, m, key;
    if (!stat(path).exists) {
      throw 'Brak pliku ' + ENV_FILE + ' w folderze panelu. Skopiuj .env.example na .env i wpisz klucz Groq.';
    }
    m = /^[ \t]*GROQ_API_KEY[ \t]*=[ \t]*(.+)$/m.exec(readText(path));
    key = m ? String(m[1]).trim().replace(/^['"]|['"]$/g, '') : '';
    if (!key) throw 'W pliku ' + ENV_FILE + ' nie ma GROQ_API_KEY. Klucz zakladasz na console.groq.com.';
    return key;
  }

  // ---------------------------------------------------------------
  // Dzwiek
  // ---------------------------------------------------------------
  /* Premiere renderuje eksport we wlasnym tempie - czekamy, az plik
     przestanie rosnac. Dwa odczyty tego samego rozmiaru = koniec. */
  function waitFile(path, onTick) {
    var t0 = Date.now(), last = -1, same = 0;
    return new Promise(function (resolve, reject) {
      (function tick() {
        var s = stat(path);
        if (s.exists && s.size > 0) {
          same = s.size === last ? same + 1 : 0;
          last = s.size;
          if (same >= 2) { resolve(s.size); return; }
        }
        if (Date.now() - t0 > EXPORT_WAIT) {
          reject('Premiere nie zapisal dzwieku w 15 minut. Sprawdz, czy eksport nie stoi w Media Encoderze.');
          return;
        }
        onTick(Math.round((Date.now() - t0) / 1000));
        setTimeout(tick, POLL_MS);
      })();
    });
  }

  /* Opus mono 16 kHz 24 kbps: Whisper i tak schodzi do 16 kHz mono,
     a godzina nagrania wazy wtedy okolo 11 MB zamiast setek. */
  function toOpus(wav) {
    var bin = ExtrasUI.ffmpegPath(), out;
    if (!bin) return Promise.reject(ExtrasUI.ffmpegHint());
    out = wav.replace(/\.wav$/i, '') + '.opus';
    return CEP.exec(bin, ['-hide_banner', '-loglevel', 'error', '-i', wav, '-vn',
                          '-ac', '1', '-ar', '16000', '-c:a', 'libopus', '-b:a', '24k',
                          '-y', out], { timeout: 600000 }).then(function (r) {
      var s;
      if (r.error) throw r.error;
      s = stat(out);
      if (!s.exists || !s.size) throw 'ffmpeg nie zapisal pliku ' + out;
      return { path: out, size: s.size };
    });
  }

  // ---------------------------------------------------------------
  // Groq
  // ---------------------------------------------------------------
  /* curl zamiast fetch: panel siedzi na file://, a Groq nie wpuszcza
     takiego zapytania. Klucz idzie plikiem konfiguracyjnym, zeby nie
     wisial w argumentach widocznych dla calego systemu. */
  function transcribe(file, o, key) {
    var bin = curlPath(), conf, body, args;
    if (!bin) return Promise.reject('Nie znalazlem programu curl - bez niego nie wysle nagrania.');
    conf = tmpPath('groq', 'conf');
    body = tmpPath('groq', 'json');
    writeText(conf, 'header = "Authorization: Bearer ' + key + '"\n');
    args = ['-sS', '-K', conf, '-o', body, '-w', '%{http_code}', '-X', 'POST', API,
            '-F', 'file=@' + file,
            '-F', 'model=' + o.model,
            '-F', 'language=' + o.lang,
            '-F', 'response_format=verbose_json',
            '-F', 'timestamp_granularities[]=word',
            '-F', 'timestamp_granularities[]=segment'];
    return CEP.exec(bin, args, { timeout: CURL_WAIT }).then(function (r) {
      var code, txt = '', msg;
      removeFile(conf);
      if (stat(body).exists) { try { txt = readText(body); } catch (e) {} }
      removeFile(body);
      if (r.error) throw 'Groq: ' + r.error;
      code = String(r.out || '').replace(/\s/g, '').slice(-3);
      if (code !== '200') {
        msg = txt;
        try { msg = JSON.parse(txt).error.message; } catch (e) {}
        if (code === '401') msg = 'Klucz GROQ_API_KEY jest nieprawidlowy.';
        if (code === '413') msg = 'Nagranie za duze dla Groq. Ustaw In/Out na krotszy fragment.';
        throw 'Groq HTTP ' + (code || '?') + ': ' + String(msg || 'brak odpowiedzi').slice(0, 300);
      }
      try { return JSON.parse(txt); }
      catch (e) { throw 'Groq odeslal cos, czego nie umiem odczytac: ' + txt.slice(0, 200); }
    });
  }

  // ---------------------------------------------------------------
  // Plik SRT
  // ---------------------------------------------------------------
  // Ten sam film transkrybowany drugi raz nie nadpisuje poprzedniego pliku.
  function srtPath(dir, seqName, lang) {
    var base = Subs.fileName(seqName, lang), stem = base.replace(/\.srt$/i, '');
    var path;
    dir = CEP.slash(dir).replace(/\/+$/, '');
    path = dir + '/' + base;
    var n = 2;
    while (stat(path).exists && n <= 99) {
      path = dir + '/' + stem + ' ' + n + '.srt';
      n++;
    }
    return path;
  }

  // ---------------------------------------------------------------
  // Opcje
  // ---------------------------------------------------------------
  function readOpts() {
    var o = Subs.opts({
      mode: state.mode,
      words: el('suWords').value,
      chars: el('suChars').value,
      lines: state.lines,
      fillers: el('suFillers').checked,
      noPunct: el('suNoPunct').checked,
      upper: el('suUpper').checked
    });
    o.scope = state.scope;
    o.lang = state.lang;
    o.model = state.model;
    // Po walidacji pola pokazuja to, co naprawde poszlo dalej.
    el('suWords').value = o.words;
    el('suChars').value = o.chars;
    store(K.words, o.words);
    store(K.chars, o.chars);
    store(K.fillers, o.fillers);
    store(K.noPunct, o.noPunct);
    store(K.upper, o.upper);
    return o;
  }

  function pick(box, attr, value) {
    [].forEach.call(el(box).querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.dataset[attr] === String(value));
    });
  }

  function showMode() {
    var chars = state.mode === 'chars';
    el('suWordsRow').hidden = chars;
    el('suCharsRow').hidden = !chars;
    el('suLinesRow').hidden = !chars;
  }

  function showInfo() {
    var i = state.info, inout = el('suScope').querySelector('[data-scope="inout"]');
    if (!i) {
      el('suSeq').textContent = '—';
      el('suLen').textContent = '—';
      return;
    }
    el('suSeq').textContent = i.seq;
    inout.disabled = !i.hasInOut;
    inout.title = i.hasInOut ? 'Fragment miedzy znacznikami In i Out'
                             : 'Sekwencja nie ma znacznikow In i Out';
    if (!i.hasInOut && state.scope === 'inout') setScope('all');
    el('suLen').textContent = state.scope === 'inout' && i.hasInOut
      ? clock(i.outSec - i.inSec) + ' (od ' + clock(i.inSec) + ')'
      : clock(i.end);
  }

  function setScope(v) {
    state.scope = v;
    store(K.scope, v);
    pick('suScope', 'scope', v);
    showInfo();
  }

  function setBusy(on) {
    state.busy = on;
    el('suRun').disabled = on;
    el('suRun').classList.toggle('busy', on);
  }

  // ---------------------------------------------------------------
  // Przebieg
  // ---------------------------------------------------------------
  function finish(built, path, im, o) {
    var n = built.stats.count, msg;
    msg = 'Gotowe: ' + P(n, 'napis', 'napisy', 'napisow') +
          ' · ' + P(built.words, 'slowo', 'slowa', 'slow');
    if (!im.track) msg += '\nPremiere nie zrobil sciezki napisow - plik lezy w binie ' + im.bin +
                          ', przeciagnij go na timeline.';
    if (built.kind === 'segments') msg += '\nGroq nie podal czasow slow - napisy sa dlugie jak cale zdania.';
    say(msg, im.track ? 'ok' : '');
    notes(im.notes);
    dump('Napisy', { plik: path, sciezka: im.track, jak: im.how, jezyk: o.lang, model: o.model,
                     napisow: n, sekund: built.stats.seconds, najdluzszaLinia: built.stats.longestLine });
  }

  function run() {
    if (state.busy) return;
    var o, wav = null, opus = null, offset = 0;
    notes([]);
    setBusy(true);
    say('Sprawdzam sekwencje...');

    Promise.resolve().then(function () {
      o = readOpts();
      return CEP.call('ptSubsInfo()');
    }).then(function (info) {
      if (!info.ok) throw info.error;
      state.info = info;
      showInfo();
      if (!info.projectDir) throw 'Zapisz projekt - plik SRT ma lezec obok pliku .prproj.';
      if (o.scope === 'inout' && !info.hasInOut) throw 'Sekwencja nie ma znacznikow In i Out.';
      apiKey();                       // niech zabraknie klucza teraz, nie po eksporcie
      say('Eksportuje dzwiek z Premiere...');
      return CEP.call('ptSubsExportAudio(' + (o.scope === 'inout') + ')');
    }).then(function (ex) {
      if (!ex.ok) throw ex.error;
      wav = ex.path;
      offset = ex.offset || 0;
      dump('Eksport', ex);
      return waitFile(wav, function (s) { say('Eksportuje dzwiek... ' + s + ' s'); });
    }).then(function () {
      say('Przerabiam dzwiek na Opus...');
      return toOpus(wav);
    }).then(function (op) {
      var mb = op.size / 1048576;
      opus = op.path;
      if (mb > LIMIT_MB) {
        throw 'Nagranie wazy ' + mb.toFixed(1) + ' MB, a Groq przyjmuje 25 MB. ' +
              'Ustaw In/Out na krotszy fragment.';
      }
      say('Wysylam do Groq (' + mb.toFixed(1) + ' MB) - to potrwa...');
      return transcribe(opus, o, apiKey());
    }).then(function (json) {
      var built = Subs.build(json, o, offset), path;
      if (!built.caps.length) throw 'Groq nie znalazl mowy w tym fragmencie.';
      path = srtPath(state.info.projectDir, state.info.seq, o.lang);
      writeText(path, built.srt);
      say('Wstawiam napisy w Premiere...');
      return CEP.call('ptSubsImport(' + JSON.stringify(path) + ')').then(function (im) {
        if (!im.ok) throw im.error;
        finish(built, path, im, o);
      });
    }).then(null, function (e) {
      say(String((e && e.message) || e), 'err');
    }).then(function () {
      if (wav) removeFile(wav);
      if (opus) removeFile(opus);
      setBusy(false);
    });
  }

  // ---------------------------------------------------------------
  el('suLang').innerHTML = Subs.LANGS.map(function (l) {
    return '<button data-lang="' + l.code + '" title="' + esc(l.name) + '">' +
           l.code.toUpperCase() + '</button>';
  }).join('');
  Subs.MODELS.forEach(function (m) {
    var b = el('suModel').querySelector('[data-model="' + m.id + '"]');
    if (b) b.title = m.name + ' - ' + m.desc;
  });

  el('suWords').value = load(K.words, Subs.DEF.words);
  el('suChars').value = load(K.chars, Subs.DEF.chars);
  el('suFillers').checked = !!load(K.fillers, Subs.DEF.fillers);
  el('suNoPunct').checked = !!load(K.noPunct, Subs.DEF.noPunct);
  el('suUpper').checked = !!load(K.upper, Subs.DEF.upper);
  pick('suScope', 'scope', state.scope);
  pick('suLang', 'lang', state.lang);
  pick('suModel', 'model', state.model);
  pick('suMode', 'mode', state.mode);
  pick('suLines', 'lines', state.lines);
  showMode();

  segment(el('suScope'), function (b) { setScope(b.dataset.scope); });
  segment(el('suLang'), function (b) { state.lang = b.dataset.lang; store(K.lang, state.lang); });
  segment(el('suModel'), function (b) { state.model = b.dataset.model; store(K.model, state.model); });
  segment(el('suMode'), function (b) {
    state.mode = b.dataset.mode;
    store(K.mode, state.mode);
    showMode();
  });
  segment(el('suLines'), function (b) {
    state.lines = Number(b.dataset.lines);
    store(K.lines, state.lines);
  });

  el('suRun').onclick = run;

  document.addEventListener('pt:screen', function (e) {
    if (e.detail !== 'subs' || state.busy) return;
    CEP.call('ptSubsInfo()').then(function (r) {
      if (!r.ok) { state.info = null; showInfo(); say(r.error, 'err'); return; }
      state.info = r;
      showInfo();
      if (!r.projectDir) say('Zapisz projekt - plik SRT ma lezec obok pliku .prproj.', 'err');
      else say('Sekwencja ' + r.seq + ' · ' + clock(r.end));
    });
  });
})();
