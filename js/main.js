(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var STORE = 'prtoolkit.curves';
  var LAST  = 'prtoolkit.last';

  // fn ustawione = krzywa nieedytowalna (Bounce). Inaczej liczymy z beziera.
  var state = { name: 'Smooth', bezier: [0.42, 0, 0.58, 1], fn: null };
  var editor, picker, hlPresets, hlMine;
  var targets = [];        // wlasciwosci z min. 2 keyframe'ami na zaznaczonym klipie
  var lastPrint = null;    // odcisk stanu klipu, do wykrywania zmian
  var busy = false;        // nie odswiezaj w trakcie nakladania easingu
  var pollTimer = null;

  function currentFn() { return state.fn || Easing.fromBezier(state.bezier); }

  // Nazwy klipow pochodza od uzytkownika - nigdy nie trafiaja do HTML surowo.
  var esc = ExtrasUI.esc;

  // Domyslnie pasek Easingu; Wklejanie podaje wlasny cel.
  function say(msg, kind, target) { ExtrasUI.say(target || 'status', msg, kind); }

  // --- pamiec ---
  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function store(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {}
  }

  // Ostatnio uzyta krzywa przezywa restart Premiere.
  function rememberLast() {
    store(LAST, { name: state.name, bezier: state.bezier, isFn: !!state.fn });
  }
  function restoreLast() {
    var d = load(LAST, null);
    if (!d) return false;
    if (d.isFn) {
      var p = presetByLabel(d.name);
      if (!p || p.bezier) return false;
      selectCurve(d.name, null, p.fn);
      return true;
    }
    if (!(d.bezier instanceof Array) || d.bezier.length !== 4) return false;
    selectCurve(d.name, d.bezier, null);
    return true;
  }

  function presetByLabel(label) {
    var k = Object.keys(Easing.presets).filter(function (k) {
      return Easing.presets[k].label === label;
    })[0];
    return k ? Easing.presets[k] : null;
  }

  // --- wybor krzywej ---
  function writeBez(b) {
    if (document.activeElement === el('bez')) return;   // nie wchodz w droge pisaniu
    el('bez').value = b.map(function (n) {
      return n.toFixed(2).replace(/\.?0+$/, '') || '0';
    }).join(', ');
  }

  function selectCurve(name, bezier, fn, animate) {
    state.name = name;
    state.fn = fn || null;
    if (bezier) state.bezier = bezier.slice();

    el('curveName').textContent = name;
    el('bez').disabled = !!fn;
    el('editHint').textContent = fn
      ? 'Bounce to seria odbić, nie bezier — bez uchwytów'
      : 'Kliknij uchwyt, przesuń, kliknij · Shift poziomo · Alt pionowo · Esc cofa';

    /* Przy animowanym przejsciu liczby prowadzi onMorph, klatka po klatce.
       Wpisanie tu wartosci docelowej rozjechaloby je z tym, co widac na
       wykresie - i z miejscem, w ktorym naprawde sa uchwyty. */
    if (fn) { editor.setPreviewFn(fn); writeBez(state.bezier); }
    else {
      editor.setBezier(state.bezier, animate);
      if (!animate) writeBez(state.bezier);
    }
    markActive(name);
    rememberLast();
  }

  function markActive(name) {
    var found = { presets: null, mine: null };
    ['presets', 'mine'].forEach(function (id) {
      [].forEach.call(el(id).querySelectorAll('button'), function (b) {
        var on = b.dataset.name === name;
        b.classList.toggle('active', on);
        if (on) found[id] = b;
      });
    });
    hlPresets.moveTo(found.presets);
    hlMine.moveTo(found.mine);
  }

  // --- chipy z miniaturka krzywej ---
  function miniPath(fn) {
    var W = 30, H = 18, pad = 2, d = '', i, x, y;
    for (i = 0; i <= 24; i++) {
      x = i / 24; y = fn(x);
      d += (i ? 'L' : 'M') + (x * W).toFixed(1) + ' ' +
           (H - pad - y * (H - 2 * pad)).toFixed(1);
    }
    return '<svg class="mini" viewBox="0 0 30 18" aria-hidden="true"><path d="' + d + '"/></svg>';
  }

  function chip(box, name, fn, onClick, onDelete) {
    var b = document.createElement('button');
    b.dataset.name = name;
    b.innerHTML = miniPath(fn) + '<span>' + esc(name) + '</span>';
    b.onclick = onClick;
    if (onDelete) {
      var x = document.createElement('span');
      x.className = 'del'; x.textContent = '×'; x.title = 'Usuń';
      x.onclick = function (e) { e.stopPropagation(); onDelete(); };
      b.appendChild(x);
    }
    box.appendChild(b);
  }

  function buildPresets() {
    var box = el('presets');
    box.innerHTML = '';
    hlPresets.attach(box);
    Object.keys(Easing.presets).forEach(function (key) {
      var p = Easing.presets[key];
      chip(box, p.label, p.fn, function () {
        selectCurve(p.label, p.bezier, p.bezier ? null : p.fn, true);
      });
    });
  }

  function buildMine() {
    var box = el('mine'), list = load(STORE, []);
    box.innerHTML = '';
    hlMine.attach(box);
    el('myWrap').hidden = !list.length;
    list.forEach(function (c) {
      chip(box, c.name, Easing.fromBezier(c.bezier),
        function () { selectCurve(c.name, c.bezier, null, true); },
        function () {
          store(STORE, load(STORE, []).filter(function (x) { return x.name !== c.name; }));
          buildMine();
          say('Usunięto "' + c.name + '"', 'ok');
        });
    });
    markActive(state.name);
  }

  function saveCurve() {
    var name = el('saveName').value.trim();
    if (!name) { say('Podaj nazwę krzywej', 'err'); el('saveName').focus(); return; }
    if (state.fn) { say('Bounce nie jest bezierem — nie da się go zapisać', 'err'); return; }
    var list = load(STORE, []).filter(function (x) { return x.name !== name; });
    list.push({ name: name, bezier: state.bezier.slice() });
    store(STORE, list);
    el('saveName').value = '';
    state.name = name;
    buildMine();
    selectCurve(name, state.bezier, null);
    say('Zapisano "' + name + '"', 'ok');
  }

  // Pole tekstowe: pozwala wkleic wartosci np. z cubic-bezier.com
  function parseBezField() {
    var nums = el('bez').value.split(/[\s,]+/).filter(Boolean).map(Number);
    if (nums.length !== 4 || nums.some(isNaN)) { say('Podaj 4 liczby, np. 0.42, 0, 0.58, 1', 'err'); return; }
    nums[0] = Math.max(0, Math.min(1, nums[0]));
    nums[2] = Math.max(0, Math.min(1, nums[2]));
    el('bez').blur();
    selectCurve('Własna', nums, null, true);
  }

  // --- gestosc ---
  function showDensity(frameDur) {
    if (frameDur > 0) {
      var fps = Math.round(100 / frameDur) / 100;
      el('densityInfo').textContent = '1 kf / klatka · ' + fps + ' fps';
      el('densityInfo').title = 'Keyframe na każdej klatce - Premiere pokaże krzywą dokładnie. ' +
                                'Limit ' + Easing.MAX_STEPS + ' na przejście.';
    } else {
      el('densityInfo').textContent = Easing.FALLBACK_STEPS + ' kf / przejście';
      el('densityInfo').title = 'Nie udało się odczytać fps sekwencji - stała gęstość.';
    }
  }

  // --- Premiere: odczyt klipu ---
  function setClipLine(html, live) {
    el('clipInfo').innerHTML = html;
    el('clipDot').classList.toggle('live', !!live);
  }

  function noTargets(placeholder) {
    targets = [];
    picker.setPlaceholder(placeholder);
    picker.setItems([], null);
    updateButtons();
  }

  // Przyciski zyja tylko, gdy jest cos wybranego i nic sie nie nakleda.
  function updateButtons() {
    var off = busy || !chosenTargets().length;
    el('apply').disabled = el('reset').disabled = off;
  }

  function scan(quiet) {
    return CEP.call('ptDescribeSelection()').then(function (r) {
      el('dump').textContent = JSON.stringify(r, null, 1);

      if (!r.ok) {
        noTargets('Zaznacz klip na timeline');
        setClipLine(esc(r.error), false);
        if (!quiet) say(r.error, 'err');
        return;
      }

      showDensity(r.frameDur);

      targets = [];
      r.components.forEach(function (c) {
        c.props.forEach(function (p) {
          if (p.keyCount < 2) return;
          targets.push({
            key: c.index + ':' + p.index,
            comp: c.index, prop: p.index, keyCount: p.keyCount,
            short: p.displayName || 'Prop ' + p.index,
            label: (c.displayName || 'Komponent ' + c.index) + ' › ' +
                   (p.displayName || 'Prop ' + p.index)
          });
        });
      });

      if (!targets.length) {
        noTargets('Brak keyframe\'ow na klipie');
        setClipLine('<b>' + esc(r.clipName) + '</b> · brak animacji', false);
        if (!quiet) say('Ustaw min. 2 keyframe\'y na dowolnej właściwości', 'err');
        return;
      }

      // Wybor przezywa odswiezenie; inny klip wraca do "wszystkie".
      picker.setItems(targets.map(function (t) {
        return { value: t.key, label: t.label, short: t.short, meta: t.keyCount + ' kf' };
      }), r.track + '/' + r.clipIndex + '/' + r.clipName);
      updateButtons();
      setClipLine('<b>' + esc(r.clipName) + '</b> · ' + targets.length +
                  (targets.length === 1 ? ' animacja' : ' animacje'), true);
      if (!quiet) say('Gotowe do pracy', 'ok');
    });
  }

  function chosenTargets() {
    var sel = picker.selected();
    return targets.filter(function (t) { return sel.indexOf(t.key) >= 0; });
  }

  // --- Premiere: nakladanie ---
  // Szeregowo, bo kazde wywolanie rusza ten sam projekt - rownolegle
  // konczy sie wyscigiem.
  function runSeries(list, worker) {
    var out = [];
    return list.reduce(function (chain, item) {
      return chain.then(function () {
        return worker(item).then(function (r) { out.push(r); });
      });
    }, Promise.resolve()).then(function () { return out; });
  }

  function applyToTarget(t, fn) {
    return CEP.call('ptReadSegments(' + t.comp + ',' + t.prop + ')').then(function (r) {
      if (!r.ok) return { label: t.label, ok: false, error: r.error };

      var baked = [], i, a, b;
      for (i = 0; i < r.keys.length - 1; i++) {
        a = r.keys[i]; b = r.keys[i + 1];
        if (a.value === null || b.value === null) {
          return { label: t.label, ok: false, error: 'nie odczytano wartości' };
        }
        Easing.bakeSegment(a.time, b.time, a.value, b.value, fn,
                           Easing.stepsFor(a.time, b.time, r.frameDur))
          .forEach(function (k) { baked.push([k.time, k.value]); });
      }
      if (!baked.length) return { label: t.label, ok: false, error: 'keyframe\'y za blisko siebie' };

      return CEP.call('ptApplyKeys(' + t.comp + ',' + t.prop + ",'" + JSON.stringify(baked) + "')")
        .then(function (res) {
          return res.ok
            ? { label: t.label, ok: true, count: res.added }
            : { label: t.label, ok: false, error: res.error };
        });
    });
  }

  // Jedna linijka podsumowania; szczegoly tylko dla bledow.
  function report(results, verb) {
    var good = results.filter(function (r) { return r.ok; });
    var bad = results.filter(function (r) { return !r.ok; });
    var total = good.reduce(function (s, r) { return s + r.count; }, 0);
    var lines = [];

    if (good.length) {
      lines.push(verb + ' · ' + good.length + '/' + results.length + ' · ' + total + ' kf');
    }
    bad.forEach(function (r) { lines.push(r.label + ': ' + r.error); });
    say(lines.join('\n'), bad.length ? (good.length ? '' : 'err') : 'ok');
  }

  function withBusy(button, work) {
    busy = true;
    el('apply').disabled = el('reset').disabled = true;
    button.classList.add('busy');
    return work().then(function () {
      busy = false;
      button.classList.remove('busy');
      return refresh(true);
    });
  }

  function apply() {
    var list = chosenTargets();
    if (!list.length) return;
    var fn = currentFn(), name = state.name;
    say('Nakładam ' + name + '...');
    withBusy(el('apply'), function () {
      return runSeries(list, function (t) { return applyToTarget(t, fn); })
        .then(function (res) { report(res, name); });
    });
  }

  function reset() {
    var list = chosenTargets();
    if (!list.length) return;
    withBusy(el('reset'), function () {
      return runSeries(list, function (t) {
        return CEP.call('ptClearBetween(' + t.comp + ',' + t.prop + ')').then(function (r) {
          return r.ok
            ? { label: t.label, ok: true, count: r.removed }
            : { label: t.label, ok: false, error: r.error };
        });
      }).then(function (res) { report(res, 'Wyczyszczono'); });
    });
  }

  // --- auto-odswiezanie ---
  // Zdarzenia Premiere lapia zmiane zaznaczenia i struktury sekwencji.
  // Zmiany keyframe'ów w Effect Controls NIE wysylaja zdarzenia, dlatego
  // dodatkowo porownujemy lekki odcisk stanu co sekunde.
  // Kazde wywolanie ExtendScript zajmuje glowny watek Premiere. Gdy uzytkownik
  // jest w panelu, auto-odswiezanie milczy - inaczej zlapanie uchwytu trafia
  // na trwajace wywolanie i caly Premiere czeka. Zmiany w Premiere i tak
  // robi sie z kursorem poza panelem.
  var lastPanelMouse = 0;
  var QUIET_MS = 1500;
  ['mousemove', 'mousedown', 'mouseup', 'wheel'].forEach(function (t) {
    window.addEventListener(t, function () { lastPanelMouse = performance.now(); },
                            { capture: true, passive: true });
  });
  document.addEventListener('mouseout', function (e) {
    if (!e.relatedTarget && !editor.isBusy()) {
      lastPanelMouse = 0;   // kursor wyszedl z panelu
      quiet = 0;            // idzie zmieniac cos w Premiere - pytaj znow co sekunde
    }
  });
  function userInPanel() {
    return editor.isBusy() || performance.now() - lastPanelMouse < QUIET_MS;
  }

  function refresh(force) {
    if (busy) return Promise.resolve();
    if (!force && (userInPanel() || CEP.busy() || document.hidden)) return Promise.resolve();
    return CEP.call('ptFingerprint()').then(function (r) {
      var id = r.ok ? r.id : 'brak';
      if (!force && id === lastPrint) { quiet++; return; }
      quiet = 0;
      lastPrint = id;
      return scan(true);
    });
  }

  function setAuto(on) {
    el('auto').checked = on;
    store('prtoolkit.auto', on);
    syncPolling();
  }

  // Polling odpytuje Premiere co sekunde - kazde wywolanie ExtendScript
  // zajmuje jej glowny watek. Poza ekranem Easing nikt z tego stanu nie
  // korzysta, wiec nie ma powodu dalej pytac.
  /* Odstep rosnie, gdy nic sie nie zmienia: 1 s, po 10 cichych pytaniach
     2 s. Zmiana odcisku, zdarzenie Premiere albo wyjscie kursora z panelu
     wraca do 1 s. Ukryty panel nie pyta wcale. Bez zmian w odczuciu
     (zaznaczenie i tak przychodzi zdarzeniem), o polowe mniej wywolan
     ExtendScript w bezczynnosci. */
  var connected = false, quiet = 0, pollGen = 0;
  function pollDelay() { return quiet < 10 ? 1000 : 2000; }
  // Nastepne pytanie dopiero po odpowiedzi na poprzednie - wywolania nie
  // pietrza sie, gdy Premiere jest zajete. gen: stary lancuch po wylaczeniu
  // i wlaczeniu nie dubluje nowego.
  function poll(gen) {
    pollTimer = setTimeout(function () {
      var next = function () { if (gen === pollGen) poll(gen); };
      refresh(false).then(next, next);
    }, pollDelay());
  }
  function stopPolling() {
    pollGen++;
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  function syncPolling() {
    var want = connected && currentScreen === 'easing' && el('auto').checked;
    if (want && !pollTimer) {
      quiet = 0;
      poll(++pollGen);
      refresh(true);
    } else if (!want && pollTimer) {
      stopPolling();
    }
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && pollTimer) { quiet = 0; refresh(false); }
  });

  // --- wklejanie ---
  var readClipboard = ExtrasUI.readClipboard;

  function pasteSummary(r) {
    var p = r.placed, last = p[p.length - 1];
    var tracks = p.map(function (x) { return 'V' + x.track; })
      .filter(function (t, i, a) { return a.indexOf(t) === i; }).join(', ');
    var dur = p.length === 1 ? ' · ' + (Math.round(last.sec * 10) / 10) + ' s' : '';
    return 'Wklejono ' + p.length + ' · ' + tracks + dur;
  }

  function paste() {
    var b = el('paste'), dump = el('dumpPaste');
    if (b.classList.contains('busy')) return;
    b.classList.add('busy');
    say('Czytam schowek...', '', 'statusPaste');

    CEP.call('ptImportDir()').then(function (d) {
      if (!d.ok) throw d.error;
      return readClipboard(d.dir);
    }).then(function (clip) {
      dump.textContent = 'schowek\n' + JSON.stringify(clip, null, 1);
      if (clip.error) throw clip.error;
      if (!clip.files || !clip.files.length) {
        throw CEP.isWin()
          ? 'Schowek pusty: skopiuj plik w Eksploratorze albo zrób zrzut ekranu do schowka (Win+Shift+S).'
          : 'Schowek pusty: skopiuj plik w Finderze albo zrób screenshot do schowka (Cmd+Ctrl+Shift+4).';
      }
      say('Wklejam ' + clip.files.length + '...', '', 'statusPaste');
      return CEP.call('ptPasteImport(' + JSON.stringify(JSON.stringify(clip.files)) + ')');
    }).then(function (r) {
      dump.textContent += '\n\nptPasteImport\n' + JSON.stringify(r, null, 1);
      if (!r.ok) throw r.error;
      var msg = pasteSummary(r);
      if (r.warnings.length) msg += '\n' + r.warnings.join('\n');
      say(msg, r.warnings.length ? '' : 'ok', 'statusPaste');
    }).catch(function (e) {
      say(String(e), 'err', 'statusPaste');
    }).then(function () {
      b.classList.remove('busy');
    });
  }

  // --- ekrany ---
  var SCREEN_KEY = 'prtoolkit.screen';
  var screens = {};
  [].forEach.call(document.querySelectorAll('.screen[data-screen]'), function (s) {
    screens[s.dataset.screen] = s;
  });
  var currentScreen = null;

  function showScreen(name) {
    if (!screens[name]) name = 'menu';
    var from = currentScreen, sc = screens[name];
    currentScreen = name;
    if (from && from !== name) {
      sc.classList.remove('enter', 'enterBack');
      void sc.offsetWidth;
      sc.classList.add(name === 'menu' ? 'enterBack' : 'enter');
    }
    Object.keys(screens).forEach(function (k) { screens[k].hidden = k !== name; });
    // Canvas w ukrytym ekranie ma rozmiar 0 - rysujemy dopiero po pokazaniu.
    if (name === 'easing' && editor) {
      editor.redraw();
      // Chipy mierzone w ukrytym ekranie maja rozmiar 0 - podswietlenie znika.
      hlPresets.refresh();
      hlMine.refresh();
    }
    store(SCREEN_KEY, name);
    syncPolling();
    window.scrollTo(0, 0);
    // Pozostale ekrany (extras-ui.js) odswiezaja sie same po wejsciu.
    document.dispatchEvent(new CustomEvent('pt:screen', { detail: name }));
  }

  /* Ikona narzedzia z menu powtorzona przy tytule jego ekranu - jeden
     rysunek w HTML, kolor z tej samej klasy t-<ekran>. */
  [].forEach.call(document.querySelectorAll('.menuCard[data-go]'), function (card) {
    var ic = card.querySelector('.menuIcon'),
        h1 = document.querySelector('.screen[data-screen="' + card.dataset.go + '"] .chrome h1'), c;
    if (!ic || !h1 || h1.previousElementSibling && h1.previousElementSibling.classList.contains('hdrIcon')) return;
    c = ic.cloneNode(true);
    c.classList.add('hdrIcon');
    c.setAttribute('aria-hidden', 'true');
    h1.parentNode.insertBefore(c, h1);
  });

  // --- start ---
  hlPresets = new ChipHighlight(el('presets'));
  hlMine = new ChipHighlight(el('mine'));
  picker = new MultiPicker(el('target'), updateButtons);
  picker.setPlaceholder('Zaznacz klip na timeline');

  // W trakcie przeciagania tylko liczby. Nazwa, podswietlenie presetow
  // (animacja) i zapis na dysk - po puszczeniu.
  editor = new CurveEditor(el('preview'), function (b) {
    state.bezier = b;
    state.fn = null;
    writeBez(b);
  });
  editor.onMorph = writeBez;
  editor.onDragEnd = function (b) {
    if (state.name !== 'Własna') {
      state.name = 'Własna';
      el('curveName').textContent = 'Własna';
      markActive('Własna');
    }
    rememberLast(b);
  };

  buildPresets();
  buildMine();
  if (!restoreLast()) selectCurve('Smooth', Easing.presets.smooth.bezier, null);
  showDensity(null);
  /* Ekrany w budowie widac tylko w panelu z folderu roboczego (.git)
     i w atrapie z ?test w adresie. W wydaniu karta i grupa zostaja ukryte. */
  var testMode = CEP.isDev() || /[?&]test\b/.test(location.search);
  [].forEach.call(document.querySelectorAll('[data-test-only]'), function (n) { n.hidden = !testMode; });
  if (!testMode) [].forEach.call(document.querySelectorAll('[data-test-only] .menuCard'), function (c) { c.disabled = true; });
  var last = load(SCREEN_KEY, 'menu');
  // ekran w budowie zapamietany sprzed wylaczenia - wracamy do menu
  if (document.querySelector('.menuCard[data-go="' + last + '"]:disabled')) last = 'menu';
  showScreen(last);

  [].forEach.call(document.querySelectorAll('[data-go]'), function (b) {
    b.onclick = function () { showScreen(b.dataset.go); };
  });

  Object.keys(screens).forEach(function (k) {
    screens[k].addEventListener('animationend', function (e) {
      if (e.target === screens[k]) screens[k].classList.remove('enter', 'enterBack');
    });
  });

  var chromes = document.querySelectorAll('.chrome');
  window.addEventListener('scroll', function () {
    [].forEach.call(chromes, function (c) { c.classList.toggle('scrolled', window.scrollY > 2); });
  }, { passive: true });

  el('bez').onchange = parseBezField;
  el('bez').onkeydown = function (e) { if (e.key === 'Enter') parseBezField(); };
  el('save').onclick = saveCurve;
  el('saveName').onkeydown = function (e) { if (e.key === 'Enter') saveCurve(); };
  el('apply').onclick = apply;
  el('reset').onclick = reset;
  el('auto').onchange = function () { setAuto(this.checked); };
  el('paste').onclick = paste;
  // Bez say(): menu nie ma paska statusu.
  el('reload').onclick = function () {
    stopPolling();
    this.querySelector('span').textContent = 'Przeładowuje...';
    this.classList.add('busy');
    this.disabled = true;
    CEP.reload();
  };

  el('scan').onclick = function () {
    var b = this;
    b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin');
    refresh(true).then(function () { setTimeout(function () { b.classList.remove('spin'); }, 520); });
  };

  el('probe').onclick = function () {
    var t = chosenTargets()[0];
    if (!t) { say('Zaznacz klip z keyframe\'ami', 'err'); return; }
    CEP.call('ptProbeProperty(' + t.comp + ',' + t.prop + ')').then(function (r) {
      el('dump').textContent = t.label + '\n' + JSON.stringify(r, null, 1);
      say(r.ok ? 'Wynik sondy poniżej' : r.error, r.ok ? 'ok' : 'err');
    });
  };

  el('probeImport').onclick = function () {
    CEP.call('ptProbeImport()').then(function (r) {
      var local = {
        clipboardApi: (typeof navigator !== 'undefined' && !!navigator.clipboard && typeof navigator.clipboard.read === 'function'),
        cepFs: (typeof window !== 'undefined' && !!window.cep && !!window.cep.fs),
        env: CEP.env()
      };
      el('dumpPaste').textContent = 'ptProbeImport\n' + JSON.stringify(r, null, 1) +
        '\n\nlokalnie (panel)\n' + JSON.stringify(local, null, 1);
      say(r.ok ? 'Wynik sondy wklejania poniżej' : r.error, r.ok ? 'ok' : 'err', 'statusPaste');
    });
  };

  /* Test myszy: przez 8 s zapisuje, co CEP naprawde wysyla przy przeciaganiu
     uchwytu. Wynik trafia do Diagnostyki - do wklejenia przy problemach. */
  el('mouseTest').onclick = function () {
    var log = [], t0 = performance.now(), c = el('preview');
    var down = false, movesHeld = 0, movesIdle = 0;
    var types = ['pointerdown', 'pointerup', 'mousedown', 'mousemove', 'mouseup',
                 'click', 'blur'];
    function rec(e) {
      if (e.type === 'mousedown') down = true;
      if (e.type === 'mousemove') {
        if (!down) { movesIdle++; return; }      // ruch bez wcisniecia nic nie mowi
        movesHeld++;
      }
      if (e.type === 'mouseup') down = false;
      if (log.length >= 80) return;
      log.push([Math.round(performance.now() - t0), e.type,
                'btn=' + e.button + '/' + e.buttons,
                e.target === c ? 'canvas' : (e.target && (e.target.id || e.target.tagName) || 'window'),
                e.clientX !== undefined ? Math.round(e.clientX) + ',' + Math.round(e.clientY) : '',
                'bez=' + el('bez').value].join(' '));
    }
    types.forEach(function (t) { window.addEventListener(t, rec, true); });
    editor.resetStats();
    say('Test myszy: przeciągnij uchwyt w ciągu 8 s', '');
    el('dump').textContent = 'nagrywam...';
    setTimeout(function () {
      types.forEach(function (t) { window.removeEventListener(t, rec, true); });
      var st = editor.stats, f = function (n) { return n.toFixed(1); };
      el('dump').textContent = 'Chromium: ' + (navigator.userAgent.match(/Chrome\/[\d.]+/) || ['?'])[0] +
        '\nmousemove z wciśniętym przyciskiem: ' + movesHeld +
        '\nmousemove bez wciśnięcia: ' + movesIdle +
        '\nrysowanie: ' + st.draws + ' razy, średnio ' +
          f(st.draws ? st.drawTotal / st.draws : 0) + ' ms, max ' + f(st.drawMax) + ' ms' +
        '\nruchy uchwytu: ' + st.moves +
        '\nExtendScript (sr / max ms): ' + (Object.keys(CEP.stats).map(function (k) {
          var c = CEP.stats[k];
          return k + ' ' + f(c.total / c.n) + '/' + f(c.max) + ' x' + c.n;
        }).join(', ') || 'brak') +
        '\ndevicePixelRatio: ' + (window.devicePixelRatio || 1) +
        '\n\n' + (log.join('\n') || '(brak zdarzeń)');
      say('Test myszy gotowy - wynik poniżej', 'ok');
    }, 8000);
  };

  // Kopiowanie wyniku diagnostyki.
  el('copyDump').onclick = function () {
    ExtrasUI.copyText(el('dump').textContent).then(function (ok) {
      say(ok ? 'Skopiowano wynik testu' : 'Nie udało się skopiować - zaznacz tekst ręcznie', ok ? 'ok' : 'err');
    });
  };

  // Enter = zastosuj, gdy nic innego nie trzyma fokusu.
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.defaultPrevented || currentScreen !== 'easing') return;
    var tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'UL') return;
    if (!el('apply').disabled) apply();
  });

  // Przyciski z adresem (data-url) otwieraja domyslna przegladarke.
  document.querySelectorAll('[data-url]').forEach(function (b) {
    b.addEventListener('click', function () { CEP.openUrl(b.getAttribute('data-url')); });
  });

  CEP.call('ptPing()').then(function (r) {
    if (!r.ok) { say(r.error, 'err', 'status'); return; }
    say('Połączono z Premiere ' + r.app, 'ok', 'status');

    CEP.on('pl.mateusz.prtoolkit.changed', function () { quiet = 0; refresh(false); });
    CEP.call('ptInstallListeners()').then(function (li) {
      if (!li.ok) el('dump').textContent = 'Nasłuch zdarzeń: ' + li.error;
      connected = true;
      setAuto(load('prtoolkit.auto', true));
    });
  });
})();
