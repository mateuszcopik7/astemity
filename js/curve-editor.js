/* Edytor krzywej beziera - wersja bazowa.
   Jeden canvas, dwa kwadratowe uchwyty, przeciaganie. Bez gradientu
   (w Premiere spowalnial panel), animacji, podswietlen i kolejkowania klatek. Rysuje tylko
   przy zmianie.

   Zdarzenia myszy, nie pointer: w CEP (Chromium 99) pointerdown/pointerup
   nie przychodza. Ruch w trakcie gestu sluchamy na window. */
(function (root) {
  'use strict';

  var PAD = 18;          // margines na uchwyty wychodzace poza zakres
  var Y_MIN = -0.45;     // zapas na undershoot
  var Y_MAX = 1.45;      // i na overshoot
  var GRAB = 14;         // promien chwytania
  var H = 4;             // pol boku uchwytu

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function CurveEditor(canvas, onChange) {
    var self = this;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onChange = onChange || function () {};
    this.onMorph = function () {};
    this.onDragEnd = function () {};
    this.bezier = [0.42, 0, 0.58, 1];
    this.fn = null;              // ustawione = podglad bez uchwytow
    this.drag = null;
    this.start = null;           // wartosc uchwytu przed gestem (Shift / Alt)
    this.box = null;
    this.resetStats();

    this._onMove = function (e) { self._move(e); };
    this._onUp = function () { self._end(); };

    canvas.addEventListener('mousedown', function (e) { self._down(e); });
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

  // --- gest ---
  CurveEditor.prototype._down = function (e) {
    if (this.fn || e.button !== 0) return;
    var z = this._measure(), mx = e.clientX - z.left, my = e.clientY - z.top, b = this.bezier;
    for (var i = 0; i < 2; i++) {
      var p = toPx(z, b[i * 2], b[i * 2 + 1]), dx = p[0] - mx, dy = p[1] - my;
      if (dx * dx + dy * dy > GRAB * GRAB) continue;
      e.preventDefault();
      this.drag = i;
      this.box = z;
      this.start = [b[i * 2], b[i * 2 + 1]];
      window.addEventListener('mousemove', this._onMove);
      window.addEventListener('mouseup', this._onUp);
      return;
    }
  };

  CurveEditor.prototype._move = function (e) {
    if (this.drag === null) return;
    var z = this.box, v = toVal(z, e.clientX - z.left, e.clientY - z.top);
    var x = clamp(v[0], 0, 1), y = clamp(v[1], Y_MIN, Y_MAX);
    if (e.shiftKey) y = this.start[1];          // Shift = poziomo
    else if (e.altKey) x = this.start[0];       // Alt = pionowo
    this.bezier[this.drag * 2] = x;
    this.bezier[this.drag * 2 + 1] = y;
    this.stats.moves++;
    this.draw();
    this.onChange(this.bezier.slice());
  };

  CurveEditor.prototype._end = function () {
    if (this.drag === null) return;
    window.removeEventListener('mousemove', this._onMove);
    window.removeEventListener('mouseup', this._onUp);
    this.drag = null;
    this.box = null;
    this.onDragEnd(this.bezier.slice());
  };

  // --- API ---
  CurveEditor.prototype.setBezier = function (b) {
    this.fn = null;
    this.bezier = b.slice();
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
    var t0 = performance.now();
    this._paint();
    var ms = performance.now() - t0, st = this.stats;
    st.draws++; st.drawTotal += ms; if (ms > st.drawMax) st.drawMax = ms;
  };

  CurveEditor.prototype._paint = function () {
    var c = this.canvas, z = this.box || this._measure();
    if (!z.w || !z.h) return;
    if (c.width !== z.w || c.height !== z.h) { c.width = z.w; c.height = z.h; }

    var ctx = this.ctx, b = this.bezier, i;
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
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff700';
    ctx.stroke();
    if (this.fn) return;

    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]); ctx.lineTo(h1[0], h1[1]);
    ctx.moveTo(p3[0], p3[1]); ctx.lineTo(h2[0], h2[1]);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(h1[0]) - H, Math.round(h1[1]) - H, 2 * H, 2 * H);
    ctx.fillRect(Math.round(h2[0]) - H, Math.round(h2[1]) - H, 2 * H, 2 * H);
  };

  root.CurveEditor = CurveEditor;
})(this);
