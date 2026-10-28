/* Ekran Grid: elementy z zaznaczenia albo z plikow, propozycje ukladu
   (filtr typow), edycja w podgladzie (grid-edit.js), pola liczbowe,
   kadrowanie, presety w pliku i rozstawienie w Premiere
   (Pozycja + Skala, opcjonalnie Przyciecie). */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var esc = ExtrasUI.esc;
  var K = { gap: 'prtoolkit.gridGap', margin: 'prtoolkit.gridMargin', len: 'prtoolkit.gridLen',
            crop: 'prtoolkit.gridCrop', filter: 'prtoolkit.gridFilter', snap: 'prtoolkit.gridSnap' };
  // Siatka pomocnicza w podgladzie: kolumny x rzedy. '' = wylaczona.
  var SNAPS = ['', '2x2', '3x3', '4x4', '6x4'];
  var LIMITS = { gap: [0, 500], margin: [0, 500], len: [0.1, 600] };
  var UPSCALE = 100.5;          // powyzej 100% obraz traci ostrosc
  var PRESET_FILE = 'grid-presets.json';
  var FILTERS = ['all'].concat(Grid.TYPES, ['preset']);
  var FILTER_NAMES = { all: 'Wszystkie', preset: 'Presety' };

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function store(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {}
  }

  var state = {
    frame: null,
    items: [],                  // { kind: 'clip'|'file', key, id|path, name, w, h, par, still }
    opts: { gap: load(K.gap, 24), margin: load(K.margin, 48), crop: !!load(K.crop, false) },
    filter: FILTERS.indexOf(load(K.filter, 'all')) >= 0 ? load(K.filter, 'all') : 'all',
    all: [],                    // wszystkie uklady (Grid.analyze), filtr wybiera z nich
    key: null,                  // wybrany: klucz ukladu, 'custom' albo 'p:<nazwa>#<liczba>'
    custom: null,               // { slots, back } - uklad po recznej edycji
    pans: {},                   // item.key -> { x, y } przesuniecie kadru
    presets: [], presetError: null,
    snap: SNAPS.indexOf(load(K.snap, '3x3')) >= 0 ? load(K.snap, '3x3') : '3x3',
    sel: -1, swapFrom: -1, busy: false,
    spread: { x: 0, y: 0 }      // jednorazowy dodatkowy odstep (px sekwencji), nie trafia do presetu
  };

  function say(msg, kind) { ExtrasUI.say('statusGrid', msg, kind); }
  function dump(label, v) { el('grDump').textContent = label + '\n' + JSON.stringify(v, null, 1); }
  function round(v, d) { var f = Math.pow(10, d); return Math.round(v * f) / f; }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }

  // ---------------------------------------------------------------
  // Presety (plik w katalogu uzytkownika, jak sets.json)
  // ---------------------------------------------------------------
  /* Do 2026-09-18 plik lezal obok index.html. install.bat robi robocopy /E
     i przy aktualizacji na Windowsie by go nadpisal - dlatego katalog
     uzytkownika. Stary plik czytamy, dopoki nie powstanie nowy. */
  function presetPath() { return CEP.configDir() + '/' + PRESET_FILE; }
  function oldPresetPath() { return CEP.extensionPath() + '/' + PRESET_FILE; }
  function presetKey(p) { return 'p:' + p.name + '#' + p.count; }

  function readPresets() {
    var path, req = CEP.node(), c = window.cep && window.cep.fs, txt, r, data, list;
    try {
      path = presetPath();
      if (!CEP.fileExists(path) && CEP.fileExists(oldPresetPath())) path = oldPresetPath();
    } catch (e) { return { list: [], error: 'Nie znam folderu ustawien.' }; }
    try {
      if (req) {
        if (!req('fs').existsSync(path)) return { list: [] };
        txt = req('fs').readFileSync(path, 'utf8');
      } else if (c) {
        r = c.readFile(path);
        if (r.err === 3) return { list: [] };            // ERR_NOT_FOUND
        if (r.err) return { list: [], error: 'Nie udalo sie odczytac presetow (cep.fs ' + r.err + ').' };
        txt = r.data;
      } else {
        return { list: [], error: 'Brak dostepu do plikow - ' + CEP.restartHint() + '.' };
      }
      data = JSON.parse(txt);
      list = ((data && data.presets) || []).filter(Grid.validPreset);
      return { list: list, dropped: ((data && data.presets) || []).length - list.length };
    } catch (e) {
      return { list: [], error: 'Plik presetow jest uszkodzony (' + e.message + '). Popraw albo usun ' + PRESET_FILE + '.' };
    }
  }

  function writePresets(list) {
    var path = presetPath(), req = CEP.node(), c = window.cep && window.cep.fs, r;
    var txt = JSON.stringify({ version: 1, presets: list }, null, 2) + '\n';
    CEP.makeDir(CEP.configDir());
    if (req) {
      // Najpierw plik tymczasowy - przerwany zapis nie niszczy presetow.
      req('fs').writeFileSync(path + '.tmp', txt, 'utf8');
      req('fs').renameSync(path + '.tmp', path);
      return;
    }
    if (!c) throw 'Brak dostepu do plikow - ' + CEP.restartHint() + '.';
    r = c.writeFile(path, txt);
    if (r.err) throw 'Nie udalo sie zapisac presetow (cep.fs ' + r.err + ').';
  }

  function loadPresets() {
    var r = readPresets();
    state.presets = r.list;
    state.presetError = r.error || null;
    if (r.error) say(r.error, 'err');
    else if (r.dropped) say('Pominieto ' + r.dropped + ' uszkodzonych presetow w ' + PRESET_FILE + '.', 'err');
  }

  function matchingPresets() {
    return state.presets.filter(function (p) { return p.count === state.items.length; });
  }

  function presetLayout(p) {
    return { key: presetKey(p), type: 'preset', label: p.name, preset: p,
             slots: Grid.fromPreset(p, state.frame) };
  }

  // ---------------------------------------------------------------
  // Uklad wybrany i rozmieszczenie
  // ---------------------------------------------------------------
  /* Wybrany uklad z dolozonym jednorazowym odstepem. Reczna zmiana pola
     i zapis presetu wpisuja odstep w pola i zeruja suwaki (bez podwojenia). */
  function current() {
    var l = base();
    if (!l || (!state.spread.x && !state.spread.y)) return l;
    var c = {}, k;
    for (k in l) c[k] = l[k];
    c.slots = Grid.spread(l.slots, state.frame, state.opts.margin, state.spread.x, state.spread.y);
    return c;
  }

  function base() {
    var k = state.key;
    if (!k || !state.frame || !state.items.length) return null;
    if (k === 'custom') return state.custom && { key: k, type: 'custom', label: 'Wlasny', slots: state.custom.slots };
    if (k.slice(0, 2) === 'p:') {
      var p = matchingPresets().filter(function (x) { return presetKey(x) === k; })[0];
      return p ? presetLayout(p) : null;
    }
    return state.all.filter(function (l) { return l.key === k; })[0] ||
           Grid.layout(state.items, state.frame, state.opts, k);
  }

  function pan(it) { return state.pans[it.key] || { x: 0, y: 0 }; }

  function cells() {
    if (!state.snap || !state.frame) return null;
    var n = state.snap.split('x').map(Number);
    return Grid.cells(state.frame, state.opts.margin, state.opts.gap, n[0], n[1]);
  }

  function placesFor(l, crop) {
    return state.items.map(function (it, i) { return Grid.place(it, l.slots[i], crop, pan(it)); });
  }

  function places() {
    var l = current();
    return l ? placesFor(l, state.opts.crop) : [];
  }

  function visible() {
    var list = state.filter === 'preset' ? [] : Grid.pick(state.all, state.filter);
    var mine = state.filter === 'all' || state.filter === 'preset' ? matchingPresets().map(presetLayout) : [];
    if (state.custom && (state.filter === 'all' || state.key === 'custom')) {
      mine.unshift({ key: 'custom', type: 'custom', label: 'Wlasny', slots: state.custom.slots });
    }
    return mine.concat(list);
  }

  function recompute() {
    state.swapFrom = -1;
    if (!state.frame || !state.items.length) {
      state.all = [];
      state.custom = null;
      state.key = null;
    } else {
      state.all = Grid.analyze(state.items, state.frame, state.opts);
      if (state.custom && state.custom.slots.length !== state.items.length) state.custom = null;
      if (!current()) {
        var first = visible()[0] || state.all[0];
        state.key = first ? first.key : null;
      }
    }
    if (state.sel >= state.items.length) state.sel = -1;
    render();
  }

  // ---------------------------------------------------------------
  // Widok
  // ---------------------------------------------------------------
  // Miniatura: ramka w proporcjach sekwencji, pola w procentach.
  function thumbBox(l) {
    var f = state.frame, box = document.createElement('div');
    var crop = l.preset ? l.preset.crop : state.opts.crop;
    box.className = 'grFrame';
    box.style.width = 'min(100%, calc(3.25rem * ' + (f.w / f.h) + '))';
    box.style.aspectRatio = f.w + ' / ' + f.h;
    placesFor(l, crop).forEach(function (p, i) {
      var c = document.createElement('div'), q = p.rect;
      c.className = 'grCell';
      c.style.left = (q.x / f.w * 100) + '%';
      c.style.top = (q.y / f.h * 100) + '%';
      c.style.width = (q.w / f.w * 100) + '%';
      c.style.height = (q.h / f.h * 100) + '%';
      c.textContent = i + 1;
      box.appendChild(c);
    });
    return box;
  }

  function renderFilter() {
    var box = el('grTypes'), n = Grid.counts(state.all);
    n.all = 1;
    n.preset = matchingPresets().length;
    box.innerHTML = '';
    FILTERS.forEach(function (f) {
      if (!n[f] && f !== state.filter) return;
      var b = document.createElement('button');
      b.className = f === state.filter ? 'on' : '';
      b.textContent = FILTER_NAMES[f] || Grid.NAMES[f];
      if (f !== 'all') {
        var i = document.createElement('i');
        i.textContent = n[f];
        b.appendChild(i);
      }
      b.onclick = function () {
        state.filter = f;
        store(K.filter, f);
        renderFilter();
        renderLayouts();
      };
      box.appendChild(b);
    });
  }

  function renderLayouts() {
    var box = el('grLayouts'), list = visible();
    box.innerHTML = '';
    if (!list.length) {
      box.innerHTML = '<p class="hint">' + (state.filter === 'preset'
        ? 'Brak presetow na ' + state.items.length + ' el. Uloz uklad i kliknij Zapisz jako preset.'
        : 'Brak ukladow tego typu dla tych elementow.') + '</p>';
      return;
    }
    list.forEach(function (l) {
      var b = document.createElement('button');
      b.className = 'grThumb' + (l.key === state.key ? ' on' : '') + (l.preset ? ' mine' : '');
      if (l.score !== undefined) b.title = 'Wypelnienie kadru ' + Math.round(l.score * 100) + ' pkt';
      b.appendChild(thumbBox(l));
      var s = document.createElement('span');
      s.textContent = l.label;
      b.appendChild(s);
      b.onclick = function () { choose(l); };
      if (l.preset) {
        var d = document.createElement('span');
        d.className = 'grThumbDel';
        d.textContent = '×';
        d.title = 'Usun preset';
        d.onclick = function (e) {
          e.stopPropagation();
          removePreset(l.preset, b);
        };
        b.appendChild(d);
      }
      box.appendChild(b);
    });
  }

  function choose(l) {
    if (l.key !== 'custom' && state.key === 'custom') state.custom.back = null;
    state.key = l.key;
    state.swapFrom = -1;
    if (l.preset) {
      // Preset niesie wlasne kadrowanie i przesuniecia kadru.
      state.opts.crop = l.preset.crop;
      el('grCrop').checked = l.preset.crop;
      store(K.crop, l.preset.crop);
      state.items.forEach(function (it, i) { state.pans[it.key] = copy(l.preset.pans[i] || { x: 0, y: 0 }); });
    }
    render();
  }

  function titles(pl) {
    return state.items.map(function (it, i) {
      var p = pl[i], t = (i + 1) + '. ' + it.name + ' · ' + round(p.scale, 1) + '%';
      if (p.crop) t += ' · kadr L' + round(p.crop.l, 1) + ' G' + round(p.crop.t, 1) + ' P' + round(p.crop.r, 1) + ' D' + round(p.crop.b, 1);
      return t;
    });
  }

  function renderNotes(pl) {
    var notes = [];
    pl.forEach(function (p, i) {
      if (p.scale > UPSCALE) notes.push((i + 1) + '. ' + state.items[i].name + ' powiekszony do ' + Math.round(p.scale) + '% - moze byc nieostry');
    });
    el('grNotes').innerHTML = notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');
  }

  function renderSnap() {
    var box = el('grSnap');
    box.innerHTML = '';
    SNAPS.forEach(function (v) {
      var b = document.createElement('button');
      b.className = v === state.snap ? 'on' : '';
      b.textContent = v ? v.replace('x', '×') : 'Wyl.';
      b.title = v ? 'Siatka ' + v.replace('x', ' kolumn x ') + ' rzedow - pola przyciagaja sie do komorek' : 'Bez siatki';
      b.onclick = function () {
        state.snap = v;
        store(K.snap, v);
        edit.render();
        renderSnap();
      };
      box.appendChild(b);
    });
    el('grFit').hidden = !state.snap || !current();
  }

  /* Wszystkie pola na komorki siatki naraz - szybki start recznego ukladu.
     Bez kadrowania pole to komorki, element miesci sie w nich w proporcjach. */
  function fitAll() {
    var c = cells();
    if (!c || !current()) return;
    begin();
    state.custom.slots = state.custom.slots.map(function (r) { return Grid.fitCells(r, c); });
    edit.draw();
    api.commit();
    say('Pola dopasowane do siatki ' + state.snap.replace('x', '×') + '. Przeciagnij, zeby zmienic, Alt wylacza przyciaganie.', 'ok');
  }

  // Pola liczbowe zaznaczonego elementu. X, Y = srodek pola w px sekwencji.
  function renderInspector() {
    var i = state.sel, box = el('grInspect'), l = current();
    box.hidden = i < 0 || !l;
    if (box.hidden) return;
    var it = state.items[i], p = placesFor(l, state.opts.crop)[i], r = p.rect, crop = state.opts.crop;
    el('grInsNum').textContent = i + 1;
    el('grInsName').textContent = it.name;
    var set = function (id, v) { if (document.activeElement !== el(id)) el(id).value = v; };
    set('grX', round(r.x + r.w / 2, 1));
    set('grY', round(r.y + r.h / 2, 1));
    set('grScale', round(p.scale, 2));
    set('grW', round(r.w, 1));
    set('grH', round(r.h, 1));
    el('grScaleRow').hidden = crop;
    el('grWRow').hidden = !crop;
    el('grHRow').hidden = !crop;
    el('grPan').hidden = !crop;
    el('grPanReset').hidden = !crop || (!pan(it).x && !pan(it).y);
    el('grSwap').classList.toggle('on', state.swapFrom >= 0);
    el('grSwap').textContent = state.swapFrom >= 0 ? 'Kliknij pole... (Esc)' : 'Zamien z...';
  }

  function renderItems() {
    var list = el('grItems');
    list.innerHTML = state.items.map(function (it, i) {
      var size = it.w + '×' + it.h + (it.par && it.par !== 1 ? ' (' + it.par + ')' : '');
      return '<li class="' + (i === state.sel ? 'sel' : '') + '" data-i="' + i + '" draggable="true" title="Przeciagnij, zeby zmienic kolejnosc">' +
        '<b class="grNum">' + (i + 1) + '</b>' +
        '<span class="name">' + esc(it.name) + '</span>' +
        '<span class="meta">' + size + ' · ' + (it.kind === 'clip' ? 'na osi' : 'plik') + '</span>' +
        '<button class="grMove" data-i="' + i + '" data-to="' + (i - 1) + '" title="W gore" aria-label="W gore"' + (i ? '' : ' disabled') + '>↑</button>' +
        '<button class="grMove" data-i="' + i + '" data-to="' + (i + 1) + '" title="W dol" aria-label="W dol"' + (i < state.items.length - 1 ? '' : ' disabled') + '>↓</button>' +
        '<button class="grDel" data-i="' + i + '" title="Usun z gridu" aria-label="Usun">×</button></li>';
    }).join('');
    [].forEach.call(list.querySelectorAll('li'), function (li) {
      li.onclick = function () { select(Number(li.dataset.i)); };
    });
    [].forEach.call(list.querySelectorAll('.grMove'), function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        reorder(Number(b.dataset.i), Number(b.dataset.to));
      };
    });
    [].forEach.call(list.querySelectorAll('.grDel'), function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var i = Number(b.dataset.i);
        state.items.splice(i, 1);
        if (state.sel === i) state.sel = -1;
        else if (state.sel > i) state.sel--;
        recompute();
      };
    });
    el('grEmpty').hidden = state.items.length > 0;
    el('grListFoot').hidden = !state.items.length;
  }

  // Lekkie odswiezenie po zmianie zaznaczenia albo w trakcie gestu.
  function refreshStage() {
    edit.draw();
    renderInspector();
    [].forEach.call(el('grItems').children, function (li, i) { li.classList.toggle('sel', i === state.sel); });
  }

  function render() {
    var f = state.frame, l = current();
    el('grFrameInfo').textContent = f ? f.w + '×' + f.h : 'brak sekwencji';
    renderItems();
    el('grPreview').hidden = !l && !state.all.length;
    renderFilter();
    renderLayouts();
    edit.render();
    renderInspector();
    renderNotes(l ? places() : []);
    el('grRevert').hidden = !(state.key === 'custom' && state.custom && state.custom.back);
    renderSnap();
    el('grSaveRow').hidden = !l;
    el('grApply').disabled = !l || state.busy;
  }

  // ---------------------------------------------------------------
  // Edycja (wolana przez grid-edit.js i pola liczbowe)
  // ---------------------------------------------------------------
  function select(i) {
    state.sel = i;
    state.swapFrom = -1;
    refreshStage();
  }

  function swap(i, j) {
    state.swapFrom = -1;
    if (i === j) { refreshStage(); return; }
    // Wlasny uklad i preset: pola zostaja, zamieniaja sie elementy.
    // Propozycja: uklad przeliczany dla nowej kolejnosci.
    state.items = Grid.swap(state.items, i, j);
    state.sel = j;
    recompute();
  }

  // Zmiana kolejnosci na liscie: pola ukladu zostaja, elementy zmieniaja pola.
  // Propozycja liczy pola z proporcji elementow, wiec najpierw staje sie wlasnym ukladem.
  function reorder(from, to) {
    if (from === to || to < 0 || to >= state.items.length) return;
    var l = current();
    if (l && l.type !== 'custom' && l.type !== 'preset') {
      state.custom = { slots: copy(l.slots), back: state.key };
      state.key = 'custom';
    }
    state.items = Grid.move(state.items, from, to);
    state.sel = to;
    recompute();
  }

  // Przed pierwsza zmiana uklad staje sie wlasny. Bez kadrowania pole = widoczny element.
  function begin() {
    var l = current(), pl = places();
    if (!l) return;
    if (state.key !== 'custom') {
      state.custom = { slots: [], back: state.key };
      state.key = 'custom';
    }
    state.custom.slots = state.opts.crop ? copy(l.slots) : pl.map(function (p) { return copy(p.rect); });
    if (state.spread.x || state.spread.y) setSpread(0, 0, true);
  }

  var api = {
    model: function () {
      var l = current();
      if (!l) return null;
      var pl = places();
      return {
        frame: state.frame, slots: l.slots, places: pl,
        pans: state.items.map(pan), crop: state.opts.crop,
        sel: state.sel, swapFrom: state.swapFrom,
        margin: state.opts.margin, gap: state.opts.gap, cells: cells(),
        up: pl.map(function (p) { return p.scale > UPSCALE; }), titles: titles(pl)
      };
    },
    select: select,
    swap: swap,
    begin: begin,
    setSlot: function (i, r) { state.custom.slots[i] = copy(r); renderInspector(); },
    setPan: function (i, p) { state.pans[state.items[i].key] = copy(p); },
    commit: function () {
      renderLayouts();
      renderInspector();
      renderNotes(places());
      el('grRevert').hidden = !(state.custom && state.custom.back);
    },
    carrying: function (kind) {
      el('grStageHint').textContent = !kind ? HINT
        : kind === 'pan' ? 'Ruszaj myszka, aby przesunac obraz w polu. Klik konczy, Esc cofa.'
        : 'Pole podaza za kursorem. Klik upuszcza, Esc cofa, Alt wylacza przyciaganie.';
      el('grStageHint').classList.toggle('on', !!kind);
    }
  };

  var HINT = 'Klik zaznacza, drugi klik podnosi pole (albo przeciagnij). Narozniki skaluja. ' +
             'Strzalki przesuwaja o 1 px, z Shift o 10.';
  var edit = new GridEdit(el('grStage'), api);

  // Zmiana z pola liczbowego albo strzalek: wlasny uklad, jedna zmiana.
  function editSlot(fn) {
    var i = state.sel;
    if (i < 0 || !current()) return;
    begin();
    var r = fn(copy(state.custom.slots[i]), places()[i]);
    if (!r) { renderInspector(); return; }
    r.w = Math.max(Grid.MIN, r.w);
    r.h = Math.max(Grid.MIN, r.h);
    state.custom.slots[i] = r;
    edit.draw();
    api.commit();
  }

  function bindField(id, lim, fn) {
    var input = el(id);
    input.onchange = function () {
      var v = Number(String(input.value).replace(',', '.'));
      if (!isFinite(v) || v < lim[0] || v > lim[1]) {
        say('Wartosc od ' + lim[0] + ' do ' + lim[1] + '.', 'err');
        renderInspector();
        return;
      }
      editSlot(function (r, p) { return fn(r, v, p); });
    };
    input.onkeydown = function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') this.blur();
      if (e.key === 'Escape') { this.blur(); renderInspector(); }
    };
  }

  bindField('grX', [-20000, 20000], function (r, v) { r.x = v - r.w / 2; return r; });
  bindField('grY', [-20000, 20000], function (r, v) { r.y = v - r.h / 2; return r; });
  bindField('grScale', [0.1, 10000], function (r, v, p) { return Grid.scaleAround(r, v / p.scale); });
  bindField('grW', [Grid.MIN, 20000], function (r, v) { r.x += (r.w - v) / 2; r.w = v; return r; });
  bindField('grH', [Grid.MIN, 20000], function (r, v) { r.y += (r.h - v) / 2; r.h = v; return r; });

  el('grSwap').onclick = function () {
    if (state.sel < 0) return;
    state.swapFrom = state.swapFrom >= 0 ? -1 : state.sel;
    refreshStage();
  };
  el('grPan').onclick = function () { if (state.sel >= 0) edit.pan(state.sel); };
  el('grPanReset').onclick = function () {
    if (state.sel < 0) return;
    begin();
    state.pans[state.items[state.sel].key] = { x: 0, y: 0 };
    edit.draw();
    api.commit();
  };
  el('grInsClose').onclick = function () { select(-1); };
  el('grFit').onclick = fitAll;
  el('grRevert').onclick = function () {
    if (!state.custom || !state.custom.back) return;
    state.key = state.custom.back;
    state.custom = null;
    recompute();
    say('Wrocono do propozycji.');
  };

  el('grCrop').checked = state.opts.crop;
  el('grCrop').onchange = function () {
    state.opts.crop = this.checked;
    store(K.crop, state.opts.crop);
    recompute();
    say(state.opts.crop ? 'Kadrowanie wlaczone: elementy wypelniaja pola (efekt Przyciecie).'
                        : 'Kadrowanie wylaczone: elementy w pelnych proporcjach.');
  };

  // ---------------------------------------------------------------
  // Zapis i usuwanie presetow
  // ---------------------------------------------------------------
  function openSave(open) {
    el('grSaveForm').hidden = !open;
    el('grSaveOpen').hidden = open;
    if (open) {
      var l = current();
      el('grSaveName').value = l && l.type !== 'custom' ? l.label : '';
      el('grSaveName').focus();
      el('grSaveName').select();
    }
  }

  function savePreset() {
    var name = el('grSaveName').value.trim(), l = current();
    if (!l) return;
    if (!name) { say('Wpisz nazwe presetu.', 'err'); return; }
    if (state.presetError) { say('Nie zapisuje - ' + state.presetError, 'err'); return; }
    var p = Grid.toPreset(name, state.frame, placesFor(l, state.opts.crop).map(function (x, i) {
      return state.opts.crop ? l.slots[i] : x.rect;
    }), state.items.map(pan), state.opts.crop);
    var list = state.presets.filter(function (x) { return presetKey(x) !== presetKey(p); });
    var replaced = list.length < state.presets.length;
    list.push(p);
    try { writePresets(list); } catch (e) { say(String(e.message || e), 'err'); return; }
    state.presets = list;
    state.key = presetKey(p);
    state.custom = null;
    setSpread(0, 0, true);                       // odstep jest juz w polach presetu
    openSave(false);
    render();
    say((replaced ? 'Nadpisano preset "' : 'Zapisano preset "') + name + '" (' + p.count + ' el.) w ' + PRESET_FILE + '.', 'ok');
  }

  // Dwa klikniecia: pierwsze pyta, drugie usuwa.
  function removePreset(p, thumb) {
    if (!thumb.classList.contains('confirm')) {
      thumb.classList.add('confirm');
      say('Kliknij × jeszcze raz, aby usunac preset "' + p.name + '".');
      setTimeout(function () { thumb.classList.remove('confirm'); }, 3000);
      return;
    }
    var list = state.presets.filter(function (x) { return x !== p; });
    try { writePresets(list); } catch (e) { say(String(e.message || e), 'err'); return; }
    if (state.key === presetKey(p)) {
      // Uklad zostaje na ekranie jako wlasny - usuniecie presetu nie zmienia podgladu.
      state.custom = { slots: Grid.fromPreset(p, state.frame), back: null };
      state.key = 'custom';
    }
    state.presets = list;
    render();
    say('Usunieto preset "' + p.name + '".', 'ok');
  }

  el('grSaveOpen').onclick = function () { openSave(true); };
  el('grSaveCancel').onclick = function () { openSave(false); };
  el('grSaveOk').onclick = savePreset;
  el('grSaveName').onkeydown = function (e) {
    e.stopPropagation();
    if (e.key === 'Enter') savePreset();
    if (e.key === 'Escape') openSave(false);
  };

  // ---------------------------------------------------------------
  // Dodawanie elementow
  // ---------------------------------------------------------------
  function add(entries, kind) {
    var have = {}, added = 0, skipped = [];
    state.items.forEach(function (it) { have[it.key] = true; });
    entries.forEach(function (e) {
      var key = kind === 'clip' ? 'c:' + e.id : 'f:' + e.path;
      if (have[key]) return;
      if (!(e.w > 0 && e.h > 0)) { skipped.push(e.name + ' (nieznany rozmiar)'); return; }
      if (state.items.length >= Grid.MAX) { skipped.push(e.name + ' (limit ' + Grid.MAX + ')'); return; }
      state.items.push({ kind: kind, key: key, id: e.id, path: e.path, name: e.name,
                         w: e.w, h: e.h, par: e.par || 1, still: !!e.still });
      have[key] = true;
      added++;
    });
    recompute();
    var msg = added ? 'Dodano ' + added + ' · razem ' + state.items.length
      : skipped.length ? 'Nic nie dodano.' : 'Te elementy juz sa na liscie.';
    if (skipped.length) msg += '\nPominiete: ' + skipped.join(', ');
    say(msg, skipped.length || !added ? 'err' : 'ok');
  }

  function busy(btn, work) {
    if (state.busy) return;
    state.busy = true;
    if (btn) btn.classList.add('busy');
    el('grApply').disabled = true;
    work().catch(function (e) { say(String(e), 'err'); }).then(function () {
      state.busy = false;
      if (btn) btn.classList.remove('busy');
      el('grApply').disabled = !current();
    });
  }

  function importFiles(paths) {
    if (!paths.length) return Promise.resolve();
    say('Importuje ' + paths.length + '...');
    return CEP.call('ptGridImport(' + JSON.stringify(JSON.stringify(paths)) + ')').then(function (r) {
      dump('ptGridImport', r);
      if (!r.ok) throw r.error;
      add(r.files, 'file');
    });
  }

  function fromSelection() {
    busy(el('grFromSel'), function () {
      return CEP.call('ptGridSelection()').then(function (r) {
        dump('ptGridSelection', r);
        if (!r.ok) throw r.error;
        state.frame = r.frame;
        if (!r.clips.length) throw 'Zaznacz klipy na torach wideo.';
        add(r.clips, 'clip');
      });
    });
  }

  /* Uklad z osi: klipy ulozone recznie w Premiere staja sie lista elementow,
     a ich obecne pola - ukladem wlasnym. Potem wystarczy nazwa i Zapisz. */
  function fromLayout() {
    busy(el('grFromLayout'), function () {
      return CEP.call('ptGridLayout()').then(function (r) {
        dump('ptGridLayout', r);
        if (!r.ok) throw r.error;
        if (!r.clips.length) throw 'Zaznacz na osi klipy ulozone w kadrze.';
        var got = [], skipped = [], notes = [], crop = false;
        r.clips.slice(0, Grid.MAX).forEach(function (c) {
          if (!(c.w > 0 && c.h > 0)) { skipped.push(c.name + ' (nieznany rozmiar)'); return; }
          if (c.error) { skipped.push(c.name + ' (' + c.error + ')'); return; }
          var p = Grid.fromPose(c, c.pose, r.frame);
          if (p.error) { skipped.push(c.name + ' (' + p.error + ')'); return; }
          if (p.cropped) crop = true;
          got.push({ clip: c, pose: p });
          (c.notes || []).concat(p.notes).forEach(function (n) {
            var t = c.name + ': ' + n;
            if (notes.indexOf(t) < 0) notes.push(t);
          });
        });
        if (r.clips.length > Grid.MAX) skipped.push((r.clips.length - Grid.MAX) + ' ponad limit ' + Grid.MAX);
        if (!got.length) throw 'Nic nie wczytano.\nPominiete: ' + skipped.join(', ');
        var order = Grid.readingOrder(got.map(function (g) { return g.pose.slot; }));
        got = order.map(function (i) { return got[i]; });

        state.frame = r.frame;
        state.items = got.map(function (g) {
          var c = g.clip;
          return { kind: 'clip', key: 'c:' + c.id, id: c.id, name: c.name, w: c.w, h: c.h, par: c.par || 1, still: false };
        });
        state.pans = {};
        got.forEach(function (g, i) { state.pans[state.items[i].key] = g.pose.pan; });
        state.opts.crop = crop;
        el('grCrop').checked = crop;
        store(K.crop, crop);
        state.custom = { slots: got.map(function (g) { return g.pose.slot; }), back: null };
        state.key = 'custom';
        state.sel = -1;
        recompute();
        openSave(true);
        var msg = 'Wczytano uklad ' + got.length + ' el. z osi' + (crop ? ' (z kadrowaniem)' : '') +
                  '. Wpisz nazwe i kliknij Zapisz.';
        if (skipped.length) msg += '\nPominiete: ' + skipped.join(', ');
        if (notes.length) msg += '\n' + notes.join('\n');
        say(msg, skipped.length ? 'err' : notes.length ? '' : 'ok');
      });
    });
  }

  function fromClipboard() {
    busy(el('grFromClip'), function () {
      say('Czytam schowek...');
      return CEP.call('ptImportDir()').then(function (d) {
        if (!d.ok) throw d.error;
        return ExtrasUI.readClipboard(d.dir);
      }).then(function (clip) {
        dump('schowek', clip);
        if (clip.error) throw clip.error;
        if (!clip.files || !clip.files.length) throw 'Schowek pusty: skopiuj pliki w ' + copyHint() + '.';
        return importFiles(clip.files);
      });
    });
  }

  function fromDialog() {
    var fs = window.cep && window.cep.fs;
    if (!fs) { say('Brak okna wyboru plikow - uzyj schowka.', 'err'); return; }
    var r = fs.showOpenDialog(true, false, 'Pliki do gridu', '');
    if (!r || r.err || !r.data || !r.data.length) return;
    busy(el('grFromDlg'), function () { return importFiles([].slice.call(r.data)); });
  }

  function copyHint() {
    return CEP.isWin() ? 'Eksploratorze (Ctrl+C)' : 'Finderze (Cmd+C)';
  }

  // Finder -> panel. CEP nie zawsze podaje sciezki - wtedy podpowiedz.
  function dropPaths(dt) {
    var out = [];
    [].forEach.call(dt.files || [], function (f) { if (f.path) out.push(f.path); });
    if (!out.length) {
      String(dt.getData('text/uri-list') || '').split(/\r?\n/).forEach(function (u) {
        if (/^file:\/\//.test(u)) out.push(decodeURIComponent(u.replace(/^file:\/\/(localhost)?/, '')));
      });
    }
    return out;
  }

  function onDrop(e) {
    e.preventDefault();
    el('screenGrid').classList.remove('dropping');
    if (rowDrag >= 0) return;
    if (el('screenGrid').hidden) return;
    var paths = dropPaths(e.dataTransfer);
    if (!paths.length) {
      dump('upuszczone', { types: [].slice.call(e.dataTransfer.types || []),
                           files: [].map.call(e.dataTransfer.files || [], function (f) { return f.name; }) });
      say('Premiere nie podal sciezek plikow. Skopiuj je w ' + copyHint() + ' i kliknij Ze schowka.', 'err');
      return;
    }
    busy(null, function () { return importFiles(paths); });
  }

  // ---------------------------------------------------------------
  // Opcje
  // ---------------------------------------------------------------
  function readNum(id, lim) {
    var v = Number(String(el(id).value).replace(',', '.'));
    return isFinite(v) && v >= lim[0] && v <= lim[1] ? v : null;
  }

  function bindOpt(id, name, key, unit) {
    var input = el(id), lim = LIMITS[name];
    input.value = name === 'len' ? load(key, 3) : state.opts[name];
    input.onchange = function () {
      var v = readNum(id, lim);
      if (v === null) {
        say('Wartosc od ' + lim[0] + ' do ' + lim[1] + ' ' + unit + '.', 'err');
        input.value = name === 'len' ? load(key, 3) : state.opts[name];
        return;
      }
      store(key, v);
      if (name !== 'len') { state.opts[name] = v; recompute(); }
    };
    input.onkeydown = function (e) { if (e.key === 'Enter') this.blur(); };
  }

  // ---------------------------------------------------------------
  // Jednorazowy odstep (suwaki)
  // ---------------------------------------------------------------
  var spreadFrame = 0;
  function showSpread() {
    var f = function (v) { return (v > 0 ? '+' : '') + v + ' px'; };
    el('grSpreadXVal').textContent = f(state.spread.x);
    el('grSpreadYVal').textContent = f(state.spread.y);
    el('grSpreadReset').hidden = !state.spread.x && !state.spread.y;
  }

  // quiet = bez przerysowania (wolajacy i tak rysuje)
  function setSpread(x, y, quiet) {
    state.spread = { x: x, y: y };
    el('grSpreadX').value = x;
    el('grSpreadY').value = y;
    showSpread();
    if (quiet) return;
    // Raz na klatke: suwak w ruchu daje dziesiatki zdarzen na sekunde.
    if (spreadFrame) return;
    spreadFrame = requestAnimationFrame(function () {
      spreadFrame = 0;
      edit.render();
      renderInspector();
      renderNotes(current() ? places() : []);
    });
  }

  // Zakres suwakow wg rozmiaru sekwencji: w poziomie do 1/5 szerokosci, w pionie do 1/5 wysokosci.
  function spreadRange() {
    var f = state.frame;
    if (!f) return;
    el('grSpreadX').min = -Math.round(f.w / 10); el('grSpreadX').max = Math.round(f.w / 5);
    el('grSpreadY').min = -Math.round(f.h / 10); el('grSpreadY').max = Math.round(f.h / 5);
  }

  ['X', 'Y'].forEach(function (a) {
    var input = el('grSpread' + a);
    var set = function (v) {
      v = Math.max(Number(input.min), Math.min(Number(input.max), Math.round(v)));
      if (a === 'X') setSpread(v, state.spread.y); else setSpread(state.spread.x, v);
    };
    input.oninput = function () { set(Number(input.value)); };
    // Kolko: Premiere opoznia ruch myszy przy wcisnietym przycisku, kolko przychodzi od razu.
    input.addEventListener('wheel', function (e) {
      e.preventDefault();
      set(Number(input.value) + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 20 : 4));
    }, { passive: false });
    input.ondblclick = function () { set(0); };
  });
  el('grSpreadReset').onclick = function () { setSpread(0, 0); };

  // ---------------------------------------------------------------
  // Rozstawienie
  // ---------------------------------------------------------------
  function cropOut(c) {
    return c && { l: round(c.l, 3), t: round(c.t, 3), r: round(c.r, 3), b: round(c.b, 3) };
  }

  function apply() {
    var l = current();
    if (!l || state.busy) return;
    var len = readNum('grLen', LIMITS.len), pl = places(), label = l.label;
    var plan = {
      frame: { w: state.frame.w, h: state.frame.h },
      stillSec: len || 3,
      crop: state.opts.crop,
      items: state.items.map(function (it, i) {
        var m = pl[i];
        var p = { name: it.name, w: it.w, h: it.h, x: round(m.x, 2), y: round(m.y, 2),
                  scale: round(m.scale, 3), crop: cropOut(m.crop) };
        if (it.kind === 'clip') p.clip = it.id; else p.path = it.path;
        return p;
      })
    };
    busy(el('grApply'), function () {
      say('Rozstawiam ' + plan.items.length + '...');
      return CEP.call('ptGridApply(' + JSON.stringify(JSON.stringify(plan)) + ')').then(function (r) {
        dump('ptGridApply\nplan ' + JSON.stringify(plan) + '\n\nwynik', r);
        if (!r.ok) throw r.error;
        var good = 0, placed = 0, cropped = 0, bad = [], notes = r.warnings.slice();
        r.items.forEach(function (e, i) {
          var it = state.items[i];
          if (e.placed && it && e.id) {
            // Wstawiony plik jest juz klipem - kolejne rozstawienie go przesunie, nie zdubluje.
            var old = it.key;
            it.kind = 'clip';
            it.id = e.id;
            it.key = 'c:' + e.id;
            if (state.pans[old]) { state.pans[it.key] = state.pans[old]; delete state.pans[old]; }
            placed++;
          }
          if (e.ok) good++;
          else bad.push(e.n + '. ' + e.name + ': ' + e.error);
          if (e.crop && e.crop.added) cropped++;
          ((e.motion && e.motion.notes) || []).concat((e.crop && e.crop.notes) || []).forEach(function (n) {
            notes.push(e.n + '. ' + n);
          });
        });
        var msg = 'Rozstawiono ' + good + ' z ' + r.items.length + ' · ' + label;
        if (placed) msg += ' · wstawiono ' + placed;
        if (cropped) msg += ' · dodano Przyciecie: ' + cropped;
        if (bad.length) msg += '\n' + bad.join('\n');
        if (notes.length) msg += '\n' + notes.join('\n');
        say(msg, bad.length ? 'err' : notes.length ? '' : 'ok');
      });
    });
  }

  // ---------------------------------------------------------------
  function refreshFrame() {
    loadPresets();
    return CEP.call('ptGridInfo()').then(function (r) {
      if (!r.ok) {
        state.frame = null;
        say(r.error, 'err');
      } else {
        var f = state.frame;
        state.frame = r.frame;
        spreadRange();
        if (f && (f.w !== r.frame.w || f.h !== r.frame.h)) {
          // Wlasny uklad byl w px starej sekwencji - przenies proporcjonalnie.
          if (state.custom) state.custom.slots = Grid.fromPreset(Grid.toPreset('x', f, state.custom.slots, [], false), r.frame);
          say('Nowa sekwencja ' + r.frame.w + '×' + r.frame.h + ' - uklady przeliczone.');
        } else if (!state.items.length && !state.presetError) {
          say('Zaznacz klipy na osi albo dodaj pliki.');
        }
      }
      recompute();
    });
  }

  el('grFromSel').onclick = fromSelection;
  el('grFromClip').onclick = fromClipboard;
  el('grFromDlg').onclick = fromDialog;
  el('grFromLayout').onclick = fromLayout;
  el('grClear').onclick = function () {
    state.items = [];
    state.key = null;
    state.custom = null;
    state.pans = {};
    state.sel = -1;
    recompute();
  };
  el('grApply').onclick = apply;
  el('grStageHint').textContent = HINT;
  bindOpt('grGap', 'gap', K.gap, 'px');
  bindOpt('grMargin', 'margin', K.margin, 'px');
  bindOpt('grLen', 'len', K.len, 's');

  // Przeciaganie wierszy listy elementow (HTML5). Klasy po setTimeout(0) -
  // zmiana w samym dragstart przerywa przeciaganie w Chromium (jak w Zestawach).
  var rowDrag = -1;
  (function () {
    var list = el('grItems');
    var clear = function () {
      [].forEach.call(list.querySelectorAll('.lifted, .over, .overUp'), function (n) { n.classList.remove('lifted', 'over', 'overUp'); });
    };
    list.addEventListener('dragstart', function (e) {
      var li = e.target.closest && e.target.closest('li');
      if (!li) return;
      rowDrag = Number(li.dataset.i);
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', String(rowDrag)); } catch (x) {}
      setTimeout(function () { if (rowDrag >= 0) li.classList.add('lifted'); }, 0);
    });
    list.addEventListener('dragend', function () { rowDrag = -1; clear(); });
    list.addEventListener('dragover', function (e) {
      var li = rowDrag >= 0 && e.target.closest('li');
      if (!li) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      var to = Number(li.dataset.i);
      [].forEach.call(list.querySelectorAll('.over'), function (n) { if (n !== li) n.classList.remove('over', 'overUp'); });
      // Linia tam, gdzie element wyladuje: nad celem przy ruchu w gore, pod nim w dol.
      li.classList.toggle('over', to !== rowDrag);
      li.classList.toggle('overUp', to < rowDrag);
    });
    list.addEventListener('drop', function (e) {
      var li = rowDrag >= 0 && e.target.closest('li');
      if (!li) return;
      e.preventDefault();
      e.stopPropagation();
      var from = rowDrag, to = Number(li.dataset.i);
      rowDrag = -1;
      clear();
      // Przerysowanie po dragend: wiersz usuniety w trakcie nie dostalby dragend.
      setTimeout(function () { reorder(from, to); }, 0);
    });
  })();

  // Upuszczony plik bez obslugi otworzylby sie zamiast panelu - blokujemy na kazdym ekranie.
  document.addEventListener('dragover', function (e) {
    e.preventDefault();
    if (rowDrag < 0 && !el('screenGrid').hidden) el('screenGrid').classList.add('dropping');
  });
  document.addEventListener('dragleave', function (e) {
    if (!e.relatedTarget) el('screenGrid').classList.remove('dropping');
  });
  document.addEventListener('drop', onDrop);

  var ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  document.addEventListener('keydown', function (e) {
    if (el('screenGrid').hidden || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.key === 'Escape') {
      if (edit.cancel()) return;
      if (state.swapFrom >= 0) { state.swapFrom = -1; refreshStage(); return; }
      if (state.sel >= 0) select(-1);
      return;
    }
    var a = ARROWS[e.key];
    if (a && state.sel >= 0 && !edit.busy()) {
      e.preventDefault();
      var d = e.shiftKey ? 10 : 1;
      editSlot(function (r) { r.x += a[0] * d; r.y += a[1] * d; return r; });
    }
  });

  document.addEventListener('pt:screen', function (e) {
    if (e.detail === 'grid') refreshFrame();
  });
})();
