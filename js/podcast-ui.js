/* Ekran Podcast: przypisanie torow (osoba = tor audio + tor wideo), odczyt
   glosnosci mikrofonow z plikow, ujecia i ciecie w Premiere.
   Logika: js/podcast.js, odczyt dzwieku: js/audio-src.js + js/autocut.js. */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var esc = ExtrasUI.esc;
  var P = function (n, one, few, many) { return Extras.plural(n, one, few, many); };
  var K = { pairs: 'prtoolkit.podPairs', scope: 'prtoolkit.podScope', opts: 'prtoolkit.podOpts' };
  var COLORS = ['#fff700', '#5ac8fa', '#ff6b9a', '#7ee081'];
  var MAX = 4;
  var FIELDS = [
    { id: 'pdThr', key: 'thr', unit: ' dB' },
    { id: 'pdMargin', key: 'margin', unit: ' dB' },
    { id: 'pdMinShot', key: 'minShot', unit: ' s' },
    { id: 'pdBlip', key: 'blip', unit: ' s' },
    { id: 'pdLead', key: 'lead', unit: ' s' }
  ];

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function store(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }

  var state = {
    info: null, busy: false, plan: null,
    pairs: load(K.pairs, [{ audio: 1, video: 1 }, { audio: 2, video: 2 }]),
    scope: load(K.scope, 'all')
  };

  function say(msg, kind) { ExtrasUI.say('statusPod', msg, kind); }
  function dump(label, v) { el('pdDump').textContent = label + '\n' + JSON.stringify(v, null, 1); }
  function notes(list) {
    el('pdNotes').innerHTML = (list || []).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');
  }
  function tidy(n) { return Math.round(n * 100) / 100; }

  // ---------------------------------------------------------------
  // Ustawienia
  // ---------------------------------------------------------------
  function opts() {
    var o = {};
    FIELDS.forEach(function (f) {
      var lim = Podcast.LIMITS[f.key], v = parseFloat(el(f.id).value);
      o[f.key] = isFinite(v) ? Math.min(lim.max, Math.max(lim.min, v)) : Podcast.DEF[f.key];
    });
    return o;
  }

  function showOpts(o) {
    FIELDS.forEach(function (f) {
      var lim = Podcast.LIMITS[f.key], v = Podcast.opts(o)[f.key];
      el(f.id).min = lim.min;
      el(f.id).max = lim.max;
      el(f.id).step = lim.step;
      el(f.id).value = v;
      el(f.id + 'Val').textContent = tidy(v) + f.unit;
    });
  }

  function dropPlan(msg) {
    if (!state.plan) return;
    state.plan = null;
    el('pdResult').hidden = true;
    el('pdRun').disabled = true;
    say(msg || 'Ustawienia zmienione - kliknij Sprawdź jeszcze raz.');
  }

  // ---------------------------------------------------------------
  // Pary osoba -> tor audio + tor wideo
  // ---------------------------------------------------------------
  function trackLabel(prefix, t) {
    return prefix + t.n + (t.name && !/^(Audio|Video|Wideo) \d+$/.test(t.name) ? ' ' + t.name : '') +
           (t.muted ? ' (wycisz.)' : '');
  }

  function options(list, prefix, cur) {
    var out = (list || []).map(function (t) {
      return '<option value="' + t.n + '"' + (t.n === cur ? ' selected' : '') + '>' + esc(trackLabel(prefix, t)) + '</option>';
    });
    if (!list || !list.some(function (t) { return t.n === cur; })) {
      out.unshift('<option value="' + cur + '" selected>' + prefix + cur + ' (brak)</option>');
    }
    return out.join('');
  }

  function renderPairs() {
    var i = state.info || {}, box = el('pdPairs');
    box.innerHTML = state.pairs.map(function (p, k) {
      return '<div class="pdPair">' +
        '<span class="pdWho" style="background:' + COLORS[k % COLORS.length] + '" title="Osoba ' + (k + 1) + '">' + (k + 1) + '</span>' +
        '<select data-k="' + k + '" data-f="audio" title="Tor z mikrofonem tej osoby">' + options(i.audioTracks, 'A', p.audio) + '</select>' +
        '<i>&rarr;</i>' +
        '<select data-k="' + k + '" data-f="video" title="Tor z kamera tej osoby">' + options(i.videoTracks, 'V', p.video) + '</select>' +
        (state.pairs.length > 2 ? '<button class="zsIcon del" data-del="' + k + '" title="Usuń osobę"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg></button>' : '<span></span>') +
        '</div>';
    }).join('');
    el('pdAdd').hidden = state.pairs.length >= MAX;
  }

  function savePairs() {
    store(K.pairs, state.pairs);
    renderPairs();
    dropPlan();
  }

  function scopeRange() {
    var i = state.info;
    if (!i) return null;
    return state.scope === 'inout' && i.hasInOut ? { a: i.inSec, b: i.outSec } : { a: 0, b: i.end };
  }

  function showInfo() {
    var i = state.info, r = scopeRange();
    el('pdSeq').textContent = i ? i.seq : '—';
    el('pdLen').textContent = r ? AutoCut.clock(r.b - r.a) : '—';
    [].forEach.call(el('pdScope').querySelectorAll('button'), function (b) {
      b.disabled = b.dataset.scope === 'inout' && !(i && i.hasInOut);
      b.classList.toggle('on', b.dataset.scope === (state.scope === 'inout' && i && i.hasInOut ? 'inout' : 'all'));
    });
    renderPairs();
  }

  function readInfo() {
    return CEP.call('ptAutoCutInfo()').then(function (r) {
      state.info = r.ok ? r : null;
      showInfo();
      if (state.plan && !state.busy && state.plan.seq !== seqKey(state.info)) {
        dropPlan('Sekwencja albo In/Out zmienione - kliknij Sprawdź jeszcze raz.');
      }
      return r;
    });
  }

  function seqKey(i) {
    var r = i && (state.scope === 'inout' && i.hasInOut ? i.inSec + '-' + i.outSec : 'all');
    return i ? i.seq + '|' + i.end + '|' + i.fps + '|' + r : '';
  }

  function tmpPath() {
    var dir = CEP.slash((state.info && state.info.tempDir) || CEP.tempDir());
    return dir.replace(/\/+$/, '') + '/prtoolkit-glos-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.txt';
  }

  // ---------------------------------------------------------------
  // Sprawdz
  // ---------------------------------------------------------------
  function showResult(segs, st, range) {
    el('pdResult').hidden = false;
    el('pdShots').textContent = P(st.shots, 'ujęcie', 'ujęcia', 'ujęć') + ' · ' + P(st.cuts, 'cięcie', 'cięcia', 'cięć');
    el('pdPer').innerHTML = st.per.map(function (p, k) {
      return '<span><span class="pdDot" style="background:' + COLORS[k % COLORS.length] + '"></span>Osoba ' + (k + 1) +
             ' <b>' + p.pct.toFixed(0) + '%</b> ' + AutoCut.clock(p.sec) + '</span>';
    }).join('');
    var len = range.b - range.a;
    el('pdBar').innerHTML = segs.map(function (s) {
      return '<div style="width:' + ((s.end - s.start) / len * 100) + '%;background:' + COLORS[s.k % COLORS.length] +
             '" title="Osoba ' + (s.k + 1) + ' · ' + AutoCut.clock(s.start) + '-' + AutoCut.clock(s.end) + '"></div>';
    }).join('');
  }

  function setBusy(btn, on) {
    state.busy = on;
    el('pdCheck').disabled = on;
    el('pdRun').disabled = on || !state.plan;
    btn.classList.toggle('busy', on);
  }

  function check() {
    if (state.busy) return;
    var o = opts(), t0 = Date.now(), bin = ExtrasUI.ffmpegPath(), err = Podcast.checkPairs(state.pairs), range, pairs = state.pairs.slice();
    store(K.opts, o);
    if (err) { say(err, 'err'); return; }
    if (!bin) { say(ExtrasUI.ffmpegHint(), 'err'); return; }
    state.plan = null;
    el('pdResult').hidden = true;
    notes([]);
    setBusy(el('pdCheck'), true);
    say('Czytam klipy...');

    readInfo().then(function (info) {
      if (!info.ok) throw info.error;
      range = scopeRange();
      // Wyciszony tor tez sie liczy - czesto wycisza sie mikrofon na czas montazu.
      return CEP.call('ptAutoCutSources(' + (state.scope === 'inout' ? 'true' : 'false') + ', true)');
    }).then(function (r) {
      if (!r.ok) throw r.error;
      var tracks = pairs.map(function (p) { return p.audio; }), bad = AudioSrc.badText(r.bad, tracks);
      if (bad) throw 'Nie da się czytać z pliku: ' + bad + '. Podcast potrzebuje plików nagrań na torach audio.';
      range = { a: r.from, b: r.to };
      say('Sprawdzam ścieżki w plikach...');
      return AudioSrc.prepare(bin, r.clips).then(function () {
        var per = pairs.map(function (p) {
          var clips = r.clips.filter(function (c) { return c.track === p.audio; });
          return { clips: clips, jobs: AutoCut.sourceJobs(clips, range.a, range.b) };
        });
        var empty = per.map(function (x, k) { return x.clips.length ? null : 'A' + pairs[k].audio; }).filter(Boolean);
        if (empty.length) throw 'Brak klipów audio w zakresie na: ' + empty.join(', ') + '.';
        var all = [], done = 0;
        per.forEach(function (x) { all = all.concat(x.jobs); });
        return AudioSrc.run(bin, all, Podcast.levelArgs, tmpPath, function (i, n) {
          done = i;
          say('Słucham mikrofonów ' + i + '/' + n + '... ' + Math.round((Date.now() - t0) / 1000) + ' s');
        }).then(function () { return { per: per, jobs: all.length, clips: r.clips }; });
      });
    }).then(function (x) {
      var info = state.info, levels = x.per.map(function (q) { return Podcast.trackLevels(q.clips, q.jobs, range.a, range.b); });
      var segs = Podcast.decide(levels, range.a, range.b, o, info.fps), st = Podcast.stats(segs, pairs.length);
      state.plan = Podcast.plan(segs, pairs, range.a, range.b);
      state.plan.seq = seqKey(info);
      showResult(segs, st, range);
      el('pdRun').disabled = st.cuts === 0;
      var quiet = levels.map(function (l, k) {
        var loud = l.filter(function (v) { return v >= o.thr; }).length;
        return loud / Math.max(1, l.length) < 0.02 ? 'A' + pairs[k].audio : null;
      }).filter(Boolean);
      if (quiet.length) notes(['Prawie cisza na ' + quiet.join(', ') + ' - sprawdź przypisanie albo obniż Próg mowy.']);
      dump('Sprawdzenie', { sekundy: ((Date.now() - t0) / 1000).toFixed(1), pary: pairs, ustawienia: o,
                            przebiegiFfmpeg: x.jobs, sciezki: x.clips.map(function (c) { return 'A' + c.track + '=' + (c.sel || 'a:' + (c.sub || 0)); })
                              .filter(function (v, k, arr) { return arr.indexOf(v) === k; }),
                            ujecia: st, pierwsze: state.plan.segs.slice(0, 6) });
      var sec = ((Date.now() - t0) / 1000).toFixed(1) + ' s';
      say(st.cuts ? 'Wychodzi ' + P(st.shots, 'ujęcie', 'ujęcia', 'ujęć') + ' · ' + sec + '. Kliknij Potnij.'
                  : 'Cały zakres to jedna osoba (' + sec + ') - nie ma czego ciąć.', st.cuts ? 'ok' : 'err');
    })['catch'](function (e) {
      say(String(e), 'err');
      dump('Błąd', String(e));
    }).then(function () { setBusy(el('pdCheck'), false); });
  }

  // ---------------------------------------------------------------
  // Potnij
  // ---------------------------------------------------------------
  function run() {
    if (state.busy || !state.plan) return;
    var plan = state.plan, t0 = Date.now();
    setBusy(el('pdRun'), true);
    say('Tnę tory wideo i ustawiam widoczność...');
    readInfo().then(function (info) {
      if (!info.ok) throw info.error;
      if (seqKey(info) !== plan.seq) throw 'Sekwencja albo In/Out zmienione od Sprawdź - kliknij Sprawdź jeszcze raz.';
      return CEP.call('ptPodcastApply(' + JSON.stringify(JSON.stringify(plan)) + ')');
    }).then(function (r) {
      dump('ptPodcastApply', r);
      notes(r.notes && r.notes.length ? r.notes.slice(0, 6) : []);
      if (!r.ok) throw r.error;
      state.plan = null;
      el('pdRun').disabled = true;
      say('Gotowe w ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s: ' + P(r.razors, 'cięcie', 'cięcia', 'cięć') +
          ', widoczne ' + r.on + ', wyłączone ' + r.off + '. Cmd+Z cofa.', 'ok');
    })['catch'](function (e) {
      say(String(e), 'err');
    }).then(function () { setBusy(el('pdRun'), false); el('pdRun').disabled = !state.plan; });
  }

  // ---------------------------------------------------------------
  function init() {
    if (!el('screenPodcast')) return;
    showOpts(load(K.opts, Podcast.DEF));
    FIELDS.forEach(function (f) {
      el(f.id).oninput = function () { el(f.id + 'Val').textContent = tidy(parseFloat(this.value)) + f.unit; };
      el(f.id).onchange = function () { store(K.opts, opts()); dropPlan(); };
    });
    el('pdReset').onclick = function () { showOpts(Podcast.DEF); store(K.opts, Podcast.DEF); dropPlan(); };
    ExtrasUI.segment(el('pdScope'), function (b) {
      state.scope = b.dataset.scope;
      store(K.scope, state.scope);
      showInfo();
      dropPlan();
    });
    el('pdPairs').onchange = function (e) {
      var s = e.target.closest('select');
      if (!s) return;
      state.pairs[Number(s.dataset.k)][s.dataset.f] = Number(s.value);
      savePairs();
    };
    el('pdPairs').onclick = function (e) {
      var b = e.target.closest('[data-del]');
      if (!b) return;
      state.pairs.splice(Number(b.dataset.del), 1);
      savePairs();
    };
    el('pdAdd').onclick = function () {
      var n = state.pairs.length + 1;
      state.pairs.push({ audio: n, video: n });
      savePairs();
    };
    el('pdCheck').onclick = check;
    el('pdRun').onclick = run;
    renderPairs();
    ExtrasUI.onReturn('podcast', function () { if (!state.busy) readInfo(); });
    document.addEventListener('pt:screen', function (e) {
      if (e.detail !== 'podcast') return;
      readInfo().then(function (r) { if (!r.ok) say(r.error, 'err'); });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
