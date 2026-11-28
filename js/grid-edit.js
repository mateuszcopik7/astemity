/* Edycja ukladu w duzym podgladzie Grid: zaznaczenie, przesuwanie,
   skalowanie za narozniki, przesuwanie kadru, zamiana miejsc.

   Premiere oddaje ruch myszy przy wcisnietym przycisku z opoznieniem
   0.5-1.6 s (docs/TECHNICZNE.md, edytor krzywej), wiec kazdy gest dziala tez bez
   trzymania przycisku: klik podnosi, pole jedzie za kursorem, drugi klik
   upuszcza. Zwykle przeciaganie tez dziala. Esc cofa gest, Alt wylacza
   przyciaganie, Shift przy kadrowaniu trzyma proporcje.

   Dane trzyma ekran (grid-ui.js) - tu tylko gest i rysowanie. */
(function (root) {
  'use strict';

  var MOVE_MIN = 3;           // px ekranu - mniejszy ruch to klikniecie
  var SNAP = 6;               // px ekranu - zasieg przyciagania
  var SNAP_CELLS = 12;        // px ekranu - z wlaczona siatka przyciaga mocniej
  var CORNERS = ['nw', 'ne', 'sw', 'se'];

  function copy(r) { return r && JSON.parse(JSON.stringify(r)); }

  function div(cls, parent) {
    var d = document.createElement('div');
    d.className = cls;
    if (parent) parent.appendChild(d);
    return d;
  }

  function pos(node, r, f) {
    node.style.left = (r.x / f.w * 100) + '%';
    node.style.top = (r.y / f.h * 100) + '%';
    node.style.width = (r.w / f.w * 100) + '%';
    node.style.height = (r.h / f.h * 100) + '%';
  }

  /* api: model(), select(i), swap(i, j), begin(), setSlot(i, rect),
     setPan(i, pan), commit(), carrying(kind|null) */
  function GridEdit(host, api) {
    var self = this;
    this.host = host;
    this.api = api;
    this.box = null;
    this.g = null;             // biezacy gest
    this.lines = null;         // linie przyciagania do narysowania
    this.frameReq = 0;
    this._move = function (e) { self.onMove(e); };
    this._up = function () { self.onUp(); };
    this._drop = function (e) { self.onDrop(e); };
    this._eatClick = function (e) {
      e.preventDefault();
      e.stopPropagation();
      document.removeEventListener('click', self._eatClick, true);
    };
  }

  GridEdit.prototype.render = function () {
    var self = this, m = this.api.model(), f;
    this.stop();
    this.host.innerHTML = '';
    this.box = null;
    if (!m) return;
    f = m.frame;
    var box = div('grFrame big grEdit', this.host);
    box.style.width = 'min(100%, calc(18rem * ' + (f.w / f.h) + '))';
    box.style.aspectRatio = f.w + ' / ' + f.h;
    // Siatka pod polami: kolumny i rzedy jako pasy, jak w edytorach stron.
    if (m.cells) {
      var lay = div('grLayout', box);
      m.cells.cols.forEach(function (c) { pos(div('grBand col', lay), { x: c.a, y: 0, w: c.b - c.a, h: f.h }, f); });
      m.cells.rows.forEach(function (c) { pos(div('grBand row', lay), { x: 0, y: c.a, w: f.w, h: c.b - c.a }, f); });
    }
    this.ghost = div('grGhost', box);
    this.cells = m.places.map(function (p, i) {
      var c = div('grCell', box);
      c.dataset.i = i;
      c.textContent = i + 1;
      return c;
    });
    this.selBox = div('grSel', box);
    CORNERS.forEach(function (k) { div('grHandle ' + k, self.selBox).dataset.c = k; });
    this.guideX = div('grGuide gx', box);
    this.guideY = div('grGuide gy', box);
    box.addEventListener('mousedown', function (e) { self.onDown(e); });
    box.addEventListener('dblclick', function (e) { self.onDouble(e); });
    this.box = box;
    this.draw();
  };

  GridEdit.prototype.draw = function () {
    var m = this.api.model(), g = this.g;
    if (!m || !this.box || this.cells.length !== m.places.length) return;
    var f = m.frame, sel = m.sel, moving = g && !g.pending ? g.i : -1;
    this.cells.forEach(function (c, i) {
      var p = m.places[i];
      pos(c, p.rect, f);
      c.title = m.titles[i];
      c.classList.toggle('up', m.up[i]);
      c.classList.toggle('sel', i === sel);
      c.classList.toggle('moving', i === moving);
      c.classList.toggle('target', m.swapFrom >= 0 && i !== m.swapFrom);
      c.classList.toggle('lifted', i === m.swapFrom);
    });
    var showSel = sel >= 0 && sel < m.places.length && m.swapFrom < 0;
    this.selBox.hidden = !showSel || (g && g.kind === 'pan');
    if (showSel) pos(this.selBox, m.places[sel].rect, f);
    // Caly element (z przycieta czescia) - widac, co kadr odcina.
    var full = showSel && m.crop && m.places[sel].full;
    this.ghost.hidden = !full;
    if (full) pos(this.ghost, full, f);
    this.ghost.classList.toggle('on', !!(g && g.kind === 'pan'));
    var lx = this.lines && this.lines.x, ly = this.lines && this.lines.y;
    this.guideX.hidden = lx === null || lx === undefined;
    this.guideY.hidden = ly === null || ly === undefined;
    if (!this.guideX.hidden) this.guideX.style.left = (lx / f.w * 100) + '%';
    if (!this.guideY.hidden) this.guideY.style.top = (ly / f.h * 100) + '%';
  };

  // ---------------------------------------------------------------
  // Gest
  // ---------------------------------------------------------------
  GridEdit.prototype.onDown = function (e) {
    if (e.button !== 0 || this.g) return;
    var m = this.api.model(), h = e.target.closest('.grHandle'), c = e.target.closest('.grCell');
    e.preventDefault();
    if (h && m.sel >= 0) { this.start('resize', m.sel, e, h.dataset.c); return; }
    if (!c) { this.api.select(-1); return; }
    var i = Number(c.dataset.i);
    if (m.swapFrom >= 0) { this.api.swap(m.swapFrom, i); return; }
    var was = m.sel === i;
    if (!was) this.api.select(i);
    this.start('move', i, e, null, was);
  };

  // Podwojny klik (przy kadrowaniu) - przesuwanie obrazu w polu.
  GridEdit.prototype.onDouble = function (e) {
    var c = e.target.closest('.grCell');
    if (!c || !this.api.model().crop) return;
    this.cancel();
    this.pan(Number(c.dataset.i));
  };

  GridEdit.prototype.pan = function (i) {
    if (!this.api.model().crop) return;
    this.stop();
    this.api.select(i);
    this.start('pan', i, null);
    this.carry();
  };

  GridEdit.prototype.start = function (kind, i, e, corner, was) {
    this.g = { kind: kind, i: i, corner: corner, was: !!was, pending: true, moved: false, carry: false,
               x0: e ? e.clientX : null, y0: e ? e.clientY : null, last: null };
    window.addEventListener('mousemove', this._move);
    window.addEventListener('mouseup', this._up);
  };

  // Pierwszy prawdziwy ruch: uklad staje sie wlasny, zapamietaj stan wyjsciowy.
  GridEdit.prototype.prepare = function () {
    var g = this.g, m;
    this.api.begin();
    m = this.api.model();
    g.rect0 = copy(m.slots[g.i]);
    g.pan0 = copy(m.pans[g.i]);
    g.excess = m.places[g.i].excess || { x: 0, y: 0 };
    g.lines = Grid.guides(m.frame, m.slots.filter(function (s, k) { return k !== g.i; }), m.margin, m.gap);
    if (m.cells) {
      g.lines.x = g.lines.x.concat(m.cells.x);
      g.lines.y = g.lines.y.concat(m.cells.y);
    }
    g.snap = m.cells ? SNAP_CELLS : SNAP;
    this.box.classList.add('dragging');
    g.crop = m.crop;
    g.rect = this.box.getBoundingClientRect();
    g.scale = m.frame.w / g.rect.width;
    g.pending = false;
  };

  GridEdit.prototype.onMove = function (e) {
    var g = this.g, self = this;
    if (!g) return;
    if (g.x0 === null) { g.x0 = e.clientX; g.y0 = e.clientY; }
    if (!g.moved && Math.abs(e.clientX - g.x0) < MOVE_MIN && Math.abs(e.clientY - g.y0) < MOVE_MIN) return;
    if (g.pending) this.prepare();
    g.moved = true;
    g.last = { x: e.clientX, y: e.clientY, alt: e.altKey, shift: e.shiftKey };
    if (this.frameReq) return;
    this.frameReq = requestAnimationFrame(function () {
      self.frameReq = 0;
      self.apply();
    });
  };

  GridEdit.prototype.apply = function () {
    var g = this.g;
    if (!g || !g.last) return;
    var e = g.last, s = g.scale, tol = e.alt ? -1 : g.snap * s;
    var dx = (e.x - g.x0) * s, dy = (e.y - g.y0) * s, r;
    if (g.kind === 'move') {
      r = Grid.snapMove({ x: g.rect0.x + dx, y: g.rect0.y + dy, w: g.rect0.w, h: g.rect0.h }, g.lines, tol);
      this.api.setSlot(g.i, r.rect);
      this.lines = r.lines;
    } else if (g.kind === 'resize') {
      var p = { x: (e.x - g.rect.left) * s, y: (e.y - g.rect.top) * s };
      r = Grid.resize(g.rect0, g.corner, p, !g.crop || e.shift, g.lines, tol);
      this.api.setSlot(g.i, r.rect);
      this.lines = r.lines;
    } else {
      this.api.setPan(g.i, Grid.panBy(g.pan0, g.excess, dx, dy));
    }
    this.draw();
  };

  GridEdit.prototype.onUp = function () {
    var g = this.g;
    if (!g || g.carry) return;
    if (g.moved) { this.end(); return; }
    // Klik bez ruchu: pierwszy tylko zaznacza, na zaznaczonym podnosi pole.
    if (g.kind === 'move' && !g.was) { this.stop(); return; }
    this.carry();
  };

  GridEdit.prototype.carry = function () {
    var g = this.g;
    g.carry = true;
    g.moved = false;
    if (g.kind !== 'pan') g.x0 = null;       // pole rusza od miejsca kursora, bez skoku
    document.addEventListener('mousedown', this._drop, true);
    this.api.carrying(g.kind);
    this.draw();
  };

  // Drugi klik gdziekolwiek upuszcza pole i nie robi nic wiecej.
  GridEdit.prototype.onDrop = function (e) {
    e.preventDefault();
    e.stopPropagation();
    document.addEventListener('click', this._eatClick, true);
    setTimeout(function (f) { document.removeEventListener('click', f, true); }, 400, this._eatClick);
    this.end();
  };

  GridEdit.prototype.end = function () {
    var changed = this.g && !this.g.pending;
    if (this.g && this.g.last && changed) this.apply();
    this.stop();
    if (changed) this.api.commit();
  };

  // Esc: przywroc stan sprzed gestu. true = bylo co cofac.
  GridEdit.prototype.cancel = function () {
    var g = this.g;
    if (!g) return false;
    if (!g.pending) {
      this.api.setSlot(g.i, g.rect0);
      this.api.setPan(g.i, g.pan0);
    }
    this.stop();
    if (!g.pending) this.api.commit();
    return true;
  };

  GridEdit.prototype.stop = function () {
    var was = this.g;
    window.removeEventListener('mousemove', this._move);
    window.removeEventListener('mouseup', this._up);
    document.removeEventListener('mousedown', this._drop, true);
    if (this.frameReq) cancelAnimationFrame(this.frameReq);
    this.frameReq = 0;
    this.g = null;
    this.lines = null;
    if (this.box) this.box.classList.remove('dragging');
    if (was && was.carry) this.api.carrying(null);
    this.draw();
  };

  GridEdit.prototype.busy = function () { return !!this.g; };

  root.GridEdit = GridEdit;
})(this);
