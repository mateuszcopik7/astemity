/* Lista rozwijana z przelacznikami - wybor wielokrotny.
   Pierwszy wiersz "Wszystkie atrybuty" steruje reszta. Menu zostaje otwarte
   przy przelaczaniu, zamyka je klik obok, Esc albo ponowny klik w przycisk.

   Struktura wierszy powstaje tylko przy setItems. Przelaczenie zmienia same
   klasy, dzieki czemu galka przelacznika animuje sie zamiast przeskakiwac. */
(function (root) {
  'use strict';

  var CHEVRON = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" ' +
                'fill="none" stroke="currentColor" stroke-width="1.6" ' +
                'stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var SWITCH = '<span class="track"><span class="knob"></span></span>';

  function esc(t) {
    return String(t).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function MultiPicker(host, onChange) {
    var self = this;
    this.host = host;
    this.onChange = onChange || function () {};
    this.items = [];          // [{ value, label, short, meta }]
    this.all = true;          // tryb "wszystkie" - nowe atrybuty wchodza same
    this.picked = {};         // value -> true
    this.scope = null;        // tozsamosc klipu; zmiana = powrot do "wszystkie"
    this.active = -1;         // podswietlenie z klawiatury, -1 = brak, 0 = "wszystkie"
    this.placeholder = '';

    host.classList.add('dd');
    host.innerHTML =
      '<button type="button" class="dd-trigger" aria-haspopup="listbox" aria-expanded="false">' +
        '<span class="dd-label"></span><span class="dd-meta"></span>' +
        '<span class="dd-chev">' + CHEVRON + '</span>' +
      '</button>' +
      '<ul class="dd-menu" role="listbox" aria-multiselectable="true" tabindex="-1"></ul>';

    this.trigger = host.querySelector('.dd-trigger');
    this.menu = host.querySelector('.dd-menu');

    this.trigger.addEventListener('click', function () { self.toggleOpen(); });
    this.trigger.addEventListener('keydown', function (e) { self._key(e); });
    this.menu.addEventListener('keydown', function (e) { self._key(e); });

    // Przelaczenie na wcisniecie - reakcja bez czekania na puszczenie.
    // Zdarzenia myszy, nie pointer: w CEP (Chromium 99) pointerdown nie przychodzi.
    this.menu.addEventListener('mousedown', function (e) {
      var li = e.target.closest('li[data-i]');
      if (!li) return;
      e.preventDefault();
      self._toggleRow(Number(li.dataset.i));
    });
    this.menu.addEventListener('mousemove', function (e) {
      var li = e.target.closest('li[data-i]');
      if (li) self._highlight(Number(li.dataset.i));
    });

    document.addEventListener('mousedown', function (e) {
      if (self.isOpen() && !host.contains(e.target)) self.close();
    });

    this._build();
  }

  // --- stan ---
  MultiPicker.prototype.selected = function () {
    var self = this;
    return this.items
      .filter(function (it) { return self.all || self.picked[it.value]; })
      .map(function (it) { return it.value; });
  };

  MultiPicker.prototype.setItems = function (items, scope) {
    var self = this, keep = {};
    this.items = items;

    if (scope !== this.scope) this.all = true;     // inny klip - zaczynamy od wszystkiego
    this.scope = scope;

    items.forEach(function (it) { if (self.picked[it.value]) keep[it.value] = true; });
    this.picked = keep;

    this.trigger.disabled = !items.length;
    if (!items.length) this.close();
    this._build();
  };

  MultiPicker.prototype.setPlaceholder = function (text) {
    this.placeholder = text;
    this._sync();
  };

  MultiPicker.prototype._toggleRow = function (i) {
    var self = this;
    if (i === 0) {
      this.all = !this.all;
      this.picked = {};
      if (this.all) this.items.forEach(function (it) { self.picked[it.value] = true; });
    } else {
      var v = this.items[i - 1].value;
      if (this.all) {
        // wyjscie z trybu "wszystkie": zostaje wszystko poza kliknietym
        this.all = false;
        this.picked = {};
        this.items.forEach(function (it) { if (it.value !== v) self.picked[it.value] = true; });
      } else if (this.picked[v]) {
        delete this.picked[v];
      } else {
        this.picked[v] = true;
        if (this.items.every(function (it) { return self.picked[it.value]; })) this.all = true;
      }
    }
    this._highlight(i);
    this._sync();
    this.onChange(this.selected());
  };

  // --- otwieranie ---
  MultiPicker.prototype.isOpen = function () { return this.host.classList.contains('open'); };

  MultiPicker.prototype.open = function () {
    if (this.trigger.disabled || this.isOpen()) return;
    this.host.classList.add('open');
    this.trigger.setAttribute('aria-expanded', 'true');
    this.menu.focus({ preventScroll: true });
  };

  MultiPicker.prototype.close = function () {
    if (!this.isOpen()) return;
    this.host.classList.remove('open');
    this.trigger.setAttribute('aria-expanded', 'false');
    this._highlight(-1);
  };

  MultiPicker.prototype.toggleOpen = function () { this.isOpen() ? this.close() : this.open(); };

  MultiPicker.prototype._highlight = function (i) {
    this.active = i;
    [].forEach.call(this.menu.children, function (li, k) { li.classList.toggle('act', k === i); });
  };

  MultiPicker.prototype._key = function (e) {
    var n = this.items.length + 1;          // + wiersz "wszystkie"
    if (this.trigger.disabled) return;
    var open = this.isOpen();

    if (e.key === 'Escape') {
      if (open) { e.preventDefault(); this.close(); this.trigger.focus(); }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { this.open(); this._highlight(0); return; }
      var step = e.key === 'ArrowDown' ? 1 : -1;
      var i = this.active < 0 ? 0 : (this.active + step + n) % n;
      this._highlight(i);
      var li = this.menu.children[i];
      if (li) li.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) { this.open(); this._highlight(0); }
      else if (this.active >= 0) this._toggleRow(this.active);
    }
  };

  // --- rysowanie ---
  MultiPicker.prototype._build = function () {
    var rows = [{ label: 'Wszystkie atrybuty', meta: String(this.items.length), lead: true }]
      .concat(this.items);
    this.menu.innerHTML = this.items.length ? rows.map(function (it, k) {
      return '<li role="option" data-i="' + k + '" style="--i:' + Math.min(k, 8) + '"' +
             (it.lead ? ' class="lead"' : '') + '>' +
             '<span class="dd-text">' + esc(it.label) + '</span>' +
             (it.meta ? '<span class="dd-imeta">' + esc(it.meta) + '</span>' : '') +
             SWITCH + '</li>';
    }).join('') : '';
    this._sync();
  };

  MultiPicker.prototype._sync = function () {
    var self = this, sel = this.selected(), n = this.items.length;

    [].forEach.call(this.menu.children, function (li, k) {
      var on = k === 0 ? self.all : (self.all || !!self.picked[self.items[k - 1].value]);
      li.classList.toggle('on', on);
      li.setAttribute('aria-selected', String(on));
    });

    var label, meta = '';
    if (!n) label = this.placeholder;
    else if (this.all) { label = 'Wszystkie atrybuty'; meta = String(n); }
    else if (!sel.length) label = 'Nic nie wybrano';
    else {
      label = this.items
        .filter(function (it) { return sel.indexOf(it.value) >= 0; })
        .map(function (it) { return it.short || it.label; })
        .join(', ');
      meta = sel.length + '/' + n;
    }

    this.host.querySelector('.dd-label').textContent = label;
    this.host.querySelector('.dd-meta').textContent = meta;
    this.host.classList.toggle('empty', !n || !sel.length);
  };

  root.MultiPicker = MultiPicker;
})(this);
