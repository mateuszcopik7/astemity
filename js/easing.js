/* Czysta matematyka krzywych. Bez DOM, bez Premiere.
   Uzywane i przez panel, i przez testy w node. */
(function (root) {
  'use strict';

  function bezierAxis(t, a, b) {
    var u = 1 - t;
    return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t;
  }

  // Dla zadanego x (0..1) znajdz t, potem zwroc y. Bisekcja: wolna, ale pewna.
  function cubicBezier(x1, y1, x2, y2) {
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var lo = 0, hi = 1, t = x, i;
      for (i = 0; i < 40; i++) {
        t = (lo + hi) / 2;
        if (bezierAxis(t, x1, x2) < x) lo = t; else hi = t;
      }
      return bezierAxis(t, y1, y2);
    };
  }

  function fromBezier(b) { return cubicBezier(b[0], b[1], b[2], b[3]); }

  function bounceOut(x) {
    var n = 7.5625, d = 2.75;
    if (x < 1 / d) return n * x * x;
    if (x < 2 / d) { x -= 1.5 / d; return n * x * x + 0.75; }
    if (x < 2.5 / d) { x -= 2.25 / d; return n * x * x + 0.9375; }
    x -= 2.625 / d; return n * x * x + 0.984375;
  }

  // Preset z 'bezier' jest edytowalny w panelu. Bez 'bezier' - tylko do uzycia.
  var PRESETS = {
    smooth:    { label: 'Smooth',    bezier: [0.42, 0.00, 0.58, 1.00] },
    easeOut:   { label: 'Ease Out',  bezier: [0.00, 0.00, 0.58, 1.00] },
    easeIn:    { label: 'Ease In',   bezier: [0.42, 0.00, 1.00, 1.00] },
    snappy:    { label: 'Snappy',    bezier: [0.16, 1.00, 0.30, 1.00] },
    overshoot: { label: 'Overshoot', bezier: [0.34, 1.56, 0.64, 1.00] },
    bounce:    { label: 'Bounce',    fn: bounceOut }
  };
  for (var k in PRESETS) {
    if (PRESETS[k].bezier) PRESETS[k].fn = fromBezier(PRESETS[k].bezier);
  }

  // Premiere zwraca liczbe (Opacity, Scale, Rotation) albo tablice (Position).
  function lerpValue(a, b, p) {
    if (a instanceof Array) {
      var out = [], i;
      for (i = 0; i < a.length; i++) out.push(a[i] + (b[i] - a[i]) * p);
      return out;
    }
    return a + (b - a) * p;
  }

  /* Wypala krzywa jako liste posrednich keyframe'ow miedzy dwoma punktami.
     Zwraca [{ time, value }] BEZ punktow skrajnych - te juz istnieja. */
  function bakeSegment(t0, t1, v0, v1, easeFn, steps) {
    var out = [], i, p, dur = t1 - t0;
    for (i = 1; i < steps; i++) {
      p = i / steps;
      out.push({ time: t0 + dur * p, value: lerpValue(v0, v1, easeFn(p)) });
    }
    return out;
  }

  /* Ile odcinkow na przejscie miedzy dwoma keyframe'ami.
     Jeden keyframe na klatke: Premiere renderuje tylko klatki, wiec liniowa
     interpolacja miedzy nimi niczego nie gubi - wynik jest dokladny.
     Limit chroni przed setkami wywolan przy dlugich przejsciach.
     Bez fps (null) wracamy do stalej gestosci. */
  var MAX_STEPS = 120;
  var FALLBACK_STEPS = 24;

  function stepsFor(t0, t1, frameDur) {
    if (!(frameDur > 0)) return FALLBACK_STEPS;
    var n = Math.round((t1 - t0) / frameDur);
    if (n < 1) return 1;                       // krotsze niz klatka - nie ma czego wypalac
    return Math.min(n, MAX_STEPS);
  }

  var api = {
    cubicBezier: cubicBezier,
    fromBezier: fromBezier,
    bounceOut: bounceOut,
    presets: PRESETS,
    lerpValue: lerpValue,
    bakeSegment: bakeSegment,
    stepsFor: stepsFor,
    MAX_STEPS: MAX_STEPS,
    FALLBACK_STEPS: FALLBACK_STEPS
  };

  // Zawsze globalnie: z --enable-nodejs panel tez ma `module`.
  root.Easing = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(this);
