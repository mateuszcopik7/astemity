/* Ekran Emoji: picker emoji Apple i wstawianie PNG na timeline.
   Obrazki bierzemy z paczki assets/emoji/ (generuje ja bin/emoji-pack.js na
   macOS). Dzieki temu Windows, ktory ma tylko Segoe UI Emoji, pokazuje i
   wstawia dokladnie te same emoji co Mac. Bez paczki ekran nie dziala.
   Paczka ma jeden rozmiar: 160 px, tyle ma najwieksza bitmapa w czcionce
   Apple. Siatka zmniejsza go stylem, a PNG 1024 px na timeline to jego
   powiekszenie robione tu, w panelu - plik 1024 px na dysku wazylby 366 KB
   zamiast 27 KB i nie mialby ani jednego detalu wiecej. */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var C = Emoji.COL;
  var CELL = 160, OUT = 1024, PAD = 32;      // margines: efekty w Premiere (cien, obrys) nie sa ucinane
  var SEARCH_MAX = 240;
  var K = { len: 'prtoolkit.emojiLen', tab: 'prtoolkit.emojiTab', recent: 'prtoolkit.emojiRecent' };

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function store(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {}
  }

  var state = {
    list: null, index: null, byHex: null, byChar: null,
    tab: load(K.tab, 0), recent: load(K.recent, []),
    busy: false, ready: false, note: '', holdUntil: 0
  };

  // ---------------------------------------------------------------
  // Paczka
  // ---------------------------------------------------------------
  var PACK_DIR = 'assets/emoji/';            // wzgledem katalogu panelu - do odczytu z dysku
  /* Adres dla <img> bierzemy z tagu <script>, ktory zaladowal pack.js.
     Panel ma go pod "assets/...", atrapa w test/ pod "../assets/..." -
     jeden odczyt zamiast zgadywania, gdzie lezy strona. */
  var PACK_URL = (function () {
    var tag = document.querySelector('script[src$="emoji/pack.js"]');
    return tag ? tag.getAttribute('src').replace(/pack\.js$/, '') : PACK_DIR;
  })();

  function packFile(size, row) { return size + '/' + Emoji.fileName(row); }

  function prepare() {
    if (state.list) return;
    var pack = window.EMOJI_PACK;
    state.list = pack ? Emoji.filterTo(EMOJI_DATA.list, pack.hex) : [];
    state.index = Emoji.makeIndex(state.list);
    state.byHex = Emoji.byHex(state.list);
    state.byChar = Emoji.byChar(state.list);
    state.ready = state.list.length > 0;
    state.note = !pack ? 'Brak paczki emoji. Na Macu uruchom w katalogu panelu:\nosascript -l JavaScript bin/emoji-pack.js'
      : !state.ready ? 'Paczka emoji jest pusta - wygeneruj ja od nowa (--force).'
      : 'paczka: ' + state.list.length + ' emoji, ' + pack.generated + ', ' + pack.macos;
  }

  // ---------------------------------------------------------------
  // PNG na timeline
  // ---------------------------------------------------------------
  function canvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h || w;
    return c;
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = function () { reject('Nie moge wczytac obrazka z paczki: ' + src); };
      im.src = src;
    });
  }

  /* Zrodlo do powiekszenia. W Premiere czytamy plik na base64 i robimy z niego
     data: URL - inaczej canvas z obrazkiem file:// moze byc "brudny" i
     toDataURL rzuca wyjatkiem. Gdy odczyt z dysku nie wychodzi (atrapa na http),
     zostaje zwykly adres - tam canvas i tak jest czysty. */
  function sourceUrl(row) {
    var file = packFile(CELL, row);
    try { return 'data:image/png;base64,' + CEP.readBase64(CEP.assetPath(PACK_DIR + file)); }
    catch (e) { return PACK_URL + file; }
  }

  // Bitmapa 160 px w kwadracie 1024 px, z marginesem.
  function renderPng(row) {
    return loadImage(sourceUrl(row)).then(function (im) {
      var out = canvas(OUT), o = out.getContext('2d');
      o.imageSmoothingEnabled = true;
      o.imageSmoothingQuality = 'high';
      o.drawImage(im, 0, 0, im.width, im.height, PAD, PAD, OUT - 2 * PAD, OUT - 2 * PAD);
      return out.toDataURL('image/png');
    });
  }

  // ---------------------------------------------------------------
  // Pliki: Node, a bez niego wbudowane cep.fs
  // ---------------------------------------------------------------
  function writeBase64(dir, file, b64) {
    var req = CEP.node(), c = window.cep && window.cep.fs, r;
    if (req) {
      var fs = req('fs');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(dir + '/' + file, req('buffer').Buffer.from(b64, 'base64'));
      return null;
    }
    if (!c) return 'Brak dostepu do plikow - ' + CEP.restartHint() + '.';
    c.makedir(dir);
    r = c.writeFile(dir + '/' + file, b64, window.cep.encoding.Base64);
    return r.err ? 'Nie udalo sie zapisac PNG (cep.fs ' + r.err + ')' : null;
  }

  // ---------------------------------------------------------------
  // Widok
  // ---------------------------------------------------------------
  function say(msg, kind) { ExtrasUI.say('statusEmoji', msg, kind); }

  function thumb(row) {
    var img = document.createElement('img');
    // Grupa Symbole to kilkaset obrazkow - laduja sie dopiero przy przewinieciu.
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = PACK_URL + packFile(CELL, row);
    img.alt = row[C.CHAR];
    img.draggable = false;
    return img;
  }

  function button(row) {
    var b = document.createElement('button');
    b.appendChild(thumb(row));
    b.setAttribute('data-hex', row[C.HEX]);
    b.title = row[C.PL];
    b.onclick = function () { insert(row, b); };
    b.onmouseenter = function () {
      // Wynik wstawienia (zwlaszcza blad) zostaje chwile, zanim nazwa go zasloni.
      if (state.busy || Date.now() < state.holdUntil) return;
      var s = el('statusEmoji');
      s.textContent = row[C.PL] + (row[C.EN] ? ' · ' + row[C.EN] : '');
      s.className = 'status';
    };
    return b;
  }

  function section(title, rows, box) {
    if (title) {
      var h = document.createElement('h2');
      h.textContent = title;
      box.appendChild(h);
    }
    var g = document.createElement('div');
    g.className = 'emGrid';
    rows.forEach(function (r) { g.appendChild(button(r)); });
    box.appendChild(g);
  }

  function renderTabs() {
    var nav = el('emTabs');
    nav.innerHTML = '';
    EMOJI_DATA.groups.forEach(function (g, i) {
      var b = document.createElement('button'), row = state.byChar[Emoji.bare(g.icon)];
      if (row) b.appendChild(thumb(row));
      else b.textContent = g.icon;
      b.title = g.name;
      b.classList.toggle('on', i === state.tab);
      b.onclick = function () {
        state.tab = i;
        store(K.tab, i);
        el('emQuery').value = '';
        render();
        window.scrollTo(0, 0);
      };
      nav.appendChild(b);
    });
  }

  function render() {
    prepare();
    var q = el('emQuery').value.trim(), body = el('emBody'), frag = document.createDocumentFragment();
    [].forEach.call(el('emTabs').children, function (b, i) { b.classList.toggle('on', !q && i === state.tab); });
    el('emTabs').classList.toggle('searching', !!q);

    if (!state.ready) {
      body.textContent = '';
      say(state.note, 'err');
      return;
    }
    if (q) {
      var hits = Emoji.search(state.index, q, SEARCH_MAX);
      if (hits.length) section(null, hits, frag);
      else {
        var p = document.createElement('p');
        p.className = 'emEmpty';
        p.textContent = 'Nic nie znaleziono. Sprobuj po angielsku albo krocej.';
        frag.appendChild(p);
      }
    } else {
      var recent = state.recent.map(function (h) { return state.byHex[h]; }).filter(Boolean);
      if (recent.length) section('Ostatnio uzyte', recent, frag);
      var g = EMOJI_DATA.groups[state.tab] || EMOJI_DATA.groups[0];
      section(g.name, state.list.filter(function (r) { return r[C.GROUP] === g.id; }), frag);
    }
    body.innerHTML = '';
    body.appendChild(frag);
  }

  // ---------------------------------------------------------------
  // Wstawianie
  // ---------------------------------------------------------------
  function lengthSec() {
    var v = Number(String(el('emLen').value).replace(',', '.'));
    return v >= 0.1 && v <= 600 ? v : null;
  }

  function insert(row, btn) {
    if (state.busy) return;
    var sec = lengthSec();
    if (!sec) { say('Dlugosc: liczba sekund od 0.1 do 600.', 'err'); el('emLen').focus(); return; }
    var ch = row[C.CHAR], file = Emoji.fileName(row), dump = el('emDump'), path;

    state.busy = true;
    btn.classList.add('busy');
    el('emBody').classList.add('busy');
    say('Wstawiam ' + ch + '...');

    CEP.call('ptImportDir()').then(function (d) {
      if (!d.ok) throw d.error;
      var dir = d.dir + '/Emoji';
      path = dir + '/' + file;
      if (CEP.fileExists(path)) return null;
      return renderPng(row).then(function (url) {
        var err = writeBase64(dir, file, url.split(',')[1]);
        if (err) throw err;
      });
    }).then(function () {
      return CEP.call('ptPasteImport(' + JSON.stringify(JSON.stringify([path])) + ',' + sec + ')');
    }).then(function (r) {
      dump.textContent = 'plik: ' + path + '\n\nptPasteImport\n' + JSON.stringify(r, null, 1);
      if (!r.ok) throw r.error;
      var p = r.placed[0];
      // Ostatnie odswiezaja sie przy nastepnym widoku - siatka nie skacze pod kursorem.
      state.recent = Emoji.pushRecent(state.recent, row[C.HEX]);
      store(K.recent, state.recent);
      var msg = 'Wstawiono ' + ch + ' · V' + p.track + ' · ' + (Math.round(p.sec * 10) / 10) + ' s';
      if (r.warnings.length) msg += '\n' + r.warnings.join('\n');
      say(msg, r.warnings.length ? '' : 'ok');
    }).catch(function (e) {
      say(String(e), 'err');
    }).then(function () {
      state.busy = false;
      state.holdUntil = Date.now() + 2500;
      btn.classList.remove('busy');
      el('emBody').classList.remove('busy');
    });
  }

  // ---------------------------------------------------------------
  var qTimer = null;
  el('emQuery').oninput = function () {
    clearTimeout(qTimer);
    qTimer = setTimeout(render, 60);
  };
  el('emQuery').onkeydown = function (e) {
    if (e.key === 'Enter') {
      clearTimeout(qTimer);
      render();
      var b = el('emBody').querySelector('.emGrid button');
      if (b) b.click();
    } else if (e.key === 'Escape' && this.value) {
      e.stopPropagation();
      this.value = '';
      render();
    }
  };

  el('emLen').value = load(K.len, 2);
  el('emLen').onchange = function () {
    var v = lengthSec();
    if (v) store(K.len, v);
    else say('Dlugosc: liczba sekund od 0.1 do 600.', 'err');
  };
  el('emLen').onkeydown = function (e) { if (e.key === 'Enter') this.blur(); };

  el('emPreview').onclick = function () {
    prepare();
    var b = el('emBody').querySelector('.emGrid button'), img = el('emPreviewImg');
    if (!b) { el('emDump').textContent = state.note; return; }
    var row = state.byHex[b.getAttribute('data-hex')], t0 = performance.now();
    renderPng(row).then(function (url) {
      img.src = url;
      img.hidden = false;
      el('emDump').textContent = 'podglad ' + row[C.CHAR] + ': ' + Math.round(performance.now() - t0) + ' ms, ' +
        Math.round(url.length * 0.75 / 1024) + ' KB\n' + state.note;
    }).catch(function (e) {
      img.hidden = true;
      el('emDump').textContent = String(e) + '\n' + state.note;
    });
  };

  document.addEventListener('pt:screen', function (e) {
    if (e.detail !== 'emoji') return;
    prepare();
    if (!el('emTabs').children.length && state.ready) renderTabs();
    render();
  });
})();
