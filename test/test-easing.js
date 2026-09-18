/* Testy czystej matematyki. Uruchom: node test/test-easing.js */
var E = require('../js/easing.js');
var fails = 0;

function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); }
  else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails++; }
}
function near(a, b, eps) { return Math.abs(a - b) < (eps || 0.01); }

console.log('Krzywe:');
Object.keys(E.presets).forEach(function (k) {
  var f = E.presets[k].fn;
  check(k + ': start w 0', near(f(0), 0), 'f(0)=' + f(0));
  check(k + ': koniec w 1', near(f(1), 1), 'f(1)=' + f(1));
});

console.log('Monotonicznosc (poza Bounce/Overshoot moze przekraczac 0..1):');
['smooth', 'easeOut', 'easeIn', 'snappy'].forEach(function (k) {
  var f = E.presets[k].fn, ok = true, prev = -1;
  for (var i = 0; i <= 100; i++) { var v = f(i / 100); if (v < prev - 1e-6) ok = false; prev = v; }
  check(k + ': nie cofa sie', ok);
});
check('overshoot: przekracza 1', E.presets.overshoot.fn(0.8) > 1);

console.log('Wypalanie:');
var seg = E.bakeSegment(0, 2, 0, 100, E.presets.smooth.fn, 10);
check('liczba keyframe\'ow = steps-1', seg.length === 9, seg.length);
check('czasy rosna i mieszcza sie w zakresie',
  seg[0].time > 0 && seg[seg.length - 1].time < 2 && seg[0].time < seg[1].time);
check('symetria smooth w polowie', near(E.bakeSegment(0, 2, 0, 100, E.presets.smooth.fn, 2)[0].value, 50));

var pos = E.bakeSegment(0, 1, [0, 0], [10, 20], E.presets.smooth.fn, 2);
check('Position jako tablica', pos[0].value instanceof Array && near(pos[0].value[0], 5) && near(pos[0].value[1], 10),
  JSON.stringify(pos[0].value));

console.log('Gestosc z fps:');
check('2 s przy 30 fps = 60 odcinkow', E.stepsFor(0, 2, 1 / 30) === 60, E.stepsFor(0, 2, 1 / 30));
check('0.5 s przy 60 fps = 30', E.stepsFor(1, 1.5, 1 / 60) === 30, E.stepsFor(1, 1.5, 1 / 60));
check('NTSC 29.97: 1 s = 30 klatek', E.stepsFor(0, 30 * 1001 / 30000, 1001 / 30000) === 30);
check('dlugie przejscie przyciete do limitu', E.stepsFor(0, 20, 1 / 60) === E.MAX_STEPS);
check('krocej niz klatka = nic do wypalenia', E.bakeSegment(0, 0.01, 0, 1, E.presets.smooth.fn,
      E.stepsFor(0, 0.01, 1 / 30)).length === 0);
check('bez fps = stala gestosc', E.stepsFor(0, 2, null) === E.FALLBACK_STEPS);

// keyframe'y wypadaja rowno na klatkach
var fd = 1 / 25, seg2 = E.bakeSegment(0, 1, 0, 1, E.presets.smooth.fn, E.stepsFor(0, 1, fd));
check('kazdy keyframe na granicy klatki', seg2.every(function (k) {
  var f = k.time / fd; return Math.abs(f - Math.round(f)) < 1e-9;
}));
check('przy 1 kf/klatke brak bledu na klatkach', seg2.every(function (k) {
  return Math.abs(k.value - E.presets.smooth.fn(k.time)) < 1e-12;
}));

console.log(fails ? '\n' + fails + ' bledow' : '\nWszystko przeszlo');
process.exit(fails ? 1 : 0);
