/* Podcast: logika ujec (js/podcast.js) i ptPodcastApply z host.jsx na
   atrapie Premiere - razor dzieli klipy, Enable (disabled) sprawdzane po skutku.
   Na koncu prawdziwy ffmpeg: dwa mikrofony z przeslychem.  node test/test-podcast.js */
var fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
global.AutoCut = require('../js/autocut.js');
var P = require('../js/podcast.js');
var fails = 0;
function check(name, ok, info) {
  console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok || info === undefined ? '' : '  -> ' + (typeof info === 'string' ? info : JSON.stringify(info))));
  if (!ok) fails++;
}
function segsOf(s) { return JSON.stringify(s.map(function (x) { return [x.k, +x.start.toFixed(2), +x.end.toFixed(2)]; })); }
// Poziomy na siatce 0,1 s z opisu [[od, do, dB], ...]
function lv(len, parts, base) {
  var n = Math.round(len / P.STEP), out = [], i, t;
  for (i = 0; i < n; i++) {
    t = (i + 0.5) * P.STEP;
    out.push(base === undefined ? -80 : base);
    parts.forEach(function (q) { if (t >= q[0] && t < q[1]) out[i] = q[2]; });
  }
  return out;
}

console.log('Odczyt poziomow:');
var lvText = 'frame:0 pts:0 pts_time:0\nlavfi.astats.Overall.RMS_level=-20.5\nframe:1 pts:1600 pts_time:0.1\nlavfi.astats.Overall.RMS_level=-inf\n' +
             'frame:3 pts:4800 pts_time:0.3\nlavfi.astats.Overall.RMS_level=-30\n';
var pl = P.parseLevels(lvText);
check('liczby, -inf jako cisza, dziura wypelniona', pl.length === 4 && pl[0] === -20.5 && pl[1] === P.FLOOR && pl[2] === P.FLOOR && pl[3] === -30, pl);
var tl = P.trackLevels([{ path: 'm', sub: 0, start: 10, end: 10.4, inPoint: 0, speed: 1 }],
                       [{ key: 'm#a:0', from: 0, to: 0.4, text: lvText }], 10, 10.4);
check('poziomy na osi przez punkt wejscia', JSON.stringify(tl) === JSON.stringify([-20.5, P.FLOOR, P.FLOOR, -30]), tl);
check('filtr: okna 1600 probek przy 16 kHz, RMS do pliku', P.levelFilter('/t/x.txt').indexOf('asetnsamples=n=1600') > 0 &&
      P.levelFilter('C:/t/x.txt').indexOf('file=C\\\\:/t/x.txt') > 0, P.levelFilter('C:/t/x.txt'));

console.log('Ujecia:');
var a = lv(30, [[0, 10, -20], [10, 20, -50], [20, 30, -20]]), b = lv(30, [[0, 10, -50], [10, 20, -20], [20, 30, -50]]);
check('rozmowa na zmiane: trzy ujecia, ciecie 0,2 s przed wypowiedzia',
      segsOf(P.decide([a, b], 0, 30, {}, 25)) === '[[0,0,9.8],[1,9.8,19.8],[0,19.8,30]]', segsOf(P.decide([a, b], 0, 30, {}, 25)));
var cough = lv(30, [[0, 30, -20]]), c2 = lv(30, [[12, 12.2, -15]], -50);
check('kaszel (0,2 s) nie przelacza kamery', P.decide([cough, c2], 0, 30, {}, 25).length === 1);
var sil = lv(30, [[0, 8, -20], [15, 30, -20]]), b2 = lv(30, [[8.5, 9.5, -20]], -80);
check('cisza po wypowiedzi trzyma ostatnia osobe w kadrze',
      segsOf(P.decide([sil, b2], 0, 30, { minShot: 2 }, 25)) === '[[0,0,8.32],[1,8.32,14.8],[0,14.8,30]]', segsOf(P.decide([sil, b2], 0, 30, { minShot: 2 }, 25)));
var inter1 = lv(20, [[0, 10, -20], [11, 20, -20]]), inter2 = lv(20, [[10, 11, -20]], -80);
check('wtracenie krotsze od min. ujecia dokleja sie - kamera nie skacze',
      segsOf(P.decide([inter1, inter2], 0, 20, { minShot: 2 }, 25)) === '[[0,0,20]]', segsOf(P.decide([inter1, inter2], 0, 20, { minShot: 2 }, 25)));
var both1 = lv(30, [[0, 10, -20], [10, 20, -22]]), both2 = lv(30, [[10, 20, -21], [20, 30, -20]]);
check('oboje naraz (roznica < przewagi) - zostaje poprzednia osoba',
      segsOf(P.decide([both1, both2], 0, 30, {}, 25)) === '[[0,0,19.8],[1,19.8,30]]', segsOf(P.decide([both1, both2], 0, 30, {}, 25)));
var bleed1 = lv(20, [[0, 10, -20], [10, 20, -40]]), bleed2 = lv(20, [[0, 10, -40], [10, 20, -20]]);
check('przeslych -40 dB nad progiem, ale bez przewagi - nie liczy sie',
      segsOf(P.decide([bleed1, bleed2], 0, 20, {}, 25)) === '[[0,0,9.8],[1,9.8,20]]');
var q1 = lv(20, [[5, 20, -20]], -80), q2 = lv(20, [], -80);
check('cisza na poczatku - pierwsza osoba, ktora sie odezwie', segsOf(P.decide([q1, q2], 0, 20, {}, 25)) === '[[0,0,20]]');
var s3 = P.decide([lv(30, [[0, 10, -20]]), lv(30, [[10, 20, -20]]), lv(30, [[20, 30, -20]])], 100, 130, {}, 25);
check('trzy osoby i zakres od 100 s', segsOf(s3) === '[[0,100,109.8],[1,109.8,119.8],[2,119.8,130]]', segsOf(s3));
check('granice na klatkach', s3.every(function (x) { return Math.abs(x.start * 25 - Math.round(x.start * 25)) < 1e-6; }));
var st = P.stats(P.decide([a, b], 0, 30, {}, 25), 2);
check('statystyki', st.shots === 3 && st.cuts === 2 && Math.round(st.per[0].pct) === 67, st);
var pp = P.plan(P.decide([a, b], 0, 30, {}, 25), [{ audio: 1, video: 3 }, { audio: 2, video: 1 }], 0, 30);
check('plan: numer toru wideo do pokazania', JSON.stringify(pp.video) === '[3,1]' && pp.segs[0].v === 3 && pp.segs[1].v === 1);
check('pary: dwa razy ten sam tor', !!P.checkPairs([{ audio: 1, video: 1 }, { audio: 2, video: 1 }]) &&
      !!P.checkPairs([{ audio: 1, video: 1 }]) && P.checkPairs([{ audio: 1, video: 1 }, { audio: 2, video: 2 }]) === null);

// ---------------------------------------------------------------
console.log('ptPodcastApply na atrapie Premiere:');
var TPS = 254016000000;
function time(s) { return { seconds: s, ticks: String(Math.round(s * TPS)) }; }
function list(arr) { var o = { numItems: arr.length }; for (var i = 0; i < arr.length; i++) o[i] = arr[i]; return o; }
function Clip(name, s, e) { this.name = name; this.start = time(s); this.end = time(e); this.disabled = false; }
function env(opts) {
  opts = opts || {};
  var tracks = [[new Clip('kam1', 0, 40)], [new Clip('kam2', 0, 40)], [new Clip('grafika', 0, 40)]];
  var vt = { get numTracks() { return tracks.length; } };
  tracks.forEach(function (arr, i) {
    Object.defineProperty(vt, i, { get: function () { return { isLocked: function () { return false; }, get clips() { return list(arr); } }; } });
  });
  if (opts.readonly) tracks.forEach(function (arr) { arr.forEach(function (c) { Object.defineProperty(c, 'disabled', { get: function () { return false; }, set: function () {} }); }); });
  var seq = { timebase: String(TPS / 25), zeroPoint: '0', videoTracks: vt, audioTracks: { numTracks: 0 }, name: 'Podcast' };
  var qe = { project: { getActiveSequence: function () { return {
    getVideoTrackAt: function (idx) { return { razor: function (str) {
      var sec, arr = tracks[idx], i, c, d, tc;
      if (String(str).indexOf(':') >= 0) {
        // Windows z przecinkiem: sekundy "10.4" czytane jako 10, timecode dziala
        if (!opts.comma) return;
        tc = String(str).split(':').map(Number);
        sec = tc[0] * 3600 + tc[1] * 60 + tc[2] + tc[3] / 25;
      } else sec = opts.comma ? parseInt(str, 10) : parseFloat(str);
      for (i = 0; i < arr.length; i++) {
        c = arr[i];
        if (sec > c.start.seconds + 1e-9 && sec < c.end.seconds - 1e-9) {
          d = new Clip(c.name, sec, c.end.seconds);
          if (opts.readonly) Object.defineProperty(d, 'disabled', { get: function () { return false; }, set: function () {} });
          else d.disabled = c.disabled;
          c.end = time(sec);
          arr.splice(i + 1, 0, d);
          return;
        }
      }
    } }; } }; } } };
  var app = { project: { activeSequence: seq }, enableQE: function () {} };
  var src = fs.readFileSync(path.join(__dirname, '..', 'jsx', 'host.jsx'), 'utf8');
  var H = new Function('app', 'qe', 'Time', src + '\nreturn { ptPodcastApply: ptPodcastApply };')(app, qe, function () {});
  return { H: H, tracks: tracks };
}
function state(arr) { return arr.map(function (c) { return c.start.seconds + '-' + c.end.seconds + (c.disabled ? ' off' : ' on'); }).join(', '); }
var e = env(), plan = { from: 0, to: 40, video: [1, 2], segs: [{ start: 0, end: 10, v: 1 }, { start: 10, end: 25, v: 2 }, { start: 25, end: 40, v: 1 }] };
var r = JSON.parse(e.H.ptPodcastApply(JSON.stringify(plan)));
check('ok', r.ok === true, r);
check('V1: widoczny, wylaczony, widoczny', state(e.tracks[0]) === '0-10 on, 10-25 off, 25-40 on', state(e.tracks[0]));
check('V2: odwrotnie, ciecia w tych samych miejscach', state(e.tracks[1]) === '0-10 off, 10-25 on, 25-40 off', state(e.tracks[1]));
check('tor spoza par nietkniety', state(e.tracks[2]) === '0-40 on', state(e.tracks[2]));
check('liczniki', r.razors === 4 && r.on === 3 && r.off === 3, r);
e = env();
r = JSON.parse(e.H.ptPodcastApply(JSON.stringify({ from: 5, to: 35, video: [1, 2], segs: [{ start: 5, end: 20, v: 2 }, { start: 20, end: 35, v: 1 }] })));
check('In/Out: ciecia tez na brzegach, poza zakresem bez zmian', r.ok && state(e.tracks[0]) === '0-5 on, 5-20 off, 20-35 on, 35-40 on' &&
      state(e.tracks[1]) === '0-5 on, 5-20 on, 20-35 off, 35-40 on', state(e.tracks[0]) + ' | ' + state(e.tracks[1]));
e = env();
JSON.parse(e.H.ptPodcastApply(JSON.stringify(plan)));
r = JSON.parse(e.H.ptPodcastApply(JSON.stringify({ from: 0, to: 40, video: [1, 2], segs: [{ start: 0, end: 40, v: 2 }] })));
check('ponowne uzycie: istniejace ciecia zostaja, widocznosc liczona od nowa', r.ok && state(e.tracks[0]) === '0-10 off, 10-25 off, 25-40 off' &&
      state(e.tracks[1]) === '0-10 on, 10-25 on, 25-40 on', state(e.tracks[0]));
e = env({ readonly: true });
r = JSON.parse(e.H.ptPodcastApply(JSON.stringify(plan)));
check('Enable nie do zapisu - blad, nie cisza', r.ok === false && /Enable/.test(r.error), r.error);

e = env({ comma: true });
r = JSON.parse(e.H.ptPodcastApply(JSON.stringify({ from: 0, to: 40, video: [1, 2],
  segs: [{ start: 0, end: 10.4, v: 1 }, { start: 10.4, end: 25.6, v: 2 }, { start: 25.6, end: 40, v: 1 }] })));
check('razor czyta sekundy zle (Windows, przecinek): proba nastepnej postaci, bez przerwania',
      r.ok && r.misses === 0 && state(e.tracks[1]) === '0-10.4 off, 10.4-25.6 on, 25.6-40 off',
      JSON.stringify(r) + ' | ' + state(e.tracks[0]) + ' | ' + state(e.tracks[1]));
check('dodatkowa granica (25 s) tylko na pierwszej probie, widocznosc dobra',
      state(e.tracks[0]) === '0-10.4 on, 10.4-25 off, 25-25.6 off, 25.6-40 on', state(e.tracks[0]));

// ---------------------------------------------------------------
console.log('Prawdziwy ffmpeg: dwa mikrofony z przeslychem:');
var FFMPEG = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].filter(fs.existsSync)[0] || 'ffmpeg';
try {
  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prtoolkit-pod-')), m1 = path.join(tmp, 'mic1.m4a'), m2 = path.join(tmp, 'mic2.m4a');
  cp.execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=200:d=24', '-f', 'lavfi', '-i', 'sine=f=300:d=24',
    '-filter_complex', "[0]volume='if(lt(mod(t,12),6),1,0)':eval=frame[p1];[1]volume='if(gte(mod(t,12),6),1,0)':eval=frame[p2];" +
    '[p1]asplit[p1a][p1b];[p2]asplit[p2a][p2b];[p2a]volume=0.08[bl2];[p1b]volume=0.08[bl1];' +
    '[p1a][bl2]amix=inputs=2:normalize=0[o1];[p2b][bl1]amix=inputs=2:normalize=0[o2]',
    '-map', '[o1]', '-c:a', 'aac', m1, '-map', '[o2]', '-c:a', 'aac', m2]);
  var levels = [m1, m2].map(function (f, k) {
    var clips = AutoCut.groupStreams([{ path: f, track: k + 1, start: 100, end: 124, inPoint: 0, speed: 1 }]);
    var jobs = AutoCut.sourceJobs(clips, 100, 124);
    jobs.forEach(function (j, i) {
      var out = path.join(tmp, 'lv' + k + i + '.txt');
      cp.execFileSync(FFMPEG, P.levelArgs(j, out));
      j.text = fs.readFileSync(out, 'utf8');
    });
    return P.trackLevels(clips, jobs, 100, 124);
  });
  var segs = P.decide(levels, 100, 124, {}, 25);
  check('cztery ujecia na zmiane, ciecia 0,2 s przed wypowiedzia', segsOf(segs) === '[[0,100,105.8],[1,105.8,111.8],[0,111.8,117.8],[1,117.8,124]]', segsOf(segs));
} catch (x) {
  check('ffmpeg', false, String(x.message || x).split('\n')[0]);
}

console.log(fails ? '\n' + fails + ' bledow' : '\nWszystko przeszlo');
process.exit(fails ? 1 : 0);
