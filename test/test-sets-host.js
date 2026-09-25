/* ptSetsApply z host.jsx na atrapie Premiere. Atrapa odtwarza to, co widac
   w logu z 2026-09-18: QE wstawia nowy efekt na gore listy (zaraz pod
   Krycie/Ruch), a nie na dol. Sprawdzamy, czy kazdy klucz trafia do
   efektu, dla ktorego byl przeznaczony, i czy kolejnosc zgadza sie z zestawem. */
var fs = require('fs'), path = require('path');

var fails = 0;
function check(name, ok, info) {
  console.log((ok ? '  ok   ' : '  FAIL ') + name + (ok || info === undefined ? '' : '  -> ' + JSON.stringify(info)));
  if (!ok) fails++;
}

var TPS = 254016000000;
function time(s) { return { seconds: s, ticks: String(Math.round(s * TPS)) }; }

function list(arr) {
  var o = { numItems: arr.length };
  for (var i = 0; i < arr.length; i++) o[i] = arr[i];
  return o;
}

function Prop(name, value) {
  this.displayName = name;
  this.value = value;
  this.tv = false;
  this.keys = [];               // [{ t, v }]
}
Prop.prototype.isTimeVarying = function () { return this.tv; };
Prop.prototype.setTimeVarying = function (b) {
  if (!b) this.keys = [];
  else if (!this.tv) this.keys = [{ t: 3600, v: this.value }];   // Premiere dorzuca klucz sam
  this.tv = !!b;
};
Prop.prototype.getValue = function () { return this.value; };
Prop.prototype.setValue = function (v) { this.value = v; };
Prop.prototype.find = function (t) {
  for (var i = 0; i < this.keys.length; i++) if (Math.abs(this.keys[i].t - t) < 1e-6) return i;
  return -1;
};
Prop.prototype.addKey = function (t) {
  if (this.find(t) < 0) { this.keys.push({ t: t, v: this.value }); this.keys.sort(function (a, b) { return a.t - b.t; }); }
};
Prop.prototype.setValueAtKey = function (t, v) { var i = this.find(t); if (i < 0) throw 'no key'; this.keys[i].v = v; };
Prop.prototype.setInterpolationTypeAtKey = function () {};
Prop.prototype.getKeys = function () { return this.keys.map(function (k) { return time(k.t); }); };
Prop.prototype.removeKey = function (k) {
  var i = this.find(typeof k === 'number' ? k : k.seconds);
  if (i >= 0) this.keys.splice(i, 1);
};

var DEFS = {
  'AE.ADBE Geometry2': ['Transform', [['Anchor Point', [0.5, 0.5]], ['Position', [0.5, 0.5]], ['Opacity', 100]]],
  'AE.ADBE Gaussian Blur 2': ['Gaussian Blur (Legacy)', [['Blurriness', 0], ['Repeat Edge Pixels', true]]],
  'AE.ADBE Opacity': ['Opacity', [['Opacity', 100]]],
  'AE.ADBE Motion': ['Motion', [['Position', [0.5, 0.5]]]],
  'AE.ADBE Drop Shadow': ['Drop Shadow', [['Shadow Color', 18374686479671623680], ['Opacity', 50]]]
};
// Atrapa setColorValue: zapisuje liczbe ARGB jak Premiere. COLOR_ORDER udaje
// Premiere, ktore czyta argumenty w innej kolejnosci.
var COLOR_ORDER = 'argb';
Prop.prototype.setColorValue = function (x0, x1, x2, x3) {
  var a = [x0, x1, x2, x3], c = COLOR_ORDER === 'argb' ? a : [a[3], a[2], a[1], a[0]];
  this.value = c[0] * Math.pow(2, 56) + c[1] * Math.pow(2, 40) + c[2] * Math.pow(2, 24) + c[3] * Math.pow(2, 8);
};
var BY_NAME = {};
Object.keys(DEFS).forEach(function (mn) { BY_NAME[DEFS[mn][0]] = mn; });

function comp(mn) {
  var d = DEFS[mn];
  return { matchName: mn, displayName: d[0], _props: d[1].map(function (p) { return new Prop(p[0], p[1]); }),
           get properties() { return list(this._props); } };
}

function makeClip(name, start, end, insertAt) {
  var c = { name: name, start: time(start), end: time(end), inPoint: time(3600), outPoint: time(3600 + end - start),
            _comps: [comp('AE.ADBE Opacity'), comp('AE.ADBE Motion')], _insertAt: insertAt,
            isSelected: function () { return true; }, getSpeed: function () { return 1; },
            get components() { return list(this._comps); } };
  return c;
}

function env(insertAt) {
  var clip = makeClip('klip', 0, 5, insertAt);
  var vt = list([{ clips: list([clip]) }]), at = list([]);
  vt.numTracks = 1; at.numTracks = 0;
  var seq = { timebase: String(TPS / 25), videoTracks: vt, audioTracks: at };
  var qeItem = { type: 'Clip', start: { ticks: clip.start.ticks },
                 getComponentAt: function (i) {
                   return { remove: function () { clip._comps.splice(i, 1); } };
                 },
                 addVideoEffect: function (fx) {
                   var at = clip._insertAt === 'top' ? 2 : clip._comps.length;
                   clip._comps.splice(at, 0, comp(fx.mn));
                 } };
  var qe = { project: {
    getVideoEffectByName: function (n) { var mn = BY_NAME[n] || (DEFS[n] ? n : null); return mn ? { mn: mn } : null; },
    getActiveSequence: function () {
      return { getVideoTrackAt: function () { return { numItems: 1, getItemAt: function () { return qeItem; } }; } };
    } } };
  var app = { project: { activeSequence: seq }, enableQE: function () {} };
  var src = fs.readFileSync(path.join(__dirname, '..', 'jsx', 'host.jsx'), 'utf8');
  var H = new Function('app', 'qe', 'Time', src + '\nreturn { ptSetsApply: ptSetsApply, ptSetsGrab: ptSetsGrab, ptUnpackColor: ptUnpackColor, ptSetsClear: ptSetsClear };')(app, qe, function () {});
  return { H: H, clip: clip, qeItem: qeItem };
}

// Zestaw jak z logu: SLIDE IN, SLIDE OUT, fade IN, blur OUT, blur IN, fade OUT.
function T(param, keys) {
  var ps = [{ index: 0, name: 'Anchor Point', value: [0.5, 0.5], keys: [] },
            { index: 1, name: 'Position', value: [0.5, 0.5], keys: [] },
            { index: 2, name: 'Opacity', value: 100, keys: [] }];
  ps[param === 'Position' ? 1 : 2].keys = keys;
  return { matchName: 'AE.ADBE Geometry2', displayName: 'Transform', media: 'video', intrinsic: false, params: ps };
}
function B(keys) {
  return { matchName: 'AE.ADBE Gaussian Blur 2', displayName: 'Gaussian Blur (Legacy)', media: 'video', intrinsic: false,
           params: [{ index: 0, name: 'Blurriness', value: 0, keys: keys },
                    { index: 1, name: 'Repeat Edge Pixels', value: true, keys: [] }] };
}
var ops = [
  T('Position', [[0, [0.5, 0.47]], [0.6, [0.5, 0.5]]]),
  T('Position', [[4.4, [0.5, 0.5]], [5, [0.5, 0.53]]]),
  T('Opacity', [[0, 0], [0.2, 100]]),
  B([[4.56, 0], [5, 50]]),
  B([[0, 50], [0.4, 0]]),
  T('Opacity', [[4.8, 100], [5, 0]])
];
var plan = { timeBase: 'in', count: 1, ops: [ops], clips: [0] };

function keysOf(c, name) {
  var p = c._props.filter(function (x) { return x.displayName === name; })[0];
  if (!p) return [];
  return p.keys.map(function (k) { return [Math.round((k.t - 3600) * 100) / 100, k.v]; });
}

['top', 'bottom'].forEach(function (mode) {
  console.log('\nptSetsApply, QE wstawia na ' + (mode === 'top' ? 'gore' : 'dol') + ':');
  var e = env(mode);
  var r = JSON.parse(e.H.ptSetsApply(JSON.stringify(plan)));
  check('ok', r.ok === true, r);
  var res = r.results[0];
  check('6 efektow dodanych, bez bledow', res.applied.length === 6 && !res.failed.length, res);
  check('bez ostrzezen', !res.warnings.length, res.warnings);
  var fx = e.clip._comps.slice(2);
  check('8 komponentow na klipie', e.clip._comps.length === 8, res.order);
  if (mode === 'top') {
    check('kolejnosc jak w zestawie', fx.map(function (c) { return c.displayName; }).join(',') ===
          'Transform,Transform,Transform,Gaussian Blur (Legacy),Gaussian Blur (Legacy),Transform', res.order);
    check('kolejnosc w logu', res.order.length === 8 && res.order[2] === 'Transform', res.order);
  }
  // Kazdy op ma trafic do innego komponentu z dokladnie swoimi kluczami.
  var want = [
    ['Transform', 'Position', [[0, [0.5, 0.47]], [0.6, [0.5, 0.5]]]],
    ['Transform', 'Position', [[4.4, [0.5, 0.5]], [5, [0.5, 0.53]]]],
    ['Transform', 'Opacity', [[0, 0], [0.2, 100]]],
    ['Gaussian Blur (Legacy)', 'Blurriness', [[4.56, 0], [5, 50]]],
    ['Gaussian Blur (Legacy)', 'Blurriness', [[0, 50], [0.4, 0]]],
    ['Transform', 'Opacity', [[4.8, 100], [5, 0]]]
  ];
  var used = {};
  want.forEach(function (w, i) {
    var hit = -1;
    fx.forEach(function (c, j) {
      if (hit < 0 && !used[j] && c.displayName === w[0] &&
          JSON.stringify(keysOf(c, w[1])) === JSON.stringify(w[2])) hit = j;
    });
    if (hit >= 0) used[hit] = true;
    check('op ' + (i + 1) + ' (' + w[0] + ' ' + w[1] + ') w osobnym efekcie', hit >= 0,
          fx.map(function (c) { return [c.displayName, keysOf(c, w[1])]; }));
    if (mode === 'top') check('op ' + (i + 1) + ' na swoim miejscu', hit === i, hit);
  });
  var extra = fx.some(function (c) {
    return c.displayName === 'Transform' && keysOf(c, 'Position').length && keysOf(c, 'Opacity').length;
  });
  check('zaden Transform nie ma kluczy z dwoch presetow', !extra);
});

// ---------------------------------------------------------------
console.log('\nptSetsGrab: kolor 1:1 i Ruch w calosci:');
(function () {
  var e = env('top'), c = e.clip;
  var BLACK = 18374686479671623680;             // 0xFF00 0000 0000 0000 jako double
  var shadow = new Prop('Shadow Color', BLACK);
  shadow.getColorValue = function () { return [255, 0, 0, 0]; };
  var navy = new Prop('Kolor', Number(0xff00120034005800n));   // bez getColorValue - rozklad liczby (double: B do +-4)
  var exact = new Prop('Kolor 2', Number(0xff00120034005700n));        // double gubi B=0x57
  exact.getColorValue = function () { return [255, 0x12, 0x34, 0x57]; };
  var rev = new Prop('Kolor 3', Number(0xff00120034005700n));
  rev.getColorValue = function () { return [0x57, 0x34, 0x12, 255]; };   // odwrotna kolejnosc
  c._comps = [
    { matchName: 'AE.ADBE Opacity', displayName: 'Opacity', _props: [new Prop('Opacity', 100), new Prop('Blend Mode', 0)],
      get properties() { return list(this._props); } },
    { matchName: 'AE.ADBE Motion', displayName: 'Motion',
      _props: [new Prop('Position', [0.3, 0.5]), new Prop('Scale', 100), new Prop('Scale Width', 100),
               new Prop('Uniform Scale', true), new Prop('Rotation', 12), new Prop('Anchor Point', [0.5, 0.5]),
               new Prop('Anti-flicker Filter', 0)],
      get properties() { return list(this._props); } },
    { matchName: 'AE.ADBE Drop Shadow', displayName: 'Drop Shadow', _props: [shadow, new Prop('Opacity', 50), navy, exact, rev],
      get properties() { return list(this._props); } }
  ];
  var r = JSON.parse(e.H.ptSetsGrab());
  check('ok', r.ok === true, r);
  var names = r.items.map(function (i) { return i.displayName; });
  check('Krycie domyslne pominiete, Ruch i cien sa', names.join(',') === 'Motion,Drop Shadow', names);
  var mo = r.items[0] && r.items[0].params;
  var on = mo ? mo.filter(function (p) { return !p.off; }).map(function (p) { return p.name; }) : [];
  check('Ruch: zmienione wlaczone, domyslne wylaczone', on.join(',') === 'Position,Rotation', mo);
  check('Ruch: wszystkie 7 parametrow do wyboru', mo && mo.length === 7);
  var sh = r.items[1] && r.items[1].params[0];
  check('czarny cien jako kanaly, nie liczba', sh && JSON.stringify(sh.value) === '{"color":[255,0,0,0],"hex":"#000000"}', sh);
  var nv = r.items[1] && r.items[1].params[2];
  check('kolor bez getColorValue rozlozony z liczby', nv && nv.value.hex === '#123458', nv);
  var ps = r.items[1] ? r.items[1].params : [];
  check('dokladny B z getColorValue', ps[3] && ps[3].value.hex === '#123457', ps[3]);
  check('getColorValue w odwrotnej kolejnosci rozpoznane', ps[4] && ps[4].value.hex === '#123457', ps[4]);
  check('ptUnpackColor bialy', JSON.stringify(e.H.ptUnpackColor(Number(0xffffffffffffffffn))) === '[255,255,255,255]');
})();

// ---------------------------------------------------------------
console.log('\nptSetsClear: efekty i Ruch osobno:');
[false, true].forEach(function (bulk) {
  var e = env('top');
  JSON.parse(e.H.ptSetsApply(JSON.stringify(plan)));        // 6 efektow na klipie
  if (bulk) {                                                // QE bez getComponentAt - zapas removeEffects
    delete e.qeItem.getComponentAt;
    e.qeItem.removeEffects = function () { e.clip._comps = e.clip._comps.slice(0, 2); };
  }
  var mo = e.clip._comps.filter(function (c) { return c.displayName === 'Motion'; })[0];
  mo._props[0].value = [0.2, 0.7];
  mo._props[0].tv = true; mo._props[0].keys = [{ t: 3600, v: [0.2, 0.7] }];
  e.clip._comps[0]._props[0].value = 40;                     // Krycie 40
  var tag = bulk ? 'removeEffects' : 'po jednym';
  var r = JSON.parse(e.H.ptSetsClear('fx'));
  check(tag + ': ok', r.ok === true, r);
  var c = r.clips && r.clips[0];
  check(tag + ': 6 efektow usunietych, nic nie zostalo', c && c.removed === 6 && !c.left.length, c);
  check(tag + ': na klipie tylko Krycie i Ruch', e.clip._comps.map(function (x) { return x.displayName; }).join() === 'Opacity,Motion',
        e.clip._comps.map(function (x) { return x.displayName; }));
  check(tag + ': Wyczysc efekty nie rusza Ruchu', JSON.stringify(mo._props[0].value) === '[0.2,0.7]' && mo._props[0].tv &&
        e.clip._comps[0]._props[0].value === 40, mo._props[0]);
});
(function () {
  var e = env('top');
  JSON.parse(e.H.ptSetsApply(JSON.stringify(plan)));
  var mo = e.clip._comps.filter(function (c) { return c.displayName === 'Motion'; })[0];
  mo._props[0].value = [0.2, 0.7];
  mo._props[0].tv = true; mo._props[0].keys = [{ t: 3600, v: [0.2, 0.7] }];
  e.clip._comps[0]._props[0].value = 40;
  var r = JSON.parse(e.H.ptSetsClear('motion'));
  check('Reset Ruchu: ok', r.ok === true, r);
  check('Reset Ruchu: efekty zostaja', e.clip._comps.length === 8, e.clip._comps.length);
  check('Reset Ruchu: Pozycja na srodku, bez kluczy', JSON.stringify(mo._props[0].value) === '[0.5,0.5]' && !mo._props[0].tv, mo._props[0]);
  check('Reset Ruchu: Krycie 100', e.clip._comps[0]._props[0].value === 100);
})();

['argb', 'bgra'].forEach(function (order) {
  console.log('\nKolor przy nakladaniu, Premiere czyta argumenty jako ' + order + ':');
  COLOR_ORDER = order;
  var e = env('top');
  var op = { matchName: 'AE.ADBE Drop Shadow', displayName: 'Drop Shadow', media: 'video', intrinsic: false,
             params: [{ index: 0, name: 'Shadow Color', value: { color: [255, 0, 0, 0], hex: '#000000' }, keys: [] }] };
  var r = JSON.parse(e.H.ptSetsApply(JSON.stringify({ timeBase: 'in', count: 1, ops: [[op]], clips: [0] })));
  check('ok', r.ok === true, r);
  var ds = e.clip._comps.filter(function (c) { return c.displayName === 'Drop Shadow'; })[0];
  var v = ds && ds._props[0].value;
  check('cien czarny: 0xFF00 0000 0000 0000', v === 18374686479671623680, v && v.toString(16));
  if (order !== 'argb') check('w logu forma, ktora zadzialala', r.results[0].warnings.join().indexOf('bgra') >= 0, r.results[0].warnings);
  else check('bez ostrzezen', !r.results[0].warnings.length, r.results[0].warnings);
});
COLOR_ORDER = 'argb';

console.log(fails ? '\n' + fails + ' FAIL' : '\nwszystko ok');
process.exit(fails ? 1 : 0);
