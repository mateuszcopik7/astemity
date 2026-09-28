/* Atrapa Premiere. Podstawia window.__adobe_cep__ zanim zaladuje sie panel,
   dzieki czemu caly przeplyw da sie przetestowac bez Adobe.
   Odwzorowuje semantyke host.jsx, nie jego kod. */
(function () {
  'use strict';

  function prop(name, keys) {
    return { name: name, keys: (keys || []).slice() };   // keys: [{t, v}]
  }

  var model = {
    clipName: 'gameplay_01.mp4',
    frameDur: 1 / 30,
    track: 0, index: 2, startTicks: 1000,
    components: [
      { name: 'Krycie', props: [
        prop('Krycie', [{ t: 0, v: 0 }, { t: 2, v: 100 }]),
        prop('Tryb mieszania', [])
      ]},
      { name: 'Ruch', props: [
        prop('Pozycja', [{ t: 0, v: [0.2, 0.5] }, { t: 2, v: [0.8, 0.5] }]),
        prop('Skala', [{ t: 0, v: 100 }, { t: 2, v: 160 }]),
        prop('Obrot', []),
        prop('Punkt zaczepienia', [])
      ]}
    ]
  };

  var noSelection = false;
  // Atrapa schowka i timeline'u dla Wklejania.
  var timeline = { playhead: 0, tracks: [[{ start: 0, end: 5 }]] };   // V1 zajety 0-5 s
  var clipboard = { files: ['/Users/test/Desktop/intro.mp4', '/Users/test/Desktop/logo.png'],
                    source: 'finder' };

  // Muzyka na zaznaczonym klipie: klik 120 BPM od 0.25 s, 20 s.
  function clickTrack() {
    var rate = 11025, pcm = new Float32Array(rate * 20), t, i;
    for (i = 0; i < pcm.length; i++) {
      t = i / rate;
      pcm[i] = (t >= 0.25 && (t - 0.25) % 0.5 < 0.03 ? 0.8 * Math.sin(2 * Math.PI * 1000 * t) : 0) +
               0.02 * (Math.random() - 0.5);
    }
    return new Uint8Array(pcm.buffer);
  }

  // Biblioteka SFX w udawanym systemie plikow.
  var sfxTree = {
    '/Users/test/SFX': ['Whoosh', 'Impacts', 'readme.txt', '.ukryty'],
    '/Users/test/SFX/Whoosh': ['Whoosh Fast 01.wav', 'Whoosh Slow.mp3', 'Swish Zażółć.wav'],
    '/Users/test/SFX/Impacts': ['Hit Metal.wav', 'Boom Deep.aiff']
  };

  /* System atrapy. Panel sam szuka programow i folderu tymczasowego,
     wiec atrapa musi udawac caly system, nie tylko Premiere.
     Przelaczanie: MOCK.system('win') - przeladowuje strone, bo panel
     odczytuje system raz przy starcie. */
  var sysName = 'mac';
  try { sysName = localStorage.getItem('mock.system') === 'win' ? 'win' : 'mac'; } catch (e) {}
  var isWin = sysName === 'win';

  var SYS = {
    mac: { uri: 'file:///Users/test/Moje%20Wtyczki/prtoolkit',
           dir: '/Users/test/Moje Wtyczki/prtoolkit',
           bins: ['/opt/homebrew/bin/ffmpeg', '/usr/bin/curl', '/usr/bin/osascript',
                  '/opt/homebrew/bin/yt-dlp', '/opt/homebrew/bin/deno'],
           tmp: '/tmp', env: { PATH: '/usr/bin:/opt/homebrew/bin', HOME: '/Users/test' },
           projectDir: '/Users/test/Filmy/Odcinek 12' },
    win: { uri: 'file:///C:/Users/test/AppData/Roaming/Adobe/CEP/extensions/prtoolkit',
           dir: 'C:/Users/test/AppData/Roaming/Adobe/CEP/extensions/prtoolkit',
           bins: ['C:/ffmpeg/bin/ffmpeg.exe', 'C:/Windows/System32/curl.exe',
                  'C:/Users/test/AppData/Local/Microsoft/WinGet/Links/yt-dlp.exe',
                  'C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe'],
           tmp: 'C:\\Users\\test\\AppData\\Local\\Temp',
           env: { PATH: 'C:\\Windows\\System32;C:\\ffmpeg\\bin', SystemRoot: 'C:\\Windows',
                  USERPROFILE: 'C:\\Users\\test', APPDATA: 'C:\\Users\\test\\AppData\\Roaming',
                  LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local' },
           projectDir: 'C:\\Users\\test\\Filmy\\Odcinek 12' }
  }[sysName];

  // Udawany Node: tylko to, czego uzywa panel.
  var execLog = [];
  var files = {};              // zapisane pliki: sciezka -> dane
  /* Folder szablonow Motion Graphics: dwa .mogrt, jeden w podfolderze.
     mogrtList(dir) -> nazwy albo null (to nie folder szablonow). */
  var MG = '/Adobe/Common/Motion Graphics Templates';
  function mogrtList(p) {
    p = String(p).replace(/\\/g, '/');
    if (p.slice(-MG.length) === MG) return ['Napisy Pop.mogrt', 'Paczka'];
    if (p.slice(-(MG.length + 7)) === MG + '/Paczka') return ['Karaoke Zolty.mogrt'];
    return null;
  }
  function seedMogrts(home) {
    var d = home + '/Library/Application Support' + MG;
    files[d + '/Napisy Pop.mogrt'] = 'mogrt';
    files[d + '/Paczka/Karaoke Zolty.mogrt'] = 'mogrt';
  }
  seedMogrts('/Users/test');
  files['C:/Users/test/AppData/Roaming' + MG + '/Napisy Pop.mogrt'] = 'mogrt';

  /* Biblioteka presetow Premiere. W atrapie to kilka kilobajtow zamiast 69 MB,
     ale budowa jest ta sama - wyciety kawalek prawdziwego pliku. */
  var LIB_DIR = (isWin ? 'C:/Users/test' : '/Users/test') +
                '/Documents/Adobe/Premiere Pro/26.0/Profile-test';
  var LIB_PATH = LIB_DIR + '/Effect Presets and Custom Items.prfpset';
  if (typeof PT_MOCK_LIB === 'string') files[LIB_PATH] = PT_MOCK_LIB;
  /* YouTube: udawane yt-dlp i ffmpeg przez spawn. Linie postepu leca
     w czasie, jak z prawdziwych programow. MOCK.yt steruje wynikiem. */
  var yt = {
    info: { id: 'aqz-KE-bpKQ', title: 'Big Buck Bunny 60fps 4K - Official Blender Foundation Short Film',
            channel: 'Blender', duration: 635, live_status: 'not_live',
            thumbnail: 'https://i.ytimg.com/vi_webp/aqz-KE-bpKQ/maxresdefault.webp',
            formats: [
              { format_id: '251', vcodec: 'none', acodec: 'opus' },
              { format_id: '299', vcodec: 'avc1.64002a', acodec: 'none', width: 1920, height: 1080, fps: 60 },
              { format_id: '401', vcodec: 'av01.0.13M.08', acodec: 'none', width: 3840, height: 2160, fps: 60 }
            ] },
    probeError: null,          // np. 'ERROR: [youtube] x: Private video'
    speedMs: 120,              // odstep miedzy liniami postepu
    imported: [],
    spawned: []
  };
  /* Aktualizacje: udawany GitHub (curl), rozpakowanie i kopia.
     MOCK.update.code = '403' - limit zapytan, .latest - wersja na GitHubie,
     .dev = true - folder roboczy z .git (ustaw i przeladuj),
     .manifest = true - nowa wersja zmienia manifest (wymaga restartu). */
  var upd = { code: '200', latest: '0.3.1', size: 52000000, dev: false, manifest: false };
  try { upd.dev = localStorage.getItem('mock.updDev') === '1'; } catch (e) {}
  var manifestOf = function (v) { return '<ExtensionManifest ExtensionBundleVersion="' + v + '">'; };
  files[SYS.dir + '/CSXS/manifest.xml'] = manifestOf('0.3.0');
  if (upd.dev) files[SYS.dir + '/.git'] = 'folder';
  var MOCK_FILES = 40;                         // pliki w zipie atrapy - krokami, zeby widac bylo %
  function fakeUpdate(file, args, steps) {
    var o = args[args.indexOf('-o') + 1], i, src;
    var slash = function (p) { return String(p).replace(/\\/g, '/'); };
    if (/curl/.test(file) && args.indexOf('-L') >= 0) {
      for (i = 1; i <= 12; i++) steps.push((function (n) {
        return function () { files[o] = { opusBytes: Math.round(upd.size * n / 12) }; };
      })(i));
    } else if (/curl/.test(file)) {
      files[o] = upd.code === '200' ? JSON.stringify({ tag_name: 'v' + upd.latest, body: 'atrapa',
        assets: [{ name: 'astemity-' + upd.latest + '.zip', size: upd.size,
                   browser_download_url: 'https://github.com/mateuszcopik7/astemity-releases/releases/download/v'
                     + upd.latest + '/astemity-' + upd.latest + '.zip' }] })
        : '{"message":"API rate limit exceeded"}';
      steps.push(upd.code);
    } else if (args[0] === '-tf') {            // lista zipa: foldery + pliki
      steps.push('astemity-' + upd.latest + '/');
      for (i = 0; i < MOCK_FILES; i++) steps.push('astemity-' + upd.latest + '/f' + i + '.js');
    } else if (/tar\.exe$/.test(file) || args.indexOf('-x') >= 0) {
      var dir = args[args.length - 1], win = /tar\.exe$/.test(file);
      for (i = 0; i < MOCK_FILES; i++) steps.push(win ? 'x astemity/f' + i + '.js' : 'copying file f' + i + '.js ... ');
      files[dir + '/astemity-' + upd.latest + '/CSXS/manifest.xml'] = manifestOf(upd.latest) + (upd.manifest ? '<!-- nowe -->' : '');
    } else {                                   // ditto -V zrodlo cel / robocopy
      var rc = /robocopy/.test(file);
      src = slash(rc ? args[0] : args[1]);
      for (i = 0; i < MOCK_FILES; i++) steps.push(rc ? '\t    New File  \t\t  12\tf' + i + '.js' : 'copying file ./f' + i + '.js ... ');
      files[slash(rc ? args[1] : args[2]) + '/CSXS/manifest.xml'] = files[src + '/CSXS/manifest.xml'];
      return rc ? 1 : 0;
    }
    return 0;
  }
  var kids = {}, nextKid = 100;
  function fakeSpawn(file, args) {
    var pid = nextKid++, cbs = { out: {}, err: {}, me: {} }, timer = null, closed = false;
    var joined = args.join(' '), steps = [], code = 0, errText = '';
    function stream(k) {
      return { setEncoding: function () {}, on: function (ev, cb) { cbs[k][ev] = cb; return this; } };
    }
    function close(c) {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      ['out', 'err'].forEach(function (k) { if (cbs[k].end) cbs[k].end(); });
      if (cbs.me.close) cbs.me.close(c);
      delete kids[pid];
    }
    yt.spawned.push([file].concat(args).join(' '));
    if (/curl|tar\.exe$|\/tar$|ditto$|robocopy/.test(file)) {
      code = fakeUpdate(file, args, steps);
    } else if (/taskkill/i.test(file)) {
      var target = kids[Number(args[args.indexOf('/PID') + 1])];
      if (target) target.kill();
    } else if (/yt-dlp/.test(file) && args.indexOf('-J') >= 0) {
      if (yt.probeError) { code = 1; errText = yt.probeError; }
      else if (args.indexOf('-f') >= 0) {
        steps.push(JSON.stringify({ requested_formats: [
          { url: 'https://mock/v', vcodec: 'av01', acodec: 'none', width: 3840, height: 2160, fps: 60,
            http_headers: { 'User-Agent': 'mock' } },
          { url: 'https://mock/a', vcodec: 'none', acodec: 'opus', http_headers: { 'User-Agent': 'mock' } }] }));
      } else steps.push(JSON.stringify(yt.info));
    } else if (/yt-dlp/.test(file)) {
      var o = args[args.indexOf('-o') + 1], ext = /mp3|ba\[/.test(joined) && !/bv/.test(joined) ? 'webm'
              : /merge-output-format mp4/.test(joined) ? 'mp4' : 'mkv', total = 257619653, i;
      for (i = 1; i <= 20; i++) steps.push('PTDL|' + (i > 14 ? '251' : '299') + '|' + Math.round(total * i / 20) +
                                          '|' + total + '|NA|18034150|' + (20 - i));
      steps.push('[Merger] Merging formats');
      steps.push('PTFILE|' + o.replace('.%(ext)s', '.' + ext));
    } else if (/ffmpeg/.test(file) && /lavfi/.test(joined)) {
      code = 1; errText = 'Cannot load nvcuda.dll';
    } else if (/ffmpeg/.test(file)) {
      var ss = args.indexOf('-ss'), len = ss >= 0 ? Number(args[ss + 3]) - Number(args[ss + 1]) : 20, k;
      for (k = 1; k <= 15; k++) steps.push('out_time_us=' + Math.round(len * k / 15 * 1e6));
      steps.push('progress=end');
    }
    setTimeout(function () {
      timer = setInterval(function () {
        var l = steps.shift();
        if (typeof l === 'function') { l(); return; }
        if (l !== undefined) {
          if (cbs.out.data) cbs.out.data(l + '\n');
          var pf = /^PTFILE\|(.+)$/.exec(l);
          if (pf) files[pf[1]] = 'plik z yt-dlp';
          return;
        }
        if (/ffmpeg/.test(file) && !code) files[args[args.length - 1]] = 'plik z ffmpeg';
        if (errText && cbs.err.data) cbs.err.data(errText + '\n');
        close(code);
      }, yt.speedMs);
    }, 30);
    var child = {
      pid: pid, stdout: stream('out'), stderr: stream('err'),
      on: function (ev, cb) { cbs.me[ev] = cb; return this; },
      kill: function () { close(null); }
    };
    kids[pid] = child;
    return child;
  }

  function fakeRequire(name) {
    if (name === 'child_process') return {
      spawn: fakeSpawn,
      execFile: function (file, args, opts, cb) {
        execLog.push([file].concat(args).join(' '));
        setTimeout(function () {
          if (/osascript$|powershell\.exe$/i.test(file)) cb(null, JSON.stringify(clipboard), '');
          else if (/curl(\.exe)?$/i.test(file)) cb(null, fakeGroq(args), '');
          else if (/ffmpeg(\.exe)?$/i.test(file) && /astats/.test(args.join(' '))) {
            // Podcast: RMS co 0,1 s. Strumien 0 mowi w parzystych 8-sekundowych
            // blokach, strumien 1 w nieparzystych; przeslych drugiego -50 dB.
            var j = args.join(' '), mf = /file=((?:\\.|[^,\s\\])+)/.exec(j);
            var st = /-map 0:a:(\d+)/.exec(j), ss = /-ss ([\d.]+)/.exec(j), tt = /-t ([\d.]+)/.exec(j);
            var who = st ? Number(st[1]) : 0, from = ss ? Number(ss[1]) : 0, dur = tt ? Number(tt[1]) : 60, lines = [];
            for (var q = 0; q * 0.1 < dur; q++) {
              var tm = from + q * 0.1, turn = Math.floor(tm / 8) % 2;
              lines.push('frame:' + q + ' pts:' + (q * 1600) + ' pts_time:' + (q * 0.1).toFixed(1));
              lines.push('lavfi.astats.Overall.RMS_level=' + (turn === who ? -22 : -50));
            }
            if (mf) files[mf[1].replace(/\\(.)/g, '$1').replace(/\\(.)/g, '$1')] = lines.join('\n') + '\n';
            cut.levelRuns = (cut.levelRuns || 0) + 1;
            cb(null, '', '');
          }
          else if (/ffmpeg(\.exe)?$/i.test(file) && /silencedetect/.test(args.join(' '))) {
            // Sciezka po ucieczkach filtra (AutoCut.filterPath) - zdejmujemy je jak ffmpeg.
            var m = /file=((?:\\.|[^,\s\\])+)/.exec(args.join(' '));
            if (m) files[m[1].replace(/\\(.)/g, '$1').replace(/\\(.)/g, '$1')] = silenceFile();
            cut.ffmpegRuns = (cut.ffmpegRuns || 0) + 1;
            cb(null, '', '');
          }
          else if (/ffmpeg(\.exe)?$/i.test(file) && args.indexOf('libopus') >= 0) {
            files[args[args.length - 1]] = { opusBytes: subs.opusSize };
            cb(null, '', '');
          } else if (/ffmpeg(\.exe)?$/i.test(file)) cb(null, clickTrack(), '');
          else cb(new Error('nieznany program ' + file), '', '');
        }, 10);
      }
    };
    if (name === 'fs') return {
      readdirSync: function (p) {
        var mg = mogrtList(p);
        if (mg) return mg;
        var base = LIB_DIR.replace(/\/Profile-test$/, '');
        if (p === base.replace(/\/26\.0$/, '')) return ['26.0'];
        if (p === base) return ['Profile-test'];
        throw new Error('ENOENT ' + p);
      },
      openSync: function (p) { if (files[p] === undefined) throw new Error('ENOENT ' + p); return p; },
      closeSync: function () {},
      readSync: function (fd, buf, off, len, pos) {
        var part = String(files[fd]).slice(pos, pos + len);
        buf.text = part;
        return part.length;
      },
      createReadStream: function (p) {
        var cbs = {}, text = String(files[p] === undefined ? '' : files[p]);
        if (files[p] === undefined) {
          setTimeout(function () { cbs.error && cbs.error(new Error('ENOENT ' + p)); }, 5);
        } else {
          setTimeout(function () {
            var i;
            for (i = 0; i < text.length; i += 1000) cbs.data && cbs.data(text.slice(i, i + 1000));
            cbs.end && cbs.end();
          }, 5);
        }
        return { on: function (ev, cb) { cbs[ev] = cb; return this; } };
      },
      existsSync: function (p) { return SYS.bins.indexOf(p) !== -1 || !!files[p]; },
      statSync: function (p) {
        if (mogrtList(p)) return { size: 0, mtimeMs: 1, isDirectory: function () { return true; } };
        var f = files[p];
        if (f === undefined) throw new Error('ENOENT ' + p);
        return { size: f && f.opusBytes ? f.opusBytes : String(f).length, mtimeMs: 1, isDirectory: function () { return false; } };
      },
      unlinkSync: function (p) { delete files[p]; },
      rmSync: function (p) {
        Object.keys(files).forEach(function (k) { if (k === p || k.indexOf(p + '/') === 0) delete files[k]; });
      },
      mkdirSync: function () {},
      writeFileSync: function (p, data) { files[p] = data; },
      readFileSync: function (p) {
        if (files[p] === undefined) throw new Error('ENOENT ' + p);
        return String(files[p]);
      },
      renameSync: function (a, b) { files[b] = files[a]; delete files[a]; },
      readdir: function (dir, opts, cb) {
        setTimeout(function () {
          var list = sfxTree[dir];
          if (!list) { cb(new Error('ENOENT')); return; }
          cb(null, list.map(function (n) {
            var isDir = !!sfxTree[dir + '/' + n];
            return { name: n, isDirectory: function () { return isDir; } };
          }));
        }, 5);
      }
    };
    if (name === 'os') return {
      platform: function () { return isWin ? 'win32' : 'darwin'; },
      tmpdir: function () { return SYS.tmp; }
    };
    if (name === 'process') return { env: SYS.env,
      kill: function (pid) { var k = kids[Math.abs(pid)]; if (k) k.kill(); } };
    if (name === 'buffer') return { Buffer: {
      alloc: function (n) {
        return { length: n, text: '',
                 slice: function () { return this; },
                 toString: function () { return this.text; } };
      },
      from: function (b64) { return { base64: b64, length: Math.round(b64.length * 0.75) }; } } };
    throw new Error('atrapa nie ma modulu ' + name);
  }
  window.cep_node = { require: fakeRequire };
  // CEP z --enable-nodejs wystawia tez module/exports w panelu.
  window.module = { exports: {} };
  window.exports = window.module.exports;
  var pickFolder = '/Users/test/SFX';
  // Konfiguracja: plik z okna zapisu i z okna wyboru (MOCK.setPickConfig).
  var pickMogrt = null;
  var pickConfig = null, savePath = '/Users/test/Desktop/konfiguracja.json';
  // Grid: pliki z okna wyboru i ich rozmiary (jak z metadanych Premiere).
  var pickFiles = ['/Users/test/Desktop/baner1.png', '/Users/test/Desktop/baner2.png', '/Users/test/Desktop/pionowe.mp4'];
  var fileSizes = {
    'baner1.png': [800, 200], 'baner2.png': [800, 200], 'baner3.png': [800, 200],
    'pionowe.mp4': [1080, 1920], 'intro.mp4': [1920, 1080], 'logo.png': [1024, 1024]
  };
  // cep.process - zapas, gdy Node nie jest wlaczony (MOCK.withoutNode()).
  var procs = {}, nextPid = 1;
  window.cep = {
    fs: {
      showOpenDialog: function (multi, dirs, title, init, types) {
        if (multi && !dirs) return { err: 0, data: pickFiles.slice() };
        if (types && types.indexOf('mogrt') >= 0) return pickMogrt ? { err: 0, data: [pickMogrt] } : { err: 0, data: [] };
        if (types && types.indexOf('json') >= 0) return pickConfig ? { err: 0, data: [pickConfig] } : { err: 0, data: [] };
        return pickFolder ? { err: 0, data: [pickFolder] } : { err: 0, data: [] };
      },
      stat: function (p) {
        var f = files[p];
        if (f === undefined) return { err: 3 };
        return { err: 0, data: { size: f && f.opusBytes ? f.opusBytes : String(f).length } };
      },
      showSaveDialogEx: function () { return savePath ? { err: 0, data: savePath } : { err: 0, data: '' }; },
      readFile: function (p) { return files[p] === undefined ? { err: 3 } : { err: 0, data: String(files[p]) }; },
      deleteFile: function (p) { delete files[p]; return { err: 0 }; },
      makedir: function () { return { err: 0 }; },
      writeFile: function (p, data) { files[p] = { cepBase64: data.length }; return { err: 0 }; }
    },
    encoding: { Base64: 'Base64', UTF8: 'UTF-8' },
    process: {
      createProcess: function (file) {
        var pid = nextPid++, args = [].slice.call(arguments, 1);
        execLog.push('cep.process ' + [file].concat(args).join(' '));
        procs[pid] = { out: /osascript$/.test(file) ? JSON.stringify(clipboard) : '' };
        return { err: file[0] === '/' ? 0 : 1, data: pid };
      },
      stdout: function (pid, cb) { setTimeout(function () { cb(procs[pid].out); }, 5); },
      onquit: function (pid, cb) { setTimeout(cb, 20); },
      terminate: function () {}
    }
  };

  // Stan sekwencji dla szkicow.
  var markers = [{ sec: 0, name: 'Start', comment: '' }, { sec: 42.3, name: 'Budowa bazy', comment: '' },
                 { sec: 95, name: '', comment: 'Farma' }];
  var selectedAudio = { ok: true, name: 'muzyka.mp3', path: '/Users/test/muzyka.mp3',
                        srcIn: 0, srcOut: 20, start: 10, end: 25, speed: 1 };
  // Grid: sekwencja, zaznaczone klipy (z efektem Ruch) i ostatni plan.
  var grid = {
    frame: { w: 1920, h: 1080, name: 'Odcinek 12' },
    selection: [
      { id: '101', name: 'kamera.mp4', w: 1920, h: 1080, par: 1, start: 0 },
      { id: '102', name: 'gameplay.mp4', w: 1920, h: 1080, par: 1, start: 0 },
      { id: '103', name: 'baner3.png', w: 800, h: 200, par: 1, start: 0 }
    ],
    clips: {},           // id -> { name, pos: [x, y] (norm), scale, crop: {l,t,r,b} | null }
    // Uklad z osi: Ruch i Przyciecie zaznaczonych klipow, zanim panel cos rozstawi.
    poses: {
      '101': { pos: [1440, 540], scale: 50, scaleW: null, anchor: [960, 540], rot: 0, crop: null },
      '102': { pos: [0.25, 0.5], scale: 50, scaleW: null, anchor: [0.5, 0.5], rot: 0, crop: [10, 0, 10, 0] },
      '103': { pos: [960, 980], scale: 100, scaleW: null, anchor: [400, 100], rot: 0, crop: null }
    },
    nextId: 500,
    lastPlan: null
  };
  /* Napisy: sekwencja, eksport dzwieku i odpowiedz Groq.
     Plik eksportu pojawia sie z opoznieniem - tak jak w Premiere. */
  var subs = {
    seq: 'Odcinek 12', end: 630, hasInOut: true, inSec: 60, outSec: 180,
    projectDir: SYS.projectDir,
    wavSize: 4000000, opusSize: 900000,
    exportDelay: 300, httpCode: '200', captionTrack: true,
    imported: [],
    mogrt: [],
    words: [['Dzisiaj', 0, 0.42], ['pokaze', 0.45, 0.9], ['wam', 0.92, 1.1],
            ['jak', 1.12, 1.3], ['zbudowac', 1.32, 1.9], ['farme.', 1.92, 2.4],
            ['To', 3.2, 3.4], ['zajmie', 3.42, 3.8], ['piec', 3.82, 4.1], ['minut.', 4.12, 4.6]]
  };

  /* Auto-cut. silences to cisze w sekundach, ktore "wykryje" ffmpeg -
     atrapa wypisuje je w formacie ametadata. applied zbiera to, co poszlo
     do ciecia. */
  var cut = {
    seq: 'Odcinek 12', end: 630, fps: 30, hasInOut: true, inSec: 60, outSec: 180,
    video: 2, audio: 3, locked: 0,
    silences: [[12, 16.5], [40, 42.2], [100, 104], [300, 301]],
    endsInSilence: false,
    items: 9,                 // ile klipow "lezy" na torach
    // Szybka droga (ptAutoCutSources): klipy audio z plikami; bad = klipy bez pliku.
    sources: [{ path: '/Users/test/Nagrania/odcinek12.mp4', name: 'odcinek12.mp4', track: 1,
                start: 0, end: 630, inPoint: 0, speed: 1 },
              { path: '/Users/test/Nagrania/odcinek12.mp4', name: 'odcinek12.mp4', track: 2,
                start: 0, end: 630, inPoint: 0, speed: 1 }],
    sourcesBad: [],
    ffmpegRuns: 0,
    razorFail: false,         // razor nie przyjmuje zadnej postaci czasu
    razorMiss: false,         // razor tnie, ale nie w tym punkcie
    removeFail: false,        // zadna postac remove() nie usuwa klipu
    applied: null,
    fail: null                // np. 'Brak aktywnej sekwencji.'
  };

  // To samo, co pisze ffmpeg z ametadata=mode=print.
  function silenceFile() {
    var out = [], i, a;
    for (i = 0; i < cut.silences.length; i++) {
      a = cut.silences[i];
      out.push('frame:' + (i * 40) + '   pts:0   pts_time:' + a[0]);
      out.push('lavfi.silence_start=' + a[0]);
      if (a[1] === null) continue;          // cisza do konca nagrania
      out.push('frame:' + (i * 40 + 1) + '   pts:0   pts_time:' + a[1]);
      out.push('lavfi.silence_end=' + a[1]);
      out.push('lavfi.silence_duration=' + (a[1] - a[0]));
    }
    return out.join('\n') + '\n';
  }

  function groqBody() {
    return JSON.stringify({
      task: 'transcribe', language: 'polish', duration: 5,
      text: subs.words.map(function (w) { return w[0]; }).join(' '),
      segments: [{ id: 0, start: 0, end: 4.6, text: subs.words.map(function (w) { return w[0]; }).join(' ') }],
      words: subs.words.map(function (w) { return { word: w[0], start: w[1], end: w[2] }; })
    });
  }

  // curl: cialo odpowiedzi laduje w pliku spod -o, na stdout idzie kod HTTP.
  function fakeGroq(args) {
    var i = args.indexOf('-o');
    if (i >= 0) files[args[i + 1]] = subs.httpCode === '200' ? groqBody()
                                   : JSON.stringify({ error: { message: 'atrapa: blad ' + subs.httpCode } });
    return subs.httpCode;
  }

  // Klucz Groq lezy w .env obok panelu - atrapa ma go od razu.
  files[SYS.dir + '/.env'] = 'GROQ_API_KEY=gsk_atrapa_klucz\n';

  window.MOCK = {
    yt: yt,
    update: upd,
    files: files,
    // MOCK.setDev(true) - folder roboczy z .git, przeladowuje panel.
    setDev: function (on) {
      try { localStorage.setItem('mock.updDev', on ? '1' : '0'); } catch (e) {}
      location.reload();
    },
    grid: grid,
    subs: subs,
    cut: cut,
    setPickFiles: function (f) { pickFiles = f; },
    setPickConfig: function (p) { pickConfig = p; },
    setPickMogrt: function (p) { pickMogrt = p; files[p] = 'mogrt'; },
    setSavePath: function (p) { savePath = p; },
    timeline: timeline,
    markers: markers,
    execLog: execLog,
    setClipboard: function (c) { clipboard = c; },
    withoutNode: function () { delete window.cep_node; },
    system: sysName,
    // MOCK.setSystem('win') albo ('mac') - przeladowuje panel.
    setSystem: function (name) {
      try { localStorage.setItem('mock.system', name === 'win' ? 'win' : 'mac'); } catch (e) {}
      location.reload();
    },
    files: files,
    setPickFolder: function (p) { pickFolder = p; },
    setSelectedAudio: function (a) { selectedAudio = a; },
    model: model,
    setNoSelection: function (v) { noSelection = v; },
    // zewnetrzna zmiana - tak jakby uzytkownik ruszyl keyframe w Premiere
    addKeyExternally: function (c, p, t, v) { model.components[c].props[p].keys.push({ t: t, v: v }); },
    keyCounts: function () {
      var out = [];
      model.components.forEach(function (c) { c.props.forEach(function (p) { out.push(p.keys.length); }); });
      return out;
    }
  };

  function getProp(c, p) { return model.components[c].props[p]; }
  function sorted(prp) { return prp.keys.slice().sort(function (a, b) { return a.t - b.t; }); }

  var handlers = {
    ptYtDir: function () { return { ok: true, dir: SYS.projectDir + (isWin ? '\\' : '/') + 'YouTube' }; },
    ptYtImport: function (p) { yt.imported.push(p); return { ok: true, name: p.split('/').pop(), bin: 'YouTube' }; },
    // Zestawy Efektow: lista efektow i nakladanie. Atrapa nie zmienia modelu,
    // tylko oddaje ksztalt odpowiedzi, ktory panel ma umiec obsluzyc.
    ptSetsEffectList: function () {
      return { ok: true, notes: [],
               video: ['Gaussian Blur', 'Drop Shadow', 'Transform', 'Mirror', 'Crop'],
               audio: ['Reverb', 'Parametric Equalizer'] };
    },

    ptSetsGrab: function () {
      if (noSelection) return { ok: false, error: 'Zaznacz klip na osi.' };
      return { ok: true, notes: [], skipped: ['Lumetri Color: brak czytelnych parametrow'],
        clip: { name: model.clipName, media: 'video', start: 12.5, end: 16.5, inPoint: 3, speed: 1 },
        items: model.components.map(function (c) {
          return { matchName: 'AE.ADBE ' + c.name, displayName: c.name, media: 'video',
                   intrinsic: false,
                   params: c.props.map(function (p, pi) {
                     return { index: pi, name: p.name,
                              value: p.keys.length ? p.keys[p.keys.length - 1].v : 0,
                              keys: p.keys.map(function (k) { return { t: 3 + k.t, v: k.v }; }) };
                   }) };
        }).concat([
          // Jak host.jsx: Ruch w calosci, domyslne wartosci wylaczone.
          { matchName: 'AE.ADBE Motion', displayName: 'Motion', media: 'video', intrinsic: true, params: [
            { index: 0, name: 'Position', value: [0.3, 0.5], keys: [] },
            { index: 1, name: 'Scale', value: 80, keys: [] },
            { index: 2, name: 'Scale Width', value: 100, keys: [], off: true },
            { index: 3, name: 'Uniform Scale', value: true, keys: [], off: true },
            { index: 4, name: 'Rotation', value: 12, keys: [] },
            { index: 5, name: 'Anchor Point', value: [0.5, 0.5], keys: [], off: true },
            { index: 6, name: 'Anti-flicker Filter', value: 0, keys: [], off: true }] },
          { matchName: 'AE.ADBE Drop Shadow', displayName: 'Drop Shadow', media: 'video', intrinsic: false, params: [
            { index: 0, name: 'Shadow Color', value: { color: [255, 0, 0, 0], hex: '#000000' }, keys: [] },
            { index: 1, name: 'Opacity', value: 50, keys: [] }] }
        ])
      };
    },

    ptSetsClips: function () {
      if (noSelection) return { ok: false, error: 'Zaznacz klipy na osi.' };
      return { ok: true, fd: 1 / 30, clips: [
        { media: 'video', track: 0, name: 'A.mp4', start: 0, end: 4, dur: 4, inPoint: 0, speed: 1 },
        { media: 'video', track: 0, name: 'B.mp4', start: 4, end: 6, dur: 2, inPoint: 1, speed: 1 }] };
    },

    ptSetsClear: function (what) {
      if (noSelection) return { ok: false, error: 'Zaznacz klipy na osi.' };
      window.MOCK.cleared = (window.MOCK.cleared || []).concat([what]);
      var fx = what !== 'motion';
      return { ok: true, clips: [
        { clip: 'A.mp4', removed: fx ? 3 : 0, left: [], reset: fx ? [] : ['Position', 'Scale'], notes: [] },
        { clip: 'B.mp4', removed: fx ? 1 : 0, left: [], reset: [], notes: [] }] };
    },

    ptSetsDiag: function () {
      return { ok: true, seqName: 'Sekwencja 01', selected: noSelection ? 0 : 1,
        qe: { video: 5, audio: 2, sampleVideo: ['Gaussian Blur', 'Drop Shadow', 'Transform'] },
        names: { 'Transform': true, 'Przeksztalcenie': false, 'Gaussian Blur': true,
                 'AE.ADBE Geometry2': false },
        notes: [],
        clip: { media: 'video', track: 0, name: model.clipName, start: 12.5, inPoint: 0, end: 16.5,
                comps: model.components.map(function (c) {
                  return { matchName: 'AE.ADBE ' + c.name, displayName: c.name,
                           props: c.props.map(function (p, i) {
                             return { i: i, name: p.name, keyed: !!p.keys.length,
                                      value: p.keys.length ? p.keys[0].v : 0,
                                      keys: p.keys.map(function (k) { return 12.5 + k.t; }) };
                           }) };
                }) } };
    },

    ptSetsApply: function (planJson) {
      var plan = JSON.parse(planJson), results = [], i;
      if (noSelection) return { ok: false, error: 'Zaznacz klipy na osi.' };
      window.MOCK.lastSetsPlan = plan;
      for (i = 0; i < plan.count; i++) {
        results.push({ clip: 'mock-' + i, applied: plan.ops[plan.clips[i]].map(function (o) {
          return o.displayName; }), failed: [], warnings: [], extraKeys: 0 });
      }
      return { ok: true, clips: plan.count, timeBase: plan.timeBase, results: results,
               base: { comp: 'Transform', prop: 'Position', n: 19, first: 0, last: 0.6 } };
    },

    ptPing: function () { return { ok: true, app: '26.2.0 (mock)', project: 'Test.prproj' }; },

    ptDescribeSelection: function () {
      if (noSelection) return { ok: false, error: 'Nie zaznaczono klipu na sciezce wideo.' };
      return {
        ok: true, track: model.track, clipIndex: model.index, clipName: model.clipName,
        frameDur: model.frameDur,
        components: model.components.map(function (c, ci) {
          return {
            index: ci, displayName: c.name, matchName: 'MOCK.' + c.name,
            props: c.props.map(function (p, pi) {
              return { index: pi, displayName: p.name, matchName: 'MOCK.' + p.name,
                       timeVarying: p.keys.length > 0, keyCount: p.keys.length, sample: null };
            })
          };
        })
      };
    },

    ptFingerprint: function () {
      if (noSelection) return { ok: false, error: 'Nie zaznaczono klipu na sciezce wideo.' };
      return { ok: true, id: model.track + '/' + model.index + '/' + model.clipName + '/' +
                            model.startTicks + '/' + window.MOCK.keyCounts().join(',') };
    },

    ptReadSegments: function (c, p) {
      if (noSelection) return { ok: false, error: 'Nie zaznaczono klipu na sciezce wideo.' };
      var prp = getProp(c, p);
      if (!prp.keys.length) return { ok: false, error: 'Ta wlasciwosc nie ma keyframe\'ow.' };
      if (prp.keys.length < 2) return { ok: false, error: 'Potrzebne min. 2 keyframe\'y, znaleziono 1.' };
      return { ok: true, frameDur: model.frameDur,
               keys: sorted(prp).map(function (k) { return { time: k.t, value: k.v }; }) };
    },

    ptApplyKeys: function (c, p, json) {
      var prp = getProp(c, p), baked = JSON.parse(json), added = 0;
      baked.forEach(function (pair) {
        var t = pair[0], v = pair[1];
        var hit = prp.keys.filter(function (k) { return Math.abs(k.t - t) < 1e-9; })[0];
        if (hit) hit.v = v; else prp.keys.push({ t: t, v: v });
        added++;
      });
      return { ok: true, added: added };
    },

    ptClearBetween: function (c, p) {
      var prp = getProp(c, p), ks = sorted(prp);
      if (ks.length < 3) return { ok: true, removed: 0 };
      var keep = [ks[0], ks[ks.length - 1]], removed = ks.length - 2;
      prp.keys = keep;
      return { ok: true, removed: removed };
    },

    ptInstallListeners: function () { return { ok: true, bound: ['mock'] }; },

    ptProbeProperty: function () {
      return { ok: true, methods: ['(atrapa nie zna prawdziwego API)'],
               has: { setInterpolationTypeAtKey: true }, live: { note: 'atrapa' } };
    },

    ptImportDir: function () { return { ok: true, dir: '/Users/test/Projekt/AstemityImports' }; },

    // Ta sama regula co host.jsx: najwyzszy tor, zajety -> nowy tor na gorze.
    ptPasteImport: function (json, stillSec) {
      var paths = JSON.parse(json), at = timeline.playhead, placed = [];
      paths.forEach(function (path) {
        var still = /\.(png|jpe?g|tiff?)$/i.test(path), len = still ? (stillSec > 0 ? stillSec : 3) : 7.5;
        var top = timeline.tracks.length - 1;
        var busy = timeline.tracks[top].some(function (c) { return c.start < at + len && c.end > at; });
        if (busy) { timeline.tracks.push([]); top++; }
        timeline.tracks[top].push({ start: at, end: at + len });
        placed.push({ name: path.split('/').pop(), track: top + 1, sec: len, still: still });
        at += len;
      });
      return { ok: true, placed: placed, warnings: [] };
    },

    ptGridInfo: function () {
      return grid.frame ? { ok: true, frame: grid.frame } : { ok: false, error: 'Brak aktywnej sekwencji. Otworz sekwencje w Premiere.' };
    },

    ptGridSelection: function () {
      if (!grid.frame) return { ok: false, error: 'Brak aktywnej sekwencji. Otworz sekwencje w Premiere.' };
      return { ok: true, frame: grid.frame, clips: grid.selection };
    },

    ptGridLayout: function () {
      if (!grid.frame) return { ok: false, error: 'Brak aktywnej sekwencji. Otworz sekwencje w Premiere.' };
      return { ok: true, frame: grid.frame, clips: grid.selection.map(function (c) {
        var e = JSON.parse(JSON.stringify(c)), k = grid.clips[c.id], p = grid.poses[c.id];
        e.notes = [];
        if (k) {
          e.pose = { pos: k.pos, scale: k.scale, scaleW: null, anchor: [0.5, 0.5], rot: 0,
                     crop: k.crop ? [k.crop.l, k.crop.t, k.crop.r, k.crop.b] : null };
        } else if (p) {
          e.pose = p;
        } else {
          e.error = 'klip nie ma efektu Ruch';
        }
        return e;
      }) };
    },

    ptGridImport: function (json) {
      return { ok: true, files: JSON.parse(json).map(function (p) {
        var name = p.split('/').pop(), sz = fileSizes[name], out = { path: p, name: name, still: /\.png$/i.test(p) };
        if (sz) { out.w = sz[0]; out.h = sz[1]; out.par = 1; }
        return out;
      }) };
    },

    // Jak host.jsx: pliki od playheada na nowych torach, potem Pozycja (norm) + Skala.
    ptGridApply: function (json) {
      var plan = JSON.parse(json), f = grid.frame;
      grid.lastPlan = plan;
      if (plan.frame.w !== f.w || plan.frame.h !== f.h) {
        return { ok: false, error: 'Sekwencja ma teraz ' + f.w + 'x' + f.h + ', uklad liczony dla ' + plan.frame.w + 'x' + plan.frame.h + '. Wejdz na ekran Grid ponownie.' };
      }
      var items = plan.items.map(function (it, i) {
        var e = { n: i + 1, name: it.name, ok: true }, id = it.clip;
        if (it.path) {
          id = String(grid.nextId++);
          timeline.tracks.push([{ start: timeline.playhead, end: timeline.playhead + (/\.png$/i.test(it.path) ? plan.stillSec : 7.5) }]);
          e.placed = true;
          e.track = timeline.tracks.length;
        } else if (!grid.selection.some(function (c) { return c.id === id; }) && !grid.clips[id]) {
          return { n: i + 1, name: it.name, ok: false, error: 'nie ma go juz na osi' };
        }
        var before = grid.clips[id] ? grid.clips[id].pos : [0.5, 0.5];
        var hadCrop = grid.clips[id] && grid.clips[id].crop;
        grid.clips[id] = { name: it.name, pos: [it.x / f.w, it.y / f.h], scale: it.scale,
                           crop: plan.crop ? it.crop : null };
        e.id = id;
        e.motion = { units: 'norm', before: before, after: grid.clips[id].pos, notes: [] };
        if (plan.crop && it.crop) e.crop = { added: !hadCrop, notes: [], names: ['Lewo', 'Gora', 'Prawo', 'Dol'] };
        else if (hadCrop) e.crop = { notes: ['wyzerowano Przyciecie (Kadruj wylaczone)'] };
        return e;
      });
      return { ok: true, items: items, warnings: [] };
    },

    ptReadMarkers: function () {
      return { ok: true, seq: 'Odcinek 12', end: 180, zero: 0,
               markers: markers.map(function (m) { return { sec: m.sec, name: m.name, comment: m.comment, color: 4 }; }) };
    },

    ptSelectedAudio: function () {
      return selectedAudio.ok ? selectedAudio : { ok: false, error: 'Zaznacz klip na sciezce audio (muzyke).' };
    },

    ptClearBeatMarkers: function () {
      var before = markers.length;
      for (var i = markers.length - 1; i >= 0; i--) if (/^Beat /.test(markers[i].name)) markers.splice(i, 1);
      return { ok: true, removed: before - markers.length };
    },

    ptAddBeatMarkers: function (json) {
      var secs = JSON.parse(json);
      secs.forEach(function (t, i) { markers.push({ sec: t, name: 'Beat ' + (i + 1), comment: '' }); });
      return { ok: true, added: secs.length };
    },

    ptTimelineClips: function () {
      return { ok: true, seq: 'Shorty', clips: [
        { start: 0, end: 12, track: 1 }, { start: 12, end: 31.5, track: 1 }, { start: 4, end: 9, track: 2 },
        { start: 40, end: 70, track: 1 }, { start: 70.4, end: 88, track: 1 },
        { start: 100, end: 158, track: 1 }
      ]};
    },

    ptAutoCutInfo: function () {
      if (cut.fail) return { ok: false, error: cut.fail };
      return { ok: true, seq: cut.seq, fps: cut.fps, hasInOut: cut.hasInOut,
               inSec: cut.inSec, outSec: cut.outSec, end: cut.end,
               video: cut.video, audio: cut.audio, locked: cut.locked,
               audioTracks: [{ n: 1, name: 'Mikrofon', clips: 3, muted: false }, { n: 2, name: 'Gra', clips: 3, muted: false },
                             { n: 3, name: 'Audio 3', clips: 0, muted: true }],
               videoTracks: [{ n: 1, name: 'Kamera Ola', clips: 1, muted: false }, { n: 2, name: 'Kamera Adam', clips: 1, muted: false }],
               items: cut.items, tempDir: SYS.tmp };
    },

    ptPodcastApply: function (json) {
      var plan = JSON.parse(json), cuts = Math.max(0, plan.segs.length - 1), on = 0, off = 0;
      cut.podcastPlan = plan;
      plan.segs.forEach(function () { on++; off += plan.video.length - 1; });
      return { ok: true, razors: cuts * plan.video.length, misses: 0, on: on, off: off,
               tracks: plan.video.map(function (v) { return { v: v }; }), notes: [] };
    },

    ptSeqSetOut: function (sec) {
      cut.outSec = Number(sec);
      cut.movedOut = (cut.movedOut || []).concat([Number(sec)]);
      return { ok: true, out: Number(sec), how: 'secs' };
    },

    ptAutoCutSources: function (useInOut) {
      if (cut.fail) return { ok: false, error: cut.fail };
      var io = useInOut && cut.hasInOut;
      return { ok: true, from: io ? cut.inSec : 0, to: io ? cut.outSec : cut.end,
               clips: cut.sources, bad: cut.sourcesBad, mutedTracks: 0 };
    },

    ptAutoCutProbe: function () {
      var n = cut.video + cut.audio, per = Math.floor(cut.items / n), list = [], i;
      for (i = 0; i < cut.video; i++) list.push('V' + (i + 1) + ':' + per);
      for (i = 0; i < cut.audio; i++) list.push('A' + (i + 1) + ':' + per);
      return { ok: true, has: { enableQE: true, qeSequence: true, qeVideoTrack: true,
                                qeAudioTrack: true, razor: true, itemRemove: true,
                                itemMove: true, trackIsLocked: true },
               arityRazor: 1, arityRemove: 2, arityMove: 1, items: list, notes: [] };
    },

    ptAutoCutApply: function (cutsJson, dryRun) {
      var list;
      try { list = JSON.parse(String(cutsJson)); }
      catch (e) { return { ok: false, error: 'Nieczytelna lista ciec.' }; }
      if (!list || !list.length) return { ok: false, error: 'Brak zakresow do wyciecia.' };
      if (cut.fail) return { ok: false, error: cut.fail };
      if (dryRun) {
        return { ok: true, dryRun: true, cuts: list.length,
                 tracks: cut.video + cut.audio, items: cut.items, lockedTracks: cut.locked, notes: [] };
      }
      var nt = cut.video + cut.audio - cut.locked, tries = list.length * 2 * nt, det = [], i;
      for (i = 0; i < nt; i++) det.push('T' + (i + 1) + ' klipy=' + Math.floor(cut.items / nt) +
                                        ' rz=' + (cut.razorFail ? 0 : list.length * 2) + ' rm=0 sh=0');
      if (!cut.items) {
        return { ok: false, error: 'Nie ma czego ciac: w wyliczonych zakresach nie ma zadnego klipu. ' +
                 'Sprawdz, czy tniesz te sekwencje, ktora analizowales.',
                 cuts: list.length, tracks: det, notes: [] };
      }
      if (cut.razorFail) {
        return { ok: false, error: 'Razor w tej wersji Premiere nie przyjal zadnej postaci czasu - ' +
                 'nic nie zostalo pociete, projekt jest nietkniety.',
                 cuts: list.length, razorTries: tries, tracks: det,
                 notes: ['razor V1 @' + list[0][0].toFixed(2) + ' nic nie zrobil (zadna postac czasu nie przeszla)'] };
      }
      if (cut.razorMiss) {
        return { ok: false, error: 'Razor pociol nie w tych punktach, o ktore prosilem (' + tries +
                 ' z ' + tries + ' prob). Nic nie usuwam i nic nie przesuwam - cofnij Cmd+Z tyle razy, ' +
                 'ile ciec widzisz na osi.',
                 cuts: list.length, razors: 0, razorTries: tries, removed: 0, shifted: 0,
                 how: { razor: 'secs', remove: null, shift: null }, tracks: det,
                 notes: ['razor V1 @' + list[0][0].toFixed(2) + ' pociol, ale nie w tym punkcie (postac secs)'] };
      }
      var chce = list.length * nt;
      if (cut.removeFail) {
        return { ok: false, error: 'Zadna znana postac remove() nie usunela klipu w tej wersji Premiere.' +
                 ' Nic nie przesuwam - przesuniecie po nieudanym usunieciu nadpisaloby material. Cofnij Cmd+Z.',
                 cuts: list.length, razors: tries, razorTries: tries, removed: 0, removeWanted: chce,
                 shifted: 0, how: { razor: 'secs', remove: null, shift: null }, tracks: det,
                 notes: ['nie umiem usunac klipu V1 @' + list[0][0].toFixed(2)] };
      }
      cut.applied = list;
      return { ok: true, cuts: list.length, razors: tries, razorTries: tries,
               removed: chce, removeWanted: chce,
               shifted: cut.items, lockedTracks: cut.locked,
               how: { razor: 'secs', remove: 'remove(false,false)', shift: 'move(Time)' },
               tracks: det, notes: [] };
    },

    ptSubsInfo: function () {
      if (!subs.seq) return { ok: false, error: 'Brak aktywnej sekwencji. Otworz sekwencje w Premiere.' };
      return { ok: true, seq: subs.seq, fps: 30, hasInOut: subs.hasInOut,
               inSec: subs.inSec, outSec: subs.outSec, end: subs.end,
               projectDir: subs.projectDir, tempDir: SYS.tmp };
    },

    ptSubsExportAudio: function (useInOut) {
      var want = !!useInOut && subs.hasInOut,
          path = SYS.tmp.replace(/\\/g, '/') + '/prtoolkit-subs-' + Date.now() + '.wav';
      setTimeout(function () { files[path] = { opusBytes: subs.wavSize }; }, subs.exportDelay);
      return { ok: true, path: path, preset: 'WAV_Mono_16bit_16kHz.epr', method: 'exportAsMediaDirect',
               result: 'true', inOut: want, offset: want ? subs.inSec : 0,
               seconds: want ? subs.outSec - subs.inSec : subs.end, notes: [] };
    },

    ptSubsImport: function (path) {
      subs.imported.push(path);
      files[path] = files[path] === undefined ? '' : files[path];
      return { ok: true, name: String(path).split('/').pop(), bin: 'AstemityImports',
               track: subs.captionTrack, how: subs.captionTrack ? 'createCaptionTrack(item, start)' : null,
               notes: subs.captionTrack ? [] : ['createCaptionTrack(item, start): nie ma takiej metody'] };
    },

    /* Szablony: kazdy klip zapamietany (tor, czas, tekst). Pola jak
       w szablonie z Premiere; mogrtField = nazwa pola, ktorego nie ma. */
    ptSubsMogrt: function (json) {
      var job = JSON.parse(json), track = job.track;
      if (!files[job.path]) return { ok: false, error: 'Nie ma pliku szablonu: ' + job.path };
      if (job.param && job.param !== 'Tekst glowny' && job.param !== 'Podpis')
        return { ok: false, error: 'Szablon nie ma pola "' + job.param + '". Pola: Tekst glowny, Podpis' };
      if (track < 0) track = 2;
      subs.mogrt.push.apply(subs.mogrt, job.items.map(function (it) { return { v: track + 1, s: it.s, e: it.e, t: it.t, param: job.param }; }));
      return { ok: true, placed: job.items.length, texts: job.items.length, ends: job.items.length, errors: [],
               track: track, added: job.track < 0, fields: ['Tekst glowny', 'Podpis'], endHow: 'time' };
    },

    ptProbeImport: function () {
      return { ok: true,
               has: { importFiles: true, getPlayerPosition: true,
                      overwriteClip: true, insertClip: true },
               types: { playerPosition: 'object', playerPositionHasTicks: true,
                        playerPositionHasSeconds: false, rootChildrenCount: 3 },
               trackMethods: ['(atrapa nie zna prawdziwego API)'],
               notes: ['atrapa - wartosci nie pochodza z prawdziwego Premiere'] };
    }
  };

  var listeners = {};
  window.__adobe_cep__ = {
    getSystemPath: function () { return SYS.uri; },
    evalScript: function (script, cb) {
      window.MOCK_LAST_SCRIPT = script;
      var m = script.match(/^(\w+)\((.*)\)$/s);
      if (!m || !handlers[m[1]]) { setTimeout(function () { cb('EvalScript error.'); }, 0); return; }
      var args = [];
      if (m[2].trim()) {
        // argumenty: liczby oraz jeden string w apostrofach (JSON keyframe'ow)
        // albo jeden string w cudzyslowie (literal JSON)
        var rest = m[2], sq = rest.indexOf("'");
        if (rest.trim()[0] === '"') {
          // "json",liczba - literal JSON konczy sie ostatnim cudzyslowem
          var dq = rest.lastIndexOf('"');
          args.push(JSON.parse(rest.slice(0, dq + 1)));
          rest.slice(dq + 1).split(',').forEach(function (a) { if (a.trim()) args.push(Number(a)); });
        } else if (sq >= 0) {
          rest.slice(0, sq).split(',').forEach(function (a) { if (a.trim()) args.push(Number(a)); });
          args.push(rest.slice(sq + 1, rest.lastIndexOf("'")));
        } else {
          rest.split(',').forEach(function (a) {
            a = a.trim();
            if (!a) return;
            args.push(a === 'true' ? true : a === 'false' ? false : Number(a));
          });
        }
      }
      var out = handlers[m[1]].apply(null, args);
      setTimeout(function () { cb(JSON.stringify(out)); }, 0);
    },
    addEventListener: function (type, cb) { (listeners[type] = listeners[type] || []).push(cb); },
    dispatch: function (type, data) {
      (listeners[type] || []).forEach(function (cb) { cb({ type: type, data: data }); });
    }
  };
})();
