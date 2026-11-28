/* Ekran YouTube: link -> podglad -> ustawienia -> kolejka -> plik w binie.
   Pobiera yt-dlp, przekodowuje i tnie ffmpeg, importuje host.jsx.
   Argumenty i odczyt postepu siedza w js/youtube.js. */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var esc = ExtrasUI.esc;
  var Y = YouTube;
  var K = { format: 'prtoolkit.ytFormat', mode: 'prtoolkit.ytMode' };

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function store(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {}
  }

  var state = {
    tools: null,
    probe: null,             // { id, url, s: summary }
    probing: 0,              // numer ostatniego sprawdzania - starsze odpowiedzi odrzucamy
    format: load(K.format, 'mp4'),
    mode: load(K.mode, 'fast'),
    queue: [],
    running: null,
    proc: null,
    nextUid: 1
  };

  function say(msg, kind) { ExtrasUI.say('statusYt', msg, kind); }
  function dump(label, v) {
    el('ytDump').textContent = label + '\n' + (typeof v === 'string' ? v : JSON.stringify(v, null, 1));
  }

  // ---------------------------------------------------------------
  // Programy
  // ---------------------------------------------------------------
  function dirOf(p) { return String(p).replace(/[\\\/][^\\\/]*$/, ''); }

  function findTools() {
    var e = CEP.sysEnv(), w = CEP.isWin(), links = CEP.slash(e.LOCALAPPDATA || '') + '/Microsoft/WinGet/Links/',
        home = CEP.homeDir(), t;
    t = {
      ytdlp: CEP.resolveBin('yt-dlp', w
        ? [links + 'yt-dlp.exe', CEP.slash(e.USERPROFILE || '') + '/scoop/shims/yt-dlp.exe']
        : ['/opt/homebrew/bin/yt-dlp', '/usr/local/bin/yt-dlp', home + '/.local/bin/yt-dlp']),
      ffmpeg: ExtrasUI.ffmpegPath(),
      deno: CEP.resolveBin('deno', w
        ? [links + 'deno.exe', CEP.slash(e.USERPROFILE || '') + '/.deno/bin/deno.exe']
        : ['/opt/homebrew/bin/deno', '/usr/local/bin/deno', home + '/.deno/bin/deno']),
      encoder: w ? null : 'h264_videotoolbox'
    };
    /* Premiere odpalone z Findera ma ubogi PATH. yt-dlp szuka w nim deno
       (wyzwania JS YouTube) - dopisujemy katalogi znalezionych programow. */
    var sep = w ? ';' : ':', extra = [t.ytdlp, t.ffmpeg, t.deno].filter(Boolean).map(dirOf), env = {};
    Object.keys(e).forEach(function (k) { env[k] = e[k]; });
    var pathKey = Object.keys(env).filter(function (k) { return k.toUpperCase() === 'PATH'; })[0] || 'PATH';
    env[pathKey] = extra.concat(String(env[pathKey] || '').split(sep)).filter(Boolean).join(sep);
    t.env = env;
    return t;
  }

  function toolsHint(t) {
    if (!t.ytdlp) return CEP.isWin() ? 'Brak yt-dlp. Zainstaluj w PowerShellu: winget install yt-dlp.yt-dlp, potem restart Premiere.'
                                     : 'Brak yt-dlp. Zainstaluj: brew install yt-dlp, potem restart Premiere.';
    if (!t.ffmpeg) return ExtrasUI.ffmpegHint();
    return null;
  }

  function denoNote(t) {
    if (t.deno) return '';
    return ' Brak deno - YouTube może ukryć najwyższe jakości. ' +
           (CEP.isWin() ? 'winget install DenoLand.Deno' : 'brew install deno');
  }

  // Uruchamia program i zbiera stdout. onLine dostaje kazda linie na biezaco.
  function run(bin, args, onLine) {
    var out = [], p = CEP.spawn(bin, args, {
      env: state.tools.env,
      onLine: function (l, kind) {
        if (kind === 'out') out.push(l);
        if (onLine) onLine(l, kind);
      }
    });
    if (p.error) return { done: Promise.resolve({ code: -1, err: p.error }), kill: function () {} };
    return {
      kill: p.kill,
      done: p.done.then(function (r) { r.out = out; return r; })
    };
  }

  /* Windows: nvenc tylko gdy naprawde koduje (karta NVIDIA + sterownik).
     Proba jednej klatki, raz na sesje. */
  function encoder() {
    if (state.tools.encoder) return Promise.resolve(state.tools.encoder);
    var p = run(state.tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i',
      'color=c=black:s=256x256:d=0.1', '-frames:v', '1', '-c:v', 'h264_nvenc', '-f', 'null', '-']);
    return p.done.then(function (r) {
      state.tools.encoder = r.code === 0 ? 'h264_nvenc' : 'libx264';
      return state.tools.encoder;
    });
  }

  // ---------------------------------------------------------------
  // Podglad linku
  // ---------------------------------------------------------------
  function clearPreview() {
    state.probe = null;
    el('ytPreview').hidden = true;
    el('ytOpts').hidden = true;
    el('ytAdd').disabled = true;
  }

  function probe() {
    var text = el('ytUrl').value.trim(), id = Y.videoId(text), n = ++state.probing, url, p, hint;
    if (!text) { clearPreview(); say('Wklej link do filmu.'); return; }
    if (!id) { clearPreview(); say('To nie jest link do filmu z YouTube.', 'err'); return; }
    if (state.probe && state.probe.id === id) return;
    hint = toolsHint(state.tools);
    if (hint) { clearPreview(); say(hint, 'err'); return; }

    url = Y.watchUrl(id);
    clearPreview();
    el('ytPreview').hidden = false;
    el('ytPreview').classList.add('loading');
    el('ytThumb').src = 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
    el('ytTitle').textContent = 'Sprawdzam film...';
    el('ytMeta').textContent = id;
    say('Pytam YouTube o film...');

    p = run(state.tools.ytdlp, Y.probeArgs(url));
    p.done.then(function (r) {
      var j, s;
      if (n !== state.probing) return;              // w miedzyczasie wklejono inny link
      el('ytPreview').classList.remove('loading');
      if (r.code !== 0) throw Y.explain(r.err);
      try { j = JSON.parse(r.out.join('')); } catch (e) { throw 'yt-dlp oddał coś, czego nie umiem odczytać.'; }
      s = Y.summary(j);
      dump('Film', { id: s.id, tytul: s.title, kanal: s.channel, dlugosc: s.duration,
                     szybko: s.fast, max: s.max, live: s.live });
      if (s.live) throw 'Transmisja na żywo - poza zakresem. Pobierz po jej zakończeniu.';
      state.probe = { id: id, url: url, s: s };
      showPreview();
      say('Wybierz format i kliknij Dodaj do kolejki.' + denoNote(state.tools), state.tools.deno ? 'ok' : '');
    }).catch(function (e) {
      if (n !== state.probing) return;
      clearPreview();
      say(String(e), 'err');
    });
  }

  function showPreview() {
    var s = state.probe.s;
    el('ytPreview').hidden = false;
    el('ytTitle').textContent = s.title;
    el('ytMeta').textContent = [s.channel, Y.clock(s.duration)].filter(Boolean).join(' · ');
    el('ytOpts').hidden = false;
    el('ytAdd').disabled = false;
    el('ytTo').placeholder = Y.clock(s.duration);
    showOpts();
  }

  // ---------------------------------------------------------------
  // Ustawienia
  // ---------------------------------------------------------------
  function effectiveMode(s) {
    return state.mode === 'max' && s && !Y.sameAsFast(s) ? 'max' : 'fast';
  }

  function pick(box, attr, value) {
    [].forEach.call(el(box).querySelectorAll('button'), function (b) {
      b.classList.toggle('on', b.dataset[attr] === value);
    });
  }

  function showOpts() {
    var s = state.probe && state.probe.s, fast = el('ytMode').querySelector('[data-mode="fast"]'),
        max = el('ytMode').querySelector('[data-mode="max"]'), same, r, len, hint = [];
    pick('ytFormat', 'format', state.format);
    el('ytModeRow').hidden = state.format !== 'mp4';
    if (!s) return;
    same = Y.sameAsFast(s);
    fast.textContent = 'Szybko · ' + (s.fast ? Y.quality(s.fast) : 'H.264');
    max.textContent = 'Max · ' + Y.quality(s.max);
    max.disabled = same || !s.max;
    max.title = same ? 'Film nie ma nic powyżej ' + Y.quality(s.fast) + ' - Szybko daje to samo.'
                     : 'Najwyższa rozdzielczość i fps (' + (s.max && s.max.codec) + '), przekodowanie do H.264';
    pick('ytMode', 'mode', effectiveMode(s));

    r = Y.range(el('ytFrom').value, el('ytTo').value, s.duration);
    len = r && !r.error ? r.to - r.from : s.duration;
    if (r && r.error) hint.push(r.error);
    else if (r) hint.push('Fragment ' + Y.clock(r.from) + '-' + Y.clock(r.to) + ' (' + Y.clock(len) + ').');
    if (state.format === 'mp4' && effectiveMode(s) === 'max') {
      hint.push('Przekodowanie do H.264: ok. ' + estimate(len, s.max) + '.');
    } else if (state.format === 'mp4' && !s.fast) {
      hint.push('Film nie ma wersji H.264 - wejdzie przekodowany.');
    }
    el('ytHint').textContent = hint.join(' ');
    el('ytHint').classList.toggle('err', !!(r && r.error));
  }

  /* Zmierzone na M2 Pro: 4K60 koduje sie w ok. 0,6 czasu filmu. Mniejsze
     rozdzielczosci proporcjonalnie szybciej. */
  function estimate(len, q) {
    var px = q ? (q.w || q.h * 16 / 9) * q.h * (q.fps || 30) : 1920 * 1080 * 30;
    var sec = len * 0.65 * px / (3840 * 2160 * 60);
    return sec < 60 ? 'kilkanaście sekund' : Math.round(sec / 60) + ' min';
  }

  // ---------------------------------------------------------------
  // Kolejka
  // ---------------------------------------------------------------
  function describe(it) {
    var q = it.format === 'mp3' ? 'MP3 320' : 'MP4 ' + (it.mode === 'max' ? 'Max ' + Y.quality(it.s.max)
                                                                        : 'Szybko ' + Y.quality(it.s.fast || it.s.max));
    return q + (it.range ? ' · ' + Y.clock(it.range.from) + '-' + Y.clock(it.range.to) : '');
  }

  function add() {
    var p = state.probe, s, r, it, twin;
    if (!p) return;
    s = p.s;
    r = Y.range(el('ytFrom').value, el('ytTo').value, s.duration);
    if (r && r.error) { say(r.error, 'err'); return; }
    it = { uid: state.nextUid++, id: p.id, url: p.url, title: s.title, s: s,
           format: state.format, mode: state.format === 'mp4' ? effectiveMode(s) : 'fast',
           range: r, duration: s.duration, status: 'wait', pct: 0, text: 'Czeka' };
    // MP4 bez wersji H.264 (rzadkie) musi isc przez przekodowanie.
    if (it.format === 'mp4' && !s.fast) it.mode = 'max';
    twin = state.queue.filter(function (q) {
      return q.status === 'wait' || q.status === 'run' ? q.id === it.id && describe(q) === describe(it) : false;
    })[0];
    if (twin) { say('To samo już jest w kolejce.', 'err'); return; }
    state.queue.push(it);
    render();
    say('Dodano: ' + describe(it) + '. Możesz wkleić następny link.', 'ok');
    next();
  }

  function render() {
    var box = el('ytQueue');
    el('ytQueueHead').hidden = !state.queue.length;
    box.innerHTML = state.queue.map(function (it) {
      var btn = it.status === 'run' ? '<button class="plain small" data-cancel="' + it.uid + '">Anuluj</button>'
              : '<button class="plain small" data-drop="' + it.uid + '" title="Usuń z listy">×</button>';
      var bar = it.status === 'run'
        ? '<div class="ytBar' + (it.pct === null ? ' indet' : '') + '"><i style="width:' +
          Math.round((it.pct || 0) * 100) + '%"></i></div>' : '';
      return '<div class="ytItem ' + it.status + '" data-uid="' + it.uid + '">' +
        '<div class="ytItemHead"><b title="' + esc(it.title) + '">' + esc(it.title) + '</b>' + btn + '</div>' +
        '<div class="ytItemSub">' + esc(describe(it) + ' · ' + it.text) + '</div>' + bar + '</div>';
    }).join('');
  }

  // Lekka aktualizacja paska - bez przebudowy listy przy kazdej linii postepu.
  function progress(it, pct, text) {
    var row = el('ytQueue').querySelector('[data-uid="' + it.uid + '"]'), bar, sub;
    it.pct = pct;
    it.text = text;
    if (!row) return;
    bar = row.querySelector('.ytBar');
    sub = row.querySelector('.ytItemSub');
    if (bar) {
      bar.classList.toggle('indet', pct === null);
      bar.firstChild.style.width = Math.round((pct || 0) * 100) + '%';
    }
    if (sub) sub.textContent = describe(it) + ' · ' + text;
  }

  function mb(bytes) { return (bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0) + ' MB'; }

  // ---------------------------------------------------------------
  // Przebieg jednej pozycji
  // ---------------------------------------------------------------
  function tmpBase(it) {
    return CEP.slash(CEP.tempDir()).replace(/\/+$/, '') + '/prtoolkit-yt-' + Date.now() + '-' + it.uid;
  }

  // Wszystko, co zostawil yt-dlp i ffmpeg: czesci .fNNN, .part, .temp, wynik.
  function cleanup(base, known) {
    var fs = CEP.node() && CEP.node()('fs'), dir = dirOf(base), name = base.slice(dir.length + 1);
    (known || []).forEach(function (f) { if (f && CEP.fileExists(f)) CEP.removeFile(f); });
    if (!fs) return;
    try {
      fs.readdirSync(dir).forEach(function (f) {
        if (String(f).indexOf(name) === 0) CEP.removeFile(dir + '/' + f);
      });
    } catch (e) {}
  }

  function uniquePath(dir, name) {
    var dot = name.lastIndexOf('.'), stem = name.slice(0, dot), ext = name.slice(dot), p = dir + '/' + name, n = 2;
    while (CEP.fileExists(p) && n < 100) { p = dir + '/' + stem + ' (' + n + ')' + ext; n++; }
    return p;
  }

  // Jeden proces naraz; Anuluj zabija ten, ktory wlasnie biegnie.
  function step(it, bin, args, onLine) {
    if (it.cancel) return Promise.reject('cancel');
    var p = run(bin, args, onLine);
    state.proc = p;
    return p.done.then(function (r) {
      state.proc = null;
      if (it.cancel || r.killed) throw 'cancel';
      return r;
    });
  }

  function download(it, base) {
    var last = 0, parts = [], file = null;
    return step(it, state.tools.ytdlp, ['--ffmpeg-location', state.tools.ffmpeg].concat(Y.downloadArgs(it, base)),
      function (l) {
        var d = Y.parseDl(l), f = Y.parseFile(l), now;
        if (f) { file = f; return; }
        if (!d) { if (/Merger|Merging/.test(l)) progress(it, null, 'Składam obraz z dźwiękiem...'); return; }
        if (parts.indexOf(d.format) < 0) parts.push(d.format);
        now = Date.now();
        if (now - last < 250 && d.done !== d.total) return;
        last = now;
        progress(it, d.total ? d.done / d.total : null,
          'Pobieram' + (parts.length > 1 ? ' dźwięk' : '') + ' ' +
          (d.total ? Math.round(d.done / d.total * 100) + '% z ' + mb(d.total) : mb(d.done)) +
          (d.speed ? ' · ' + mb(d.speed) + '/s' : '') + (d.eta ? ' · zostało ' + Y.clock(d.eta) : ''));
      }).then(function (r) {
      if (r.code !== 0) throw Y.explain(r.err);
      if (!file || !CEP.fileExists(file)) throw 'yt-dlp skończył, ale nie widzę pliku.';
      it.tmp.push(file);
      return file;
    });
  }

  function streamsFor(it) {
    progress(it, null, 'Pytam YouTube o strumienie...');
    return step(it, state.tools.ytdlp, Y.streamArgs(it)).then(function (r) {
      var j;
      if (r.code !== 0) throw Y.explain(r.err);
      try { j = JSON.parse(r.out.join('')); } catch (e) { throw 'yt-dlp oddał coś, czego nie umiem odczytać.'; }
      var list = Y.streams(j);
      if (!list.length) throw 'YouTube nie podal adresów strumieni.';
      return list;
    });
  }

  function encode(it, inputs, out, len, verb) {
    return encoder().then(function (enc) {
      var args = Y.encodeArgs(it, inputs, out, { encoder: enc }), last = 0;
      dump('ffmpeg', args.map(function (a) { return /^https?:/.test(a) ? a.slice(0, 60) + '...' : a; }).join(' '));
      progress(it, 0, verb + '...');
      return step(it, state.tools.ffmpeg, args, function (l) {
        var t = Y.parseFf(l), now = Date.now();
        if (t === null || now - last < 250) return;
        last = now;
        progress(it, len ? Math.min(1, t / len) : null,
          verb + ' ' + (len ? Math.round(Math.min(1, t / len) * 100) + '%' : Y.clock(t)));
      }).then(function (r) {
        if (r.code !== 0) throw 'ffmpeg: ' + String(r.err || '').split('\n').pop().slice(0, 240);
        return out;
      });
    });
  }

  function work(it) {
    it.tmp = [];
    var base = tmpBase(it), ext = it.format === 'mp3' ? 'mp3' : 'mp4', out = base + '-out.' + ext,
        len = it.range ? it.range.to - it.range.from : it.duration, target, t0 = Date.now(),
        verb = it.format === 'mp3' ? 'Koduję MP3' : it.range && it.mode !== 'max' ? 'Tnę fragment' : 'Przekodowuję do H.264';

    return CEP.call('ptYtDir()').then(function (d) {
      if (!d.ok) throw d.error;
      target = uniquePath(CEP.slash(d.dir), Y.fileName(it.title, it.id, ext, it.range));
      if (it.range) {
        return streamsFor(it).then(function (list) { return encode(it, list, out, len, verb); });
      }
      return download(it, base).then(function (file) {
        if (Y.steps(it).indexOf('encode') < 0) return file;
        var q = it.format === 'mp3' ? null : it.s.max;
        return encode(it, [{ path: file, kind: 'av', w: q && q.w, h: q && q.h, fps: q && q.fps }], out, len, verb);
      });
    }).then(function (file) {
      progress(it, null, 'Importuję do Premiere...');
      CEP.moveFile(file, target);
      return CEP.call('ptYtImport(' + JSON.stringify(target) + ')');
    }).then(function (r) {
      if (!r.ok) throw r.error;
      var size = CEP.stat(target).size;
      it.status = 'ok';
      it.text = 'W binie YouTube · ' + mb(size) + ' · ' + Y.clock((Date.now() - t0) / 1000);
      dump('Gotowe', { plik: target, rozmiar: size, sekund: Math.round((Date.now() - t0) / 1000) });
    }).catch(function (e) {
      if (e === 'cancel') { it.status = 'cancel'; it.text = 'Anulowane'; return; }
      it.status = 'err';
      it.text = String((e && e.message) || e);
    }).then(function () {
      cleanup(base, it.tmp.concat([out]));
    });
  }

  function next() {
    if (state.running) return;
    var it = state.queue.filter(function (q) { return q.status === 'wait'; })[0];
    if (!it) return;
    state.running = it;
    it.status = 'run';
    it.pct = null;
    it.text = 'Start...';
    render();
    work(it).then(function () {
      state.running = null;
      state.proc = null;
      render();
      var left = state.queue.filter(function (q) { return q.status === 'wait'; }).length;
      if (it.status === 'ok') say('Gotowe: ' + it.title + (left ? ' · w kolejce ' + left : ''), 'ok');
      else if (it.status === 'err') say(it.title + ': ' + it.text, 'err');
      else say('Anulowano: ' + it.title);
      next();
    });
  }

  function cancel(uid) {
    var it = state.running;
    if (!it || it.uid !== uid) return;
    it.cancel = true;
    progress(it, null, 'Przerywam...');
    if (state.proc) state.proc.kill();
  }

  function drop(uid) {
    state.queue = state.queue.filter(function (q) { return q.uid !== uid || q.status === 'run'; });
    render();
  }

  // ---------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------
  var urlTimer = null;
  el('ytUrl').oninput = function () {
    clearTimeout(urlTimer);
    urlTimer = setTimeout(probe, 350);
  };
  el('ytUrl').onkeydown = function (e) {
    if (e.key !== 'Enter') return;
    clearTimeout(urlTimer);
    if (state.probe && state.probe.id === Y.videoId(this.value)) add();
    else probe();
  };
  ExtrasUI.segment(el('ytFormat'), function (b) {
    state.format = b.dataset.format;
    store(K.format, state.format);
    showOpts();
  });
  ExtrasUI.segment(el('ytMode'), function (b) {
    state.mode = b.dataset.mode;
    store(K.mode, state.mode);
    showOpts();
  });
  el('ytFrom').oninput = el('ytTo').oninput = showOpts;
  [el('ytFrom'), el('ytTo')].forEach(function (i) {
    i.onkeydown = function (e) { if (e.key === 'Enter') add(); };
  });
  el('ytAdd').onclick = add;
  el('ytQueue').onclick = function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.cancel) cancel(Number(b.dataset.cancel));
    if (b.dataset.drop) drop(Number(b.dataset.drop));
  };

  document.addEventListener('pt:screen', function (e) {
    if (e.detail !== 'yt') return;
    state.tools = state.tools && state.tools.ytdlp ? state.tools : findTools();
    var hint = toolsHint(state.tools);
    if (hint) say(hint, 'err');
    else if (!state.probe && !state.running) say('Wklej link do filmu.' + denoNote(state.tools));
    dump('Programy', { ytdlp: state.tools.ytdlp, ffmpeg: state.tools.ffmpeg, deno: state.tools.deno,
                       koder: state.tools.encoder || '(sprawdzę przy pierwszym przekodowaniu)' });
    if (!state.running) el('ytUrl').focus();
  });
})();
