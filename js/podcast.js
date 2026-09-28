/* Podcast: kto mowi, ten jest w kadrze. Czysta logika bez DOM i Premiere.
   Kazda osoba ma swoj tor audio (swoj mikrofon) i swoj tor wideo (swoja
   kamere). Glosnosc torow co STEP sekund -> w kazdej chwili mowca to tor
   wyraznie glosniejszy od reszty -> ujecia -> ciecia na torach wideo i
   wylaczone (Enable) klipy kamer, ktore w tym czasie nie mowia.
   Odczyt dzwieku: wspolny z Auto-cut (AutoCut.sourceJobs/sourceInput) -
   kazdy tor osobno, bez mieszania. Testy: node test/test-podcast.js */
(function (root) {
  'use strict';

  var AutoCut = root.AutoCut || (typeof require === 'function' ? require('./autocut.js') : null);

  var STEP = 0.1;          // okno pomiaru glosnosci, s
  var FLOOR = -120;        // "brak dzwieku" w dB

  var DEF = {
    thr: -45,        // ponizej tego tor milczy (dBFS)
    margin: 6,       // o tyle dB mowca musi byc glosniejszy od reszty (przeslych z drugiego mikrofonu)
    minShot: 2,      // krotsze ujecie dokleja sie do sasiada
    blip: 0.4,       // krotsza wypowiedz (kaszel, "mhm") nie zmienia kamery
    lead: 0.2        // ciecie tyle wczesniej niz poczatek wypowiedzi
  };

  var LIMITS = {
    thr: { min: -70, max: -20, step: 1 },
    margin: { min: 0, max: 20, step: 1 },
    minShot: { min: 0.5, max: 10, step: 0.5 },
    blip: { min: 0, max: 2, step: 0.1 },
    lead: { min: 0, max: 1, step: 0.05 }
  };

  function num(v, d) { var n = parseFloat(v); return isFinite(n) ? n : d; }

  function opts(o) {
    o = o || {};
    var out = {};
    Object.keys(DEF).forEach(function (k) { out[k] = num(o[k], DEF[k]); });
    return out;
  }

  /* Filtr ffmpeg: 16 kHz, okna po STEP s (1600 probek), RMS kazdego okna do
     pliku przez ametadata - jak wykrycia ciszy w Auto-cut. */
  function levelFilter(out) {
    return 'aresample=16000,asetnsamples=n=' + Math.round(16000 * STEP) + ':p=0,' +
           'astats=metadata=1:reset=1,ametadata=mode=print:key=lavfi.astats.Overall.RMS_level:file=' +
           AutoCut.filterPath(out);
  }

  function levelArgs(j, out) { return AutoCut.sourceInput(j, levelFilter(out)); }

  // "pts_time:1.2" + "lavfi.astats.Overall.RMS_level=-23.4" -> [dB, ...] co STEP.
  function parseLevels(text) {
    var lines = String(text || '').split(/\r?\n/), out = [], t = null, i, m, v, k;
    for (i = 0; i < lines.length; i++) {
      m = /pts_time:\s*(-?[\d.]+)/.exec(lines[i]);
      if (m) { t = parseFloat(m[1]); continue; }
      m = /RMS_level=(\S+)/.exec(lines[i]);
      if (m && t !== null) {
        v = parseFloat(m[1]);
        k = Math.round(t / STEP);
        out[k] = isFinite(v) ? v : FLOOR;
      }
    }
    for (i = 0; i < out.length; i++) if (out[i] === undefined) out[i] = FLOOR;
    return out;
  }

  /* Glosnosc jednej osoby na siatce osi [a, b) co STEP: z jej klipow audio
     (moze ich byc kilka po cieciach), przez punkt wejscia i predkosc. */
  function trackLevels(clips, jobs, a, b) {
    var n = Math.max(0, Math.ceil((b - a) / STEP - 1e-9)), out = [], i, c, k, t, m, j, idx, v, by = {};
    for (i = 0; i < n; i++) out.push(FLOOR);
    (jobs || []).forEach(function (q) {
      if (!q.levels) q.levels = parseLevels(q.text);
      (by[q.key] = by[q.key] || []).push(q);
    });
    for (k = 0; k < (clips || []).length; k++) {
      c = clips[k];
      var list = by[AutoCut.jobKey(c)] || [], sp = c.speed > 0 ? c.speed : 1;
      var i0 = Math.max(0, Math.floor((c.start - a) / STEP)), i1 = Math.min(n, Math.ceil((c.end - a) / STEP));
      for (i = i0; i < i1; i++) {
        t = a + (i + 0.5) * STEP;
        if (t < c.start || t >= c.end) continue;
        m = c.inPoint + (t - c.start) * sp;
        for (j = 0; j < list.length; j++) {
          if (m < list[j].from || m >= list[j].to) continue;
          idx = Math.floor((m - list[j].from) / STEP);
          v = list[j].levels[idx];
          if (v !== undefined && v > out[i]) out[i] = v;
          break;
        }
      }
    }
    return out;
  }

  /* Kto mowi w kazdym oknie: najglosniejszy tor nad progiem i o margin dB
     nad kazdym innym. Inaczej (cisza, obie osoby naraz) - null. */
  function raw(levels, o) {
    var n = levels.length ? levels[0].length : 0, out = [], i, k, best, second, who;
    for (i = 0; i < n; i++) {
      best = FLOOR - 1; second = FLOOR - 1; who = null;
      for (k = 0; k < levels.length; k++) {
        if (levels[k][i] > best) { second = best; best = levels[k][i]; who = k; }
        else if (levels[k][i] > second) second = levels[k][i];
      }
      out.push(best >= o.thr && best - second >= o.margin ? who : null);
    }
    return out;
  }

  // Serie tej samej wartosci: [{ k, i0, i1 }] (i1 bez wlasnego okna).
  function runs(list) {
    var out = [], i;
    for (i = 0; i < list.length; i++) {
      if (out.length && out[out.length - 1].k === list[i]) out[out.length - 1].i1 = i + 1;
      else out.push({ k: list[i], i0: i, i1: i + 1 });
    }
    return out;
  }

  /* Ujecia na osi [a, b].
     1. Krotkie wypowiedzi (blip) nie licza sie - kaszel nie przelacza kamery.
     2. Cisza i mowienie naraz trzymaja ostatnia osobe.
     3. Ujecie krotsze od minShot dokleja sie do dluzszego sasiada.
     4. Ciecie o lead wczesniej - kamera jest juz na osobie, gdy zaczyna mowic.
     5. Granice na klatkach (fps). */
  function decide(levels, a, b, o, fps) {
    o = opts(o);
    var r = raw(levels, o), i, k, rr, segs, first = null, cur, changed, best, bi, prev, next, cut, lo;
    var blip = Math.round(o.blip / STEP);
    runs(r).forEach(function (q) {
      if (q.k !== null && q.i1 - q.i0 < blip) for (i = q.i0; i < q.i1; i++) r[i] = null;
    });
    for (i = 0; i < r.length && first === null; i++) if (r[i] !== null) first = r[i];
    if (first === null) first = 0;
    cur = first;
    for (i = 0; i < r.length; i++) { if (r[i] === null) r[i] = cur; else cur = r[i]; }

    segs = runs(r).map(function (q) {
      return { k: q.k, start: a + q.i0 * STEP, end: Math.min(b, a + q.i1 * STEP) };
    });
    if (!segs.length) segs = [{ k: first, start: a, end: b }];
    segs[segs.length - 1].end = b;

    // 3. najkrotsze po kolei do dluzszego sasiada, az wszystkie >= minShot
    do {
      changed = false;
      best = Infinity; bi = -1;
      for (i = 0; i < segs.length && segs.length > 1; i++) {
        var d = segs[i].end - segs[i].start;
        if (d < o.minShot && d < best) { best = d; bi = i; }
      }
      if (bi >= 0) {
        prev = segs[bi - 1]; next = segs[bi + 1];
        if (prev && next && prev.k === next.k) {
          prev.end = next.end;
          segs.splice(bi, 2);
        } else if (prev && (!next || prev.end - prev.start >= next.end - next.start)) {
          prev.end = segs[bi].end;
          segs.splice(bi, 1);
        } else {
          next.start = segs[bi].start;
          segs.splice(bi, 1);
        }
        changed = true;
      }
      for (i = 1; i < segs.length; i++) {
        if (segs[i].k === segs[i - 1].k) { segs[i - 1].end = segs[i].end; segs.splice(i, 1); i--; }
      }
    } while (changed);

    // 4 i 5: wyprzedzenie i klatki; ujecie nie moze sie przez to zapasc
    for (i = 1; i < segs.length; i++) {
      cut = segs[i].start - o.lead;
      lo = segs[i - 1].start + STEP;
      if (fps > 0) cut = Math.round(cut * fps) / fps;
      if (cut <= lo) cut = segs[i].start;
      segs[i - 1].end = cut;
      segs[i].start = cut;
    }
    return segs;
  }

  function stats(segs, speakers) {
    var total = 0, per = [], i;
    for (i = 0; i < speakers; i++) per.push(0);
    segs.forEach(function (s) { total += s.end - s.start; per[s.k] += s.end - s.start; });
    return { shots: segs.length, cuts: Math.max(0, segs.length - 1), total: total,
             per: per.map(function (v) { return { sec: v, pct: total > 0 ? v / total * 100 : 0 }; }) };
  }

  /* Plan dla host.jsx: tory wideo biorace udzial i ujecia z numerem toru
     wideo do pokazania. Pozostale tory z listy w tym czasie wylaczone. */
  function plan(segs, pairs, a, b) {
    var video = [];
    pairs.forEach(function (p) { if (video.indexOf(p.video) < 0) video.push(p.video); });
    return { from: a, to: b, video: video,
             segs: segs.map(function (s) { return { start: s.start, end: s.end, v: pairs[s.k].video }; }) };
  }

  // Pary osoba -> (audio, wideo): kazdy tor raz, co najmniej dwie osoby.
  function checkPairs(pairs) {
    var a = {}, v = {}, i;
    if (!pairs || pairs.length < 2) return 'Potrzeba co najmniej dwoch osob.';
    for (i = 0; i < pairs.length; i++) {
      if (!(pairs[i].audio > 0) || !(pairs[i].video > 0)) return 'Osoba ' + (i + 1) + ': wybierz tor audio i tor wideo.';
      if (a[pairs[i].audio]) return 'Tor A' + pairs[i].audio + ' jest przypisany dwa razy.';
      if (v[pairs[i].video]) return 'Tor V' + pairs[i].video + ' jest przypisany dwa razy.';
      a[pairs[i].audio] = v[pairs[i].video] = true;
    }
    return null;
  }

  var api = { STEP: STEP, FLOOR: FLOOR, DEF: DEF, LIMITS: LIMITS, opts: opts,
              levelFilter: levelFilter, levelArgs: levelArgs, parseLevels: parseLevels,
              trackLevels: trackLevels, raw: raw, decide: decide, stats: stats, plan: plan,
              checkPairs: checkPairs };
  root.Podcast = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(this);
