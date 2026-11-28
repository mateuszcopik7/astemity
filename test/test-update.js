/* Testy logiki aktualizacji. Bez sieci. Uruchom: node test/test-update.js
   Na zywo (curl + GitHub, wymaga tokenu):
   UPDATE_LIVE=1 GH_TOKEN=github_pat_... node test/test-update.js */
var U = require('../js/update.js');
var cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
var fails = 0;

function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); }
  else { console.log('  FAIL ' + name + (detail !== undefined ? '  -> ' + detail : '')); fails++; }
}

console.log('Wersje:');
check('v0.3.1', JSON.stringify(U.parse('v0.3.1')) === '[0,3,1]');
check('0.10.0', JSON.stringify(U.parse('0.10.0')) === '[0,10,0]');
check('zle: 0.3, v1.2.3-beta, puste', !U.parse('0.3') && !U.parse('v1.2.3-beta') && !U.parse(''));
check('0.3.1 > 0.3.0', U.newer('0.3.1', '0.3.0'));
check('0.10.0 > 0.9.9 (liczby, nie tekst)', U.newer('v0.10.0', '0.9.9'));
check('1.0.0 > 0.99.99', U.newer('1.0.0', '0.99.99'));
check('ta sama nie jest nowsza', !U.newer('0.3.0', 'v0.3.0'));
check('starsza nie jest nowsza', !U.newer('0.2.9', '0.3.0'));
check('nieczytelna nie jest nowsza', !U.newer('abc', '0.3.0') && !U.newer('0.4.0', null));

var manifest = fs.readFileSync(path.join(__dirname, '..', 'CSXS', 'manifest.xml'), 'utf8');
check('wersja z prawdziwego manifestu', U.parse(U.manifestVersion(manifest)) !== null, U.manifestVersion(manifest));
check('manifest: sama wersja inna = bez zmian',
  !U.manifestChanged(manifest, manifest.split('"' + U.manifestVersion(manifest) + '"').join('"9.9.9"')));
check('manifest: inna tresc = zmiana', U.manifestChanged(manifest, manifest.replace('</ExtensionManifest>', '<!-- x --></ExtensionManifest>')));
check('manifest bez wersji = null', U.manifestVersion('<x/>') === null);

console.log('Wydanie:');
var rel = {
  tag_name: 'v0.3.1', body: ' Poprawki Grid \n',
  assets: [
    { name: 'notatki.txt', url: 'https://api.github.com/repos/x/y/releases/assets/1', size: 10 },
    { name: 'astemity-0.3.1.zip', url: 'https://api.github.com/repos/x/y/releases/assets/2', size: 52000000,
      browser_download_url: 'https://github.com/x/y/releases/download/v0.3.1/astemity-0.3.1.zip' }
  ]
};
var r = U.release(rel);
check('wersja bez v', r.version === '0.3.1');
check('publiczny adres pliku, nie API', r.url === 'https://github.com/x/y/releases/download/v0.3.1/astemity-0.3.1.zip', r.url);
check('rozmiar', r.size === 52000000);
check('notatki przyciete', r.notes === 'Poprawki Grid');
check('brak zipa = blad', /nie ma pliku astemity-0\.3\.2\.zip/.test(U.release({ tag_name: 'v0.3.2', assets: [] }).error));
check('zly tag = blad', !!U.release({ tag_name: 'latest', assets: rel.assets }).error);
check('pusta odpowiedz = blad', !!U.release(null).error);

console.log('curl:');
var a = U.checkArgs('/t/o.json');
check('bez autoryzacji - repo publiczne', a.join(' ').indexOf('Authorization') < 0 && a.indexOf('-K') < 0);
check('user-agent (GitHub go wymaga)', a.join(' ').indexOf('User-Agent: Astemity-updater') >= 0);
check('adres releases/latest', a[a.length - 1] === 'https://api.github.com/repos/mateuszcopik7/astemity-releases/releases/latest');
var dl = U.downloadArgs('https://github.com/x/y/releases/download/v0.3.1/a.zip', '/t/a.zip');
check('pobranie z -L i --fail', dl.indexOf('-L') >= 0 && dl.indexOf('--fail') >= 0);
check('pobranie bez naglowkow', dl.indexOf('-H') < 0);
check('403 -> limit zapytan', /limit zapytań/.test(U.httpError('403', '{"message":"rate limit"}')));
check('404 -> repo', /404/.test(U.httpError('404', '')));
check('000 -> siec', /połączenia/.test(U.httpError('000', '')));
check('500 z trescia', U.httpError('500', '{"message":"boom"}') === 'GitHub HTTP 500: boom');

console.log('Rozpakowanie i kopia:');
var mac = { win: false }, win = { win: true, systemRoot: 'C:\\Windows' };
var uz = U.unzipCmd(mac, '/t/a.zip', '/t/x');
check('mac: ditto -x -k', uz.file === '/usr/bin/ditto' && uz.args.join(' ') === '-V -x -k /t/a.zip /t/x');
uz = U.unzipCmd(win, 'C:/T/a.zip', 'C:/T/x');
check('win: tar z System32', uz.file === 'C:/Windows/System32/tar.exe' && uz.args.join(' ') === '-xvf C:/T/a.zip -C C:/T/x', uz.file);
var cm = U.copyCmd(mac, '/t/x/astemity-0.3.1', '/ext');
check('mac: ditto zrodlo cel', cm.file === '/usr/bin/ditto' && cm.args.join(' ') === '-V /t/x/astemity-0.3.1 /ext');
cm = U.copyCmd(win, 'C:/T/x/astemity-0.3.1/', 'C:/Users/u/AppData/Roaming/Adobe/CEP/extensions/pl.mateusz.prtoolkit');
check('win: robocopy z backslashami, bez ukosnika na koncu', cm.args[0] === 'C:\\T\\x\\astemity-0.3.1' &&
      cm.args[1] === 'C:\\Users\\u\\AppData\\Roaming\\Adobe\\CEP\\extensions\\pl.mateusz.prtoolkit', cm.args.slice(0, 2));
check('win: /E i pomija .env', cm.args.indexOf('/E') >= 0 && cm.args[cm.args.indexOf('/XF') + 1] === '.env');
check('win: robocopy bez /MIR i /PURGE (nic nie usuwa)', cm.args.indexOf('/MIR') < 0 && cm.args.indexOf('/PURGE') < 0);
check('robocopy 0,1,3,7 = ok', [0, 1, 3, 7].every(function (c) { return U.copyOk(win, c); }));
check('robocopy 8,16,-1 = blad', [8, 16, -1].every(function (c) { return !U.copyOk(win, c); }));
check('ditto tylko 0 = ok', U.copyOk(mac, 0) && !U.copyOk(mac, 1));
check('win: robocopy wypisuje pliki (bez /NFL)', cm.args.indexOf('/NFL') < 0 && cm.args.indexOf('/NDL') >= 0);
check('lista: tar -tf na obu', U.listCmd(mac, '/a.zip').file === '/usr/bin/tar' &&
      U.listCmd(win, 'C:/a.zip').file === 'C:/Windows/System32/tar.exe' && U.listCmd(win, 'C:/a.zip').args[0] === '-tf');
check('liczba plikow bez folderow i ._', U.countFiles('a/\na/x.txt\r\na/b/\na/b/y.png\na/._x.txt\n._a\n') === 2);
check('mac: linia ditto = plik', U.isFileLine(mac, 'copy', 'copying file ./x.txt ... ') &&
      !U.isFileLine(mac, 'copy', '1 bytes for ./x.txt') && !U.isFileLine(mac, 'unzip', '>>> Copying a.zip'));
check('win: tar -v bez folderow', U.isFileLine(win, 'unzip', 'x a/x.txt') && !U.isFileLine(win, 'unzip', 'x a/b/'));
check('win: robocopy niepusta linia', U.isFileLine(win, 'copy', '\t    New File  \t\t  12\tC:\\x\\a.js') && !U.isFileLine(win, 'copy', '  '));
check('procent 0-99', U.percent(0, 10) === 0 && U.percent(5, 10) === 50 && U.percent(10, 10) === 99 &&
      U.percent(3, 0) === 0 && U.percent(12, 10) === 99);
check('zrodlo: folder z wersja, potem korzen', U.sourceCandidates('/t/x', '0.3.1').join('|') === '/t/x/astemity-0.3.1|/t/x');

/* Prawdziwe ditto na macOS: zip jak z release.sh, rozpakowanie, kopia na
   folder z .env i starym plikiem. .env i stary plik maja przetrwac. */
if (process.platform === 'darwin') {
  console.log('ditto (prawdziwe pliki):');
  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'astemity-test-'));
  var pkg = path.join(tmp, 'pkg', 'astemity-0.3.1'), ext = path.join(tmp, 'ext'), x = path.join(tmp, 'x');
  fs.mkdirSync(path.join(pkg, 'CSXS'), { recursive: true });
  fs.mkdirSync(path.join(pkg, 'js'), { recursive: true });
  fs.writeFileSync(path.join(pkg, 'CSXS', 'manifest.xml'), '<E ExtensionBundleVersion="0.3.1"/>');
  fs.writeFileSync(path.join(pkg, 'js', 'main.js'), 'nowy');
  fs.mkdirSync(path.join(ext, 'js'), { recursive: true });
  fs.mkdirSync(path.join(ext, 'CSXS'), { recursive: true });
  fs.writeFileSync(path.join(ext, 'CSXS', 'manifest.xml'), '<E ExtensionBundleVersion="0.3.0"/>');
  fs.writeFileSync(path.join(ext, 'js', 'main.js'), 'stary');
  fs.writeFileSync(path.join(ext, 'js', 'usuniety.js'), 'stary plik');
  fs.writeFileSync(path.join(ext, '.env'), 'GROQ_API_KEY=tajny');
  var zip = path.join(tmp, 'astemity-0.3.1.zip');
  // jak release.sh: zip -X, bez metadanych macOS
  cp.execFileSync('/usr/bin/zip', ['-qr', '-X', zip, 'astemity-0.3.1'], { cwd: path.join(tmp, 'pkg') });
  fs.mkdirSync(x);
  var lc = U.listCmd(mac, zip), total = U.countFiles(cp.execFileSync(lc.file, lc.args, { encoding: 'utf8' }));
  check('lista zipa: 2 pliki', total === 2, total);
  uz = U.unzipCmd(mac, zip, x);
  var ur = cp.spawnSync(uz.file, uz.args, { encoding: 'utf8' });
  var lines = function (r) { return (r.stdout + '\n' + r.stderr).split('\n'); };
  var un = lines(ur).filter(function (l) { return U.isFileLine(mac, 'unzip', l); }).length;
  check('rozpakowanie: tyle linii-plikow co w liscie', un === total, un);
  var src = U.sourceCandidates(x, '0.3.1').filter(function (d) {
    return fs.existsSync(path.join(d, 'CSXS', 'manifest.xml'));
  })[0];
  check('panel znaleziony w rozpakowanym zipie', src === path.join(x, 'astemity-0.3.1'), src);
  cm = U.copyCmd(mac, src, ext);
  var res = cp.spawnSync(cm.file, cm.args, { encoding: 'utf8' });
  check('ditto kod 0', U.copyOk(mac, res.status), res.status);
  var cn = lines(res).filter(function (l) { return U.isFileLine(mac, 'copy', l); }).length;
  check('kopia: tyle linii-plikow co w liscie', cn === total, cn);
  check('nowa wersja w manifescie', U.manifestVersion(fs.readFileSync(path.join(ext, 'CSXS', 'manifest.xml'), 'utf8')) === '0.3.1');
  check('plik podmieniony', fs.readFileSync(path.join(ext, 'js', 'main.js'), 'utf8') === 'nowy');
  check('.env przetrwal', fs.readFileSync(path.join(ext, '.env'), 'utf8') === 'GROQ_API_KEY=tajny');
  check('stary plik zostal', fs.existsSync(path.join(ext, 'js', 'usuniety.js')));
  fs.rmSync(tmp, { recursive: true, force: true });
}

/* Na zywo: prawdziwe zapytanie do GitHuba. Repo publiczne - bez tokenu. */
if (process.env.UPDATE_LIVE) {
  console.log('GitHub na zywo:');
  var t = fs.mkdtempSync(path.join(os.tmpdir(), 'astemity-live-'));
  var o = path.join(t, 'o.json');
  var code = cp.execFileSync('/usr/bin/curl', U.checkArgs(o), { encoding: 'utf8' }).trim();
  var body = fs.existsSync(o) ? fs.readFileSync(o, 'utf8') : '';
  console.log('  HTTP ' + code + (code === '200' ? '' : ' - ' + U.httpError(code, body)));
  if (code === '200') {
    var rl = U.release(JSON.parse(body));
    check('wydanie odczytane', !rl.error, rl.error);
    check('publiczny adres pliku', !rl.error && rl.url.indexOf('https://api.github.com/') !== 0, rl.url);
  }
  fs.rmSync(t, { recursive: true, force: true });
}

console.log(fails ? '\n' + fails + ' bledow' : '\nwszystko ok');
process.exit(fails ? 1 : 0);
