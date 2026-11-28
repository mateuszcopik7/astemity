/* Logika narzedzi dodatkowych (Rozdzialy, Beaty, Eksport shortow, SFX).
   Czysta matematyka i tekst - nie wie nic o Premiere ani o DOM.
   Dziala w panelu i w Node (testy). */
(function (root) {
  'use strict';

  // --- czas ---
  // 75.4 -> "1:15", 3725 -> "1:02:05". YouTube bierze pelne sekundy w dol.
  function clock(sec) {
    var s = Math.max(0, Math.floor(sec + 1e-6));
    var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = s % 60;
    var mm = h ? (m < 10 ? '0' : '') + m : String(m);
    return (h ? h + ':' : '') + mm + ':' + (r < 10 ? '0' : '') + r;
  }

  // Polska liczba mnoga: 1 klip, 2 klipy, 5 klipow, 22 klipy, 12 klipow.
  function plural(n, one, few, many) {
    var d = n % 10, dd = n % 100;
    var w = n === 1 ? one : (d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many);
    return n + ' ' + w;
  }

  // --- Rozdzialy YouTube z markerow ---
  // Wymagania YouTube: pierwszy na 0:00, min. 3 rozdzialy, kazdy >= 10 s.
  var CH_MIN_COUNT = 3, CH_MIN_LEN = 10;

  // markers: [{sec, name, comment}], sec liczone od poczatku sekwencji.
  // end: dlugosc sekwencji w sekundach (do sprawdzenia ostatniego rozdzialu).
  function chapters(markers, end) {
    var list = markers
      .map(function (m, i) {
        var title = String(m.name || '').trim() || String(m.comment || '').trim() ||
                    'Rozdział ' + (i + 1);
        return { sec: Math.max(0, m.sec), title: title };
      })
      .sort(function (a, b) { return a.sec - b.sec; });
    var problems = [], i, len;

    // Markery w tej samej sekundzie - YouTube pokaze tylko jeden.
    list = list.filter(function (c, i) {
      if (i && Math.floor(c.sec) === Math.floor(list[i - 1].sec)) {
        problems.push('Dwa markery w ' + clock(c.sec) + ' - zostaje pierwszy.');
        return false;
      }
      return true;
    });

    if (!list.length || Math.floor(list[0].sec) !== 0) {
      list.unshift({ sec: 0, title: 'Intro', added: true });
      problems.push('Brak markera na 0:00 - dopisano "Intro".');
    }
    if (list.length < CH_MIN_COUNT) {
      problems.push('YouTube wymaga min. ' + CH_MIN_COUNT + ' rozdziałów, jest ' + list.length + '.');
    }
    for (i = 0; i < list.length; i++) {
      len = (i + 1 < list.length ? list[i + 1].sec : end) - list[i].sec;
      if (len < CH_MIN_LEN) {
        problems.push('"' + list[i].title + '" trwa ' + Math.max(0, Math.round(len)) +
                      ' s - YouTube wymaga min. ' + CH_MIN_LEN + ' s.');
      }
    }

    return {
      text: list.map(function (c) { return clock(c.sec) + ' ' + c.title; }).join('\n'),
      items: list,
      problems: problems,
      valid: !problems.some(function (p) { return !/dopisano/.test(p); })
    };
  }

  // --- Bloki montazu (Eksport shortow) ---
  // clips: [{start, end}] w sekundach, z dowolnych torow. Klipy, miedzy
  // ktorymi przerwa jest mniejsza niz gap, naleza do tego samego bloku.
  function blocks(clips, gap) {
    var sorted = clips
      .filter(function (c) { return c.end > c.start; })
      .sort(function (a, b) { return a.start - b.start; });
    var out = [], cur = null;
    sorted.forEach(function (c) {
      if (cur && c.start - cur.end < gap) {
        cur.end = Math.max(cur.end, c.end);
        cur.clips++;
      } else {
        cur = { start: c.start, end: c.end, clips: 1 };
        out.push(cur);
      }
    });
    return out;
  }

  // --- Beaty ---
  var HOP = 256, WIN = 512;

  // Sila uderzen: wzrost energii (log) miedzy kolejnymi oknami.
  function onsetEnvelope(pcm) {
    var n = Math.floor((pcm.length - WIN) / HOP) + 1, env = new Float32Array(Math.max(0, n));
    var prev = 0, i, j, e, s;
    for (i = 0; i < n; i++) {
      e = 0;
      for (j = 0; j < WIN; j++) { s = pcm[i * HOP + j]; e += s * s; }
      e = Math.log(1e-9 + e / WIN);
      env[i] = i ? Math.max(0, e - prev) : 0;
      prev = e;
    }
    return env;
  }

  function autocorr(env, lag) {
    var sum = 0, i;
    for (i = lag; i < env.length; i++) sum += env[i] * env[i - lag];
    return sum / (env.length - lag);
  }

  function comb(env, lag) {
    return lag + 1 < env.length ? Math.max(autocorr(env, lag - 1), autocorr(env, lag), autocorr(env, lag + 1)) : 0;
  }

  // Wierzcholek paraboli przez trzy punkty wokol lag - ulamek probki.
  function refine(env, lag) {
    var a = autocorr(env, lag - 1), b = autocorr(env, lag), c = autocorr(env, lag + 1);
    var d = a - 2 * b + c;
    return d < 0 ? lag + 0.5 * (a - c) / d : lag;
  }

  /* Okres beatu (w oknach obwiedni) z autokorelacji, w zakresie minBpm..maxBpm.
     Lekka preferencja okolic 120 BPM rozstrzyga dwuznacznosc x2 / x0.5.
     Precyzja: maksimum przy 4x okresie, podzielone przez 4. */
  function period(env, rate, minBpm, maxBpm) {
    var fps = rate / HOP, best = 0, bestLag = 0, lag, v, w, bpm, k, j, top, topLag;
    var lo = Math.max(2, Math.floor(fps * 60 / maxBpm)), hi = Math.ceil(fps * 60 / minBpm);
    for (lag = lo; lag <= hi && lag < env.length - 1; lag++) {
      bpm = 60 * fps / lag;
      w = Math.exp(-0.5 * Math.pow(Math.log(bpm / 120) / Math.LN2 / 1.4, 2));
      // Grzebien: prawdziwy puls powtarza sie tez co 2 i 4 okresy (takt).
      // Rytm wewnatrz taktu (np. 4/3 tempa w hip-hopie) tego nie robi.
      v = (autocorr(env, lag) + comb(env, lag * 2) + comb(env, lag * 4)) * w;
      if (v > best) { best = v; bestLag = lag; }
    }
    if (!bestLag) return null;
    for (k = 4; k > 1; k /= 2) {
      if (bestLag * k + 3 >= env.length / 2) continue;
      top = -1; topLag = bestLag * k;
      for (j = bestLag * k - 2; j <= bestLag * k + 2; j++) {
        v = autocorr(env, j);
        if (v > top) { top = v; topLag = j; }
      }
      return refine(env, topLag) / k;
    }
    return refine(env, bestLag);
  }

  /* pcm: Float32Array mono, rate: Hz. Zwraca {bpm, beats:[sek]}.
     Sledzenie beatow programowaniem dynamicznym (Ellis 2007): kazdy beat
     dostaje sile uderzenia plus kare za odstep rozny od okresu. Wynik jest
     spojny w calym utworze - pojedynczy hi-hat nie przesuwa siatki. */
  var TIGHT = 100, SLOW = 66;

  function detectBeats(pcm, rate, opts) {
    opts = opts || {};
    var env = onsetEnvelope(pcm), n = env.length;
    var per = period(env, rate, opts.minBpm || 60, opts.maxBpm || 180);
    if (!per) return { bpm: null, beats: [] };
    // Ponizej 66 BPM to prawie zawsze pol tempa (takt 4/4 liczony po 2).
    if (60 * rate / HOP / per < SLOW) per /= 2;
    // Reczna korekta tempa z panelu: 2 = dwa razy szybciej, 0.5 = wolniej.
    if (opts.scale) per /= opts.scale;

    var sd = std(env) || 1, score = new Float64Array(n), back = new Int32Array(n);
    var lo = Math.round(per / 2), hi = Math.round(per * 2), t, j, best, bi, v, d;
    for (t = 0; t < n; t++) {
      // Poprzednik tylko, gdy podnosi wynik - inaczej beat zaczyna nowy lancuch.
      best = 0; bi = -1;
      for (j = Math.max(0, t - hi); j <= t - lo; j++) {
        d = Math.log((t - j) / per);
        v = score[j] - TIGHT * d * d;
        if (v > best) { best = v; bi = j; }
      }
      score[t] = env[t] / sd + best;
      back[t] = bi;
    }

    // Start od najlepszego wyniku w ostatnim okresie, potem wstecz.
    var last = n - 1;
    for (t = Math.max(0, n - Math.round(per)); t < n; t++) if (score[t] > score[last]) last = t;
    var idx = [];
    for (t = last; t >= 0; t = back[t]) idx.push(t);
    idx.reverse();

    // Cisza: bez beatu tam, gdzie nic nie uderza.
    var floor = peakFloor(env), reach = Math.max(1, Math.round(per * 0.15)), m;
    var beats = [];
    idx.forEach(function (i) {
      m = 0;
      for (j = Math.max(0, i - reach); j <= Math.min(n - 1, i + reach); j++) m = Math.max(m, env[j]);
      // Uderzenie weszlo w ostatnie HOP probek okna i.
      if (m >= floor) beats.push((i * HOP + WIN - HOP / 2) / rate);
    });
    return { bpm: Math.round(60 * rate / HOP / per * 10) / 10, beats: beats };
  }

  function std(a) {
    var m = 0, v = 0, i;
    for (i = 0; i < a.length; i++) m += a[i];
    m /= a.length || 1;
    for (i = 0; i < a.length; i++) v += (a[i] - m) * (a[i] - m);
    return Math.sqrt(v / (a.length || 1));
  }

  // Prog "cos uderza": 20% mediany niezerowych wartosci obwiedni powyzej sredniej.
  function peakFloor(env) {
    var v = [], i, mean = 0;
    for (i = 0; i < env.length; i++) mean += env[i];
    mean /= env.length || 1;
    for (i = 0; i < env.length; i++) if (env[i] > mean) v.push(env[i]);
    if (!v.length) return Infinity;
    v.sort(function (a, b) { return a - b; });
    return v[Math.floor(v.length / 2)] * 0.2;
  }

  // Co n-ty beat (1, 2, 4), zaczynajac od pierwszego.
  function everyNth(beats, n) {
    return beats.filter(function (b, i) { return i % n === 0; });
  }

  // --- SFX ---
  var AUDIO_EXT = /\.(wav|mp3|aiff?|m4a|aac|flac|ogg|caf)$/i;

  function fold(s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\u0142/g, 'l');
  }

  // Kazde slowo zapytania musi wystapic w nazwie albo w sciezce wzglednej.
  // Trafienia w nazwie wyzej. files: [{name, rel, path}]
  function searchSfx(files, query, limit) {
    var words = fold(query).split(/[\s_\-.]+/).filter(Boolean);
    var hits = [];
    files.forEach(function (f) {
      var name = fold(f.name), rel = fold(f.rel), score = 0, ok = true;
      words.forEach(function (w) {
        if (name.indexOf(w) >= 0) score += name.indexOf(w) === 0 ? 3 : 2;
        else if (rel.indexOf(w) >= 0) score += 1;
        else ok = false;
      });
      if (ok) hits.push({ f: f, score: score });
    });
    hits.sort(function (a, b) { return b.score - a.score || a.f.name.localeCompare(b.f.name); });
    return hits.slice(0, limit || 200).map(function (h) { return h.f; });
  }

  root.Extras = {
    clock: clock, plural: plural, chapters: chapters, blocks: blocks,
    onsetEnvelope: onsetEnvelope, detectBeats: detectBeats, everyNth: everyNth,
    AUDIO_EXT: AUDIO_EXT, searchSfx: searchSfx,
    CH_MIN_COUNT: CH_MIN_COUNT, CH_MIN_LEN: CH_MIN_LEN
  };
  if (typeof module !== 'undefined') module.exports = root.Extras;
})(this);
