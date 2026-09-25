/* Ekran Zestawy Efektow. Cala logika parsowania i pliku siedzi w sets.js,
   tutaj zostaje tylko rysowanie i rozmowa z Premiere. */
(function (root) {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var esc = function (s) { return ExtrasUI.esc(String(s)); };

  var file = Sets.emptyFile();      // zawartosc sets.json
  var draft = null;                 // zestaw w edycji
  var draftNew = false;
  var lib = { path: null, entries: [], state: 'idle', error: null };
  var fx = { video: [], audio: [], state: 'idle', error: null };

  function cfgPath() { return CEP.configDir() + '/sets.json'; }

  // ---------------------------------------------------------------
  // Debugger
  // ---------------------------------------------------------------
  /* Kazde wywolanie do Premiere ladzie tutaj w calosci. Bez tego
     "nie dziala" nie da sie rozstrzygnac bez zgadywania. */
  var logLines = [];

  function logIt(label, data) {
    logLines.push('=== ' + label + ' @ ' + new Date().toLocaleTimeString() + ' ===');
    logLines.push(typeof data === 'string' ? data : JSON.stringify(data, null, 1));
    if (logLines.length > 400) logLines = logLines.slice(-400);
    if (el('zsLog')) el('zsLog').textContent = logLines.join('\n');
  }

  // Jedna droga do Premiere - wszystko przechodzi przez log.
  function host(call) {
    logIt('-> ' + call.split('(')[0], call.length > 400 ? call.slice(0, 400) + ' ...' : call);
    return CEP.call(call).then(function (r) {
      logIt('<- ' + call.split('(')[0], r);
      return r;
    });
  }

  // ---------------------------------------------------------------
  // Plik z zestawami
  // ---------------------------------------------------------------
  function load() {
    var p = cfgPath(), text = null;
    try { if (CEP.fileExists(p)) text = CEP.readText(p); } catch (e) {}
    file = Sets.loadFile(text);
  }

  function save() {
    try {
      CEP.writeText(cfgPath(), JSON.stringify(file, null, 1));
      return true;
    } catch (e) {
      ExtrasUI.say('zsStatus', 'Nie moge zapisac: ' + e, 'err');
      return false;
    }
  }

  // ---------------------------------------------------------------
  // Biblioteka presetow - indeks nazw
  // ---------------------------------------------------------------
  /* 69 MB leci strumieniem, a w pamieci zostaja same nazwy z pozycjami.
     Sam preset czytamy dopiero przy wyborze, po zakresie bajtow. */
  /* Indeks biblioteki raz na sesje. W trakcie indeksowania kazdy chetny
     dostaje ta sama obietnice (wczesniej "Naloz" w tym czasie widzial pusta
     liste i zglaszal presety jako zaginione). Zmiana rozmiaru pliku = nowy
     preset zapisany w Premiere - indeks od nowa. */
  function indexLibrary() {
    var scanner, path;
    if (lib.state === 'busy') return lib.promise;
    if (lib.state === 'ok' && CEP.stat(lib.path).size === lib.size) return Promise.resolve(lib);
    path = CEP.presetLibrary();
    if (!path) {
      lib.state = 'err';
      lib.error = CEP.node() ? 'Nie znalazlem biblioteki presetow Premiere.'
                             : 'Biblioteka presetow wymaga Node - ' + CEP.restartHint() + '.';
      paintLib();
      return Promise.resolve(lib);
    }
    lib.path = path;
    lib.state = 'busy';
    paintLib();
    scanner = Sets.makeScanner();
    lib.promise = CEP.readChunks(path, function (chunk) { scanner.push(chunk); }).then(function (r) {
      if (r.error) { lib.state = 'err'; lib.error = r.error; paintLib(); return lib; }
      lib.entries = Sets.presetsOnly(scanner.end(r.size));
      lib.size = r.size;
      lib.state = 'ok';
      paintLib();
      return lib;
    }, function (e) {
      lib.state = 'err';
      lib.error = String(e && e.message || e);
      paintLib();
      return lib;
    });
    return lib.promise;
  }

  function loadEffects() {
    if (fx.state === 'busy' || fx.state === 'ok') return Promise.resolve(fx);
    fx.state = 'busy';
    return host('ptSetsEffectList()').then(function (r) {
      if (!r.ok) { fx.state = 'err'; fx.error = r.error; paintLib(); return fx; }
      fx.video = r.video || [];
      fx.audio = r.audio || [];
      fx.state = 'ok';
      paintLib();
      return fx;
    });
  }

  function paintLib() {
    var parts = [];
    if (lib.state === 'busy') parts.push('Czytam biblioteke presetow...');
    else if (lib.state === 'ok') parts.push(lib.entries.length + ' presetow');
    else if (lib.state === 'err') parts.push('Presety: ' + lib.error);
    if (fx.state === 'busy') parts.push('pobieram liste efektow...');
    else if (fx.state === 'ok') parts.push((fx.video.length + fx.audio.length) + ' efektow');
    else if (fx.state === 'err') parts.push('Efekty: ' + fx.error);
    if (el('zsSource')) el('zsSource').textContent = parts.join(' | ');
  }

  // ---------------------------------------------------------------
  // Szukajka
  // ---------------------------------------------------------------
  function effectHits(q) {
    var out = [], i, add = function (name, media) {
      if (out.length < 20 && Sets.fold(name).indexOf(Sets.fold(q)) >= 0) {
        out.push({ kind: 'effect', displayName: name, media: media });
      }
    };
    for (i = 0; i < fx.video.length; i++) add(fx.video[i], 'video');
    for (i = 0; i < fx.audio.length; i++) add(fx.audio[i], 'audio');
    return out;
  }

  // Ile razy ten preset / efekt jest juz w edytowanym zestawie.
  function usedCount(kind, hit) {
    return draft.items.filter(function (it) {
      if (it.kind !== kind) return false;
      return kind === 'preset' ? it.name === hit.name
                               : it.displayName === hit.displayName && it.media === hit.media;
    }).length;
  }

  function hitHtml(kind, i, hit, tag, label) {
    var n = usedCount(kind, hit);
    return '<button class="zsHit' + (n ? ' used' : '') + '" data-' + kind + '="' + i + '">' +
           '<span class="zsTag">' + tag + '</span>' + esc(label) +
           (n ? '<span class="zsUsed">' + (n > 1 ? 'x' + n : 'dodany') + '</span>' : '') +
           '</button>';
  }

  var kbIndex = 0;   // wynik podswietlony klawiatura; Enter dodaje wlasnie jego

  function paintHits() {
    var q = el('zsSearch').value, box = el('zsHits'), hits, effects, html;
    if (!q.replace(/^\s+|\s+$/g, '')) { box.innerHTML = ''; box.hidden = true; box.lastHits = null; return; }
    hits = Sets.search(lib.entries, q, 20);
    effects = effectHits(q);
    html = hits.map(function (e, i) { return hitHtml('preset', i, e, 'preset', e.name); });
    html = html.concat(effects.map(function (e, i) {
      return hitHtml('effect', i, e, e.media === 'audio' ? 'audio' : 'efekt', e.displayName);
    }));
    box.hidden = false;
    box.innerHTML = html.length ? html.join('') : '<div class="hint">Nic nie pasuje.</div>';
    box.lastHits = { presets: hits, effects: effects };
    markKb(false);
  }

  function hitButtons() { return el('zsHits').querySelectorAll('.zsHit'); }

  function markKb(scroll) {
    var b = hitButtons(), i;
    if (kbIndex >= b.length) kbIndex = b.length - 1;
    if (kbIndex < 0) kbIndex = 0;
    for (i = 0; i < b.length; i++) b[i].classList.toggle('kb', i === kbIndex);
    if (scroll && b[kbIndex]) b[kbIndex].scrollIntoView({ block: 'nearest' });
  }

  function pickHit(b) {
    var hits = el('zsHits').lastHits;
    if (!b || !hits) return;
    if (b.dataset.preset !== undefined) addPreset(hits.presets[Number(b.dataset.preset)]);
    else addEffect(hits.effects[Number(b.dataset.effect)]);
  }

  // Strzalki wybieraja, Enter dodaje, Esc czysci.
  function searchKeys(ev) {
    var n = hitButtons().length;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (!n) return;
      ev.preventDefault();
      kbIndex = (kbIndex + (ev.key === 'ArrowDown' ? 1 : -1) + n) % n;
      markKb(true);
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      pickHit(hitButtons()[kbIndex]);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      el('zsSearch').value = '';
      kbIndex = 0;
      paintHits();
    }
  }

  // ---------------------------------------------------------------
  // Pozycje zestawu
  // ---------------------------------------------------------------
  function addPreset(entry) {
    var xml, res;
    try { xml = CEP.readRange(lib.path, entry.start, entry.end); }
    catch (e) { ExtrasUI.say('zsStatus', String(e), 'err'); return; }
    res = Sets.parsePreset(xml, entry.name);
    if (!res.ok) { ExtrasUI.say('zsStatus', res.error, 'err'); return; }
    draft.items.push({ kind: 'preset', fmt: res.fmt, name: res.name, comps: res.comps });
    ExtrasUI.say('zsStatus', 'Dodane: ' + res.name + skippedNote(res.comps), 'ok');
    paintDraft();
  }

  function addEffect(e) {
    draft.items.push({ kind: 'effect', displayName: e.displayName, media: e.media });
    ExtrasUI.say('zsStatus', 'Dodane: ' + e.displayName, 'ok');
    paintDraft();
  }

  // Plik .prfpset z dysku. Ta sama budowa co wpis w bibliotece.
  function addPresetText(xml, fileName) {
    var res = Sets.parsePreset(String(xml), fileName.replace(/\.prfpset$/i, ''));
    if (!res.ok) { ExtrasUI.say('zsStatus', fileName + ': ' + res.error, 'err'); return; }
    draft.items.push({ kind: 'preset', fmt: res.fmt, name: res.name, comps: res.comps });
    ExtrasUI.say('zsStatus', 'Dodane z pliku: ' + res.name + skippedNote(res.comps), 'ok');
    paintDraft();
  }

  function isPresetFile(name) {
    if (/\.prfpset$/i.test(name)) return true;
    ExtrasUI.say('zsStatus', 'To nie jest plik .prfpset: ' + name, 'err');
    return false;
  }

  function addFromFile(f) {
    var rd = new FileReader();
    if (!isPresetFile(f.name)) return;
    rd.onload = function () { addPresetText(rd.result, f.name); };
    rd.onerror = function () { ExtrasUI.say('zsStatus', 'Nie moge odczytac pliku.', 'err'); };
    rd.readAsText(f);
  }

  function addFromDialog() {
    var fs = window.cep && window.cep.fs, r;
    if (!fs) { ExtrasUI.say('zsStatus', 'Brak okna wyboru plikow.', 'err'); return; }
    r = fs.showOpenDialog(true, false, 'Presety .prfpset', '', ['prfpset']);
    if (!r || r.err || !r.data || !r.data.length) return;
    [].slice.call(r.data).forEach(function (p) {
      var name = p.split(/[\\/]/).pop();
      if (!isPresetFile(name)) return;
      try { addPresetText(CEP.readText(p), name); }
      catch (e) { ExtrasUI.say('zsStatus', String(e), 'err'); }
    });
  }

  // Maski i bloby (Arb*) nie maja settera - mowimy wprost, co przepadnie.
  function skippedNote(comps) {
    var sk = [];
    comps.forEach(function (c) { sk = sk.concat(c.skipped || []); });
    return sk.length ? ' (pominiete: ' + sk.join(', ') + ')' : '';
  }

  /* Zrzut z klipu. To jest droga dla presetow i efektow z panelu Effects:
     przeciagasz je w Premiere na klip, zaznaczasz go i pobierasz. Kazdy
     efekt klipu wchodzi jako osobna pozycja - zbedne usuwasz krzyzykiem. */
  function grabFromClip() {
    ExtrasUI.say('zsStatus', 'Czytam klip...', '');
    return host('ptSetsGrab()').then(function (r) {
      var items, skipped;
      if (!r.ok) { ExtrasUI.say('zsStatus', r.error, 'err'); return; }
      items = Sets.fromGrab(r);
      if (!items.length) { ExtrasUI.say('zsStatus', 'Klip nie ma czytelnych efektow.', 'err'); return; }
      draft.items = draft.items.concat(items);
      skipped = r.skipped || [];
      ExtrasUI.say('zsStatus', 'Pobrane z "' + r.clip.name + '": ' + items.length + ' efektow' +
        (skipped.length ? ', pominiete: ' + skipped.join('; ') : ''), 'ok');
      paintDraft();
    });
  }

  function itemLabel(it) {
    if (it.kind === 'effect') return it.displayName;
    return (it.grabbed ? 'Z klipu: ' : '') + it.name +
           (it.comps.length > 1 ? ' (' + it.comps.length + ' efekty)' : '');
  }

  var ANCHOR = { 'in': 'od poczatku klipu', out: 'do konca klipu', scale: 'rozciagniety na klip' };

  function itemDetail(it) {
    var keys = 0, i, j;
    if (it.kind === 'effect') return 'efekt, wartosci domyslne';
    if (Sets.stale(it)) return it.grabbed ? 'stary zapis - pobierz z klipu jeszcze raz'
                                         : 'stary zapis - odswieze przy nakladaniu';
    if (Sets.legacyColor(it)) return 'kolor zapisany przed poprawka moze byc przesuniety - pobierz z klipu jeszcze raz';
    for (i = 0; i < it.comps.length; i++) {
      for (j = 0; j < it.comps[i].params.length; j++) {
        if (it.comps[i].params[j].keys.length) keys++;
      }
    }
    return it.comps.map(function (c) { return c.displayName; }).join(', ') +
           (keys ? ' | ' + keys + ' param. z keyframe, ' + (ANCHOR[it.comps[0].anchor] || '') : '') +
           colors(it);
  }

  // Kolory pozycji w hex - widac, co dokladnie pojdzie do Premiere.
  function colors(it) {
    var out = [];
    it.comps.forEach(function (c) {
      (c.params || []).forEach(function (p) {
        if (p.value && p.value.color && !p.off) out.push(p.name + ' ' + (p.value.hex || p.value.color.join(',')));
      });
    });
    return out.length ? ' | ' + out.join(', ') : '';
  }

  /* Ruch i Krycie z klipu: kazdy parametr do wlaczenia albo wylaczenia.
     Wylaczony nie rusza tej wartosci na klipie, na ktory nakladasz. */
  function paramChips(it, i) {
    if (it.kind !== 'preset' || !it.grabbed) return '';
    var html = '';
    it.comps.forEach(function (c, ci) {
      if (!c.intrinsic) return;
      (c.params || []).forEach(function (p, pi) {
        html += '<button class="zsPar' + (p.off ? '' : ' on') + '" data-par="' + i + '.' + ci + '.' + pi + '"' +
                ' title="' + (p.off ? 'Wlacz - wartosc z klipu pojdzie na inne klipy' : 'Wylacz - zostanie wartosc klipu') + '">' +
                esc(p.name || ('#' + p.index)) + (p.keys && p.keys.length ? ' *' : '') + '</button>';
      });
    });
    return html ? '<span class="zsParams">' + html + '</span>' : '';
  }

  function toggleParam(ref) {
    var a = ref.split('.').map(Number), p = draft.items[a[0]].comps[a[1]].params[a[2]];
    if (p.off) delete p.off; else p.off = true;
    paintDraft();
  }

  var svg = function (d) { return '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="' + d + '"/></svg>'; };
  var ICON = { up: svg('M4 10l4-4 4 4'), down: svg('M4 6l4 4 4-4'), del: svg('M4.5 4.5l7 7M11.5 4.5l-7 7') };

  function paintDraft() {
    var list = el('zsItems');
    if (!draft.items.length) {
      list.innerHTML = '<div class="hint">Pusto. Znajdz preset albo efekt powyzej, ' +
                       'albo przeciagnij go w Premiere na klip i kliknij Pobierz z klipu.</div>';
    } else {
      list.innerHTML = draft.items.map(function (it, i) {
        return '<div class="zsItem">' +
          '<span class="zsNum">' + (i + 1) + '</span>' +
          '<span class="zsItemText"><b>' + esc(itemLabel(it)) + '</b>' +
          '<span class="zsItemSub">' + esc(itemDetail(it)) + '</span>' + paramChips(it, i) + '</span>' +
          '<button class="zsIcon" data-up="' + i + '" title="Wyzej"' +
            (i === 0 ? ' disabled' : '') + '>' + ICON.up + '</button>' +
          '<button class="zsIcon" data-down="' + i + '" title="Nizej"' +
            (i === draft.items.length - 1 ? ' disabled' : '') + '>' + ICON.down + '</button>' +
          '<button class="zsIcon del" data-del="' + i + '" title="Usun">' + ICON.del + '</button>' +
          '</div>';
      }).join('');
    }
    el('zsCount').textContent = draft.items.length
      ? Sets.countEffects(draft) + ' efektow na klip' : '';
    if (el('zsSearch')) paintHits();
  }

  /* Zamiana miejscami dwoch pozycji. FLIP: zapamietaj polozenie, przerysuj,
     przesun wiersze z powrotem na stare miejsce i puszczaj do nowego. */
  function moveAnimated(from, to) {
    var rows = el('zsItems').children, before = [], after, keep, i;
    if (to < 0 || to >= draft.items.length) return;
    for (i = 0; i < rows.length; i++) before.push(rows[i].getBoundingClientRect().top);
    Sets.moveItem(draft, from, to);
    paintDraft();
    after = el('zsItems').children;
    [[to, from], [from, to]].forEach(function (p) {
      var row = after[p[0]], dy = before[p[1]] - row.getBoundingClientRect().top;
      row.style.transition = 'none';
      row.style.transform = 'translateY(' + dy + 'px)';
    });
    void el('zsItems').offsetWidth;
    [from, to].forEach(function (k) {
      after[k].style.transition = '';
      after[k].style.transform = '';
    });
    after[to].classList.add('moved');
    // Fokus zostaje na strzalce, zeby dalo sie klikac dalej bez szukania.
    keep = after[to].querySelector('[data-' + (to < from ? 'up' : 'down') + ']');
    if (keep && !keep.disabled) keep.focus();
  }

  var removed = null;   // ostatnio usunieta pozycja, do Cofnij

  function removeItem(i) {
    var it = draft.items.splice(i, 1)[0], s = el('zsStatus');
    removed = { item: it, at: i };
    paintDraft();
    ExtrasUI.say('zsStatus', 'Usunieto: ' + itemLabel(it) + ' ', 'ok');
    s.insertAdjacentHTML('beforeend', '<button class="plain small" data-undo="1">Cofnij</button>');
  }

  function undoRemove() {
    if (!removed) return;
    draft.items.splice(Math.min(removed.at, draft.items.length), 0, removed.item);
    ExtrasUI.say('zsStatus', 'Przywrocono: ' + itemLabel(removed.item), 'ok');
    removed = null;
    paintDraft();
  }

  // ---------------------------------------------------------------
  // Lista zestawow
  // ---------------------------------------------------------------
  /* Lista: foldery (zwijane, stan zapamietany), pod nimi zestawy bez
     folderu. Zestaw przeciaga sie na naglowek albo wnetrze folderu;
     "Bez folderu" pojawia sie jako cel tylko w trakcie przeciagania. */
  var COLLAPSED = 'prtoolkit.setsCollapsed';
  function collapsed() {
    try { return JSON.parse(localStorage.getItem(COLLAPSED)) || {}; } catch (e) { return {}; }
  }
  function setCollapsed(name, on) {
    var c = collapsed();
    if (on) c[name] = 1; else delete c[name];
    try { localStorage.setItem(COLLAPSED, JSON.stringify(c)); } catch (e) {}
  }

  function setCard(s) {
    return '<div class="zsSet" draggable="true" data-set="' + esc(s.id) + '" title="Przeciagnij na folder">' +
      '<div class="zsSetHead"><b>' + esc(s.name) + '</b>' +
      '<span class="zsItemSub">' + s.items.length + ' pozycji, ' +
      Sets.countEffects(s) + ' efektow</span></div>' +
      '<div class="zsSetBtns">' +
      '<button class="primary small" data-apply="' + s.id + '">Naloz</button>' +
      '<button class="plain small" data-edit="' + s.id + '">Edytuj</button>' +
      '<button class="plain small" data-drop="' + s.id + '">Usun</button>' +
      '</div></div>';
  }

  var CHEV = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3 7.5 6 4.5 9" fill="none" ' +
             'stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function paintList() {
    var box = el('zsList'), groups = Sets.grouped(file), shut = collapsed();
    if (!file.sets.length && groups.length === 1) {
      box.innerHTML = '<div class="hint">Nie masz jeszcze zadnego zestawu.</div>';
      return;
    }
    box.innerHTML = groups.map(function (g) {
      if (!g.folder) {
        return '<div class="zsGroup zsRoot' + (g.sets.length ? '' : ' empty') + '" data-folder="">' +
          '<div class="zsRootDrop">Bez folderu</div>' + g.sets.map(setCard).join('') + '</div>';
      }
      var closed = !!shut[g.folder];
      return '<div class="zsGroup zsFolderBox' + (closed ? ' closed' : '') + '" data-folder="' + esc(g.folder) + '">' +
        '<div class="zsFolderHead" data-toggle="' + esc(g.folder) + '">' +
        '<span class="zsChev">' + CHEV + '</span>' +
        '<b class="zsFolderTitle" title="Podwojny klik zmienia nazwe">' + esc(g.folder) + '</b>' +
        '<span class="zsItemSub">' + g.sets.length + '</span>' +
        '<button class="plain small zsFolderDel" data-fdel="' + esc(g.folder) + '" title="Usun folder - zestawy zostaja, bez folderu">Usun</button>' +
        '</div>' +
        '<div class="zsFolderBody">' + (g.sets.length ? g.sets.map(setCard).join('')
          : '<div class="hint zsFolderEmpty">Pusto - przeciagnij tu zestaw.</div>') + '</div></div>';
    }).join('');
  }

  function folderSaved(msg) {
    if (!save()) return;
    paintList();
    ExtrasUI.say('zsStatus', msg, 'ok');
  }

  function openFolderForm(open) {
    el('zsFolderForm').hidden = !open;
    el('zsFolderNew').hidden = open;
    if (open) { el('zsFolderName').value = ''; el('zsFolderName').focus(); }
  }

  function addFolderNow() {
    var name = el('zsFolderName').value, err = Sets.addFolder(file, name);
    if (err) { ExtrasUI.say('zsStatus', err, 'err'); return; }
    openFolderForm(false);
    folderSaved('Folder "' + file.folders[file.folders.length - 1] + '". Przeciagnij na niego zestaw.');
  }

  function dropFolder(name, btn) {
    if (!btn.classList.contains('confirm')) {
      btn.classList.add('confirm');
      btn.textContent = 'Na pewno?';
      ExtrasUI.say('zsStatus', 'Kliknij jeszcze raz, aby usunac folder "' + name + '". Zestawy z niego zostaja, trafiaja pod foldery.', '');
      setTimeout(function () { btn.classList.remove('confirm'); btn.textContent = 'Usun'; }, 3000);
      return;
    }
    Sets.removeFolder(file, name);
    setCollapsed(name, false);
    folderSaved('Usunieto folder "' + name + '". Zestawy sa teraz bez folderu.');
  }

  // Zmiana nazwy w miejscu: podwojny klik na nazwie, Enter zapisuje, Esc cofa.
  function renameInline(title) {
    var old = title.closest('[data-folder]').dataset.folder, input = document.createElement('input'), done = false;
    input.className = 'field zsFolderRename';
    input.value = old;
    input.maxLength = 40;
    title.replaceWith(input);
    input.focus();
    input.select();
    var finish = function (keep) {
      if (done) return;
      done = true;
      if (!keep || input.value === old) { paintList(); return; }
      var err = Sets.renameFolder(file, old, input.value);
      if (err) { ExtrasUI.say('zsStatus', err, 'err'); paintList(); return; }
      var name = input.value.replace(/\s+/g, ' ').trim();
      if (collapsed()[old]) { setCollapsed(old, false); setCollapsed(name, true); }
      folderSaved('Folder nazywa sie teraz "' + name + '".');
    };
    input.onkeydown = function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      if (e.key === 'Escape') finish(false);
    };
    input.onblur = function () { finish(true); };
    input.onmousedown = input.onclick = function (e) { e.stopPropagation(); };
  }

  // Przeciaganie zestawow (HTML5 drag and drop).
  var dragId = null;
  function armListDrag() {
    var list = el('zsList');
    list.addEventListener('dragstart', function (e) {
      var card = e.target.closest && e.target.closest('.zsSet');
      if (!card) return;
      dragId = card.dataset.set;
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', dragId); } catch (x) {}
      // Zmiana ukladu w samym dragstart (pole "Bez folderu" nad lista)
      // przerywa przeciaganie w Chromium - klasy dopiero w nastepnym kroku.
      setTimeout(function () {
        if (dragId !== card.dataset.set) return;
        card.classList.add('lifted');
        list.classList.add('dragging');
      }, 0);
    });
    var endDrag = function () {
      dragId = null;
      list.classList.remove('dragging');
      [].forEach.call(list.querySelectorAll('.lifted, .over'), function (n) { n.classList.remove('lifted', 'over'); });
    };
    list.addEventListener('dragend', endDrag);
    list.addEventListener('dragover', function (e) {
      var g = dragId && e.target.closest('.zsGroup');
      if (!g) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      [].forEach.call(list.querySelectorAll('.zsGroup.over'), function (n) { if (n !== g) n.classList.remove('over'); });
      g.classList.add('over');
    });
    list.addEventListener('drop', function (e) {
      var g = dragId && e.target.closest('.zsGroup'), s, to;
      if (!g) return;
      e.preventDefault();
      e.stopPropagation();
      s = Sets.findSet(file, dragId);
      to = g.dataset.folder;
      endDrag();
      if (!s || (s.folder || '') === to) return;
      Sets.moveSet(file, s.id, to);
      setCollapsed(to, false);
      // Przerysowanie po zakonczeniu przeciagania: przerysowana w trakcie
      // karta znika z DOM i dragend juz do niej nie trafia.
      setTimeout(function () {
        folderSaved('"' + s.name + '" ' + (to ? 'w folderze "' + to + '".' : 'bez folderu.'));
      }, 0);
    });
  }

  function paintFolderField() {
    el('zsFolder').value = draft.folder || '';
    el('zsFolders').innerHTML = Sets.folderList(file).map(function (f) {
      return '<option value="' + esc(f) + '"></option>';
    }).join('');
  }

  // Edytor wjezdza z prawej (w glab), lista wraca z lewej - jak ekrany panelu.
  function view(which, animate) {
    var show = el(which === 'list' ? 'zsListView' : 'zsEditView');
    el('zsListView').hidden = which !== 'list';
    el('zsEditView').hidden = which !== 'edit';
    // Dolny pasek: na liscie "Stworz zestaw", w edytorze Zapisz i Anuluj.
    el('zsNew').hidden = el('zsClearRow').hidden = which !== 'list';
    el('zsSave').hidden = el('zsCancel').hidden = which !== 'edit';
    show.classList.remove('enter', 'enterBack');
    if (!animate) return;
    void show.offsetWidth;
    show.classList.add(which === 'edit' ? 'enter' : 'enterBack');
  }

  function startNew() {
    draft = Sets.newSet('');
    draft.name = '';           // pusta nazwa, zeby bylo widac podpowiedz
    draftNew = true;
    openEditor();
  }

  function startEdit(id) {
    var s = Sets.findSet(file, id);
    if (!s) return;
    draft = JSON.parse(JSON.stringify(s));   // kopia: Anuluj ma naprawde cofac
    draftNew = false;
    openEditor();
  }

  function openEditor() {
    view('edit', true);
    removed = null;
    kbIndex = 0;
    el('zsSearch').value = '';
    el('zsHits').innerHTML = '';
    el('zsHits').hidden = true;
    el('zsEditTitle').textContent = draftNew ? 'Nowy zestaw' : 'Edycja zestawu';
    el('zsName').value = draft.name;
    paintFolderField();
    ExtrasUI.say('zsStatus', 'Dodaj efekty albo presety i kliknij Zapisz.', '');
    paintDraft();
    paintLib();
    indexLibrary();
    loadEffects();
  }

  function saveDraft() {
    var err, cur;
    draft.name = el('zsName').value.replace(/^\s+|\s+$/g, '');
    var folder = el('zsFolder').value.replace(/\s+/g, ' ').replace(/^ | $/g, '');
    if (folder) draft.folder = folder; else delete draft.folder;
    err = Sets.validate(draft);
    if (err) { ExtrasUI.say('zsStatus', err, 'err'); return; }
    if (draftNew) file.sets.push(draft);
    else {
      cur = Sets.findSet(file, draft.id);
      file.sets[file.sets.indexOf(cur)] = draft;
    }
    file.folders = Sets.folderList(file);
    if (!save()) return;
    paintList();
    view('list', true);
    ExtrasUI.say('zsStatus', 'Zapisane: ' + draft.name, 'ok');
  }

  // ---------------------------------------------------------------
  // Nakladanie
  // ---------------------------------------------------------------
  /* Pozycje z pierwszej wersji parsera mialy zle wartosci (Skala 0, Krycie 0).
     Odswiezamy je z biblioteki po nazwie, zanim cokolwiek pojdzie do Premiere. */
  function refresh(set) {
    var old = set.items.filter(function (it) { return Sets.stale(it) && !it.grabbed; });
    if (!old.length) return Promise.resolve([]);
    return indexLibrary().then(function () {
      var lost = [];
      set.items.forEach(function (it, i) {
        var e, res;
        if (!Sets.stale(it) || it.grabbed) return;
        e = lib.entries.filter(function (x) { return x.name === it.name; })[0];
        res = e ? Sets.parsePreset(CEP.readRange(lib.path, e.start, e.end), e.name) : null;
        if (res && res.ok) set.items[i] = { kind: 'preset', fmt: res.fmt, name: res.name, comps: res.comps };
        else lost.push(it.name);
      });
      save();
      return lost;
    });
  }

  /* Dwa wywolania: najpierw dlugosci zaznaczonych klipow, potem jedno
     nakladanie. Klucze liczymy tutaj, bo zaleza od dlugosci klipu
     (kotwica do konca, preset rozciagany). */
  var applying = false;

  function apply(id, btn) {
    var set = Sets.findSet(file, id), lost = [];
    if (!set || applying) return;
    applying = true;
    el('zsList').classList.add('busy');
    if (btn) btn.classList.add('busy');
    el('zsOut').hidden = true;
    ExtrasUI.say('zsStatus', 'Nakladam...', '');
    refresh(set).then(function (l) {
      lost = l;
      if (set.items.some(function (it) { return Sets.stale(it); })) {
        throw new Error('Zestaw ma pozycje w starym zapisie - otworz Edytuj i dodaj je jeszcze raz.');
      }
      return host('ptSetsClips()');
    }).then(function (c) {
      var ops = [], byDur = {}, clips = [], plan, i, key;
      if (!c.ok) throw new Error(c.error);
      for (i = 0; i < c.clips.length; i++) {
        key = c.clips[i].dur.toFixed(4);
        if (byDur[key] === undefined) {
          byDur[key] = ops.length;
          ops.push(Sets.buildOps(set, c.clips[i].dur, c.fd));
        }
        clips.push(byDur[key]);
      }
      plan = { timeBase: set.timeBase || 'in', count: c.clips.length, ops: ops, clips: clips };
      return host('ptSetsApply(' + JSON.stringify(JSON.stringify(plan)) + ')');
    }).then(function (r) {
      var ok = 0, failed = [], warn = [], i;
      if (!r.ok) throw new Error(r.error);
      for (i = 0; i < r.results.length; i++) {
        ok += r.results[i].applied.length;
        failed = failed.concat(r.results[i].failed);
        warn = warn.concat(r.results[i].warnings);
      }
      if (lost.length) failed.unshift('Nie ma juz w bibliotece: ' + lost.join(', '));
      ExtrasUI.say('zsStatus',
        r.clips + ' klipow, ' + ok + ' efektow' +
        (failed.length ? ', nie weszlo: ' + failed.length : ''),
        failed.length ? 'err' : 'ok');
      el('zsOut').hidden = !(failed.length || warn.length);
      el('zsOut').textContent = failed.concat(warn).join('\n');
    }).catch(function (e) {
      ExtrasUI.say('zsStatus', e.message || String(e), 'err');
    }).then(function () {
      applying = false;
      el('zsList').classList.remove('busy');
      if (btn) btn.classList.remove('busy');
    });
  }

  /* Dwa osobne przyciski na zaznaczone klipy:
     'fx'     - Wyczysc efekty: dodane efekty precz, Ruch i Krycie zostaja,
     'motion' - Reset Ruchu: Ruch i Krycie do domyslnych, efekty zostaja.
     Dwa klikniecia - oba kasuja prace na klipie. */
  var CLEAR = {
    fx: { btn: 'zsClear', label: 'Wyczysc efekty', busy: 'Usuwam efekty...',
          ask: 'Kliknij jeszcze raz: wszystkie efekty z zaznaczonych klipow znikna. Ruch i Krycie zostaja.' },
    motion: { btn: 'zsReset', label: 'Reset Ruchu', busy: 'Przywracam Ruch i Krycie...',
              ask: 'Kliknij jeszcze raz: Ruch i Krycie zaznaczonych klipow wroca do domyslnych, keyframe\'y znikna. Efekty zostaja.' }
  };

  function clearClips(what) {
    var c = CLEAR[what], btn = el(c.btn);
    if (applying) return;
    if (!btn.classList.contains('confirm')) {
      btn.classList.add('confirm');
      btn.textContent = 'Na pewno?';
      ExtrasUI.say('zsStatus', c.ask, '');
      setTimeout(function () { btn.classList.remove('confirm'); btn.textContent = c.label; }, 3000);
      return;
    }
    btn.classList.remove('confirm');
    btn.textContent = c.label;
    applying = true;
    btn.classList.add('busy');
    el('zsOut').hidden = true;
    ExtrasUI.say('zsStatus', c.busy, '');
    host('ptSetsClear(' + JSON.stringify(what) + ')').then(function (r) {
      var removed = 0, reset = 0, lines = [], msg;
      if (!r.ok) throw new Error(r.error);
      r.clips.forEach(function (k) {
        removed += k.removed;
        reset += k.reset.length;
        if (k.left.length) lines.push(k.clip + ': nie zeszlo ' + k.left.join(', '));
        k.notes.forEach(function (n) { lines.push(k.clip + ': ' + n); });
      });
      msg = what === 'fx'
        ? 'Usuniete efekty: ' + removed + ' z ' + r.clips.length + ' klipow.'
        : 'Ruch i Krycie przywrocone na ' + r.clips.length + ' klipach' + (reset ? ' (' + reset + ' param.)' : ' - juz byly domyslne') + '.';
      ExtrasUI.say('zsStatus', msg + ' Cmd+Z cofa.',
        r.clips.some(function (k) { return k.left.length; }) ? 'err' : 'ok');
      el('zsOut').hidden = !lines.length;
      el('zsOut').textContent = lines.join('\n');
    }).catch(function (e) {
      ExtrasUI.say('zsStatus', e.message || String(e), 'err');
    }).then(function () {
      applying = false;
      btn.classList.remove('busy');
    });
  }

  // Dwa klikniecia jak w Grid: pierwsze pyta, drugie usuwa.
  function dropSet(id, btn) {
    var s = Sets.findSet(file, id);
    if (!s) return;
    if (!btn.classList.contains('confirm')) {
      btn.classList.add('confirm');
      btn.textContent = 'Na pewno?';
      ExtrasUI.say('zsStatus', 'Kliknij jeszcze raz, aby usunac "' + s.name + '".', '');
      setTimeout(function () {
        btn.classList.remove('confirm');
        btn.textContent = 'Usun';
      }, 3000);
      return;
    }
    file.sets.splice(file.sets.indexOf(s), 1);
    if (save()) { paintList(); ExtrasUI.say('zsStatus', 'Usunieto zestaw "' + s.name + '".', 'ok'); }
  }

  // ---------------------------------------------------------------
  // Zdarzenia
  // ---------------------------------------------------------------
  function armDrop() {
    var zone = el('zsFile');
    ['dragenter', 'dragover'].forEach(function (n) {
      zone.addEventListener(n, function (ev) { ev.preventDefault(); zone.classList.add('over'); });
    });
    zone.addEventListener('dragleave', function () { zone.classList.remove('over'); });
    zone.addEventListener('drop', function (ev) {
      var dt = ev.dataTransfer, i;
      ev.preventDefault();
      zone.classList.remove('over');
      if (dt.files && dt.files.length) {
        for (i = 0; i < dt.files.length; i++) addFromFile(dt.files[i]);
        return;
      }
      // Z panelu Effects Premiere nie wysyla nic, co webview moze odczytac.
      ExtrasUI.say('zsStatus', 'Premiere nie przekazuje efektow z panelu Effects do rozszerzen. ' +
        'Przeciagnij je na klip i kliknij Pobierz z klipu.', 'err');
    });
  }

  function init() {
    if (!el('zsList')) return;
    load();
    paintList();
    view('list');

    el('zsNew').onclick = startNew;
    el('zsClear').onclick = function () { clearClips('fx'); };
    el('zsReset').onclick = function () { clearClips('motion'); };
    el('zsGrab').onclick = grabFromClip;
    el('zsDiag').onclick = function () {
      host('ptSetsDiag()').then(function (r) {
        el('zsDebug').hidden = false;
        ExtrasUI.say('zsStatus', r.ok ? 'Diagnostyka w debuggerze nizej.' : r.error,
                     r.ok ? 'ok' : 'err');
      });
    };
    el('zsLogCopy').onclick = function () {
      ExtrasUI.copyText(logLines.join('\n')).then(function (ok) {
        ExtrasUI.say('zsStatus', ok ? 'Skopiowane' : 'Nie udalo sie skopiowac', ok ? 'ok' : 'err');
      });
    };
    el('zsLogClear').onclick = function () { logLines = []; el('zsLog').textContent = ''; };
    el('zsDebugToggle').onclick = function () {
      el('zsDebug').hidden = !el('zsDebug').hidden;
    };
    el('zsSave').onclick = saveDraft;
    el('zsCancel').onclick = function () {
      view('list', true);
      ExtrasUI.say('zsStatus', 'Zmiany odrzucone.', '');
    };
    el('zsFile').onclick = addFromDialog;
    el('zsSearch').oninput = function () { kbIndex = 0; paintHits(); };
    el('zsSearch').onkeydown = searchKeys;
    el('zsStatus').onclick = function (ev) {
      if (ev.target.closest('[data-undo]')) undoRemove();
    };
    el('zsName').oninput = function () { draft.name = el('zsName').value; };

    el('zsHits').onclick = function (ev) { pickHit(ev.target.closest('.zsHit')); };

    el('zsItems').onclick = function (ev) {
      var b = ev.target.closest('button'), d;
      if (!b) return;
      d = b.dataset;
      if (d.par !== undefined) toggleParam(d.par);
      else if (d.up !== undefined) moveAnimated(Number(d.up), Number(d.up) - 1);
      else if (d.down !== undefined) moveAnimated(Number(d.down), Number(d.down) + 1);
      else if (d.del !== undefined) removeItem(Number(d.del));
    };

    el('zsList').onclick = function (ev) {
      var b = ev.target.closest('button'), d, head;
      if (!b) {
        head = ev.target.closest('[data-toggle]');
        if (head && !ev.target.closest('input')) {
          var box = head.parentNode, shut = !box.classList.contains('closed');
          box.classList.toggle('closed', shut);
          setCollapsed(head.dataset.toggle, shut);
        }
        return;
      }
      d = b.dataset;
      if (d.apply) apply(d.apply, b);
      else if (d.edit) startEdit(d.edit);
      else if (d.drop) dropSet(d.drop, b);
      else if (d.fdel !== undefined) dropFolder(d.fdel, b);
    };
    el('zsList').ondblclick = function (ev) {
      var t = ev.target.closest('.zsFolderTitle');
      if (t) renameInline(t);
    };
    el('zsFolderNew').onclick = function () { openFolderForm(true); };
    el('zsFolderCancel').onclick = function () { openFolderForm(false); };
    el('zsFolderOk').onclick = addFolderNow;
    el('zsFolderName').onkeydown = function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') addFolderNow();
      if (e.key === 'Escape') openFolderForm(false);
    };
    armListDrag();

    armDrop();
  }

  document.addEventListener('DOMContentLoaded', init);
  root.SetsUI = { apply: apply };
})(this);
