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
            pad: 'prtoolkit.cutPad', minCut: 'prtoolkit.cutMinCut' };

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
    scope: load(K.scope, 'all')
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
  function scopeLen() {
    var i = state.info;
    if (!i) return 0;
    return state.scope === 'inout' && i.hasInOut ? i.outSec - i.inSec : i.end;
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

  // Sekwencja, dla ktorej liczony byl plan. Inna w chwili ciecia = stop.
  function seqKey(i) { return i ? i.seq + '|' + i.end + '|' + i.fps : ''; }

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
      b.classList.toggle('on', b.dataset.scope === state.scope);
    });
  }

  // Oddaje surowa odpowiedz - komunikat bledu z Premiere jest konkretniejszy
  // niz cokolwiek, co panel moglby dopisac od siebie.
  function readInfo() {
    return CEP.call('ptAutoCutInfo()').then(function (r) {
      if (!r.ok) { state.info = null; showInfo(); return r; }
      state.info = r;
      if (state.scope === 'inout' && !r.hasInOut) state.scope = 'all';
      showInfo();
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

  function check() {
    if (state.busy) return;
    var o = saveOpts(), useInOut = state.scope === 'inout', wav = null, t0 = Date.now();

    setBusy(el('cuCheck'), true);
    state.plan = null;
    el('cuResult').hidden = true;
    el('cuRun').disabled = true;
    notes([]);
    say('Eksportuje dzwiek sekwencji...');

    readInfo().then(function (info) {
      if (!info.ok) throw info.error;
      if (useInOut && !info.hasInOut) throw 'Sekwencja nie ma znacznikow In i Out.';
      return exportAudio(useInOut);
    }).then(function (exp) {
      wav = exp.path;
      dump('Eksport', exp);
      return waitFile(wav, function (sec) { say('Premiere renderuje dzwiek... ' + sec + ' s'); });
    }).then(function () {
      say('Szukam ciszy...');
      return detect(wav, o);
    }).then(function (txt) {
      var info = state.info,
          len = scopeLen(),
          offset = useInOut ? info.inSec : 0,
          sil = AutoCut.parse(txt, len),
          plan = AutoCut.plan(sil, { db: o.db, minSilence: o.minSilence, pad: o.pad,
                                     minCut: o.minCut, fps: info.fps, offset: offset,
                                     duration: len });
      plan.seq = seqKey(info);
      state.plan = plan;
      showPlan(plan);
      dump('Sprawdzenie', { sekundy: ((Date.now() - t0) / 1000).toFixed(1), ustawienia: o,
                            ciszeZFfmpeg: sil.length, ciecia: plan.cuts.length,
                            pierwsze: plan.cuts.slice(0, 5), stats: plan.stats });
      if (!plan.cuts.length) {
        say('Nie znalazlem ciszy przy tych ustawieniach. Podnies prog albo skroc "Cisza od".', 'err');
      } else {
        say('Znalazlem ' + P(plan.cuts.length, 'ciecie', 'ciecia', 'ciec') + ' · wylatuje ' +
            AutoCut.clock(plan.stats.removed), 'ok');
      }
    })['catch'](function (e) {
      say(String(e), 'err');
      dump('Blad', String(e));
    }).then(function () {
      if (wav) CEP.removeFile(wav);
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
      say('Gotowe: wyciete ' + P(r.removed, 'klip', 'klipy', 'klipow') + ' · przesuniete ' +
          r.shifted + '. Cofasz przez Cmd+Z.', 'ok');
      state.plan = null;
      el('cuResult').hidden = true;
      readInfo();
    })['catch'](function (e) {
      say(String(e), 'err');
    }).then(function () {
      setBusy(el('cuRun'), false);
      el('cuRun').disabled = !state.plan;
    });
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
