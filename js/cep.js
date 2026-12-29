/* Minimalny most do CEP. Zamiast sciagac CSInterface.js Adobe uzywamy
   jedynego API, ktore jest nam potrzebne: window.__adobe_cep__. */
(function (root) {
  'use strict';

  function available() {
    return typeof window !== 'undefined' && !!window.__adobe_cep__;
  }

  // Wywoluje funkcje z host.jsx i oddaje sparsowany JSON.
  // Czas kazdego wywolania - do diagnostyki. Premiere czeka na ExtendScript,
  // wiec dlugie wywolania to zamrozenia calego programu.
  var stats = {};
  var inFlight = 0;

  function call(script) {
    return new Promise(function (resolve) {
      if (!available()) { resolve({ ok: false, error: 'Panel nie działa w Premiere (brak CEP).' }); return; }
      var name = script.split('(')[0], t0 = performance.now();
      inFlight++;
      window.__adobe_cep__.evalScript(script, function (raw) {
        inFlight--;
        var ms = performance.now() - t0, s = stats[name] || (stats[name] = { n: 0, total: 0, max: 0 });
        s.n++; s.total += ms; if (ms > s.max) s.max = ms;
        if (raw === 'EvalScript error.') { resolve({ ok: false, error: 'Błąd ExtendScript przy: ' + script }); return; }
        try { resolve(JSON.parse(raw)); }
        catch (e) { resolve({ ok: false, error: 'Nieczytelna odpowiedź: ' + String(raw).slice(0, 300) }); }
      });
    });
  }

  // Nasluch zdarzen wysylanych z ExtendScript przez CSXSEvent.
  function on(type, cb) {
    if (!available()) return false;
    window.__adobe_cep__.addEventListener(type, function (ev) {
      cb(ev && ev.data);
    }, null);
    return true;
  }

  // Sciezka do folderu wtyczki (CEP podaje ja jako file:// URI).
  function extensionPath() {
    var p = decodeURI(window.__adobe_cep__.getSystemPath('extension'));
    p = p.replace(/^file:\/\//, '');
    // Windows: z file:///C:/... zostaje ukosnik przed litera dysku.
    if (/^\/[a-zA-Z]:/.test(p)) p = p.slice(1);
    return p;
  }

  // Wczytuje host.jsx od nowa, potem przeladowuje panel.
  // Sam reload strony nie odswieza ExtendScript - ten zyje w Premiere.
  function reload() {
    if (!available()) { location.reload(); return; }
    var file = (extensionPath() + '/jsx/host.jsx').replace(/\\/g, '/');
    window.__adobe_cep__.evalScript('$.evalFile(' + JSON.stringify(file) + ')', function () {
      location.reload();
    });
  }

  // Node w panelu (manifest: --enable-nodejs --mixed-context). null = brak.
  function node() {
    var r = (window.cep_node && window.cep_node.require) || window.require;
    if (typeof r === 'function') return r;
    try { if (typeof require === 'function') return require; } catch (e) {}
    return null;
  }

  // Co panel naprawde dostal od CEP - do Diagnostyki przy bledach.
  function env() {
    var p = window.cep && window.cep.process;
    return {
      node: !!node(), cep_node: !!window.cep_node, windowRequire: typeof window.require,
      process: typeof window.process, cepProcess: !!(p && p.createProcess), cepFs: !!(window.cep && window.cep.fs),
      chromium: (navigator.userAgent.match(/Chrome\/[\d.]+/) || ['?'])[0]
    };
  }

  function execNode(req, file, args, opts) {
    return new Promise(function (resolve) {
      req('child_process').execFile(file, args, {
        windowsHide: true,             // Windows: bez czarnego okna konsoli przy kazdym ffmpeg
        timeout: opts.timeout || 15000,
        encoding: opts.encoding || 'utf8',
        maxBuffer: opts.maxBuffer || 4 * 1024 * 1024
      }, function (err, out, stderr) {
        if (err) { resolve({ error: file.split(/[\\/]/).pop() + ': ' + (String(stderr || '').trim().split('\n').pop() || err.message) }); return; }
        resolve({ out: out });
      });
    });
  }

  /* Zapas bez Node: cep.process jest wbudowane w CEP. Tylko tekst na
     stdout (bez danych binarnych). Wymaga pelnej sciezki do programu. */
  function execCep(file, args, opts) {
    return new Promise(function (resolve) {
      var p = window.cep && window.cep.process, out = '', done = false, r, pid, timer;
      if (!p || !p.createProcess) {
        resolve({ error: 'Brak Node i cep.process w panelu - ' + restartHint() + '.', env: env() });
        return;
      }
      if (opts.encoding === 'buffer') { resolve({ error: 'Dane binarne wymagają Node - ' + restartHint() + '.', env: env() }); return; }
      function finish(v) { if (done) return; done = true; clearTimeout(timer); resolve(v); }
      r = p.createProcess.apply(p, [file].concat(args));
      if (!r || r.err) { finish({ error: 'cep.process: błąd ' + (r && r.err) + ' przy ' + file, env: env() }); return; }
      pid = r.data;
      p.stdout(pid, function (chunk) { out += chunk; });
      // Ostatni fragment stdout potrafi przyjsc tuz po onquit.
      p.onquit(pid, function () { setTimeout(function () { finish({ out: out }); }, 60); });
      timer = setTimeout(function () {
        try { p.terminate(pid); } catch (e) {}
        finish({ error: file.split(/[\\/]/).pop() + ': przekroczony czas' });
      }, opts.timeout || 15000);
    });
  }

  // Uruchamia program poza Premiere, asynchronicznie. Zawsze resolve:
  // { out } albo { error }. opts.encoding = 'buffer' dla danych binarnych.
  function exec(file, args, opts) {
    var req = node();
    opts = opts || {};
    return req ? execNode(req, file, args, opts) : execCep(file, args, opts);
  }


  // ---------------------------------------------------------------
  // System operacyjny
  // ---------------------------------------------------------------
  /* Panel chodzi na macOS i na Windowsie. Rozne sa trzy rzeczy: separator
     sciezki, folder tymczasowy i to, gdzie leza programy zewnetrzne. */
  var plat = null;

  function platform() {
    var req;
    if (plat) return plat;
    req = node();
    try { if (req) { plat = req('os').platform() === 'win32' ? 'win' : 'mac'; return plat; } } catch (e) {}
    plat = /win/i.test((navigator && (navigator.platform || navigator.userAgent)) || '') ? 'win' : 'mac';
    return plat;
  }

  function isWin() { return platform() === 'win'; }

  // Zmienne srodowiskowe procesu - PATH, TEMP, foldery uzytkownika.
  function sysEnv() {
    var req = node(), p;
    try { if (window.process && window.process.env) return window.process.env; } catch (e) {}
    try { if (req) { p = req('process'); if (p && p.env) return p.env; } } catch (e) {}
    return {};
  }

  // Zawsze z ukosnikami w przod: Windows je przyjmuje, a my mieszamy
  // sciezki z ExtendScript (backslash) i z CEP (slash).
  function slash(p) { return String(p || '').replace(/\\/g, '/'); }

  function tempDir() {
    var req = node(), e;
    try { if (req) return slash(req('os').tmpdir()); } catch (x) {}
    e = sysEnv();
    return isWin() ? slash(e.TEMP || e.TMP || 'C:/Windows/Temp') : '/tmp';
  }

  /* Na Macu zamkniecie okna nie konczy Premiere, na Windowsie konczy -
     wiec podpowiedz o restarcie brzmi inaczej. */
  function restartHint() {
    return isWin() ? 'zrestartuj Premiere (zamknij i odpal ponownie)' : 'zrestartuj Premiere (Cmd+Q)';
  }

  function fileExists(p) {
    var req = node(), c;
    try { if (req) return req('fs').existsSync(p); } catch (e) {}
    c = window.cep && window.cep.fs;
    try { return !!c && c.stat(p).err === 0; } catch (e) { return false; }
  }

  // Rozmiar pliku - po nim panel poznaje, ze Premiere skonczylo eksport.
  function stat(p) {
    var req = node(), c, r;
    if (req) {
      try { return { exists: true, size: req('fs').statSync(p).size }; }
      catch (e) { return { exists: false, size: 0 }; }
    }
    c = window.cep && window.cep.fs;
    if (!c) return { exists: false, size: 0 };
    try {
      r = c.stat(p);
      if (r.err) return { exists: false, size: 0 };
      return { exists: true, size: Number(r.data.size) || 0 };
    } catch (e) { return { exists: false, size: 0 }; }
  }

  function readText(p) {
    var req = node(), c, r;
    if (req) return req('fs').readFileSync(p, 'utf8');
    c = window.cep && window.cep.fs;
    if (!c) throw 'Brak dostępu do plików - ' + restartHint() + '.';
    r = c.readFile(p);
    if (r.err) throw 'Nie mogę odczytać pliku (cep.fs ' + r.err + '): ' + p;
    return r.data;
  }

  // Sciezka na dysku do pliku panelu (assets/...). Do <img> sluzy zwykly
  // adres wzgledny - strona i tak lezy obok tych plikow.
  function assetPath(rel) {
    return available() ? slash(extensionPath()) + '/' + rel : rel;
  }

  // Plik binarny jako base64 - obrazek wchodzi potem na canvas jako data: URL,
  // czyli bez pytania o to, czy file:// brudzi canvas.
  function readBase64(p) {
    var req = node(), c, r;
    if (req) return req('fs').readFileSync(p).toString('base64');
    c = window.cep && window.cep.fs;
    if (!c) throw 'Brak dostępu do plików - ' + restartHint() + '.';
    r = c.readFile(p, window.cep.encoding.Base64);
    if (r.err) throw 'Nie mogę odczytać pliku (cep.fs ' + r.err + '): ' + p;
    return r.data;
  }

  function removeFile(p) {
    var req = node(), c;
    try {
      if (req) { req('fs').unlinkSync(p); return; }
      c = window.cep && window.cep.fs;
      if (c) c.deleteFile(p);
    } catch (e) {}
  }

  /* Windows: program z winget, gdy PATH Premiere jest sprzed instalacji,
     a winget nie zrobil linku w WinGet/Links (bez trybu dewelopera).
     Paczki leza w LOCALAPPDATA/Microsoft/WinGet/Packages/<id>_<zrodlo>/.../bin. */
  function wingetBins(prefix, exe) {
    var req = node(), fs, base, out = [];
    if (!isWin() || !req) return out;
    fs = req('fs');
    base = slash(sysEnv().LOCALAPPDATA || '') + '/Microsoft/WinGet/Packages';
    function list(d) { try { return fs.readdirSync(d); } catch (e) { return []; } }
    list(base).forEach(function (pkg) {
      if (pkg.toLowerCase().indexOf(prefix.toLowerCase()) !== 0) return;
      out.push(base + '/' + pkg + '/' + exe);
      list(base + '/' + pkg).forEach(function (sub) {
        out.push(base + '/' + pkg + '/' + sub + '/bin/' + exe);
        out.push(base + '/' + pkg + '/' + sub + '/' + exe);
      });
    });
    return out;
  }

  // curl: macOS ma go w /usr/bin, Windows 10 i nowszy w System32.
  function curlPath() {
    return resolveBin('curl', isWin()
      ? [slash(sysEnv().SystemRoot || 'C:/Windows') + '/System32/curl.exe']
      : ['/usr/bin/curl']);
  }

  /* Premiere odpalone z Findera albo z menu Start nie widzi calego PATH,
     wiec programu szukamy sami: najpierw typowe miejsca instalacji,
     potem katalogi z PATH. Zwraca pelna sciezke albo null. */
  function resolveBin(name, candidates) {
    var i, dirs, list = (candidates || []).slice(),
        e = sysEnv(), w = isWin(), exe = w ? name + '.exe' : name;
    dirs = String(e.PATH || e.Path || '').split(w ? ';' : ':');
    for (i = 0; i < dirs.length; i++) {
      if (dirs[i]) list.push(slash(dirs[i]).replace(/\/+$/, '') + '/' + exe);
    }
    for (i = 0; i < list.length; i++) {
      if (list[i] && fileExists(list[i])) return slash(list[i]);
    }
    return null;
  }

  // ---------------------------------------------------------------
  // Pliki uzytkownika: ustawienia i biblioteka presetow
  // ---------------------------------------------------------------
  function homeDir() {
    var e = sysEnv();
    return slash(e.HOME || e.USERPROFILE || '');
  }

  /* Ustawienia leza u uzytkownika, nie w katalogu panelu. install.bat
     robi robocopy /E i nadpisalby wszystko obok index.html. */
  function configDir() {
    var h = homeDir(), e = sysEnv(), name = 'pr-toolkit';
    if (isWin()) return slash(e.APPDATA || (h + '/AppData/Roaming')) + '/' + name;
    return h + '/Library/Application Support/' + name;
  }

  /* Panel podlinkowany do folderu roboczego (install.sh bez "copy"):
     w folderze panelu jest .git. Updater wylaczony, ekrany w budowie widoczne. */
  function isDev() {
    try { return available() && fileExists(slash(extensionPath()) + '/.git'); }
    catch (e) { return false; }
  }

  /* Lokalny folder szablonow Motion Graphics (Essential Graphics > Local
     Templates Folder). Tam laduja .mogrt instalowane przez Premiere. */
  function mogrtDir() {
    var h = homeDir(), e = sysEnv();
    if (isWin()) return slash(e.APPDATA || (h + '/AppData/Roaming')) + '/Adobe/Common/Motion Graphics Templates';
    return h + '/Library/Application Support/Adobe/Common/Motion Graphics Templates';
  }

  // Pliki .mogrt z folderu (do 3 poziomow w dol, najwyzej 200). Bez Node - pusto.
  function findMogrts(dir) {
    var req = node(), fs, out = [];
    if (!req || !dir) return out;
    fs = req('fs');
    (function walk(d, depth) {
      var names;
      if (depth > 3 || out.length >= 200) return;
      try { names = fs.readdirSync(d); } catch (e) { return; }
      names.forEach(function (n) {
        var p = d + '/' + n, st;
        if (n.charAt(0) === '.' || out.length >= 200) return;
        try { st = fs.statSync(p); if (st.isDirectory()) { walk(p, depth + 1); return; } } catch (e) { return; }
        if (/\.mogrt$/i.test(n)) out.push(p);
      });
    })(slash(dir).replace(/\/+$/, ''), 0);
    return out;
  }

  function makeDir(p) {
    var req = node(), c;
    try {
      if (req) { req('fs').mkdirSync(p, { recursive: true }); return true; }
      c = window.cep && window.cep.fs;
      if (!c) return false;
      c.makedir(p);
      return true;
    } catch (e) { return false; }
  }

  function writeText(p, text) {
    var req = node(), c, r, dir = p.replace(/\/[^\/]*$/, '');
    makeDir(dir);
    if (req) { req('fs').writeFileSync(p, text, 'utf8'); return; }
    c = window.cep && window.cep.fs;
    if (!c) throw 'Brak dostępu do plików - ' + restartHint() + '.';
    r = c.writeFile(p, text);
    if (r.err) throw 'Nie mogę zapisać pliku (cep.fs ' + r.err + '): ' + p;
  }

  function writeBase64(p, b64) {
    var req = node(), c, r;
    makeDir(p.replace(/\/[^\/]*$/, ''));
    if (req) { req('fs').writeFileSync(p, Buffer.from(b64, 'base64')); return; }
    c = window.cep && window.cep.fs;
    if (!c) throw 'Brak dostępu do plików - ' + restartHint() + '.';
    r = c.writeFile(p, b64, window.cep.encoding.Base64);
    if (r.err) throw 'Nie mogę zapisać pliku (cep.fs ' + r.err + '): ' + p;
  }

  // Kawalek pliku po bajtach. Biblioteka presetow ma 69 MB, wiec calosci
  // nie wczytujemy nigdy - tylko wybrany wpis.
  function readRange(p, start, end) {
    var req = node(), fs, fd, len = end - start, buf, got;
    if (!req) throw 'Odczyt fragmentu pliku wymaga Node - ' + restartHint() + '.';
    fs = req('fs');
    buf = req('buffer').Buffer.alloc(len);
    fd = fs.openSync(p, 'r');
    try { got = fs.readSync(fd, buf, 0, len, start); } finally { fs.closeSync(fd); }
    return buf.slice(0, got).toString('utf8');
  }

  /* Czyta duzy plik kawalkami i oddaje je dalej. Strumien zwalnia
     glowny watek miedzy kawalkami - panel nie zamarza. */
  function readChunks(p, onChunk) {
    return new Promise(function (resolve) {
      var req = node(), st;
      if (!req) { resolve({ error: 'Czytanie biblioteki wymaga Node - ' + restartHint() + '.' }); return; }
      try {
        st = req('fs').createReadStream(p, { encoding: 'utf8', highWaterMark: 1 << 20 });
      } catch (e) { resolve({ error: 'Nie mogę otworzyć: ' + p }); return; }
      st.on('data', function (chunk) { onChunk(chunk); });
      st.on('error', function (e) { resolve({ error: String(e && e.message || e) }); });
      st.on('end', function () { resolve({ ok: true, size: stat(p).size }); });
    });
  }

  /* Biblioteka presetow Premiere: ~/Documents/Adobe/Premiere Pro/<wersja>/
     Profile-<uzytkownik>/Effect Presets and Custom Items.prfpset.
     Wersji moze byc kilka - bierzemy najswiezsza. */
  var LIB_NAME = 'Effect Presets and Custom Items.prfpset';

  function presetLibrary() {
    var req = node(), fs, base = homeDir() + '/Documents/Adobe/Premiere Pro',
        vers, i, profs, j, p, best = null, bestTime = 0, t;
    if (!req) return null;
    fs = req('fs');
    try { vers = fs.readdirSync(base); } catch (e) { return null; }
    for (i = 0; i < vers.length; i++) {
      try { profs = fs.readdirSync(base + '/' + vers[i]); } catch (e) { continue; }
      for (j = 0; j < profs.length; j++) {
        if (profs[j].indexOf('Profile-') !== 0) continue;
        p = base + '/' + vers[i] + '/' + profs[j] + '/' + LIB_NAME;
        try { t = fs.statSync(p).mtimeMs; } catch (e) { continue; }
        if (t > bestTime) { bestTime = t; best = p; }
      }
    }
    return best;
  }

  /* Dlugi proces z postepem (yt-dlp, ffmpeg). exec oddaje wynik dopiero na
     koncu - tu linie stdout i stderr ida na biezaco, a kill() konczy proces
     razem z potomnymi (yt-dlp odpala ffmpeg). Tylko z Node.
     opts: { onLine, env, cwd }.
     Zwraca { done: Promise<{ code, err, killed }>, kill() } albo { error }. */
  function spawn(file, args, opts) {
    var req = node(), cp, child, killed = false, tail = [], resolveDone;
    opts = opts || {};
    if (!req) return { error: 'Brak Node w panelu - ' + restartHint() + '.' };
    cp = req('child_process');
    function lines(stream, cb) {
      var buf = '';
      if (!stream) return;
      stream.setEncoding('utf8');
      stream.on('data', function (d) {
        var parts = (buf + d).split(/\r?\n|\r/);
        buf = parts.pop();
        parts.forEach(function (l) { if (l) cb(l); });
      });
      stream.on('end', function () { if (buf) cb(buf); buf = ''; });
    }
    var done = new Promise(function (resolve) { resolveDone = resolve; });
    try {
      // Na Macu wlasna grupa procesow - kill() zabija cala grupe.
      child = cp.spawn(file, args, { detached: !isWin(), windowsHide: true,
                                     env: opts.env || undefined, cwd: opts.cwd || undefined });
    } catch (e) { return { error: file.split(/[\\/]/).pop() + ': ' + e.message }; }
    lines(child.stdout, function (l) { if (opts.onLine) opts.onLine(l, 'out'); });
    lines(child.stderr, function (l) {
      tail.push(l);
      if (tail.length > 40) tail.shift();
      if (opts.onLine) opts.onLine(l, 'err');
    });
    child.on('error', function (e) { resolveDone({ code: -1, err: e.message, killed: killed }); });
    child.on('close', function (code) { resolveDone({ code: code, err: tail.join('\n'), killed: killed }); });
    return {
      done: done,
      kill: function () {
        killed = true;
        try {
          if (isWin()) cp.spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
          else req('process').kill(-child.pid, 'SIGTERM');
        } catch (e) { try { child.kill(); } catch (x) {} }
      }
    };
  }

  // Folder z zawartoscia. Bledy polykane - to sprzatanie.
  function removeDir(p) {
    var fs = node() && node()('fs');
    if (!fs || !p) return;
    try {
      if (fs.rmSync) fs.rmSync(p, { recursive: true, force: true });
      else fs.rmdirSync(p, { recursive: true });
    } catch (e) {}
  }

  // Nazwa komputera (lista urzadzen konta pxel.pl). Pusty napis = brak Node.
  function hostName() {
    var req = node();
    try { return req ? String(req('os').hostname()) : ''; } catch (e) { return ''; }
  }

  // Liczba rdzeni (watki lokalnej transkrypcji). 0 = nie wiadomo.
  function cpuCount() {
    var req = node();
    try { return req ? req('os').cpus().length : 0; } catch (e) { return 0; }
  }

  // SHA-256 pliku strumieniem - model 874 MB nie laduje sie do pamieci.
  function sha256File(p) {
    var req = node();
    if (!req) return Promise.reject('Brak Node w panelu - ' + restartHint() + '.');
    return new Promise(function (resolve, reject) {
      var h = req('crypto').createHash('sha256'), s = req('fs').createReadStream(p);
      s.on('data', function (d) { h.update(d); });
      s.on('error', function (e) { reject(e.message); });
      s.on('end', function () { resolve(h.digest('hex')); });
    });
  }

  // Prawo uruchamiania dla pobranego programu (macOS). Na Windowsie nic.
  function makeExecutable(p) {
    var req = node();
    if (isWin() || !req) return;
    req('fs').chmodSync(p, 493);   // 0755
  }

  // Adres w domyslnej przegladarce. Poza CEP (atrapa) - nowa karta.
  function openUrl(url) {
    try {
      if (window.cep && window.cep.util && window.cep.util.openURLInDefaultBrowser) {
        window.cep.util.openURLInDefaultBrowser(url);
        return;
      }
    } catch (e) {}
    window.open(url, '_blank');
  }

  // Przeniesienie pliku; miedzy dyskami rename nie dziala - wtedy kopia.
  function moveFile(a, b) {
    var fs = node() && node()('fs');
    if (!fs) throw 'Brak Node w panelu - ' + restartHint() + '.';
    try { fs.renameSync(a, b); }
    catch (e) { fs.copyFileSync(a, b); fs.unlinkSync(a); }
  }

  root.CEP = { available: available, call: call, on: on, reload: reload,
               extensionPath: extensionPath, node: node, exec: exec, env: env,
               spawn: spawn, moveFile: moveFile, hostName: hostName, openUrl: openUrl,
               cpuCount: cpuCount, sha256File: sha256File, makeExecutable: makeExecutable,
               platform: platform, isWin: isWin, sysEnv: sysEnv, slash: slash,
               restartHint: restartHint, isDev: isDev,
               tempDir: tempDir, fileExists: fileExists, resolveBin: resolveBin, curlPath: curlPath,
               stat: stat, readText: readText, readBase64: readBase64,
               homeDir: homeDir, configDir: configDir, makeDir: makeDir, mogrtDir: mogrtDir, findMogrts: findMogrts, wingetBins: wingetBins,
               writeText: writeText, writeBase64: writeBase64, readRange: readRange, readChunks: readChunks,
               presetLibrary: presetLibrary,
               assetPath: assetPath, removeFile: removeFile, removeDir: removeDir,
               stats: stats, busy: function () { return inFlight > 0; } };
})(this);
