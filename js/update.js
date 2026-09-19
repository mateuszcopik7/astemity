/* Aktualizacje z GitHuba: czysta logika. Bez DOM, bez sieci, bez plikow.
   Wersje, wybor pliku z wydania, argumenty curl, rozpakowania i kopii.
   Ekran (update-ui.js) tylko uruchamia to, co tu wyliczone. */
(function (root) {
  'use strict';

  var REPO = 'mateuszcopik7/astemity';
  var API = 'https://api.github.com/repos/' + REPO + '/releases/latest';
  // Tego pliku kopia nigdy nie dotyka - w nim klucz Groq.
  var KEEP = ['.env'];

  // ---------------------------------------------------------------
  // Wersje
  // ---------------------------------------------------------------
  // "v0.3.1" / "0.3.1" -> [0, 3, 1]. Cos innego -> null.
  function parse(v) {
    var m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v || '').trim());
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }

  // a nowsze niz b. Nieczytelna wersja nigdy nie jest nowsza.
  function newer(a, b) {
    var x = parse(a), y = parse(b), i;
    if (!x || !y) return false;
    for (i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
    return false;
  }

  // Wersja panelu z CSXS/manifest.xml.
  function manifestVersion(xml) {
    var m = /ExtensionBundleVersion="([^"]+)"/.exec(String(xml || ''));
    return m && parse(m[1]) ? m[1] : null;
  }

  /* Czy manifest rozni sie czyms poza wersja. Tak = Reload plugin nie
     wystarczy (Premiere czyta manifest tylko przy starcie). */
  function manifestChanged(a, b) {
    function strip(xml) {
      var v = manifestVersion(xml);
      return v ? String(xml).split('"' + v + '"').join('""') : String(xml || '');
    }
    return strip(a) !== strip(b);
  }

  function assetName(version) { return 'astemity-' + version + '.zip'; }

  /* Odpowiedz releases/latest -> { version, url, size, notes } albo
     { error }. url to adres API pliku (prywatne repo nie ma publicznego). */
  function release(json) {
    var tag = json && json.tag_name, version, want, i, a;
    if (!parse(tag)) return { error: 'Wydanie bez numeru wersji (tag "' + (tag || '') + '").' };
    version = String(tag).replace(/^v/, '');
    want = assetName(version);
    for (i = 0; i < (json.assets || []).length; i++) {
      a = json.assets[i];
      if (a && a.name === want && a.url) {
        return { version: version, url: a.url, size: Number(a.size) || 0,
                 notes: String(json.body || '').trim() };
      }
    }
    return { error: 'Wydanie ' + tag + ' nie ma pliku ' + want + '.' };
  }

  // ---------------------------------------------------------------
  // Token
  // ---------------------------------------------------------------
  // Fine-grained zaczyna sie od github_pat_, klasyczny od ghp_.
  function tokenOk(t) {
    return /^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(String(t || '').trim());
  }

  /* Naglowki ida plikiem konfiguracyjnym curl (-K), zeby token nie wisial
     w argumentach widocznych dla calego systemu. */
  function curlConfig(token, accept) {
    return 'header = "Authorization: Bearer ' + String(token).trim() + '"\n' +
           'header = "Accept: ' + accept + '"\n' +
           'header = "X-GitHub-Api-Version: 2022-11-28"\n' +
           'user-agent = "Astemity-updater"\n';
  }

  // ---------------------------------------------------------------
  // curl
  // ---------------------------------------------------------------
  // Zapytanie o ostatnie wydanie. Na stdout sam kod HTTP.
  function checkArgs(conf, out) {
    return ['-sS', '--max-time', '20', '-K', conf, '-o', out, '-w', '%{http_code}', API];
  }

  /* Plik z prywatnego repo: API odpowiada 302 na podpisany adres na innym
     hoscie. Krok 1 z tokenem BEZ -L - bierzemy tylko adres przekierowania.
     Krok 2 bez tokenu. Token nie trafia poza api.github.com w zadnej
     wersji curl (stare wersje przekazywaly Authorization dalej). */
  function redirectArgs(conf, out, url) {
    return ['-sS', '--max-time', '20', '-K', conf, '-o', out,
            '-w', '%{http_code} %{redirect_url}', url];
  }

  function downloadArgs(url, zip) {
    return ['-sS', '-L', '--fail', '--max-time', '900', '-o', zip, url];
  }

  // "302 https://..." -> { code, url }.
  function parseRedirect(out) {
    var s = String(out || '').trim(), i = s.indexOf(' ');
    return i < 0 ? { code: s, url: '' } : { code: s.slice(0, i), url: s.slice(i + 1).trim() };
  }

  // Kod HTTP i tresc odpowiedzi -> komunikat dla uzytkownika.
  function httpError(code, body) {
    var msg = '';
    try { msg = JSON.parse(body).message || ''; } catch (e) {}
    if (code === '401') return 'Token nieprawidlowy albo wygasl. Wklej nowy.';
    if (code === '403') return 'GitHub odmowil (403): token bez dostepu do repo albo limit zapytan. ' + msg;
    if (code === '404') return 'Brak wydania albo token nie widzi repo ' + REPO + ' (404).';
    if (code === '000' || !code) return 'Brak polaczenia z GitHubem.';
    return 'GitHub HTTP ' + code + (msg ? ': ' + msg : '');
  }

  // ---------------------------------------------------------------
  // Rozpakowanie i kopia
  // ---------------------------------------------------------------
  /* { file, args } do uruchomienia. sys: { win, systemRoot }.
     macOS: ditto na kazdym systemie. Windows: tar (bsdtar) od 10 1803. */
  /* -v / -V: kazdy plik to linia na wyjsciu - z tego licznik postepu. */
  function unzipCmd(sys, zip, dir) {
    if (sys.win) return { file: winBin(sys, 'tar.exe'), args: ['-xvf', zip, '-C', dir] };
    return { file: '/usr/bin/ditto', args: ['-V', '-x', '-k', zip, dir] };
  }

  // Lista zipa (tar czyta zip na obu systemach) - ile plikow do postepu.
  function listCmd(sys, zip) {
    return { file: sys.win ? winBin(sys, 'tar.exe') : '/usr/bin/tar', args: ['-tf', zip] };
  }

  /* Liczba plikow w liscie z tar -tf. Foldery koncza sie ukosnikiem.
     Metadane macOS (._plik) ditto wchlania bez linii - nie licza sie. */
  function countFiles(listing) {
    return String(listing).split(/\r?\n/).filter(function (l) {
      l = l.trim();
      return l && !/[\/\\]$/.test(l) && !/(^|[\/\\])\._/.test(l);
    }).length;
  }

  /* Czy linia z rozpakowania / kopii oznacza jeden plik.
     macOS ditto -V: "copying file ...". Windows tar -v: "x sciezka"
     (bez folderow). robocopy bez /NFL: kazda niepusta linia to plik. */
  function isFileLine(sys, step, line) {
    var l = String(line).trim();
    if (!l) return false;
    if (!sys.win) return /^copying file /.test(l);
    if (step === 'unzip') return /^x /.test(l) && !/[\/\\]$/.test(l);
    return true;
  }

  // Procent 0-99: 100 dopiero po sprawdzeniu wyniku.
  function percent(done, total) {
    return total > 0 ? Math.min(99, Math.floor(done / total * 100)) : 0;
  }

  /* Kopia na folder panelu. Nadpisuje, niczego nie usuwa. robocopy /XF
     i tak pomija .env - zip go nie ma, to druga linia obrony. */
  function copyCmd(sys, src, dst) {
    if (sys.win) {
      return { file: winBin(sys, 'robocopy.exe'),
               args: [winPath(src), winPath(dst), '/E', '/XF'].concat(KEEP)
                       .concat(['/NDL', '/NJH', '/NJS', '/NP', '/R:2', '/W:1']) };
    }
    return { file: '/usr/bin/ditto', args: ['-V', src, dst] };
  }

  // robocopy: 0-7 = sukces (1 = cos skopiowano), 8+ = blad.
  function copyOk(sys, code) {
    return sys.win ? code >= 0 && code < 8 : code === 0;
  }

  function winBin(sys, name) {
    return String(sys.systemRoot || 'C:/Windows').replace(/\\/g, '/').replace(/\/+$/, '') + '/System32/' + name;
  }

  // robocopy nie lubi ukosnika na koncu ani ukosnikow w przod.
  function winPath(p) { return String(p).replace(/\//g, '\\').replace(/\\+$/, ''); }

  /* Gdzie w rozpakowanym zipie lezy panel: w folderze astemity-X.Y.Z/
     albo od razu w korzeniu. Pierwszy z CSXS/manifest.xml wygrywa. */
  function sourceCandidates(dir, version) {
    return [dir + '/astemity-' + version, dir];
  }

  root.Update = {
    REPO: REPO, API: API, KEEP: KEEP,
    parse: parse, newer: newer, manifestVersion: manifestVersion, manifestChanged: manifestChanged, assetName: assetName,
    release: release, tokenOk: tokenOk, curlConfig: curlConfig,
    checkArgs: checkArgs, redirectArgs: redirectArgs, downloadArgs: downloadArgs,
    parseRedirect: parseRedirect, httpError: httpError,
    unzipCmd: unzipCmd, listCmd: listCmd, countFiles: countFiles, isFileLine: isFileLine,
    percent: percent, copyCmd: copyCmd, copyOk: copyOk, sourceCandidates: sourceCandidates
  };
  if (typeof module !== 'undefined') module.exports = root.Update;
})(this);
