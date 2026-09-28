/* Testy warstwy systemowej z js/cep.js. Uruchom: node test/test-platform.js
   Windowsa nie ma pod reka, wiec podstawiamy mu atrape Node (os, fs, process)
   i sprawdzamy, co panel wybierze na obu systemach. */
var path = require('path');
var fails = 0;

/* Node od wersji 21 ma wlasny obiekt navigator tylko do odczytu -
   zwykle przypisanie by go nie ruszylo. */
function setNavigator(v) {
  Object.defineProperty(global, 'navigator', { value: v, configurable: true, writable: true });
}

function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name + (detail ? '  (' + detail + ')' : '')); }
  else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails++; }
}

/* Swiezy modul na kazdy system - platform() zapamietuje wynik w zmiennej
   modulu, wiec bez tego drugi scenariusz dostalby odpowiedz pierwszego. */
function loadCEP(opts) {
  var files = opts.files || [];
  var fake = {
    os: { platform: function () { return opts.osPlatform; }, tmpdir: function () { return opts.tmpdir; } },
    fs: { existsSync: function (p) { return files.indexOf(p) !== -1; },
          readdirSync: function (d) { if (opts.dirs && opts.dirs[d]) return opts.dirs[d]; throw new Error('ENOENT'); } },
    process: { env: opts.env || {} }
  };
  setNavigator({ platform: opts.navPlatform || '', userAgent: opts.navPlatform || '' });
  global.window = {
    cep_node: { require: function (m) { return fake[m] || {}; } },
    __adobe_cep__: { getSystemPath: function () { return opts.sysPath || ''; } }
  };
  global.performance = { now: function () { return 0; } };
  delete require.cache[require.resolve('../js/cep.js')];
  return require('../js/cep.js').CEP;
}

var MAC = {
  osPlatform: 'darwin', tmpdir: '/tmp',
  env: { PATH: '/usr/bin:/opt/homebrew/bin:/usr/local/bin', HOME: '/Users/m' },
  files: ['/usr/bin/curl', '/opt/homebrew/bin/ffmpeg'],
  sysPath: 'file:///Users/m/Library/Application%20Support/Adobe/CEP/extensions/pl.mateusz.prtoolkit'
};
var WIN = {
  osPlatform: 'win32', tmpdir: 'C:\\Users\\m\\AppData\\Local\\Temp',
  env: { PATH: 'C:\\Windows\\System32;C:\\ffmpeg\\bin', SystemRoot: 'C:\\Windows',
         LOCALAPPDATA: 'C:\\Users\\m\\AppData\\Local', APPDATA: 'C:\\Users\\m\\AppData\\Roaming',
         USERPROFILE: 'C:\\Users\\m' },
  files: ['C:/Windows/System32/curl.exe', 'C:/ffmpeg/bin/ffmpeg.exe'],
  sysPath: 'file:///C:/Users/m/AppData/Roaming/Adobe/CEP/extensions/pl.mateusz.prtoolkit'
};

console.log('macOS:');
var C = loadCEP(MAC);
check('rozpoznany system', C.platform() === 'mac', C.platform());
check('nie Windows', C.isWin() === false);
check('folder tymczasowy', C.tempDir() === '/tmp', C.tempDir());
check('curl z podpowiedzi', C.resolveBin('curl', ['/usr/bin/curl']) === '/usr/bin/curl');
check('ffmpeg z PATH', C.resolveBin('ffmpeg', []) === '/opt/homebrew/bin/ffmpeg', C.resolveBin('ffmpeg', []));
check('brak programu = null', C.resolveBin('nieistnieje', []) === null);
check('sciezka panelu bez file://', C.extensionPath() ===
      '/Users/m/Library/Application Support/Adobe/CEP/extensions/pl.mateusz.prtoolkit', C.extensionPath());
check('folder szablonow .mogrt', C.mogrtDir() === '/Users/m/Library/Application Support/Adobe/Common/Motion Graphics Templates', C.mogrtDir());

console.log('Windows:');
C = loadCEP(WIN);
check('rozpoznany system', C.platform() === 'win', C.platform());
check('isWin', C.isWin() === true);
check('folder tymczasowy z ukosnikami w przod', C.tempDir() === 'C:/Users/m/AppData/Local/Temp', C.tempDir());
check('curl z System32', C.resolveBin('curl', ['C:/Windows/System32/curl.exe']) === 'C:/Windows/System32/curl.exe');
check('ffmpeg z PATH dostaje .exe', C.resolveBin('ffmpeg', []) === 'C:/ffmpeg/bin/ffmpeg.exe', C.resolveBin('ffmpeg', []));
check('podpowiedz przed PATH', C.resolveBin('curl', ['C:/ffmpeg/bin/curl.exe', 'C:/Windows/System32/curl.exe'])
      === 'C:/Windows/System32/curl.exe');
check('brak programu = null', C.resolveBin('nieistnieje', []) === null);
check('litera dysku bez wiodacego ukosnika', C.extensionPath() ===
      'C:/Users/m/AppData/Roaming/Adobe/CEP/extensions/pl.mateusz.prtoolkit', C.extensionPath());
check('folder szablonow .mogrt', C.mogrtDir() === 'C:/Users/m/AppData/Roaming/Adobe/Common/Motion Graphics Templates', C.mogrtDir());
var PK = 'C:/Users/m/AppData/Local/Microsoft/WinGet/Packages';
var WG = JSON.parse(JSON.stringify(WIN));
WG.dirs = {}; WG.dirs[PK] = ['Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe', 'Inne.Cos'];
WG.dirs[PK + '/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe'] = ['ffmpeg-8.0-full_build'];
WG.files = [PK + '/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-8.0-full_build/bin/ffmpeg.exe'];
WG.env.PATH = 'C:\\Windows\\System32';
var CW = loadCEP(WG);
check('ffmpeg z paczki winget, gdy PATH Premiere jest sprzed instalacji',
      CW.resolveBin('ffmpeg', CW.wingetBins('Gyan.FFmpeg', 'ffmpeg.exe')) === WG.files[0], CW.wingetBins('Gyan.FFmpeg', 'ffmpeg.exe').join(' '));
C = loadCEP(WIN);
check('slash zamienia backslashe', C.slash('C:\\a\\b') === 'C:/a/b', C.slash('C:\\a\\b'));

/* Panel bez Node: CEP daje wtedy tylko cep.fs, a systemu trzeba sie
   domyslic z navigatora. Atrapa oddaje puste moduly, tak jak CEP. */
console.log('Bez Node (zapas cep.fs):');
delete require.cache[require.resolve('../js/cep.js')];
setNavigator({ platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0)' });
global.window = {
  cep_node: { require: function () { return {}; } },
  cep: { fs: { stat: function (p) { return { err: p === 'C:/Windows/System32/curl.exe' ? 0 : 1 }; } } },
  __adobe_cep__: { getSystemPath: function () { return ''; } }
};
C = require('../js/cep.js').CEP;
check('system z navigatora', C.platform() === 'win', C.platform());
check('plik przez cep.fs', C.fileExists('C:/Windows/System32/curl.exe') === true);
check('brak pliku przez cep.fs', C.fileExists('C:/nie/ma.exe') === false);
check('folder tymczasowy bez Node', C.tempDir() === 'C:/Windows/Temp', C.tempDir());

console.log('Pliki dla Windowsa:');
var fs = require('fs');
var root = path.join(__dirname, '..');
check('bin/clipboard.ps1 jest', fs.existsSync(path.join(root, 'bin/clipboard.ps1')));
check('install.bat jest', fs.existsSync(path.join(root, 'install.bat')));
check('install.bat ma konce linii CRLF',
      /\r\n/.test(fs.readFileSync(path.join(root, 'install.bat'), 'utf8')));
check('install.bat wlacza PlayerDebugMode',
      /PlayerDebugMode/.test(fs.readFileSync(path.join(root, 'install.bat'), 'utf8')));
var ps = fs.readFileSync(path.join(root, 'bin/clipboard.ps1'), 'utf8');
check('clipboard.ps1 czyta pliki i obraz', /GetFileDropList/.test(ps) && /GetImage/.test(ps));
check('clipboard.ps1 zawsze wypisuje JSON', /ConvertTo-Json/.test(ps) && /catch/.test(ps));

console.log('Kod bez sciezek na sztywno:');
['js/subs-ui.js', 'js/extras-ui.js'].forEach(function (f) {
  var src = fs.readFileSync(path.join(root, f), 'utf8');
  // Sciezki macowe moga zostac jako podpowiedz dla resolveBin,
  // ale nie jako to, co panel uruchamia albo gdzie pisze pliki.
  var bad = src.match(/exec\(\s*'\/|'\/tmp\/|FFMPEG_PATHS/g);
  check(f + ' nie uruchamia sztywnej sciezki', !bad, bad ? bad.join(', ') : '');
});

console.log(fails ? '\n' + fails + ' bledow' : '\nWszystko przeszlo');
process.exit(fails ? 1 : 0);
