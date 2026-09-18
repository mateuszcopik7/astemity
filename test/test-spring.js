/* Test sprezyny bez przegladarki - podstawiamy rAF i zegar. */
var now = 0;
global.performance = { now: function () { return now; } };
var queue = [];
global.requestAnimationFrame = function (cb) { queue.push(cb); return queue.length; };
global.cancelAnimationFrame = function () { queue.length = 0; };
function advance(ms, step) {
  step = step || 16.67;
  var end = now + ms;
  while (now < end && queue.length) {
    now += step;
    var cbs = queue.slice(); queue.length = 0;
    cbs.forEach(function (cb) { cb(now); });
  }
}

var S = require('../js/spring.js');
var fails = 0;
function check(name, cond, detail) {
  if (cond) console.log('  ok  ' + name);
  else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails++; }
}

console.log('Sprezyna:');
var seen = [];
var s = new S.Spring({ response: 0.3, damping: 1.0, value: 0, onUpdate: function (v) { seen.push(v); } });
s.to(100);
advance(2000);
check('dochodzi do celu', Math.abs(s.x[0] - 100) < 0.01, s.x[0]);
check('zatrzymuje sie', !s.isMoving());
check('nie przestrzeliwuje przy damping 1.0', Math.max.apply(null, seen) <= 100.001,
      Math.max.apply(null, seen).toFixed(3));

var seen2 = [];
var b = new S.Spring({ response: 0.3, damping: 0.6, value: 0, onUpdate: function (v) { seen2.push(v); } });
b.to(100); advance(2000);
check('damping 0.6 przestrzeliwuje', Math.max.apply(null, seen2) > 100.5,
      Math.max.apply(null, seen2).toFixed(2));

// przerwanie w locie: predkosc ma zostac zachowana
var c = new S.Spring({ response: 0.4, damping: 1.0, value: 0 });
c.to(100); advance(100);
var midV = c.v[0], midX = c.x[0];
check('w locie ma predkosc', midV > 0 && midX > 0 && midX < 100, midX.toFixed(1));
c.to(0);
check('po zmianie celu predkosc zachowana', c.v[0] === midV);
advance(2000);
check('wraca do nowego celu', Math.abs(c.x[0]) < 0.01, c.x[0]);

// wektor: kazda skladowa niezaleznie
var vec = new S.Spring({ response: 0.3, damping: 1.0, value: [0, 0, 0, 0] });
vec.to([1, 0.5, 0.25, 2]); advance(2000);
check('wektor dochodzi do celu', vec.x.every(function (v, i) {
  return Math.abs(v - [1, 0.5, 0.25, 2][i]) < 0.001;
}), JSON.stringify(vec.x));

console.log('Rzut momentum:');
check('szybszy rzut leci dalej', S.project(1000) > S.project(500));
check('rzut w lewo jest ujemny', S.project(-800) < 0);

console.log('Prog zatrzymania:');
// Wartosci w pikselach musza zgasnac, a nie krecic rAF w nieskonczonosc.
var px = new S.Spring({ response: 0.34, damping: 1.0, value: [0, 0], precision: 0.05 });
px.to([0, 240]); advance(4000);
check('spring w px zatrzymuje sie', !px.isMoving(), 'x=' + px.x[1]);
check('i trafia w cel', Math.abs(px.x[1] - 240) < 0.05, px.x[1]);

var tight = new S.Spring({ response: 0.34, damping: 1.0, value: [0, 0] });
tight.to([0, 240]); advance(4000);
check('domyslny prog tez gasnie dla px', !tight.isMoving(), 'x=' + tight.x[1]);

console.log('Niezaleznosc od fps:');
// Ten sam ruch przy 120 fps i przy 5 fps ma trwac tyle samo.
function settleTime(stepMs) {
  var sp = new S.Spring({ response: 0.38, damping: 1.0, value: 0 });
  var start = now;
  sp.to(1);
  while (sp.isMoving() && now - start < 10000) advance(stepMs, stepMs);
  return now - start;
}
var fast = settleTime(1000 / 120), slow = settleTime(200);
check('przy 5 fps konczy sie w rozsadnym czasie', slow < 2000, slow.toFixed(0) + ' ms');
check('czas zblizony do 120 fps (+/- 1 klatka 5 fps)', Math.abs(slow - fast) <= 200,
      'wolno ' + slow.toFixed(0) + ' / szybko ' + fast.toFixed(0) + ' ms');

var bigGap = new S.Spring({ response: 0.38, damping: 1.0, value: 0 });
bigGap.to(1); advance(5000, 5000);
check('powrot po 5 s uspienia nie przeskakuje celu', bigGap.x[0] <= 1.0001 && bigGap.x[0] > 0,
      bigGap.x[0].toFixed(4));

console.log(fails ? '\n' + fails + ' bledow' : '\nWszystko przeszlo');
process.exit(fails ? 1 : 0);
