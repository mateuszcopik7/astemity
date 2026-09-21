/* Aktualizacje z GitHuba: pasek "Jest X - Aktualizuj" i przycisk
   "Sprawdz aktualizacje" na ekranie menu. Repo z wydaniami jest
   publiczne, wiec panel nie potrzebuje zadnego tokenu.
   Logika (wersje, argumenty curl/tar/ditto/robocopy) w update.js. */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var say = function (msg, kind) { ExtrasUI.say('upStatus', msg, kind); };
  var POLL_MS = 400;

  var state = {
    current: null,     // wersja z manifestu
    dev: false,        // folder roboczy z .git - updater wylaczony
    latest: null,      // { version, url, size, notes } gdy jest nowsza
    busy: false,
    done: false,       // zainstalowano, czeka na Przeladuj
    restart: false     // zmienil sie manifest - Przeladuj nie wystarczy
  };

  function ext() { return CEP.slash(CEP.extensionPath()); }

  function currentVersion() {
    try { return Update.manifestVersion(CEP.readText(ext() + '/CSXS/manifest.xml')); }
    catch (e) { return null; }
  }

  // curl: macOS ma go w /usr/bin, Windows 10 i nowszy w System32.
  function curlPath() {
    var e = CEP.sysEnv();
    return CEP.resolveBin('curl', CEP.isWin()
      ? [CEP.slash(e.SystemRoot || 'C:/Windows') + '/System32/curl.exe']
      : ['/usr/bin/curl']);
  }

  function sys() { return { win: CEP.isWin(), systemRoot: CEP.sysEnv().SystemRoot }; }

  /* Program do konca: { code, out, err }. spawn zamiast exec, bo robocopy
     konczy sie kodem 1 przy sukcesie, a exec traktuje to jak blad. */
  function run(file, args, onLine) {
    var out = [], p = CEP.spawn(file, args, { onLine: function (l, k) {
      if (k === 'out') out.push(l);
      if (onLine) onLine(l, k);
    } });
    if (p.error) return Promise.reject(p.error);
    return p.done.then(function (r) {
      return { code: r.code, out: out.join('\n'), err: String(r.err || '').trim().split('\n').pop() };
    });
  }

  function tmpDir() {
    return CEP.tempDir().replace(/\/+$/, '') + '/astemity-update-' + Date.now();
  }

  // ---------------------------------------------------------------
  // Sprawdzanie
  // ---------------------------------------------------------------
  /* Zapytanie o ostatnie wydanie. Zwraca wydanie albo null (brak nowszej).
     Bledy leca jako tekst - przy starcie panelu sa polykane. */
  function check() {
    var bin = curlPath(), dir, body;
    if (!bin) return Promise.reject('Nie znalazlem programu curl.');
    if (!CEP.node()) return Promise.reject('Brak Node w panelu - ' + CEP.restartHint() + '.');
    dir = tmpDir();
    body = dir + '/latest.json';
    CEP.makeDir(dir);
    return run(bin, Update.checkArgs(body)).then(function (r) {
      var code = r.out.replace(/\s/g, '').slice(-3), txt = '', rel;
      try { txt = CEP.readText(body); } catch (e) {}
      CEP.removeDir(dir);
      if (r.code !== 0 && !code) throw 'curl: ' + (r.err || 'blad ' + r.code);
      if (code !== '200') throw Update.httpError(code, txt);
      try { rel = Update.release(JSON.parse(txt)); }
      catch (e) { throw 'GitHub odeslal cos, czego nie umiem odczytac.'; }
      if (rel.error) throw rel.error;
      return Update.newer(rel.version, state.current) ? rel : null;
    }, function (e) { CEP.removeDir(dir); throw e; });
  }

  function showBar() {
    var l = state.latest;
    el('upBar').hidden = !l && !state.done;
    if (state.done) {
      el('upText').textContent = 'Zaktualizowano do ' + l.version +
        (state.restart ? ' - ' + CEP.restartHint() : '');
      el('upGo').textContent = 'Przeladuj';
      el('upGo').classList.remove('busy');
      el('upGo').disabled = false;
      el('upGo').hidden = state.restart;
      return;
    }
    if (!l) return;
    el('upText').textContent = 'Jest ' + l.version + (l.size ? ' (' + Math.round(l.size / 1e6) + ' MB)' : '');
    el('upGo').hidden = false;
  }

  // loud = klik w przycisk: bledy i "masz najnowsza" wprost. Start: cisza.
  function checkNow(loud) {
    if (state.dev || state.busy || state.done) return Promise.resolve();
    state.busy = true;
    el('upCheck').classList.add('busy');
    if (loud) say('Sprawdzam GitHub...', '');
    return check().then(function (rel) {
      state.latest = rel;
      showBar();
      if (loud) say(rel ? 'Jest nowa wersja ' + rel.version : 'Masz najnowsza wersje (' + state.current + ')', 'ok');
    }, function (e) {
      if (loud) say(String(e), 'err');
    }).then(function () {
      state.busy = false;
      el('upCheck').classList.remove('busy');
    });
  }

  // ---------------------------------------------------------------
  // Instalacja
  // ---------------------------------------------------------------
  function barText(t) { el('upText').textContent = t; }

  /* Rozpakowanie / kopia z procentem: licznik linii-plikow z wyjscia
     programu wobec liczby plikow w zipie. Tekst tylko przy zmianie %. */
  function runCounted(c, step, label, total) {
    var s = sys(), n = 0, last = -1;
    barText(label + '...');
    return run(c.file, c.args, function (l) {
      var p;
      if (!Update.isFileLine(s, step, l)) return;
      p = Update.percent(++n, total);
      if (total && p !== last) { last = p; barText(label + ' - ' + p + '%'); }
    });
  }

  /* Pobranie paczki, rozpakowanie, kopia na folder panelu,
     sprawdzenie wersji w manifescie. */
  function install() {
    var rel = state.latest, bin, s, dir, zip, xdir, timer = null, total = 0;
    if (!rel || state.busy) return;
    bin = curlPath(); s = sys(); dir = tmpDir();
    zip = dir + '/' + Update.assetName(rel.version); xdir = dir + '/x';
    state.busy = true;
    el('upGo').classList.add('busy');
    el('upGo').disabled = true;

    Promise.resolve().then(function () {
      if (!bin) throw 'Nie znalazlem programu curl.';
      barText('Pobieram ' + rel.version + '...');
      CEP.makeDir(dir);
      timer = setInterval(function () {
        var got = CEP.stat(zip).size;
        if (rel.size && got) barText('Pobieram ' + rel.version + ' - ' + Math.min(99, Math.round(got / rel.size * 100)) + '%');
      }, POLL_MS);
      return run(bin, Update.downloadArgs(rel.url, zip));
    }).then(function (r) {
      var c;
      clearInterval(timer);
      if (r.code !== 0) throw 'Pobieranie przerwane: ' + (r.err || 'curl ' + r.code);
      if (rel.size && CEP.stat(zip).size !== rel.size) throw 'Pobrany plik ma zly rozmiar - sprobuj jeszcze raz.';
      barText('Rozpakowuje...');
      c = Update.listCmd(s, zip);
      return run(c.file, c.args);
    }).then(function (r) {
      // Brak listy = brak procentow, ale instalacja idzie dalej.
      total = r.code === 0 ? Update.countFiles(r.out) : 0;
      CEP.makeDir(xdir);
      return runCounted(Update.unzipCmd(s, zip, xdir), 'unzip', 'Rozpakowuje', total);
    }).then(function (r) {
      var src;
      if (r.code !== 0) throw 'Rozpakowanie nie wyszlo: ' + (r.err || 'kod ' + r.code);
      src = Update.sourceCandidates(xdir, rel.version).filter(function (d) {
        return CEP.fileExists(d + '/CSXS/manifest.xml');
      })[0];
      if (!src) throw 'W zipie nie ma panelu (brak CSXS/manifest.xml).';
      try {
        state.restart = Update.manifestChanged(CEP.readText(ext() + '/CSXS/manifest.xml'),
                                               CEP.readText(src + '/CSXS/manifest.xml'));
      } catch (e) { state.restart = true; }
      return runCounted(Update.copyCmd(s, src, ext()), 'copy', 'Podmieniam pliki', total);
    }).then(function (r) {
      if (!Update.copyOk(s, r.code)) throw 'Kopia plikow nie wyszla (kod ' + r.code + '): ' + r.err;
      if (currentVersion() !== rel.version) throw 'Po kopii manifest nadal ma ' + currentVersion() + '.';
      CEP.removeDir(dir);
      state.done = true;
      state.busy = false;
      showBar();
      say('Zaktualizowano do ' + rel.version + (state.restart
        ? '. Zmienil sie manifest - ' + CEP.restartHint() + '.'
        : '. Kliknij Przeladuj - panel wczyta nowa wersje.'), 'ok');
    }).catch(function (e) {
      clearInterval(timer);
      CEP.removeDir(dir);
      state.busy = false;
      el('upGo').classList.remove('busy');
      el('upGo').disabled = false;
      showBar();
      say('Aktualizacja: ' + e, 'err');
    });
  }

  // ---------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------
  state.current = CEP.available() ? currentVersion() : null;
  el('upVer').textContent = state.current || '?';
  el('upGo').onclick = function () { if (state.done) CEP.reload(); else install(); };
  el('upCheck').onclick = function () { checkNow(true); };

  if (!CEP.available()) return;
  // Ten Mac: panel podlinkowany do folderu roboczego. Aktualizacja
  // nadpisalaby kod w trakcie pracy - zero zapytan do GitHuba.
  state.dev = CEP.fileExists(ext() + '/.git');
  if (state.dev) {
    el('upCheck').disabled = true;
    say('Folder roboczy (.git) - aktualizacje wylaczone', '');
    return;
  }
  checkNow(false);
})();
