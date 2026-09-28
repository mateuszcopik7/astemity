/* Napisy jako szablony .mogrt: ptSubsMogrt z host.jsx na atrapie Premiere.
   Szablon z Premiere (tekst w JSON-ie) i z After Effects (goly tekst),
   wybor wolnego toru, koniec klipu sprawdzany odczytem.  node test/test-subs-mogrt.js */
var fs = require('fs'), path = require('path'), os = require('os');
var S = require('../js/subs.js');
var fails = 0;
function check(name, ok, info) {
  console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok || info === undefined ? '' : '  -> ' + (typeof info === 'string' ? info : JSON.stringify(info))));
  if (!ok) fails++;
}
var TPS = 254016000000;
function Time() { this._t = 0; }
Object.defineProperty(Time.prototype, 'seconds', { get: function () { return this._t / TPS; }, set: function (v) { this._t = Math.round(v * TPS); } });
Object.defineProperty(Time.prototype, 'ticks', { get: function () { return String(this._t); }, set: function (v) { this._t = Number(v); } });
function time(s) { var t = new Time(); t.seconds = s; return t; }
function list(arr) { var o = { numItems: arr.length }; for (var i = 0; i < arr.length; i++) o[i] = arr[i]; return o; }

function Param(name, v) { this.displayName = name; this.v = v; }
Param.prototype.getValue = function () { return this.v; };
Param.prototype.setValue = function (v) { this.v = v; };

// kind: 'pr' = tekst w JSON-ie, 'ae' = goly tekst; endForm: jaka postac konca Premiere przyjmuje
function env(o) {
  o = o || {};
  var tracks = [[{ start: time(0), end: time(60), name: 'kamera' }], [], []];
  (o.extra || []).forEach(function (x) { tracks[x[0]].push({ start: time(x[1]), end: time(x[2]), name: 'inne' }); });
  var vt = {};
  Object.defineProperty(vt, 'numTracks', { get: function () { return tracks.length; } });
  for (var i = 0; i < 6; i++) (function (i) {
    Object.defineProperty(vt, i, { get: function () { return tracks[i] && { isLocked: function () { return false; }, get clips() { return list(tracks[i]); } }; } });
  })(i);
  function mgtClip(at) {
    var c = { name: 'szablon', start: time(at), _end: time(at + 5) }, props;
    props = o.kind === 'ae' ? [new Param('Kolor', [1, 0, 0]), new Param('Text', 'Your Text'), new Param('Rozmiar', 90)]
                            : [new Param('Skala', 100), new Param('Tekst glowny', '{"fontEditValue":["Arial"],"textEditValue":"Title","fontSizeEditValue":[80]}')];
    Object.defineProperty(c, 'end', { get: function () { return this._end; }, set: function (v) {
      if (o.endForm === 'ticks' && typeof v === 'string') this._end = (function () { var t = new Time(); t.ticks = v; return t; })();
      else if (o.endForm !== 'ticks' && v instanceof Time) this._end = v;
    } });
    c.getMGTComponent = function () { return { properties: list(props) }; };
    c.props = props;
    return c;
  }
  var seq = { timebase: String(TPS / 25), name: 'Seq', videoTracks: vt, audioTracks: { numTracks: 0 },
    importMGT: function (p, ticks, v, a) {
      var at = Number(ticks) / TPS, c = mgtClip(at), arr = tracks[v];
      arr.push(c); arr.sort(function (x, y) { return x.start.seconds - y.start.seconds; });
      return o.returnsNull ? null : c;
    } };
  var qe = { project: { getActiveSequence: function () { return { addTracks: function (n) { tracks.push([]); } }; } } };
  var app = { project: { activeSequence: seq }, enableQE: function () {} };
  function File(p) { this.exists = p !== '/brak.mogrt'; }
  var src = fs.readFileSync(path.join(__dirname, '..', 'jsx', 'host.jsx'), 'utf8');
  var H = new Function('app', 'qe', 'Time', 'File', src + '\nreturn { ptSubsMogrt: ptSubsMogrt };')(app, qe, Time, File);
  return { H: H, tracks: tracks };
}
function text(c) { var p = c.props[1].v; return /textEditValue/.test(p) ? JSON.parse(p).textEditValue : p; }

var caps = S.build({ words: [{ word: 'Ala', start: 1, end: 1.3 }, { word: 'ma', start: 1.4, end: 1.6 }, { word: 'kota', start: 1.7, end: 2.2 }] },
                   S.style('short').set, 0).caps;
var items = S.clips(caps, 10, 25);
var job = function (x) { return JSON.stringify(Object.assign({ path: '/n.mogrt', track: -1, param: '', from: 10, to: 20, items: items }, x || {})); };

console.log('Szablon z Premiere (tekst w JSON-ie):');
var e = env(), r = JSON.parse(e.H.ptSubsMogrt(job()));
check('ok, jeden klip', r.ok && r.placed === 1 && r.texts === 1 && r.ends === 1, r);
check('tor nad kamera (V2)', r.track === 1 && e.tracks[1].length === 1, r.track);
check('tekst podmieniony, styl w JSON-ie zostal', text(e.tracks[1][0]) === 'ALA MA KOTA' && /fontSizeEditValue/.test(e.tracks[1][0].props[1].v), e.tracks[1][0].props[1].v);
check('koniec klipu na koncu napisu', Math.abs(e.tracks[1][0].end.seconds - items[0].e) < 1e-6, e.tracks[1][0].end.seconds);
check('pola zgloszone', JSON.stringify(r.fields) === '["Tekst glowny"]', r.fields);

console.log('Szablon z After Effects (goly tekst), dwie linie, koniec jako ticki:');
e = env({ kind: 'ae', endForm: 'ticks' });
r = JSON.parse(e.H.ptSubsMogrt(job({ items: [{ s: 1, e: 2, t: 'A "b"\rC' }], from: 1, to: 2 })));
check('tekst i \\r', r.ok && text(e.tracks[1][0]) === 'A "b"\rC', text(e.tracks[1][0]));
check('druga postac konca', r.ends === 1 && r.endHow === 'ticks', r);

console.log('Wybor toru:');
e = env({ extra: [[1, 5, 8], [2, 30, 40]] });
r = JSON.parse(e.H.ptSubsMogrt(job({ from: 10, to: 20 })));
check('V2 zajety poza zakresem, V3 zajety pozniej: wolny nad materialem = V2', r.ok && r.track === 1, r.track);
e = env({ extra: [[1, 10, 20], [2, 12, 13]] });
r = JSON.parse(e.H.ptSubsMogrt(job()));
check('wszystko zajete: nowy tor na gorze', r.ok && r.added === true && r.track === 3 && e.tracks[3].length === 1, r);
e = env();
r = JSON.parse(e.H.ptSubsMogrt(job({ track: 2 })));
check('tor z panelu (kolejna porcja)', r.ok && r.track === 2 && e.tracks[2].length === 1, r);

console.log('Bledy:');
e = env({ returnsNull: true });
r = JSON.parse(e.H.ptSubsMogrt(job()));
check('importMGT bez wyniku: klip znaleziony na torze', r.ok && r.placed === 1 && r.texts === 1, r);
e = env();
r = JSON.parse(e.H.ptSubsMogrt(job({ param: 'Nie ma' })));
check('zla nazwa pola: blad z lista pol', !r.ok && /Tekst glowny/.test(r.error), r.error);
r = JSON.parse(env().H.ptSubsMogrt(job({ path: '/brak.mogrt' })));
check('brak pliku', !r.ok && /Nie ma pliku/.test(r.error), r.error);

console.log('Wiele napisow:');
var many = [], i;
for (i = 0; i < 40; i++) many.push({ word: 'w' + i, start: i * 0.4, end: i * 0.4 + 0.3 });
var its = S.clips(S.build({ words: many }, S.style('word').set, 0).caps, 0, 25);
e = env();
r = JSON.parse(e.H.ptSubsMogrt(JSON.stringify({ path: '/n.mogrt', track: -1, param: '', from: 0, to: 20, items: its })));
var ok = e.tracks[1].every(function (c, k) { return k === 0 || c.start.seconds >= e.tracks[1][k - 1].end.seconds - 1e-9; });
check('40 slow, bez nakladania', r.ok && r.placed === 40 && r.texts === 40 && ok, r);

console.log(fails ? '\n' + fails + ' bledow' : '\nWszystko przeszlo');
process.exit(fails ? 1 : 0);
