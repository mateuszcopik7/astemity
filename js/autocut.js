/* Auto-cut: czysta logika bez Premiere i bez DOM.
   Wejscie to wypis z ffmpeg silencedetect, wyjscie to lista zakresow
   do wyciecia z osi. Testy: node test/test-autocut.js */
(function (root) {
  'use strict';

  /* Prog w dBFS, czyli zawsze liczba ujemna. Im WYZSZY (blizej zera),
     tym wiecej dzwieku liczy sie jako cisza i tym wiecej wylatuje:
     -20 tnie duzo, -50 tylko wyrazna cisze. */
  var DEF = {
    db: -30,           // prog ciszy w dBFS
    minSilence: 1.5,   // krotsza cisza zostaje
    pad: 0.15,         // oddech zostawiany po obu stronach mowy
    minCut: 0.3        // po dodaniu oddechu krotsze ciecie nie oplaca sie
  };

  var LIMITS = {
    db: { min: -60, max: -10, step: 1 },
    minSilence: { min: 0.2, max: 5, step: 0.1 },
    pad: { min: 0, max: 1, step: 0.05 },
    minCut: { min: 0.1, max: 2, step: 0.05 }
  };

  function num(v, fallback) {
    var n = parseFloat(v);
    return isFinite(n) ? n : fallback;
  }

  function opts(o) {
    o = o || {};
    return {
      db: num(o.db, DEF.db),
      minSilence: num(o.minSilence, DEF.minSilence),
      pad: Math.max(0, num(o.pad, DEF.pad)),
      minCut: Math.max(0, num(o.minCut, DEF.minCut))
    };
  }

  /* Argumenty ffmpeg. Wykrycia ida do pliku przez ametadata, bo
     silencedetect pisze na stderr, a CEP.exec oddaje tylko stdout. */
  function args(wav, out, o) {
    o = opts(o);
    return ['-hide_banner', '-nostats', '-loglevel', 'error', '-i', wav,
            '-af', 'silencedetect=noise=' + o.db + 'dB:d=' + o.minSilence +
                   ',ametadata=mode=print:file=' + out,
            '-f', 'null', '-'];
  }

  /* Czyta oba formaty, ktore daje ffmpeg:
       silence_start: 1.99          (stderr)
       lavfi.silence_start=1.99     (plik z ametadata)
     Cisza bez konca (nagranie konczy sie cisza) zamykana jest na duration. */
  function parse(text, duration) {
    var lines = String(text || '').split(/\r?\n/), out = [], open = null, i, m;
    for (i = 0; i < lines.length; i++) {
      m = /silence_start[:=]\s*(-?[\d.]+)/.exec(lines[i]);
      if (m) { open = Math.max(0, parseFloat(m[1])); continue; }
      m = /silence_end[:=]\s*(-?[\d.]+)/.exec(lines[i]);
      if (m && open !== null) {
        out.push({ start: open, end: parseFloat(m[1]) });
        open = null;
      }
    }
    if (open !== null && isFinite(duration) && duration > open) {
      out.push({ start: open, end: duration });
    }
    return out;
  }

  // Ciecie musi trafic w klatke. Poczatek w gore, koniec w dol -
  // zaokraglamy zawsze do srodka ciszy, zeby nie zjesc mowy.
  function snap(sec, fps, dir) {
    if (!fps || !isFinite(fps) || fps <= 0) return sec;
    var f = sec * fps;
    return (dir > 0 ? Math.ceil(f - 1e-6) : Math.floor(f + 1e-6)) / fps;
  }

  /* Cisze z ffmpeg na zakresy do wyciecia z osi.
     o.fps      - przyciecie do klatek
     o.offset   - przesuniecie, gdy analizowalismy fragment od In
     o.duration - dlugosc materialu, do statystyk i domkniecia ostatniej ciszy */
  function plan(silences, o) {
    var s = opts(o), fps = o && o.fps, offset = num(o && o.offset, 0),
        duration = num(o && o.duration, 0),
        cuts = [], i, a, b, last;

    for (i = 0; i < silences.length; i++) {
      a = silences[i].start + s.pad;
      b = silences[i].end - s.pad;
      if (b - a < s.minCut) continue;
      a = snap(a, fps, 1);
      b = snap(b, fps, -1);
      if (b - a < s.minCut) continue;
      cuts.push({ start: a + offset, end: b + offset });
    }

    cuts.sort(function (x, y) { return x.start - y.start; });

    // Nachodzace na siebie ciecia scalamy - inaczej przesuniecia sie zsumuja.
    for (i = 1; i < cuts.length; i++) {
      last = cuts[i - 1];
      if (cuts[i].start <= last.end) {
        last.end = Math.max(last.end, cuts[i].end);
        cuts.splice(i, 1);
        i--;
      }
    }

    return { cuts: cuts, stats: stats(cuts, duration) };
  }

  function stats(cuts, duration) {
    var removed = 0, i;
    for (i = 0; i < cuts.length; i++) removed += cuts[i].end - cuts[i].start;
    return {
      count: cuts.length,
      removed: removed,
      before: duration || 0,
      after: Math.max(0, (duration || 0) - removed),
      percent: duration > 0 ? removed / duration * 100 : 0
    };
  }

  function clock(sec) {
    var s = Math.max(0, Math.round(num(sec, 0))),
        h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }

  root.AutoCut = { DEF: DEF, LIMITS: LIMITS, opts: opts, args: args,
                   parse: parse, snap: snap, plan: plan, stats: stats, clock: clock };
  if (typeof module !== 'undefined') module.exports = root.AutoCut;
})(this);
