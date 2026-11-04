/* Ekran Napisy: eksport dzwieku z sekwencji, transkrypcja lokalnie
   (whisper.cpp, js/whisper-ui.js) albo w Groq, zlozenie napisow
   (js/subs.js) i wstawienie ich na nowa sciezke.
   Klucz Groq lezy w pliku .env w folderze panelu - nie w kodzie. */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var esc = ExtrasUI.esc;
  var segment = ExtrasUI.segment;
  var P = function (n, one, few, many) { return Extras.plural(n, one, few, many); };

  var K = { scope: 'prtoolkit.subsScope', lang: 'prtoolkit.subsLang', model: 'prtoolkit.subsModel',
            mode: 'prtoolkit.subsMode', words: 'prtoolkit.subsWords', chars: 'prtoolkit.subsChars',
            lines: 'prtoolkit.subsLines', fillers: 'prtoolkit.subsFillers',
            noPunct: 'prtoolkit.subsNoPunct', upper: 'prtoolkit.subsUpper',
            build: 'prtoolkit.subsBuild', hold: 'prtoolkit.subsHold', out: 'prtoolkit.subsOut',
            mogrt: 'prtoolkit.subsMogrt', mogrts: 'prtoolkit.subsMogrts', fields: 'prtoolkit.subsFields',
            engine: 'prtoolkit.subsEngine' };

  var API = 'https://api.groq.com/openai/v1/audio/transcriptions';
  var ENV_FILE = '.env';
  var LIMIT_MB = 24;            // Groq przyjmuje 25 MB na plik (konto free)
  var POLL_MS = 700;            // jak czesto sprawdzamy plik eksportu
  var EXPORT_WAIT = 15 * 60 * 1000;
  var CURL_WAIT = 15 * 60 * 1000;
  var LAST_FILE = 'subs-last.json';   // ostatnia transkrypcja w CEP.configDir()
  var BATCH = 40;                     // napisow .mogrt na jedno wywolanie Premiere
  var PICK = '__pick';
  var LOCAL_MODEL = 'whisper-large-v3-turbo q8_0 (lokalnie)';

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
    engine: load(K.engine, 'local'),
    mode: load(K.mode, Subs.DEF.mode),
    lines: load(K.lines, Subs.DEF.lines),
    out: load(K.out, 'captions'),
    mogrt: load(K.mogrt, ''),
    last: null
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

  // whisper-cli i tak liczy na 16 kHz mono - mniejszy plik, ten sam wynik.
  function toWav16(wav) {
    var bin = ExtrasUI.ffmpegPath(), out;
    if (!bin) return Promise.reject(ExtrasUI.ffmpegHint());
    out = wav.replace(/\.wav$/i, '') + '-16k.wav';
    return CEP.exec(bin, ['-hide_banner', '-loglevel', 'error', '-i', wav, '-vn',
                          '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-y', out], { timeout: 600000 }).then(function (r) {
      if (r.error) throw r.error;
      if (!stat(out).size) throw 'ffmpeg nie zapisal pliku ' + out;
      return out;
    });
  }

  // ---------------------------------------------------------------
  // Groq
  // ---------------------------------------------------------------
  /* curl zamiast fetch: panel siedzi na file://, a Groq nie wpuszcza
     takiego zapytania. Klucz idzie plikiem konfiguracyjnym, zeby nie
     wisial w argumentach widocznych dla calego systemu. */
  function transcribe(file, o, key) {
    var bin = CEP.curlPath(), conf, body, args;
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
      upper: el('suUpper').checked,
      build: el('suBuild').checked,
      hold: el('suHold').checked
    });
    o.scope = state.scope;
    o.lang = state.lang;
    o.engine = engine();
    o.model = o.engine === 'local' ? LOCAL_MODEL : state.model;
    // Po walidacji pola pokazuja to, co naprawde poszlo dalej.
    el('suWords').value = o.words;
    el('suChars').value = o.chars;
    store(K.words, o.words);
    store(K.chars, o.chars);
    store(K.fillers, o.fillers);
    store(K.noPunct, o.noPunct);
    store(K.upper, o.upper);
    store(K.build, o.build);
    store(K.hold, o.hold);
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
    pick('suScope', 'scope', state.scope === 'inout' && i.hasInOut ? 'inout' : 'all');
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

  function setBusy(on, which) {
    state.busy = on;
    el('suRun').disabled = on;
    el('suAgain').disabled = on;
    el(which || 'suRun').classList.toggle('busy', on);
    if (!on) el('suAgain').classList.remove('busy');
    el('suRun').textContent = 'Zrob napisy';
  }

  // Na czas lokalnej transkrypcji "Zrob napisy" zmienia sie w "Anuluj".
  function cancellable() {
    el('suRun').disabled = false;
    el('suRun').classList.remove('busy');
    el('suRun').textContent = 'Anuluj';
  }

  // ---------------------------------------------------------------
  // Silnik: lokalnie albo Groq
  // ---------------------------------------------------------------
  // Wiersz silnika jest ekranem w budowie - w wydaniu ukryty, wtedy zawsze Groq.
  function engine() { return el('suEngineRow').hidden ? 'groq' : state.engine; }

  function showEngine() {
    var local = engine() === 'local';
    pick('suEngine', 'engine', state.engine);
    el('suModelRow').hidden = local;
    el('suLocalRow').hidden = !local;
    if (local) WhisperUI.show();
  }

  // ---------------------------------------------------------------
  // Styl
  // ---------------------------------------------------------------
  function markStyle() {
    var id = Subs.styleOf(Subs.opts({ mode: state.mode, words: el('suWords').value, chars: el('suChars').value,
      lines: state.lines, noPunct: el('suNoPunct').checked, upper: el('suUpper').checked,
      build: el('suBuild').checked, hold: el('suHold').checked }));
    pick('suStyle', 'style', id);
  }

  function applyStyle(id) {
    var st = Subs.style(id), set, o;
    if (!st) return;
    set = st.set;
    o = Subs.opts(set);
    state.mode = o.mode; store(K.mode, o.mode);
    if (set.lines !== undefined) { state.lines = o.lines; store(K.lines, o.lines); }
    if (set.words !== undefined) el('suWords').value = o.words;
    if (set.chars !== undefined) el('suChars').value = o.chars;
    ['noPunct', 'upper', 'build', 'hold'].forEach(function (k) {
      el('su' + k.charAt(0).toUpperCase() + k.slice(1)).checked = o[k];
    });
    pick('suMode', 'mode', state.mode);
    pick('suLines', 'lines', state.lines);
    showMode();
    readOpts();
    markStyle();
  }

  // ---------------------------------------------------------------
  // Wyjscie: sciezka napisow albo szablon .mogrt
  // ---------------------------------------------------------------
  function baseName(p) { return String(p).replace(/\\/g, '/').replace(/^.*\//, '').replace(/\.mogrt$/i, ''); }

  function mogrtList() {
    var recent = load(K.mogrts, []), found = [], all = [];
    try { found = CEP.findMogrts(CEP.mogrtDir()); } catch (e) {}
    recent.concat(found).forEach(function (p) {
      if (p && all.indexOf(p) < 0 && CEP.fileExists(p)) all.push(p);
    });
    return all;
  }

  function showMogrts() {
    var list = mogrtList(), sel = el('suMogrt');
    if (state.mogrt && list.indexOf(state.mogrt) < 0) state.mogrt = '';
    if (!state.mogrt && list.length) state.mogrt = list[0];
    sel.innerHTML = (list.length ? '' : '<option value="">Brak szablonow</option>') +
      list.map(function (p) {
        return '<option value="' + esc(p) + '"' + (p === state.mogrt ? ' selected' : '') + ' title="' + esc(p) + '">' + esc(baseName(p)) + '</option>';
      }).join('') + '<option value="' + PICK + '">Wybierz plik...</option>';
    showFields();
  }

  function fieldsOf(path) { var m = load(K.fields, {}); return (m[path] && m[path].list) || []; }
  function fieldOf(path) { var m = load(K.fields, {}); return (m[path] && m[path].use) || ''; }
  function saveFields(path, list, use) {
    var m = load(K.fields, {});
    m[path] = { list: list || fieldsOf(path), use: use === undefined ? fieldOf(path) : use };
    store(K.fields, m);
  }

  function showFields() {
    var list = fieldsOf(state.mogrt), use = fieldOf(state.mogrt);
    el('suField').innerHTML = '<option value="">Auto (pierwsze pole tekstowe)</option>' + list.map(function (f) {
      return '<option value="' + esc(f) + '"' + (f === use ? ' selected' : '') + '>' + esc(f) + '</option>';
    }).join('');
    el('suField').disabled = !list.length;
    el('suField').title = list.length ? 'Do ktorego pola szablonu idzie napis'
                                      : 'Pola szablonu beda znane po pierwszym wstawieniu';
  }

  function pickMogrt() {
    var fs2 = cfs(), r, dir = CEP.mogrtDir(), p, recent;
    if (!fs2) { say(noFs(), 'err'); showMogrts(); return; }
    r = fs2.showOpenDialog(false, false, 'Szablon napisow .mogrt', CEP.fileExists(dir) ? dir : CEP.homeDir(), ['mogrt']);
    if (r && !r.err && r.data && r.data.length) {
      p = CEP.slash(String(r.data[0]));
      recent = load(K.mogrts, []).filter(function (x) { return x !== p; });
      recent.unshift(p);
      store(K.mogrts, recent.slice(0, 8));
      state.mogrt = p;
      store(K.mogrt, p);
    }
    showMogrts();
  }

  function showOut() {
    var m = state.out === 'mogrt';
    pick('suOut', 'out', state.out);
    el('suMogrtRow').hidden = !m;
    el('suFieldRow').hidden = !m;
    el('suOutHint').textContent = m
      ? 'Kazdy napis = klip szablonu na wolnym torze nad materialem. Wyglad i animacja z szablonu (np. darmowe paczki napisow .mogrt).'
      : 'Wyglad napisow ustawiasz w Premiere: Essential Graphics > styl sciezki.';
    if (m) showMogrts();
  }

  // ---------------------------------------------------------------
  // Ostatnia transkrypcja - ponowne wstawienie bez Groq
  // ---------------------------------------------------------------
  function lastPath() { return CEP.configDir() + '/' + LAST_FILE; }

  function saveLast(json, offset, o) {
    var slim = {
      words: (json.words || []).map(function (w) { return { word: w.word, start: w.start, end: w.end }; }),
      segments: (json.segments || []).map(function (x) { return { text: x.text, start: x.start, end: x.end }; })
    };
    state.last = { seq: state.info.seq, lang: o.lang, offset: offset, date: Date.now(), json: slim };
    try { CEP.writeText(lastPath(), JSON.stringify(state.last)); } catch (e) {}
    showLast();
  }

  function loadLast() {
    if (state.last) return state.last;
    try { if (CEP.fileExists(lastPath())) state.last = JSON.parse(CEP.readText(lastPath())); } catch (e) { state.last = null; }
    return state.last;
  }

  function ago(ms) {
    var m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'przed chwila';
    if (m < 60) return m + ' min temu';
    if (m < 48 * 60) return Math.round(m / 60) + ' h temu';
    return Math.round(m / 1440) + ' dni temu';
  }

  function showLast() {
    var l = loadLast(), ok = !!(l && state.info && l.seq === state.info.seq);
    el('suAgain').hidden = !ok;
    el('suLast').hidden = !ok;
    if (ok) el('suLast').textContent = 'Ostatnia transkrypcja tej sekwencji: ' + ago(l.date) + ' (' + String(l.lang).toUpperCase() +
                                      '). "Wstaw ponownie" wstawia ja w obecnym stylu bez wysylania do Groq.';
  }

  // ---------------------------------------------------------------
  // Przebieg
  // ---------------------------------------------------------------
  // Napisy do Premiere w wybranej postaci. Zwraca obietnice.
  function place(json, offset, o) {
    var built = Subs.build(json, o, offset), path;
    if (!built.caps.length) throw 'Nie znalazlem mowy w tym fragmencie.';
    if (state.out === 'mogrt') return placeMogrt(built, offset, o);
    path = srtPath(state.info.projectDir, state.info.seq, o.lang);
    writeText(path, built.srt);
    say('Wstawiam napisy w Premiere...');
    return CEP.call('ptSubsImport(' + JSON.stringify(path) + ')').then(function (im) {
      if (!im.ok) throw im.error;
      finish(built, path, im, o);
    });
  }

  /* Szablon .mogrt: porcje po BATCH napisow. Pierwsza wybiera tor i poznaje
     pola szablonu, kolejne ida na ten sam tor. */
  function placeMogrt(built, offset, o) {
    var items = Subs.clips(built.caps, offset, state.info.fps), path = state.mogrt, param = fieldOf(path);
    var track = -1, done = { placed: 0, texts: 0, ends: 0 }, errors = [], fields = null, added = false, endHow = null;
    if (!path || !CEP.fileExists(path)) return Promise.reject('Wybierz szablon .mogrt.');
    function batch(i) {
      if (i >= items.length) return Promise.resolve();
      say('Wstawiam szablony: ' + i + ' / ' + items.length + '...');
      var job = { path: path, track: track, param: param, from: items[0].s, to: items[items.length - 1].e,
                  items: items.slice(i, i + BATCH) };
      return CEP.call('ptSubsMogrt(' + JSON.stringify(JSON.stringify(job)) + ')').then(function (r) {
        if (!r.ok) {
          if (/pola "/.test(String(r.error))) saveFields(path, fieldsOf(path), '');
          throw (i ? 'Po ' + done.placed + ' napisach: ' : '') + r.error;
        }
        if (track < 0) { track = r.track; added = r.added; }
        if (r.fields && !fields) { fields = r.fields; saveFields(path, fields); showFields(); }
        done.placed += r.placed; done.texts += r.texts; done.ends += r.ends;
        endHow = r.endHow || endHow;
        errors = errors.concat(r.errors || []);
        return batch(i + BATCH);
      });
    }
    return batch(0).then(function () {
      var n = items.length, bad = n - Math.min(done.placed, done.texts, done.ends), msg;
      msg = 'Gotowe: ' + P(done.placed, 'szablon', 'szablony', 'szablonow') + ' na V' + (track + 1) +
            (added ? ' (nowy tor)' : '') + ' · ' + P(built.words, 'slowo', 'slowa', 'slow');
      if (bad) msg += '\nProblem z ' + P(bad, 'napisem', 'napisami', 'napisami') + ' - lista nizej.';
      if (done.texts === 0 && done.placed) msg = 'Szablony weszly, ale zaden nie przyjal tekstu. Wybierz inne "Pole tekstu".';
      say(msg, bad ? (done.texts ? '' : 'err') : 'ok');
      notes(errors.slice(0, 20));
      dump('Szablony', { szablon: path, pole: param || '(auto)', pola: fields, tor: 'V' + (track + 1), nowyTor: added,
                         napisow: n, wstawione: done.placed, teksty: done.texts, konce: done.ends, koniecJako: endHow });
    });
  }

  function finish(built, path, im, o) {
    var n = built.stats.count, msg;
    msg = 'Gotowe: ' + P(n, 'napis', 'napisy', 'napisow') +
          ' · ' + P(built.words, 'slowo', 'slowa', 'slow');
    if (!im.track) msg += '\nPremiere nie zrobil sciezki napisow - plik lezy w binie ' + im.bin +
                          ', przeciagnij go na timeline.';
    if (built.kind === 'segments') msg += '\nBrak czasow slow - napisy sa dlugie jak cale zdania.';
    say(msg, im.track ? 'ok' : '');
    notes(im.notes);
    dump('Napisy', { plik: path, sciezka: im.track, jak: im.how, jezyk: o.lang, model: o.model,
                     napisow: n, sekund: built.stats.seconds, najdluzszaLinia: built.stats.longestLine });
  }

  function run() {
    if (state.busy) return;
    var o, wav = null, opus = null, small = null, offset = 0;
    notes([]);
    setBusy(true);
    say('Sprawdzam sekwencje...');

    Promise.resolve().then(function () {
      o = readOpts();
      if (state.out === 'mogrt' && !(state.mogrt && CEP.fileExists(state.mogrt))) throw 'Wybierz szablon .mogrt.';
      return CEP.call('ptSubsInfo()');
    }).then(function (info) {
      if (!info.ok) throw info.error;
      state.info = info;
      showInfo();
      if (!info.projectDir && state.out === 'captions') throw 'Zapisz projekt - plik SRT ma lezec obok pliku .prproj.';
      if (!info.hasInOut) o.scope = 'all';   // wybor zostaje, ale bez znacznikow idzie calosc
      // Niech zabraknie klucza albo modelu teraz, nie po eksporcie.
      if (o.engine === 'local' && !WhisperUI.ready()) throw 'Brak modelu lokalnego - kliknij Pobierz przy "Model" albo wybierz Groq.';
      if (o.engine === 'groq') apiKey();
      say('Eksportuje dzwiek z Premiere...');
      return CEP.call('ptSubsExportAudio(' + (o.scope === 'inout') + ')');
    }).then(function (ex) {
      if (!ex.ok) throw ex.error;
      wav = ex.path;
      offset = ex.offset || 0;
      dump('Eksport', ex);
      return waitFile(wav, function (s) { say('Eksportuje dzwiek... ' + s + ' s'); });
    }).then(function () {
      if (o.engine === 'local') {
        say('Przygotowuje dzwiek...');
        return toWav16(wav).then(function (w) {
          small = w;
          cancellable();
          say('Transkrypcja lokalna: start...');
          return WhisperUI.transcribe(w, o.lang, w.replace(/\.wav$/i, ''));
        }).then(function (json) { setBusy(true); return json; });
      }
      say('Przerabiam dzwiek na Opus...');
      return toOpus(wav).then(function (op) {
        var mb = op.size / 1048576;
        opus = op.path;
        if (mb > LIMIT_MB) {
          throw 'Nagranie wazy ' + mb.toFixed(1) + ' MB, a Groq przyjmuje 25 MB. ' +
                'Ustaw In/Out na krotszy fragment.';
        }
        say('Wysylam do Groq (' + mb.toFixed(1) + ' MB) - to potrwa...');
        return transcribe(opus, o, apiKey());
      });
    }).then(function (json) {
      saveLast(json, offset, o);
      return place(json, offset, o);
    }).then(null, function (e) {
      say(String((e && e.message) || e), 'err');
    }).then(function () {
      if (wav) removeFile(wav);
      if (opus) removeFile(opus);
      if (small) removeFile(small);
      setBusy(false);
    });
  }

  // Ta sama transkrypcja jeszcze raz - np. w innym stylu albo z szablonem.
  function again() {
    if (state.busy) return;
    var o, l;
    notes([]);
    setBusy(true, 'suAgain');
    Promise.resolve().then(function () {
      o = readOpts();
      return CEP.call('ptSubsInfo()');
    }).then(function (info) {
      if (!info.ok) throw info.error;
      state.info = info;
      showInfo();
      l = loadLast();
      if (!l || l.seq !== info.seq) throw 'Brak zapisanej transkrypcji tej sekwencji.';
      if (state.out === 'captions' && !info.projectDir) throw 'Zapisz projekt - plik SRT ma lezec obok pliku .prproj.';
      o.lang = l.lang;
      return place(l.json, l.offset, o);
    }).then(null, function (e) {
      say(String((e && e.message) || e), 'err');
    }).then(function () { setBusy(false); showLast(); });
  }

  // ---------------------------------------------------------------
  el('suStyle').innerHTML = Subs.STYLES.map(function (st) {
    return '<button data-style="' + st.id + '" title="' + esc(st.desc) + '">' + esc(st.name) + '</button>';
  }).join('');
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
  el('suBuild').checked = !!load(K.build, Subs.DEF.build);
  el('suHold').checked = !!load(K.hold, Subs.DEF.hold);
  pick('suScope', 'scope', state.scope);
  pick('suLang', 'lang', state.lang);
  pick('suModel', 'model', state.model);
  pick('suEngine', 'engine', state.engine);
  pick('suMode', 'mode', state.mode);
  pick('suLines', 'lines', state.lines);
  showMode();
  markStyle();
  showOut();

  segment(el('suStyle'), function (b) { applyStyle(b.dataset.style); });
  segment(el('suOut'), function (b) { state.out = b.dataset.out; store(K.out, state.out); showOut(); });
  el('suMogrt').onchange = function () {
    if (this.value === PICK) { pickMogrt(); return; }
    state.mogrt = this.value;
    store(K.mogrt, state.mogrt);
    showFields();
  };
  el('suField').onchange = function () { saveFields(state.mogrt, fieldsOf(state.mogrt), this.value); };
  ['suWords', 'suChars', 'suFillers', 'suNoPunct', 'suUpper', 'suBuild', 'suHold'].forEach(function (id) {
    el(id).addEventListener('change', markStyle);
    el(id).addEventListener('input', markStyle);
  });

  segment(el('suScope'), function (b) { setScope(b.dataset.scope); });
  segment(el('suLang'), function (b) { state.lang = b.dataset.lang; store(K.lang, state.lang); });
  segment(el('suModel'), function (b) { state.model = b.dataset.model; store(K.model, state.model); });
  segment(el('suEngine'), function (b) { state.engine = b.dataset.engine; store(K.engine, state.engine); showEngine(); });
  segment(el('suMode'), function (b) {
    state.mode = b.dataset.mode;
    store(K.mode, state.mode);
    showMode();
    markStyle();
  });
  segment(el('suLines'), function (b) {
    state.lines = Number(b.dataset.lines);
    store(K.lines, state.lines);
    markStyle();
  });

  el('suRun').onclick = function () {
    if (!state.busy) { run(); return; }
    if (WhisperUI.busy()) { WhisperUI.cancel(); say('Przerywam...'); }
  };
  el('suAgain').onclick = again;

  ExtrasUI.onReturn('subs', function () {
    if (state.busy) return;
    CEP.call('ptSubsInfo()').then(function (r) { if (r.ok) { state.info = r; showInfo(); showLast(); } });
  });

  document.addEventListener('pt:screen', function (e) {
    if (e.detail !== 'subs' || state.busy) return;
    showEngine();
    CEP.call('ptSubsInfo()').then(function (r) {
      if (!r.ok) { state.info = null; showInfo(); say(r.error, 'err'); return; }
      state.info = r;
      showInfo();
      showLast();
      if (state.out === 'mogrt') showMogrts();
      if (!r.projectDir) say('Zapisz projekt - plik SRT ma lezec obok pliku .prproj.', 'err');
      else say('Sekwencja ' + r.seq + ' · ' + clock(r.end));
    });
  });
})();
