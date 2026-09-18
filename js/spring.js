/* Sprezyna. Parametryzowana jak u Apple: 'response' (jak szybko dochodzi
   do celu, w sekundach) i 'damping' (1.0 = bez przeskoku, nizej = odbija).
   Przerywalna: zmiana celu w locie zachowuje aktualna predkosc, wiec nie ma
   skoku ani "sciany" przy odwroceniu kierunku. Bez zadnych zaleznosci. */
(function (root) {
  'use strict';

  /* Czas miedzy klatkami dzielimy na drobne podkroki. Dzieki temu calka jest
     stabilna, a animacja trwa tyle samo przy 120 fps i przy 5 fps - gdy host
     jest zajety, ruch nie zwalnia, tylko jest mniej plynny.
     MAX_GAP chroni przed skokiem po powrocie z uspionej karty. */
  var SUBSTEP = 1 / 240;
  var MAX_GAP = 0.25;

  /* Prog zatrzymania zalezy od skali wartosci. Bezier chodzi w zakresie 0..1,
     pozycja w px w zakresie setek - jeden wspolny prog oznaczalby albo
     widoczny przeskok na koncu, albo petle rAF, ktora nigdy nie gasnie. */
  var DEFAULT_PRECISION = 0.0005;

  function asArray(v) { return v instanceof Array ? v.slice() : [v]; }

  function Spring(opts) {
    this.response = opts.response || 0.4;
    this.damping = opts.damping === undefined ? 1 : opts.damping;
    this.precision = opts.precision || DEFAULT_PRECISION;
    this.onUpdate = opts.onUpdate || function () {};
    this.onRest = opts.onRest || function () {};
    this.scalar = !(opts.value instanceof Array);

    this.x = asArray(opts.value === undefined ? 0 : opts.value);
    this.target = this.x.slice();
    this.v = this.x.map(function () { return 0; });
    this.raf = null;
    this.last = 0;
  }

  Spring.prototype._emit = function () {
    this.onUpdate(this.scalar ? this.x[0] : this.x.slice());
  };

  // Ustawia natychmiast, kasujac ruch.
  Spring.prototype.set = function (value) {
    this.stop();
    this.x = asArray(value);
    this.target = this.x.slice();
    this.v = this.x.map(function () { return 0; });
    this._emit();
  };

  // Nowy cel. Predkosc zostaje - to jest cala przerywalnosc.
  Spring.prototype.to = function (value, velocity) {
    this.target = asArray(value);
    if (velocity !== undefined) this.v = asArray(velocity);
    this._start();
  };

  Spring.prototype.stop = function () {
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = null; }
  };

  Spring.prototype.isMoving = function () { return this.raf !== null; };

  Spring.prototype._start = function () {
    if (this.raf) return;
    this.last = performance.now();
    var self = this;
    this.raf = requestAnimationFrame(function (t) { self._tick(t); });
  };

  Spring.prototype._tick = function (now) {
    var gap = Math.min(Math.max((now - this.last) / 1000, 0), MAX_GAP);
    this.last = now;

    // response -> czestosc wlasna, damping -> tlumienie wzgledne
    var omega = 2 * Math.PI / this.response;
    var k = omega * omega;
    var c = 2 * this.damping * omega;

    var n = Math.max(1, Math.ceil(gap / SUBSTEP)), dt = gap / n;
    var settled = true, i, j, a;
    for (i = 0; i < this.x.length; i++) {
      for (j = 0; j < n; j++) {
        a = k * (this.target[i] - this.x[i]) - c * this.v[i];
        this.v[i] += a * dt;
        this.x[i] += this.v[i] * dt;
      }
      if (Math.abs(this.target[i] - this.x[i]) > this.precision ||
          Math.abs(this.v[i]) > this.precision) settled = false;
    }

    if (settled) {
      this.x = this.target.slice();
      this.v = this.x.map(function () { return 0; });
      this.raf = null;
      this._emit();
      this.onRest();
      return;
    }

    this._emit();
    var self = this;
    this.raf = requestAnimationFrame(function (t) { self._tick(t); });
  };

  // Rzut: dokad doleci ruch o zadanej predkosci (krzywa hamowania jak w iOS).
  function project(velocity, decelerationRate) {
    var d = decelerationRate === undefined ? 0.998 : decelerationRate;
    return (velocity / 1000) * d / (1 - d);
  }

  var api = { Spring: Spring, project: project };
  // Zawsze globalnie: z --enable-nodejs panel tez ma `module`.
  root.Spring = Spring; root.springProject = project;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(this);
