/* Ekrany narzedzi dodatkowych: Rozdzialy, Beaty, Eksport shortow, SFX.
   Szkice: odczyt i analiza dzialaja, kroki czekajace na decyzje sa
   wylaczone i opisane w docs/TECHNICZNE.md (sekcja "Szkice"). */
(function (root) {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var P = function (n, one, few, many) { return Extras.plural(n, one, few, many); };

  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function say(id, msg, kind) {
    var s = el(id);
    // Komunikaty (tez z host.jsx) pisane sa po macowemu.
    if (CEP.isWin()) msg = String(msg).replace(/Cmd\+/g, 'Ctrl+');
    s.textContent = msg;
    s.className = 'status ' + (kind || '');
    void s.offsetWidth;                  // restart animacji przy kazdym komunikacie
    s.classList.add('flash');
  }

  function dump(id, label, v) {
    el(id).textContent = label + '\n' + JSON.stringify(v, null, 1);
  }

  // W CEP schowek przegladarki bywa niedostepny - najpierw execCommand.
  function copyText(text) {
    var ta = document.createElement('textarea'), ok = false;
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    if (ok || !navigator.clipboard) return Promise.resolve(ok);
    return navigator.clipboard.writeText(text).then(function () { return true; },
                                                    function () { return false; });
  }

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function store(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {}
  }

  // Przelacznik segmentowy: jeden aktywny przycisk.
  function segment(box, onPick) {
    [].forEach.call(box.querySelectorAll('button'), function (b) {
      b.onclick = function () {
        [].forEach.call(box.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === b); });
        onPick(b);
      };
    });
  }

  // ---------------------------------------------------------------
  // Rozdzialy
  // ---------------------------------------------------------------
  var chapterText = '';

  function readChapters() {
    return CEP.call('ptReadMarkers()').then(function (r) {
      dump('chDump', 'ptReadMarkers', r);
      var list = el('chProblems');
      list.innerHTML = '';
      if (!r.ok) {
        chapterText = '';
        el('chText').value = '—';
        el('chCopy').disabled = true;
        say('statusChapters', r.error, 'err');
        return;
      }
      var ch = Extras.chapters(r.markers, r.end);
      chapterText = ch.text;
      el('chText').value = ch.text;
      el('chText').rows = Math.min(14, Math.max(4, ch.items.length));
      el('chCopy').disabled = false;
      ch.problems.forEach(function (p) {
        var li = document.createElement('li');
        li.textContent = p;
        list.appendChild(li);
      });
      if (!r.markers.length) say('statusChapters', 'Brak markerów w sekwencji "' + r.seq + '".', 'err');
      else if (ch.valid) say('statusChapters', P(ch.items.length, 'rozdział', 'rozdziały', 'rozdziałów') + ' · gotowe do wklejenia', 'ok');
      else say('statusChapters', P(ch.items.length, 'rozdział', 'rozdziały', 'rozdziałów') + ' · YouTube ich nie pokaże - zobacz uwagi', 'err');
    });
  }

  el('chRead').onclick = readChapters;
  el('chCopy').onclick = function () {
    copyText(chapterText).then(function (ok) {
      say('statusChapters', ok ? 'Skopiowano - wklej do opisu filmu' : 'Nie udało się skopiować - zaznacz tekst ręcznie',
          ok ? 'ok' : 'err');
    });
  };

  // ---------------------------------------------------------------
  // Beaty
  // ---------------------------------------------------------------
  var RATE = 11025;
  var BEAT_COLOR = 4;                   // indeks koloru markera w Premiere
  var beat = { clip: null, pcm: null, result: null, scale: 1, every: 1 };

  var exists = CEP.fileExists;

  // Typowe miejsca instalacji ffmpeg. Katalogi z PATH dopisuje CEP.resolveBin.
  function ffmpegDirs() {
    var e = CEP.sysEnv();
    if (!CEP.isWin()) return ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'];
    return [(e.LOCALAPPDATA || '') + '/Microsoft/WinGet/Links/ffmpeg.exe',
            'C:/ffmpeg/bin/ffmpeg.exe',
            'C:/ProgramData/chocolatey/bin/ffmpeg.exe',
            (e.USERPROFILE || '') + '/scoop/shims/ffmpeg.exe',
            (e.ProgramFiles || 'C:/Program Files') + '/ffmpeg/bin/ffmpeg.exe'].map(CEP.slash)
      .concat(CEP.wingetBins('Gyan.FFmpeg', 'ffmpeg.exe'), CEP.wingetBins('BtbN.FFmpeg', 'ffmpeg.exe'));
  }

  // Premiere odpalone z Findera ani z menu Start nie widzi calego PATH.
  function ffmpegPath() {
    return CEP.resolveBin('ffmpeg', ffmpegDirs());
  }

  function ffmpegHint() {
    return CEP.isWin() ? 'Brak ffmpeg. Zainstaluj w PowerShellu: winget install Gyan.FFmpeg'
                       : 'Brak ffmpeg. Zainstaluj: brew install ffmpeg';
  }

  function toFloat32(bytes) {
    return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length - bytes.length % 4));
  }

  // Bez Node: ffmpeg zapisuje do pliku tymczasowego, cep.fs czyta go jako base64.
  function decodeViaFile(bin, args) {
    var tmp = CEP.tempDir() + '/prtoolkit-beats-' + Date.now() + '.f32';
    return CEP.exec(bin, args.slice(0, -1).concat(['-y', tmp]), { timeout: 120000 }).then(function (r) {
      if (r.error) return r;
      var f = window.cep.fs.readFile(tmp, window.cep.encoding.Base64);
      window.cep.fs.deleteFile(tmp);
      if (f.err) return { error: 'Nie udało się odczytać analizy (cep.fs ' + f.err + ')' };
      var raw = atob(f.data), bytes = new Uint8Array(raw.length), i;
      for (i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      return { pcm: toFloat32(bytes) };
    });
  }

  // Fragment pliku, ktory lezy na timeline, jako mono float32.
  function decode(clip) {
    var bin = ffmpegPath();
    if (!bin) return Promise.resolve({ error: ffmpegHint() });
    var args = ['-v', 'error', '-ss', String(clip.srcIn), '-t', String(clip.srcOut - clip.srcIn),
                '-i', clip.path, '-vn', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'];
    if (!CEP.node()) return decodeViaFile(bin, args);
    return CEP.exec(bin, args, { encoding: 'buffer', maxBuffer: 256 * 1024 * 1024, timeout: 120000 })
      .then(function (r) {
        // Kopia w toFloat32: bufor Node moze zaczynac sie w polowie 4-bajtowego slowa.
        return r.error ? r : { pcm: toFloat32(r.out) };
      });
  }

  // Beaty w sekundach timeline'u, po filtrze "co n".
  function beatTimes() {
    var c = beat.clip, speed = c.speed > 0 ? c.speed : 1;
    return Extras.everyNth(beat.result.beats, beat.every)
      .map(function (b) { return Math.round((c.start + b / speed) * 10000) / 10000; })
      .filter(function (t) { return t < c.end; });
  }

  function showBeats() {
    var r = beat.result;
    el('btBpm').textContent = r && r.bpm ? r.bpm + ' BPM' : '—';
    var n = r ? beatTimes().length : 0;
    el('btCount').textContent = r ? P(n, 'marker', 'markery', 'markerów') : '—';
    el('btApply').disabled = !n;
    // Zolty jest zawsze nastepny krok: najpierw Analizuj, potem Wstaw.
    el('btAnalyze').className = (n ? 'secondary' : 'primary') +
      (el('btAnalyze').classList.contains('busy') ? ' busy' : '');
    el('btApply').textContent = n ? 'Wstaw ' + P(n, 'marker', 'markery', 'markerów') : 'Wstaw markery';
  }

  function analyze() {
    var btn = el('btAnalyze');
    if (btn.classList.contains('busy')) return;
    btn.classList.add('busy');
    beat.result = null;
    showBeats();
    say('statusBeats', 'Czytam zaznaczony klip...');

    CEP.call('ptSelectedAudio()').then(function (c) {
      dump('btDump', 'ptSelectedAudio', c);
      if (!c.ok) throw c.error;
      beat.clip = c;
      el('btClip').innerHTML = '<b>' + esc(c.name) + '</b> · ' + Extras.clock(c.end - c.start);
      el('btDot').classList.add('live');
      say('statusBeats', 'Analizuję ' + Extras.clock(c.srcOut - c.srcIn) + '...');
      return decode(c);
    }).then(function (d) {
      if (d.error) throw d.error;
      beat.pcm = d.pcm;
      return runDetect();
    }).catch(function (e) {
      el('btDot').classList.remove('live');
      say('statusBeats', String(e), 'err');
    }).then(function () {
      btn.classList.remove('busy');
    });
  }

  function runDetect() {
    var t0 = performance.now();
    beat.result = Extras.detectBeats(beat.pcm, RATE, { scale: beat.scale });
    var ms = Math.round(performance.now() - t0);
    showBeats();
    el('btDump').textContent += '\n\nanaliza: ' + ms + ' ms, ' + beat.result.beats.length +
      ' beatów, ' + beat.result.bpm + ' BPM' +
      (beat.clip.speed !== 1 ? '\nuwaga: prędkość klipu ' + beat.clip.speed : '');
    if (!beat.result.beats.length) say('statusBeats', 'Nie znaleziono rytmu w tym klipie.', 'err');
    else say('statusBeats', 'Tempo ' + beat.result.bpm + ' BPM · sprawdź, potem wstaw', 'ok');
  }

  function applyBeats() {
    var btn = el('btApply'), secs = beatTimes();
    if (!secs.length || btn.classList.contains('busy')) return;
    btn.classList.add('busy');
    CEP.call('ptClearBeatMarkers()').then(function (r) {
      if (!r.ok) throw r.error;
      return CEP.call('ptAddBeatMarkers(' + JSON.stringify(JSON.stringify(secs)) + ',' + BEAT_COLOR + ')')
        .then(function (a) {
          el('btDump').textContent += '\n\nptAddBeatMarkers\n' + JSON.stringify(a, null, 1);
          if (!a.ok) throw a.error;
          say('statusBeats', 'Wstawiono ' + P(a.added, 'marker', 'markery', 'markerów') +
              (r.removed ? ' · usunięto ' + r.removed + ' starych' : ''), 'ok');
        });
    }).catch(function (e) {
      say('statusBeats', String(e), 'err');
    }).then(function () {
      btn.classList.remove('busy');
    });
  }

  el('btAnalyze').onclick = analyze;
  el('btApply').onclick = applyBeats;
  segment(el('btScale'), function (b) {
    beat.scale = Number(b.dataset.scale);
    if (beat.pcm) runDetect();
  });
  segment(el('btEvery'), function (b) {
    beat.every = Number(b.dataset.n);
    if (beat.result) showBeats();
  });

  // ---------------------------------------------------------------
  // Eksport shortow
  // ---------------------------------------------------------------
  var exClips = null;

  function showBlocks() {
    var gap = Number(String(el('exGap').value).replace(',', '.'));
    if (!(gap >= 0)) { say('statusExports', 'Przerwa musi być liczbą, np. 1', 'err'); return; }
    store('prtoolkit.exGap', gap);
    var list = el('exList'), bl = Extras.blocks(exClips, gap);
    list.innerHTML = '';
    bl.forEach(function (b) {
      var li = document.createElement('li');
      li.innerHTML = '<span class="tc">' + Extras.clock(b.start) + ' – ' + Extras.clock(b.end) + '</span>' +
        '<span class="meta">' + Math.round(b.end - b.start) + ' s · ' +
        P(b.clips, 'klip', 'klipy', 'klipów') + '</span>';
      list.appendChild(li);
    });
    el('exRun').textContent = bl.length ? 'Eksportuj ' + bl.length : 'Eksportuj';
    say('statusExports', bl.length ? P(bl.length, 'blok', 'bloki', 'bloków') + ' · eksport jeszcze niepodłączony' : 'Pusta sekwencja.',
        bl.length ? '' : 'err');
  }

  function readBlocks() {
    return CEP.call('ptTimelineClips()').then(function (r) {
      dump('exDump', 'ptTimelineClips', r);
      if (!r.ok) { exClips = null; el('exList').innerHTML = ''; say('statusExports', r.error, 'err'); return; }
      exClips = r.clips;
      showBlocks();
    });
  }

  el('exGap').value = load('prtoolkit.exGap', 1);
  el('exGap').onchange = function () { if (exClips) showBlocks(); };
  el('exGap').onkeydown = function (e) { if (e.key === 'Enter') this.blur(); };
  el('exRead').onclick = readBlocks;

  // ---------------------------------------------------------------
  // SFX
  // ---------------------------------------------------------------
  var SFX_DIR = 'prtoolkit.sfxDir', SFX_MAX = 20000, SFX_SHOW = 100;
  var sfx = { dir: load(SFX_DIR, null), files: [], scanned: null, selected: null, audio: null };

  // Zapas bez Node: cep.fs.readdir / stat maja ten sam ksztalt, ale sa synchroniczne.
  var cepFsAsync = {
    readdir: function (d, opts, cb) {
      var c = window.cep.fs, r = c.readdir(d);
      if (r.err) { cb(new Error('cep.fs ' + r.err)); return; }
      cb(null, r.data.map(function (n) {
        var st = c.stat(d + '/' + n), dir = st.err === 0 && st.data.isDirectory();
        return { name: n, isDirectory: function () { return dir; } };
      }));
    }
  };

  // Rekurencyjny spis plikow audio, asynchronicznie. Ukryte foldery pomijamy.
  function walk(fs, dir) {
    var out = [];
    function go(d, rel) {
      return new Promise(function (resolve) {
        fs.readdir(d, { withFileTypes: true }, function (err, list) {
          if (err) { resolve(); return; }
          var subs = [];
          list.forEach(function (it) {
            if (it.name[0] === '.' || out.length >= SFX_MAX) return;
            var p = d + '/' + it.name, r = rel ? rel + '/' + it.name : it.name;
            if (it.isDirectory()) subs.push(go(p, r));
            else if (Extras.AUDIO_EXT.test(it.name)) out.push({ name: it.name, rel: r, path: p });
          });
          Promise.all(subs).then(function () { resolve(); });
        });
      });
    }
    return go(dir, '').then(function () { return out; });
  }

  function scanSfx() {
    var req = CEP.node();
    // LRM: w polu rtl (ucinanie od lewej) ukosnik na poczatku nie przeskakuje na koniec.
    el('sfxDir').textContent = sfx.dir ? '\u200E' + sfx.dir + '\u200E' : 'brak folderu';
    el('sfxDir').title = sfx.dir || '';
    if (!sfx.dir) { renderSfx(); return Promise.resolve(); }
    var fs = req ? req('fs') : (window.cep && window.cep.fs ? cepFsAsync : null);
    if (!fs) { say('statusSfx', 'Brak dostępu do plików - ' + CEP.restartHint() + '.', 'err'); return Promise.resolve(); }
    var t0 = performance.now();
    say('statusSfx', 'Skanuję folder...');
    return walk(fs, sfx.dir).then(function (files) {
      sfx.files = files;
      sfx.scanned = sfx.dir;
      el('sfxDump').textContent = 'skan: ' + files.length + ' plików w ' +
        Math.round(performance.now() - t0) + ' ms' + (files.length >= SFX_MAX ? ' (limit)' : '');
      renderSfx();
    });
  }

  function renderSfx() {
    var q = el('sfxQuery').value.trim(), list = el('sfxList');
    var hits = q ? Extras.searchSfx(sfx.files, q, SFX_SHOW) : sfx.files.slice(0, SFX_SHOW);
    list.innerHTML = '';
    hits.forEach(function (f) {
      var li = document.createElement('li'), folder = f.rel.slice(0, -f.name.length - 1);
      li.innerHTML = '<span class="name">' + esc(f.name.replace(/\.[^.]+$/, '')) + '</span>' +
                     '<span class="meta">' + esc(folder) + '</span>';
      li.title = f.path;
      li.classList.toggle('on', sfx.selected === f.path);
      li.onclick = function () { pickSfx(f, li); };
      list.appendChild(li);
    });
    if (!sfx.dir) say('statusSfx', 'Wybierz folder z dźwiękami.');
    else if (!sfx.files.length) say('statusSfx', 'Brak plików audio w folderze.', 'err');
    else say('statusSfx', (q ? P(hits.length, 'trafienie', 'trafienia', 'trafień') : P(sfx.files.length, 'dźwięk', 'dźwięki', 'dźwięków')) +
             (hits.length >= SFX_SHOW ? ' (pokazane ' + SFX_SHOW + ')' : '') + ' · klik = odsłuch');
  }

  function fileUrl(p) {
    return 'file://' + p.split('/').map(encodeURIComponent).join('/');
  }

  // Klik = zaznacz i odsluchaj. Drugi klik w ten sam = stop.
  function pickSfx(f, li) {
    var same = sfx.selected === f.path && sfx.audio && !sfx.audio.paused;
    if (sfx.audio) sfx.audio.pause();
    [].forEach.call(el('sfxList').children, function (x) { x.classList.toggle('on', x === li); });
    sfx.selected = f.path;
    el('sfxInsert').disabled = true;      // szkic: wstawianie niepodlaczone
    if (same) return;
    sfx.audio = new Audio(fileUrl(f.path));
    sfx.audio.play().catch(function (e) { say('statusSfx', 'Odsłuch nie działa: ' + e.message, 'err'); });
  }

  el('sfxPick').onclick = function () {
    var d = window.cep && window.cep.fs && window.cep.fs.showOpenDialog(false, true, 'Folder z SFX', sfx.dir || '');
    if (!d) { say('statusSfx', 'Wybór folderu działa tylko w Premiere.', 'err'); return; }
    if (d.err || !d.data || !d.data.length) return;       // anulowane
    sfx.dir = d.data[0];
    store(SFX_DIR, sfx.dir);
    scanSfx();
  };
  var sfxTimer = null;
  el('sfxQuery').oninput = function () {
    clearTimeout(sfxTimer);
    sfxTimer = setTimeout(renderSfx, 80);
  };

  // ---------------------------------------------------------------
  // Wejscie na ekran = swiezy odczyt.
  document.addEventListener('pt:screen', function (e) {
    if (e.detail === 'chapters') readChapters();
    if (e.detail === 'exports') readBlocks();
    if (e.detail === 'sfx' && sfx.scanned !== sfx.dir) scanSfx();
    if (e.detail !== 'sfx' && sfx.audio) sfx.audio.pause();
  });

  /* Schowek czyta osobny skrypt przez Node, zeby Premiere nie czekalo:
     bin/clipboard.js (JXA) na macOS, bin/clipboard.ps1 na Windowsie.
     Oba wypisuja ten sam JSON. Uzywa go Wklejanie i Grid. */
  function readClipboard(dir) {
    var base = CEP.extensionPath() + '/bin/', bin, args;
    if (CEP.isWin()) {
      bin = CEP.resolveBin('powershell',
        [CEP.slash(CEP.sysEnv().SystemRoot || 'C:/Windows') + '/System32/WindowsPowerShell/v1.0/powershell.exe']);
      if (!bin) return Promise.resolve({ error: 'Nie znalazłem PowerShella - schowek nie zadziała.', env: CEP.env() });
      args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', CEP.slash(base + 'clipboard.ps1'), dir];
    } else {
      bin = '/usr/bin/osascript';
      args = ['-l', 'JavaScript', base + 'clipboard.js', dir];
    }
    return CEP.exec(bin, args).then(function (r) {
      var j;
      if (r.error) return { error: r.error, env: r.env || CEP.env() };
      try { j = JSON.parse(r.out); }
      catch (e) { return { error: 'Nieczytelny schowek: ' + String(r.out).slice(0, 200) }; }
      // PowerShell potrafi zwinac jednoelementowa tablice do samej wartosci.
      if (j && !j.error) j.files = j.files ? [].concat(j.files) : [];
      return j;
    });
  }

  /* Podpowiedzi w index.html pisane sa po macowemu. Na Windowsie
     podmieniamy je na to, co siedzi w data-win i data-win-title. */
  function winHints() {
    if (!CEP.isWin()) return;
    [].forEach.call(document.querySelectorAll('[data-win]'), function (n) {
      n.textContent = n.getAttribute('data-win');
    });
    [].forEach.call(document.querySelectorAll('[data-win-title]'), function (n) {
      n.title = n.getAttribute('data-win-title');
    });
  }
  winHints();

  /* Powrot do panelu z osi Premiere (mysz wjezdza na panel albo okno dostaje
     fokus): ekran odswieza sekwencje - znaczniki In/Out ustawia sie na osi,
     gdy panel jest juz otwarty. Jedno wywolanie na powrot, nie czesciej niz
     co 1,5 s, tylko na widocznym ekranie. */
  var screenNow = '', returns = [];
  document.addEventListener('pt:screen', function (e) { screenNow = e.detail; });
  function onReturn(screen, fn) { returns.push({ screen: screen, fn: fn, last: 0 }); }
  function fireReturn() {
    var now = Date.now();
    returns.forEach(function (r) {
      if (r.screen !== screenNow || now - r.last < 1500) return;
      r.last = now;
      r.fn();
    });
  }
  document.documentElement.addEventListener('mouseenter', fireReturn);
  window.addEventListener('focus', fireReturn);

  root.ExtrasUI = { say: say, copyText: copyText, esc: esc, readClipboard: readClipboard,
                    ffmpegPath: ffmpegPath, ffmpegHint: ffmpegHint,
                    fileExists: exists, segment: segment, onReturn: onReturn };
})(this);
