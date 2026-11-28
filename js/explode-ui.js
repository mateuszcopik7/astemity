/* Ekran Exploder - tekst rozbity na warstwy slow albo liter metoda
   rastrowa. Podglad: klatka pierwszego zaznaczonego klipu z ramkami
   podzialu. Rozbij: dla kazdego zaznaczonego klipu klatka, podzial,
   PNG per kawalek, na koncu jedno wywolanie ptExplodeApply. Ustalenia:
   CLAUDE.md, sekcja "Exploder". */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var state = { busy: false, out: '', img: null, unit: 'words', result: null };

  function say(msg, kind) { ExtrasUI.say('statusExplode', msg, kind); }

  function show(label, r) {
    state.out = label + '\n' + JSON.stringify(r, null, 1);
    el('xpDump').textContent = state.out;
    el('xpCopyOut').disabled = false;
  }

  function host(script) {
    return CEP.call(script).then(function (r) {
      if (!r || !r.ok) throw (r && r.error) || 'Brak odpowiedzi z Premiere.';
      return r;
    });
  }

  // Plik od Premiere: pod podana nazwa albo z dopisanym .png. Gotowy, gdy
  // rozmiar przestal rosnac.
  function waitFile(path, ms) {
    var until = Date.now() + ms, last = -1;
    return new Promise(function (resolve) {
      (function tick() {
        var found = [path, path + '.png'].filter(function (p) { return CEP.stat(p).size > 0; })[0];
        if (found) {
          var size = CEP.stat(found).size;
          if (size === last) return resolve(found);
          last = size;
        }
        if (Date.now() > until) return resolve(null);
        setTimeout(tick, 250);
      })();
    });
  }

  function loadImage(path) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject('Nie mogę wczytać PNG: ' + path); };
      img.src = 'data:image/png;base64,' + CEP.readBase64(path);
    });
  }

  /* Klatka jednego klipu (id; brak = zaznaczony) jako obraz. Sciezki
     wideo wracaja do stanu sprzed renderu zawsze, takze po bledzie.
     Wynik: { host, file, img }. */
  function grabFrame(id) {
    var path = CEP.tempDir() + '/astemity-explode.png', frame = null, file = null;
    [path, path + '.png'].forEach(CEP.removeFile);
    var args = JSON.stringify(path) + (id ? ',' + JSON.stringify(id) : '');
    var work = CEP.call('ptExplodeFrame(' + args + ')').then(function (r) {
      frame = r;
      if (!r || !r.ok) throw (r && r.error) || 'Brak odpowiedzi z Premiere.';
      return waitFile(path, 15000);
    }).then(function (found) {
      file = found;
      if (!found) throw 'Premiere nie zapisał PNG w 15 s.';
      return loadImage(found);
    });
    var restore = function () {
      return frame && frame.muted ? CEP.call('ptExplodeRestore(' + JSON.stringify(JSON.stringify(frame.muted)) + ')') : Promise.resolve(null);
    };
    return work.then(function (img) {
      return restore().then(function () { return { host: frame, file: file, img: img }; });
    }, function (e) {
      return restore().then(function () { throw e; });
    });
  }

  function pixels(img) {
    var c = document.createElement('canvas'), ctx = c.getContext('2d');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    ctx.drawImage(img, 0, 0);
    return { canvas: c, ctx: ctx, data: ctx.getImageData(0, 0, c.width, c.height).data };
  }

  // Podglad na szachownicy - widac, czy tlo jest przezroczyste. Ramki:
  // zolta = tusz kawalka, przerywana = prostokat wyciecia.
  function draw() {
    var img = state.img, c = el('xpCanvas'), ctx = c.getContext('2d');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0);
    var data = ctx.getImageData(0, 0, c.width, c.height).data;
    var parts = Explode.segment(data, c.width, c.height, state.unit), px = Math.max(2, Math.round(c.width / 360));
    ctx.lineWidth = px;
    parts.forEach(function (p) {
      ctx.setLineDash([px * 3, px * 3]); ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.strokeRect(p.cut.x, p.cut.y, p.cut.w, p.cut.h);
      ctx.setLineDash([]); ctx.strokeStyle = '#fff700';
      ctx.strokeRect(p.ink.x - px, p.ink.y - px, p.ink.w + px * 2, p.ink.h + px * 2);
    });
    var lines = parts.length ? parts[parts.length - 1].line + 1 : 0;
    el('xpCount').textContent = parts.length + ' warstw, ' + lines + (lines === 1 ? ' linia' : ' linii');
    el('xpPreview').hidden = false;
    return { data: data, parts: parts, lines: lines };
  }

  function segInfo() {
    var d = draw();
    return { unit: state.unit, count: d.parts.length, lines: d.lines,
             ink: d.parts.map(function (p) { return [p.line, p.ink.x, p.ink.y, p.ink.w, p.ink.h]; }) };
  }

  /* PNG pelnej klatki na kazdy kawalek: piksele tylko z prostokata cut,
     reszta przezroczysta. Nazwa: <klip>_<znacznik>_<nr>.png - nowa przy
     kazdym rozbiciu, wiec Premiere nie podsuwa starej wersji z cache. */
  function writeParts(img, unit, dir, name) {
    var px = pixels(img), parts = Explode.segment(px.data, px.canvas.width, px.canvas.height, unit);
    var out = document.createElement('canvas'), ctx = out.getContext('2d');
    var stamp = Date.now().toString(36), base = (name || 'tekst').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 30);
    out.width = px.canvas.width; out.height = px.canvas.height;
    return parts.map(function (p, i) {
      var c = p.cut, file = dir + '/' + base + '_' + stamp + '_' + ('0' + (i + 1)).slice(-2) + '.png';
      ctx.clearRect(0, 0, out.width, out.height);
      ctx.drawImage(px.canvas, c.x, c.y, c.w, c.h, c.x, c.y, c.w, c.h);
      CEP.writeBase64(file, out.toDataURL('image/png').split(',')[1]);
      return file;
    });
  }

  function lock(on) {
    state.busy = on;
    el('xpFrame').disabled = on;
    el('xpRun').disabled = on;
  }

  ExtrasUI.segment(el('xpUnit'), function (b) {
    state.unit = b.getAttribute('data-unit');
    if (!state.img || !state.result) return;
    state.result.segment = segInfo();
    show('Podgląd', state.result);
  });

  el('xpFrame').onclick = function () {
    if (state.busy) return;
    lock(true);
    state.result = null;
    say('Render klatki...', '');
    grabFrame(null).then(function (f) {
      state.img = f.img;
      var px = pixels(f.img);
      state.result = { host: f.host, file: f.file, alpha: Explode.alphaStats(px.data, px.canvas.width, px.canvas.height) };
      state.result.segment = segInfo();
      show('Podgląd', state.result);
      say('Podgląd gotowy. Rozbij wstawi warstwy na oś.', 'ok');
    }).catch(function (e) {
      show('Podgląd', { error: String(e) });
      say(String(e), 'err');
    }).then(function () { lock(false); });
  };

  el('xpRun').onclick = function () {
    if (state.busy) return;
    lock(true);
    var unit = state.unit, log = { unit: unit, clips: [] }, job = { clips: [] }, dir, keyed = [];
    say('Szukam klipów...', '');
    host('ptExplodeDir()').then(function (r) {
      dir = CEP.slash(r.dir);
      return host('ptExplodeTargets()');
    }).then(function (r) {
      // Klipy po kolei - kazda klatka wymaga wyciszenia innych sciezek.
      return r.clips.reduce(function (p, clip, i) {
        return p.then(function () {
          say('Klatka ' + (i + 1) + '/' + r.clips.length + '...', '');
          return grabFrame(clip.id).then(function (f) {
            var files = writeParts(f.img, unit, dir, f.host.name);
            if (f.host.keyed.length) keyed.push(f.host.name);
            log.clips.push({ name: f.host.name, layers: files.length, keyed: f.host.keyed, notes: f.host.notes });
            if (files.length) job.clips.push({ id: f.host.id, files: files, offsets: files.map(function () { return 0; }) });
          });
        });
      }, Promise.resolve());
    }).then(function () {
      if (!job.clips.length) throw 'Na klatce nie ma tekstu - nic do rozbicia.';
      say('Wstawiam warstwy...', '');
      return host('ptExplodeApply(' + JSON.stringify(JSON.stringify(job)) + ')');
    }).then(function (r) {
      log.apply = r;
      var msg = 'Rozbite: ' + r.clips + (r.clips === 1 ? ' klip, ' : ' klipy, ') + r.layers + ' warstw.';
      if (keyed.length) msg += ' Keyframe\'y w: ' + keyed.join(', ') + ' - warstwy mają wygląd ze środka klipu.';
      if (r.warnings.length) msg += ' Uwagi: ' + r.warnings.join('; ');
      say(msg, r.warnings.length || keyed.length ? 'warn' : 'ok');
    }).catch(function (e) {
      log.error = String(e);
      say(String(e), 'err');
    }).then(function () {
      show('Rozbij', log);
      lock(false);
    });
  };

  el('xpCopyOut').onclick = function () {
    ExtrasUI.copyText(state.out).then(function (ok) { say(ok ? 'Skopiowane.' : 'Nie udało się skopiować - zaznacz tekst ręcznie.', ok ? 'ok' : 'err'); });
  };
})();
