/* Ekran Auto-cut: eksport dzwieku sekwencji, wykrycie ciszy przez ffmpeg
   i wyciecie jej z osi. Wszystko lokalnie - nic nie wychodzi do sieci.
   Logika podzialu siedzi w js/autocut.js. */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var esc = ExtrasUI.esc;
  var segment = ExtrasUI.segment;
  var P = function (n, one, few, many) { return Extras.plural(n, one, few, many); };

  var K = { scope: 'prtoolkit.cutScope', db: 'prtoolkit.cutDb', minSil: 'prtoolkit.cutMinSil',
            pad: 'prtoolkit.cutPad', minCut: 'prtoolkit.cutMinCut', source: 'prtoolkit.cutSource',
            skip: 'prtoolkit.cutSkip' };

  var POLL_MS = 700;
  var EXPORT_WAIT = 15 * 60 * 1000;
  var FFMPEG_WAIT = 20 * 60 * 1000;

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function store(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {}
  }

  var state = {
    info: null,
    busy: false,
    probe: null,
    plan: null,                      // ostatni wynik Sprawdz
    scope: load(K.scope, 'all'),
    source: load(K.source, 'files') === 'mix' ? 'mix' : 'files',  // skad dzwiek do analizy
    skip: load(K.skip, [])                                         // tory audio, ktore nie sa mowa
  };

  function say(msg, kind) { ExtrasUI.say('statusCut', msg, kind); }
  function dump(label, v) { el('cuDump').textContent = label + '\n' + JSON.stringify(v, null, 1); }
  function notes(list) {
    el('cuNotes').innerHTML = (list || []).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');
  }

  // ---------------------------------------------------------------
  // Ustawienia z suwakow
  // ---------------------------------------------------------------
  /* Zakresy i kroki bierzemy z AutoCut.LIMITS, zeby nie powtarzac ich w HTML.
     Kazde pole: suwak <id> i wartosc obok w <id>Val. */
  var FIELDS = [
    { id: 'cuDb',     key: 'db',         lim: 'db',         unit: ' dB' },
    { id: 'cuMinSil', key: 'minSilence', lim: 'minSilence', unit: ' s' },
    { id: 'cuPad',    key: 'pad',        lim: 'pad',        unit: ' s' },
    { id: 'cuMinCut', key: 'minCut',     lim: 'minCut',     unit: ' s' }
  ];

  function clamp(v, lim, fallback) {
    var n = parseFloat(String(v).replace(',', '.'));
    if (!isFinite(n)) return fallback;
    return Math.min(lim.max, Math.max(lim.min, n));
  }

  // 0.35000000000000003 -> 0.35, -30 -> -30
  function tidy(n) { return Math.round(n * 100) / 100; }

  function opts() {
    var L = AutoCut.LIMITS, D = AutoCut.DEF, o = {};
    FIELDS.forEach(function (f) {
      o[f.key] = tidy(clamp(el(f.id).value, L[f.lim], D[f.key]));
    });
    return o;
  }

  function showOpts(o) {
    FIELDS.forEach(function (f) {
      var lim = AutoCut.LIMITS[f.lim], v = tidy(clamp(o[f.key], lim, AutoCut.DEF[f.key]));
      el(f.id).min = lim.min;
      el(f.id).max = lim.max;
      el(f.id).step = lim.step;
      el(f.id).value = v;
      el(f.id + 'Val').textContent = v + f.unit;
    });
  }

  function saveOpts() {
    var o = opts();
    showOpts(o);
    store(K.db, o.db); store(K.minSil, o.minSilence);
    store(K.pad, o.pad); store(K.minCut, o.minCut);
    return o;
  }

  // ---------------------------------------------------------------
  // Sekwencja
  // ---------------------------------------------------------------
  /* Zakres, ktory naprawde pojdzie: wybor uzytkownika zostaje zapamietany,
     ale In/Out dziala tylko, gdy znaczniki sa. Gdy wroca - wraca In/Out. */
  function inOut(i) { i = i || state.info; return !!(i && state.scope === 'inout' && i.hasInOut); }

  function scopeLen() {
    var i = state.info;
    if (!i) return 0;
    return inOut(i) ? i.outSec - i.inSec : i.end;
  }

  function setScope(v) {
    state.scope = v;
    store(K.scope, v);
    showInfo();
    dropPlan();
  }

  /* Wynik Sprawdz dotyczy konkretnych ustawien i zakresu. Po zmianie
     ktoregokolwiek "Potnij" cialoby wedlug starych liczb. */
  function dropPlan() {
    if (!state.plan) return;
    state.plan = null;
    el('cuResult').hidden = true;
    el('cuRun').disabled = true;
    say('Ustawienia zmienione - kliknij Sprawdz jeszcze raz.');
  }

  // Sekwencja i zakres, dla ktorych liczony byl plan. Inne w chwili ciecia = stop.
  function seqKey(i) {
    return i ? i.seq + '|' + i.end + '|' + i.fps + '|' + (inOut(i) ? i.inSec + '-' + i.outSec : 'all') : '';
  }

  function setBusy(btn, on) {
    state.busy = on;
    el('cuCheck').disabled = on;
    btn.classList.toggle('busy', on);
  }

  function showInfo() {
    var i = state.info;
    el('cuSeq').textContent = i ? i.seq : '—';
    el('cuLen').textContent = i ? AutoCut.clock(scopeLen()) : '—';
    el('cuTracks').textContent = i ? (i.video + ' wideo, ' + i.audio + ' audio' +
                                      (i.locked ? ' (' + i.locked + ' zablokowane)' : '')) : '—';
    [].forEach.call(el('cuScope').querySelectorAll('button'), function (b) {
      var inout = b.dataset.scope === 'inout';
      b.disabled = inout && !(i && i.hasInOut);
      b.classList.toggle('on', b.dataset.scope === (inOut(i) ? 'inout' : 'all'));
    });
    showSpeech();
  }

  /* Ktore tory audio to mowa. Kazdy tor czytany osobno - gra albo muzyka
     na swoim torze nie zaslania pauz w mowie. Dziala przy dzwieku z plikow;
     mixdown Premiere miesza wszystko, co slychac. */
  function speechTracks() {
    var t = (state.info && state.info.audioTracks) || [];
    return t.filter(function (x) { return !x.muted && state.skip.indexOf(x.n) < 0; }).map(function (x) { return x.n; });
  }

  function showSpeech() {
    var box = el('cuSpeech'), t = (state.info && state.info.audioTracks) || [];
    box.innerHTML = '';
    t.forEach(function (x) {
      var b = document.createElement('button'), on = !x.muted && state.skip.indexOf(x.n) < 0;
      b.className = on ? 'on' : '';
      b.disabled = x.muted || state.source === 'mix';
      b.textContent = 'A' + x.n + (x.name && !/^Audio \d+$/.test(x.name) ? ' ' + x.name : '');
      b.title = x.muted ? 'Tor wyciszony - pomijany' : (on ? 'Liczy sie jako mowa - kliknij, zeby pominac (np. gra, muzyka)' : 'Pomijany - kliknij, zeby liczyl sie jako mowa') +
                ' · ' + x.clips + ' klipow';
      b.onclick = function () {
        var k = state.skip.indexOf(x.n);
        if (k >= 0) state.skip.splice(k, 1); else state.skip.push(x.n);
        store(K.skip, state.skip);
        showSpeech();
        dropPlan();
      };
      box.appendChild(b);
    });
    el('cuSpeechRow').hidden = !t.length;
    el('cuSpeechHint').hidden = state.source !== 'mix';
  }

  // Oddaje surowa odpowiedz - komunikat bledu z Premiere jest konkretniejszy
  // niz cokolwiek, co panel moglby dopisac od siebie.
  function readInfo() {
    return CEP.call('ptAutoCutInfo()').then(function (r) {
      if (!r.ok) { state.info = null; showInfo(); return r; }
      state.info = r;
      showInfo();
      // In/Out przesuniete albo inna sekwencja po Sprawdz - plan juz nie pasuje.
      if (state.plan && !state.busy && state.plan.seq !== seqKey(r)) {
        state.plan = null;
        el('cuResult').hidden = true;
        el('cuRun').disabled = true;
        say('Sekwencja albo In/Out zmienione - kliknij Sprawdz jeszcze raz.');
      }
      return r;
    });
  }

  // ---------------------------------------------------------------
  // Dzwiek
  // ---------------------------------------------------------------
  /* Premiere renderuje eksport we wlasnym tempie - czekamy, az plik
     przestanie rosnac. Dwa odczyty tego samego rozmiaru = koniec. */
  function waitFile(path, onTick) {
    var t0 = Date.now(), last = -1, same = 0;
    return new Promise(function (resolve, reject) {
      (function tick() {
        var s = CEP.stat(path);
        if (s.exists && s.size > 0) {
          same = s.size === last ? same + 1 : 0;
          last = s.size;
          if (same >= 2) { resolve(s.size); return; }
        }
        if (Date.now() - t0 > EXPORT_WAIT) {
          reject('Premiere nie zapisal dzwieku w 15 minut. Sprawdz, czy eksport nie stoi w Media Encoderze.');
          return;
        }
        onTick(Math.round((Date.now() - t0) / 1000));
        setTimeout(tick, POLL_MS);
      })();
    });
  }

  function tmpPath(tag, ext) {
    var dir = CEP.slash((state.info && state.info.tempDir) || CEP.tempDir());
    return dir.replace(/\/+$/, '') + '/prtoolkit-' + tag + '-' + Date.now() + '.' + ext;
  }

  function exportAudio(useInOut) {
    return CEP.call('ptSubsExportAudio(' + (useInOut ? 'true' : 'false') + ')').then(function (r) {
      if (!r.ok) throw r.error;
      return r;
    });
  }

  /* silencedetect pisze na stderr, a CEP.exec oddaje tylko stdout -
     dlatego wykrycia ida do pliku przez ametadata. */
  function detect(wav, o) {
    var out = tmpPath('cisza', 'txt'), bin = ExtrasUI.ffmpegPath();
    if (!bin) return Promise.reject(ExtrasUI.ffmpegHint());
    return CEP.exec(bin, AutoCut.args(wav, out, o), { timeout: FFMPEG_WAIT }).then(function (r) {
      var txt = '';
      if (r.error) { CEP.removeFile(out); throw 'ffmpeg: ' + r.error; }
      if (CEP.stat(out).exists) { try { txt = CEP.readText(out); } catch (e) {} }
      CEP.removeFile(out);
      return txt;
    });
  }

  // ---------------------------------------------------------------
  // Sprawdz
  // ---------------------------------------------------------------
  function showPlan(plan) {
    var s = plan.stats;
    el('cuResult').hidden = false;
    el('cuCount').textContent = P(s.count, 'ciecie', 'ciecia', 'ciec');
    el('cuRemoved').textContent = AutoCut.clock(s.removed) + ' (' + s.percent.toFixed(0) + '%)';
    el('cuAfter').textContent = AutoCut.clock(s.after);
    el('cuRun').disabled = s.count === 0;
  }

  /* Szybka droga: dzwiek z plikow klipow (ffmpeg -vn, bez renderu).
     Wynik: { sil, from, len, how } albo null, gdy trzeba wrocic do
     mixdownu (klip bez pliku, zagniezdzona sekwencja, brak klipow). */
  function fromFiles(useInOut, o, t0) {
    var bin = ExtrasUI.ffmpegPath(), use = speechTracks();
    if (!bin) return Promise.reject(ExtrasUI.ffmpegHint());
    if (!use.length) return Promise.reject('Zaden tor audio nie jest zaznaczony jako mowa.');
    return CEP.call('ptAutoCutSources(' + (useInOut ? 'true' : 'false') + ')').then(function (r) {
      if (!r.ok) throw r.error;
      var bad = AudioSrc.badText(r.bad, use), clips;
      if (bad) return { fallback: 'nie da sie czytac z pliku: ' + bad, src: r };
      say('Sprawdzam sciezki w plikach...');
      // Proba strumieni na wszystkich klipach (grupa to caly plik), analiza na wybranych torach.
      return AudioSrc.prepare(bin, r.clips).then(function () {
        clips = r.clips.filter(function (c) { return use.indexOf(c.track) >= 0; });
        if (!clips.length) return { fallback: 'brak klipow audio na wybranych torach', src: r };
        var jobs = AutoCut.sourceJobs(clips, r.from, r.to);
        return AudioSrc.run(bin, jobs, function (j, out) { return AutoCut.sourceArgs(j, out, o); },
          function () { return tmpPath('cisza', 'txt'); },
          function (i, n) {
            say('Czytam dzwiek z plikow' + (n > 1 ? ' ' + i + '/' + n : '') + '... ' +
                Math.round((Date.now() - t0) / 1000) + ' s');
          }).then(function () {
          return { sil: AutoCut.sourceSilences(clips, jobs, r.from, r.to, o), from: r.from,
                   len: r.to - r.from, src: r, jobs: jobs.length, tracks: use,
                   streams: clips.map(function (c) { return 'A' + c.track + '=' + (c.sel || 'a:' + (c.sub || 0)); })
                     .filter(function (x, k, arr) { return arr.indexOf(x) === k; }) };
        });
      });
    });
  }

  // Wolna droga: mixdown calej sekwencji z Premiere, potem ffmpeg na WAV.
  function fromMixdown(useInOut, o, info, keep) {
    say('Premiere renderuje dzwiek sekwencji...');
    return exportAudio(useInOut).then(function (exp) {
      keep.wav = exp.path;
      dump('Eksport', exp);
      return waitFile(exp.path, function (sec) { say('Premiere renderuje dzwiek... ' + sec + ' s'); });
    }).then(function () {
      say('Szukam ciszy...');
      return detect(keep.wav, o);
    }).then(function (txt) {
      var len = scopeLen();
      return { sil: AutoCut.parse(txt, len), from: useInOut ? info.inSec : 0, len: len };
    });
  }

  function check() {
    if (state.busy) return;
    var o = saveOpts(), useInOut = false, keep = { wav: null }, t0 = Date.now(), how = state.source, why = null;

    setBusy(el('cuCheck'), true);
    state.plan = null;
    el('cuResult').hidden = true;
    el('cuRun').disabled = true;
    notes([]);
    say(how === 'files' ? 'Czytam klipy...' : 'Eksportuje dzwiek sekwencji...');

    readInfo().then(function (info) {
      if (!info.ok) throw info.error;
      useInOut = inOut(info);           // znaczniki czytane teraz, nie przy wejsciu na ekran
      if (how !== 'files') return fromMixdown(useInOut, o, info, keep);
      return fromFiles(useInOut, o, t0).then(function (res) {
        if (!res.fallback) return res;
        // Szybka droga nie przejdzie - wolna, ale zawsze dziala.
        why = res.fallback;
        how = 'mix';
        dump('Z plikow nie da sie', res.src);
        return fromMixdown(useInOut, o, info, keep);
      });
    }).then(function (res) {
      var info = state.info,
          plan = AutoCut.plan(res.sil, { db: o.db, minSilence: o.minSilence, pad: o.pad,
                                         minCut: o.minCut, fps: info.fps, offset: res.from,
                                         duration: res.len });
      plan.seq = seqKey(info);
      plan.range = useInOut ? { a: info.inSec, b: info.outSec } : null;
      state.plan = plan;
      showPlan(plan);
      dump('Sprawdzenie', { sekundy: ((Date.now() - t0) / 1000).toFixed(1), zrodlo: how,
                            dlaczegoMixdown: why, przebiegiFfmpeg: res.jobs,
                            toryMowy: res.tracks, sciezki: res.streams,
                            klipy: res.src ? res.src.clips.length : undefined,
                            wyciszoneTory: res.src ? res.src.mutedTracks : undefined,
                            ustawienia: o, cisze: res.sil.length, ciecia: plan.cuts.length,
                            pierwsze: plan.cuts.slice(0, 5), stats: plan.stats });
      if (why) notes(['Dzwiek z Premiere zamiast z plikow - ' + why + '.']);
      var sec = ((Date.now() - t0) / 1000).toFixed(1) + ' s';
      if (!plan.cuts.length) {
        say('Nie znalazlem ciszy przy tych ustawieniach (' + sec + '). Podnies prog albo skroc "Cisza od".', 'err');
      } else {
        say('Znalazlem ' + P(plan.cuts.length, 'ciecie', 'ciecia', 'ciec') + ' · wylatuje ' +
            AutoCut.clock(plan.stats.removed) + ' · ' + sec, 'ok');
      }
    })['catch'](function (e) {
      say(String(e), 'err');
      var ff = null;
      try { ff = ExtrasUI.ffmpegPath(); } catch (x) {}
      dump('Blad', { blad: String(e), system: CEP.platform(), ffmpeg: ff, zrodlo: state.source });
    }).then(function () {
      if (keep.wav) CEP.removeFile(keep.wav);
      setBusy(el('cuCheck'), false);
    });
  }

  // ---------------------------------------------------------------
  // Potnij
  // ---------------------------------------------------------------
  function run() {
    if (state.busy || !state.plan || !state.plan.cuts.length) return;
    var cuts = state.plan.cuts.map(function (c) { return [c.start, c.end]; }), t0 = Date.now();

    var plan = state.plan;
    setBusy(el('cuRun'), true);
    el('cuRun').disabled = true;

    readInfo().then(function (info) {
      if (!info.ok) throw info.error;
      if (seqKey(info) !== plan.seq) {
        state.plan = null;
        el('cuResult').hidden = true;
        throw 'Sekwencja zmienila sie od sprawdzenia (inna albo inna dlugosc). Kliknij Sprawdz jeszcze raz.';
      }
      say('Tne ' + P(cuts.length, 'ciecie', 'ciecia', 'ciec') + '... Premiere stanie na chwile.');
      return CEP.call('ptAutoCutApply(' + JSON.stringify(JSON.stringify(cuts)) + ', false)');
    }).then(function (r) {
      dump('Ciecie', { sekundy: ((Date.now() - t0) / 1000).toFixed(1), wynik: r, probe: state.probe });
      notes(r.notes || []);
      // Host oddaje ok tylko wtedy, gdy usunal wszystko, co zaplanowal, i
      // dopiero potem przesuwal. Nieudane usuniecie wraca jako blad z Cmd+Z.
      if (!r.ok) { say(r.error, 'err'); return; }
      var msg = 'Gotowe: wyciete ' + P(r.removed, 'klip', 'klipy', 'klipow') + ' · przesuniete ' +
                r.shifted + '. Cofasz przez Cmd+Z.';
      state.plan = null;
      el('cuResult').hidden = true;
      return moveOut(plan).then(function (m) {
        if (m && m.ok) msg += '\nOut przesuniety na ' + AutoCut.clock(m.out) + ' - obejmuje ten sam material.';
        else if (m) msg += '\nOut zostal w starym miejscu - przesun go recznie (' + AutoCut.clock(m.want) + ').';
        say(msg, 'ok');
        return readInfo();
      });
    })['catch'](function (e) {
      say(String(e), 'err');
    }).then(function () {
      setBusy(el('cuRun'), false);
      el('cuRun').disabled = !state.plan;
    });
  }

  /* Po cieciu w zakresie In/Out material miedzy znacznikami jest krotszy
     o sume ciec, a Out stoi w starym miejscu. Przesuwamy go o tyle w lewo. */
  function moveOut(plan) {
    if (!plan.range) return Promise.resolve(null);
    var gone = 0, want;
    plan.cuts.forEach(function (c) { if (c.end <= plan.range.b + 1e-6) gone += c.end - c.start; });
    want = plan.range.b - gone;
    if (!(gone > 0) || want <= plan.range.a) return Promise.resolve(null);
    return CEP.call('ptSeqSetOut(' + want.toFixed(6) + ')').then(function (m) {
      m.want = want;
      if (!m.ok) notes(['Out: ' + m.error + ' ' + (m.notes || []).join(' | ')]);
      return m;
    }, function () { return { ok: false, want: want }; });
  }

  // ---------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------
  showOpts({
    db: load(K.db, AutoCut.DEF.db),
    minSilence: load(K.minSil, AutoCut.DEF.minSilence),
    pad: load(K.pad, AutoCut.DEF.pad),
    minCut: load(K.minCut, AutoCut.DEF.minCut)
  });

  segment(el('cuScope'), function (b) { setScope(b.dataset.scope); });
  [].forEach.call(el('cuSource').querySelectorAll('button'), function (b) {
    b.classList.toggle('on', b.dataset.source === state.source);
  });
  segment(el('cuSource'), function (b) {
    state.source = b.dataset.source;
    store(K.source, state.source);
    showSpeech();
    dropPlan();
  });
  FIELDS.forEach(function (f) {
    // oninput: liczba biegnie z suwakiem. onchange: zapis dopiero po puszczeniu.
    el(f.id).oninput = function () { el(f.id + 'Val').textContent = tidy(parseFloat(this.value)) + f.unit; };
    el(f.id).onchange = function () { saveOpts(); dropPlan(); };
  });
  el('cuReset').onclick = function () {
    showOpts(AutoCut.DEF);
    saveOpts();
    state.plan = null;
    el('cuResult').hidden = true;
    el('cuRun').disabled = true;
    say('Ustawienia wrocily do domyslnych.');
  };
  el('cuCheck').onclick = check;
  el('cuRun').onclick = run;

  ExtrasUI.onReturn('cut', function () { if (!state.busy) readInfo(); });

  document.addEventListener('pt:screen', function (e) {
    if (e.detail !== 'cut') return;
    readInfo().then(function (r) { if (!r.ok) say(r.error, 'err'); });
    // Probe raz na sesje - mowi, co w tej wersji Premiere w ogole istnieje.
    if (state.probe) return;
    CEP.call('ptAutoCutProbe()').then(function (r) {
      state.probe = r;
      if (el('cuDump').textContent === '—') dump('Co umie to Premiere', r);
    });
  });
})();
