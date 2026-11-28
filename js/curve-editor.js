/* Edytor krzywej beziera.
   Jeden canvas, dwa uchwyty. Rysuje tylko przy zmianie, najwyzej raz na
   klatke ekranu (requestAnimationFrame). Bez gradientow - w Premiere
   spowalnialy panel.

   Dwa gesty:
   - klik w uchwyt, ruch bez trzymania przycisku, drugi klik upuszcza.
     Premiere oddaje ruch myszy przy WCISNIETYM przycisku z opoznieniem
     0.5-1.6 s (docs/TECHNICZNE.md, edytor krzywej) - bez przycisku ruch przychodzi
     od razu, wiec to jest plynna droga. Esc cofa.
   - zwykle przeciagniecie tez dziala.
   Rzadkie zdarzenia (przeciaganie w Premiere) nie skacza: widoczny uchwyt
   dochodzi do celu wykladniczo w ok. 35 ms, liczby ida od razu.

   Zdarzenia myszy, nie pointer: w CEP (Chromium 99) pointerdown/pointerup
   nie przychodza. Ruch w trakcie gestu sluchamy na window. */
(function (root) {
  'use strict';

  var PAD = 18;          // margines na uchwyty wychodzace poza zakres
  var Y_MIN = -0.45;     // zapas na undershoot
  var Y_MAX = 1.45;      // i na overshoot
  var GRAB = 14;         // promien chwytania
  var H = 4;             // pol boku uchwytu w spoczynku
  var H_ON = 6;          // promien chwyconego uchwytu
  var CLICK = 3;         // px - mniejszy ruch miedzy wcisnieciem a puszczeniem to klik
  var TAU = 0.035;       // s - stala wygladzania widocznego uchwytu

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  var raf = root.requestAnimationFrame ? function (f) { return root.requestAnimationFrame(f); }
                                       : function (f) { return setTimeout(function () { f(Date.now()); }, 16); };
  var now = function () { return root.performance ? performance.now() : Date.now(); };

  function CurveEditor(canvas, onChange) {
    var self = this;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onChange = onChange || function () {};
    this.onMorph = function () {};
    this.onDragEnd = function () {};
    this.bezier = [0.42, 0, 0.58, 1];   // wartosc prawdziwa
    this.vis = this.bezier.slice();     // to, co widac (dochodzi do bezier)
    this.fn = null;              // ustawione = podglad bez uchwytow
    this.drag = null;            // indeks uchwytu w gescie
    this.carry = false;          // uchwyt niesiony bez przycisku
    this.hover = null;
    this.start = null;           // wartosc uchwytu przed gestem (Shift / Alt / Esc)
    this.off = null;             // przesuniecie kursora od srodka uchwytu przy chwycie
    this.down = null;            // miejsce wcisniecia
    this.box = null;
    this.last = null;            // ostatnie zdarzenie ruchu (do klatki)
    this.frame = 0;
    this.tPrev = 0;
    this.resetStats();

    this._onMove = function (e) { self._move(e); };
    this._onUp = function (e) { self._up(e); };
    this._onDown = function (e) { self._drop(e); };
    this._onKey = function (e) { if (e.keyCode === 27) self._cancel(); };

    canvas.addEventListener('mousedown', function (e) { self._down(e); });
    canvas.addEventListener('mousemove', function (e) { if (self.drag === null) self._hover(e); });
    canvas.addEventListener('mouseleave', function () { if (self.hover !== null && self.drag === null) { self.hover = null; self._cursor(); self.draw(); } });
    window.addEventListener('resize', function () { self.draw(); });
  }

  // --- geometria ---
  CurveEditor.prototype._measure = function () {
    var r = this.canvas.getBoundingClientRect();
    return { left: r.left, top: r.top, w: this.canvas.clientWidth, h: this.canvas.clientHeight };
  };
  function toPx(z, x, y) {
    return [PAD + x * (z.w - 2 * PAD),
            (z.h - PAD) - ((y - Y_MIN) / (Y_MAX - Y_MIN)) * (z.h - 2 * PAD)];
  }
  function toVal(z, px, py) {
    return [(px - PAD) / (z.w - 2 * PAD),
            Y_MIN + ((z.h - PAD) - py) / (z.h - 2 * PAD) * (Y_MAX - Y_MIN)];
  }

  // Uchwyt pod kursorem albo null.
  CurveEditor.prototype._hit = function (z, mx, my) {
    var b = this.bezier, i, p, dx, dy, best = null, bd = GRAB * GRAB;
    for (i = 0; i < 2; i++) {
      p = toPx(z, b[i * 2], b[i * 2 + 1]); dx = p[0] - mx; dy = p[1] - my;
      if (dx * dx + dy * dy <= bd) { bd = dx * dx + dy * dy; best = i; }
    }
    return best;
  };

  CurveEditor.prototype._cursor = function () {
    this.canvas.style.cursor = this.drag !== null ? (this.carry ? 'none' : 'grabbing')
                             : (this.hover !== null ? 'grab' : 'crosshair');
  };

  CurveEditor.prototype._hover = function (e) {
    if (this.fn) return;
    var z = this._measure(), h = this._hit(z, e.clientX - z.left, e.clientY - z.top);
    if (h === this.hover) return;
    this.hover = h;
    this._cursor();
    this.draw();
  };

  // --- gest ---
  CurveEditor.prototype._down = function (e) {
    if (this.fn || e.button !== 0 || this.carry) return;
    var z = this._measure(), mx = e.clientX - z.left, my = e.clientY - z.top, i = this._hit(z, mx, my), p;
    if (i === null) return;
    e.preventDefault();
    p = toPx(z, this.bezier[i * 2], this.bezier[i * 2 + 1]);
    this.drag = i;
    this.box = z;
    this.off = [p[0] - mx, p[1] - my];           // uchwyt nie przeskakuje pod kursor
    this.down = [e.clientX, e.clientY];
    this.start = [this.bezier[i * 2], this.bezier[i * 2 + 1]];
    this.moved = false;
    window.addEventListener('mousemove', this._onMove);
    window.addEventListener('mouseup', this._onUp);
    window.addEventListener('keydown', this._onKey);
    this._cursor();
    this.draw();
  };

  CurveEditor.prototype._move = function (e) {
    if (this.drag === null) return;
    if (!this.moved && Math.abs(e.clientX - this.down[0]) < CLICK && Math.abs(e.clientY - this.down[1]) < CLICK) return;
    this.moved = true;
    this.last = { x: e.clientX, y: e.clientY, shift: e.shiftKey, alt: e.altKey };
    this._schedule();
  };

  // Puszczenie przycisku: po ruchu konczy przeciaganie, bez ruchu zaczyna niesienie.
  CurveEditor.prototype._up = function () {
    if (this.drag === null || this.carry) return;
    if (this.moved) { this._end(); return; }
    this.carry = true;
    this._cursor();
    var self = this;
    // Nastepne wcisniecie gdziekolwiek upuszcza. Dopiero po tym zdarzeniu,
    // zeby nie zlapac biezacego kliku.
    setTimeout(function () { if (self.carry) window.addEventListener('mousedown', self._onDown, true); }, 0);
  };

  CurveEditor.prototype._drop = function (e) {
    if (!this.carry) return;
    e.preventDefault();
    e.stopPropagation();
    this._end();
  };

  CurveEditor.prototype._cancel = function () {
    if (this.drag === null) return;
    this.bezier[this.drag * 2] = this.start[0];
    this.bezier[this.drag * 2 + 1] = this.start[1];
    this.last = null;
    this.onChange(this.bezier.slice());
    this._end(true);
  };

  CurveEditor.prototype._end = function (cancelled) {
    if (this.drag === null) return;
    if (!cancelled) this._apply();              // ruch sprzed puszczenia, ktory czekal na klatke
    window.removeEventListener('mousemove', this._onMove);
    window.removeEventListener('mouseup', this._onUp);
    window.removeEventListener('mousedown', this._onDown, true);
    window.removeEventListener('keydown', this._onKey);
    var changed = this.bezier[this.drag * 2] !== this.start[0] || this.bezier[this.drag * 2 + 1] !== this.start[1];
    this.drag = null;
    this.carry = false;
    this.box = null;
    this.last = null;
    this._cursor();
    this._schedule();                           // uchwyt wraca do spoczynku, wygladzanie konczy ruch
    if (!cancelled && changed) this.onDragEnd(this.bezier.slice());
  };

  // Ostatnie zdarzenie ruchu -> wartosc uchwytu. Raz na klatke.
  CurveEditor.prototype._apply = function () {
    var e = this.last, z = this.box;
    if (!e || !z || this.drag === null) return;
    this.last = null;
    var v = toVal(z, e.x - z.left + this.off[0], e.y - z.top + this.off[1]);
    var x = clamp(v[0], 0, 1), y = clamp(v[1], Y_MIN, Y_MAX);
    if (e.shift) y = this.start[1];             // Shift = poziomo
    else if (e.alt) x = this.start[0];          // Alt = pionowo
    if (x === this.bezier[this.drag * 2] && y === this.bezier[this.drag * 2 + 1]) return;
    this.bezier[this.drag * 2] = x;
    this.bezier[this.drag * 2 + 1] = y;
    this.stats.moves++;
    this.onChange(this.bezier.slice());
  };

  // --- klatki ---
  CurveEditor.prototype._schedule = function () {
    var self = this;
    if (this.frame) return;
    this.frame = raf(function () { self.frame = 0; self._tick(); });
  };

  CurveEditor.prototype._tick = function () {
    var t = now(), dt = this.tPrev ? Math.min(0.1, (t - this.tPrev) / 1000) : 0.016, k, i, d, more = false;
    this.tPrev = t;
    this._apply();
    k = 1 - Math.exp(-dt / TAU);
    for (i = 0; i < 4; i++) {
      d = this.bezier[i] - this.vis[i];
      if (Math.abs(d) < 1e-4) { this.vis[i] = this.bezier[i]; continue; }
      this.vis[i] += d * k;
      more = true;
    }
    this.draw();
    if (more || this.last) this._schedule();
    else this.tPrev = 0;
  };

  // --- API ---
  CurveEditor.prototype.setBezier = function (b) {
    this.fn = null;
    this.bezier = b.slice();
    this.vis = b.slice();                        // przejscia presetow ma juz sprezyna
    this.draw();
    this.onMorph(this.bezier.slice());
  };
  CurveEditor.prototype.setPreviewFn = function (fn) { this.fn = fn; this.draw(); };
  CurveEditor.prototype.redraw = function () { this.draw(); };
  CurveEditor.prototype.isBusy = function () { return this.drag !== null; };
  CurveEditor.prototype.resetStats = function () {
    this.stats = { draws: 0, drawTotal: 0, drawMax: 0, moves: 0 };
  };

  // --- rysowanie ---
  CurveEditor.prototype.draw = function () {
    var t0 = now();
    this._paint();
    var ms = now() - t0, st = this.stats;
    st.draws++; st.drawTotal += ms; if (ms > st.drawMax) st.drawMax = ms;
  };

  CurveEditor.prototype._paint = function () {
    var c = this.canvas, z = this.box || this._measure();
    if (!z.w || !z.h) return;
    // Retina: bufor w pikselach urzadzenia, rysunek w pikselach CSS - ostre linie.
    var dpr = Math.max(1, Math.min(3, root.devicePixelRatio || 1)), bw = Math.round(z.w * dpr), bh = Math.round(z.h * dpr);
    if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }

    var ctx = this.ctx, b = this.vis, i;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var p0 = toPx(z, 0, 0), p3 = toPx(z, 1, 1);
    ctx.clearRect(0, 0, z.w, z.h);

    // linie wartosci 0 i 1
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,.12)';
    ctx.beginPath();
    ctx.moveTo(PAD, Math.round(p0[1]) + .5); ctx.lineTo(z.w - PAD, Math.round(p0[1]) + .5);
    ctx.moveTo(PAD, Math.round(p3[1]) + .5); ctx.lineTo(z.w - PAD, Math.round(p3[1]) + .5);
    ctx.stroke();

    // krzywa
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    var h1 = null, h2 = null;
    if (this.fn) {                              // podglad (Bounce)
      for (i = 1; i <= 60; i++) { var q = toPx(z, i / 60, this.fn(i / 60)); ctx.lineTo(q[0], q[1]); }
    } else {
      h1 = toPx(z, b[0], b[1]); h2 = toPx(z, b[2], b[3]);
      ctx.bezierCurveTo(h1[0], h1[1], h2[0], h2[1], p3[0], p3[1]);
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.25;
    ctx.strokeStyle = '#fff700';
    ctx.stroke();
    if (this.fn) return;

    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]); ctx.lineTo(h1[0], h1[1]);
    ctx.moveTo(p3[0], p3[1]); ctx.lineTo(h2[0], h2[1]);
    ctx.stroke();

    this._handle(h1, 0);
    this._handle(h2, 1);
  };

  // Spoczynek: maly kwadrat. Najechany: wiekszy. Chwycony: kolo z obwodka w akcencie.
  CurveEditor.prototype._handle = function (p, i) {
    var ctx = this.ctx;
    if (this.drag === i) {
      ctx.beginPath();
      ctx.arc(p[0], p[1], H_ON + 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,247,0,.18)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p[0], p[1], H_ON, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff700';
      ctx.stroke();
      return;
    }
    var h = this.hover === i ? H + 1.5 : H;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(p[0] - h, p[1] - h, 2 * h, 2 * h);
  };

  root.CurveEditor = CurveEditor;
})(this);
