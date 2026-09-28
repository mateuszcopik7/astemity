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

  /* Sciezka jako wartosc opcji filtra. Dwukropek rozdziela opcje, wiec
     "C:/Users/..." na Windowsie rozpadalo sie na file=C i smiec - ffmpeg
     konczyl bledem dopiero po calym eksporcie. ffmpeg zdejmuje ucieczki
     dwa razy: najpierw opis calego filtra (\ ' [ ] , ;), potem wartosc
     opcji (\ ' :). Ukosniki Windowsa zamieniamy na / - ffmpeg je przyjmuje. */
  function filterPath(p) {
    var opt = String(p).replace(/\\/g, '/').replace(/['\\:]/g, function (m) { return '\\' + m; });
    return opt.replace(/['\\\[\],;]/g, function (m) { return '\\' + m; });
  }

  function detectFilter(out, o) {
    return 'silencedetect=noise=' + o.db + 'dB:d=' + o.minSilence +
           ',ametadata=mode=print:file=' + filterPath(out);
  }

  /* Argumenty ffmpeg. Wykrycia ida do pliku przez ametadata, bo
     silencedetect pisze na stderr, a CEP.exec oddaje tylko stdout. */
  function args(wav, out, o) {
    o = opts(o);
    return ['-hide_banner', '-nostats', '-loglevel', 'error', '-i', wav,
            '-af', detectFilter(out, o), '-f', 'null', '-'];
  }

  // ---------------------------------------------------------------
  // Szybka droga: dzwiek wprost z plikow klipow, bez eksportu z Premiere
  // ---------------------------------------------------------------
  /* Kazda sciezka audio z Premiere czytana osobno, bez mieszania.
     Plik z kilkoma strumieniami (OBS: mikrofon, gra, discord) daje w
     Premiere po klipie na strumien, jeden pod drugim. Plik z jednym
     strumieniem wielokanalowym (rejestrator: L = osoba 1, P = osoba 2)
     rozbity na klipy mono daje po klipie na kanal. Klipy z tego samego
     pliku, z tym samym poczatkiem na osi i w pliku, to jedna grupa;
     n-ty w grupie (wg toru) = n-ty strumien albo n-ty kanal. Ktore z nich,
     rozstrzyga panel proba ffmpeg (czy strumien n-1 istnieje). */
  function groupStreams(clips) {
    var by = {}, key;
    (clips || []).forEach(function (c) {
      key = c.path + '|' + Math.round(c.start * 100) + '|' + Math.round(c.inPoint * 100);
      (by[key] = by[key] || []).push(c);
    });
    Object.keys(by).forEach(function (k) {
      var g = by[k].sort(function (x, y) { return x.track - y.track; });
      g.forEach(function (c, i) { c.sub = i; c.group = g.length; });
    });
    return clips;
  }

  // Wybor dzwieku klipu dla ffmpeg: 'a:N' strumien N, 'c:N' kanal N strumienia 0.
  function selectOf(c) { return c.sel || 'a:' + (c.sub || 0); }

  function jobKey(c) { return c.path + '#' + selectOf(c); }

  /* Przebiegi ffmpeg: zakresy pliku, ktore klipy pokazuja w [a, b] osi,
     scalone, gdy dzieli je mniej niz JOIN s - osobno dla kazdego strumienia
     albo kanalu. Klip po wielu cieciach to dziesiatki kawalkow jednego
     nagrania - czytamy je jednym przebiegiem, a odlegle fragmenty
     3-godzinnego pliku osobno, bez calosci miedzy nimi. */
  var JOIN = 30;
  function sourceJobs(clips, a, b) {
    var by = {}, order = [], out = [];
    (clips || []).forEach(function (c) {
      var s = Math.max(c.start, a), e = Math.min(c.end, b), sp = c.speed > 0 ? c.speed : 1, k = jobKey(c);
      if (!(e > s)) return;
      if (!by[k]) { by[k] = { path: c.path, sel: selectOf(c), list: [] }; order.push(k); }
      by[k].list.push({ start: Math.max(0, c.inPoint + (s - c.start) * sp), end: c.inPoint + (e - c.start) * sp });
    });
    order.forEach(function (k) {
      var g = by[k], r = g.list.sort(function (x, y) { return x.start - y.start; }), cur = null;
      r.forEach(function (q) {
        if (cur && q.start - cur.to <= JOIN) { cur.to = Math.max(cur.to, q.end); return; }
        cur = { key: k, path: g.path, sel: g.sel, from: q.start, to: q.end };
        out.push(cur);
      });
    });
    return out;
  }

  /* Wejscie ffmpeg dla przebiegu: -ss przed -i (skok bez dekodowania
     poczatku), -vn (obraz nie jest dekodowany - to on kosztuje w eksporcie
     z Premiere), jeden strumien albo jeden kanal - nigdy mieszanie sciezek.
     Czasy w wyniku licza sie od j.from. */
  function sourceInput(j, filter) {
    var sel = String(j.sel || 'a:0'), n = parseInt(sel.slice(2), 10) || 0, af;
    af = sel.charAt(0) === 'c' ? 'pan=mono|c0=c' + n + ',' + filter : filter;
    return ['-hide_banner', '-nostats', '-loglevel', 'error',
            '-ss', j.from.toFixed(3), '-t', (j.to - j.from).toFixed(3), '-i', j.path,
            '-map', '0:a:' + (sel.charAt(0) === 'c' ? 0 : n), '-vn', '-sn', '-dn',
            '-ac', '1', '-af', af, '-f', 'null', '-'];
  }

  function sourceArgs(j, out, o) {
    return sourceInput(j, detectFilter(out, opts(o)));
  }

  /* Proba: czy plik ma strumien audio o numerze n (ffmpeg konczy bledem,
     gdy mapowanie wskazuje w prozne). Tak = grupa klipow to strumienie,
     nie = kanaly jednego strumienia. */
  function probeArgs(path, n) {
    return ['-hide_banner', '-nostats', '-loglevel', 'error', '-t', '0.05', '-i', path,
            '-map', '0:a:' + n, '-f', 'null', '-'];
  }

  // Po probie: ustawia c.sel wszystkim klipom grupy.
  function applyProbe(clips, path, streams) {
    (clips || []).forEach(function (c) {
      if (c.path !== path || !(c.group > 1)) return;
      c.sel = (streams ? 'a:' : 'c:') + c.sub;
    });
    return clips;
  }

  // Pliki z grupami wieloklipowymi do sprawdzenia: [{ path, n }].
  function probesNeeded(clips) {
    var by = {}, out = [];
    (clips || []).forEach(function (c) {
      if (!(c.group > 1) || c.sel) return;
      if (!by[c.path] || by[c.path].n < c.group) {
        if (!by[c.path]) { by[c.path] = { path: c.path, n: c.group }; out.push(by[c.path]); }
        else by[c.path].n = c.group;
      }
    });
    return out;
  }

  function mergeRanges(list) {
    var r = list.filter(function (x) { return x.end > x.start; })
                .sort(function (x, y) { return x.start - y.start; }), out = [], i;
    for (i = 0; i < r.length; i++) {
      if (out.length && r[i].start <= out[out.length - 1].end) {
        out[out.length - 1].end = Math.max(out[out.length - 1].end, r[i].end);
      } else out.push({ start: r[i].start, end: r[i].end });
    }
    return out;
  }

  /* Cisze z plikow na cisze osi w zakresie [a, b], liczone od a (jak
     wynik eksportu z Premiere). Mowa kazdego klipu = jego zakres minus
     cisze jego pliku. Mowa ze wszystkich torow sie sumuje; cisza osi to
     reszta, takze miejsca bez zadnego klipu audio. Krotsze od minSilence
     wypadaja - suma torow potrafi pociac dluga cisze na kawalki. */
  function sourceSilences(clips, jobs, a, b, o) {
    o = opts(o);
    var sil = {}, speech = [], i, gaps = [], pos, c, s, e, sp, list, k, x, y;
    jobs.forEach(function (j) {
      var k = j.key || j.path;
      sil[k] = (sil[k] || []).concat(parse(j.text, j.to - j.from).map(function (q) {
        return { start: q.start + j.from, end: q.end + j.from };
      }));
    });
    for (i = 0; i < (clips || []).length; i++) {
      c = clips[i];
      s = Math.max(c.start, a);
      e = Math.min(c.end, b);
      if (!(e > s)) continue;
      sp = c.speed > 0 ? c.speed : 1;
      list = sil[jobKey(c)] || sil[c.path] || [];
      pos = s;
      for (k = 0; k < list.length; k++) {
        x = c.start + (list[k].start - c.inPoint) / sp;
        y = c.start + (list[k].end - c.inPoint) / sp;
        if (y <= s || x >= e) continue;
        x = Math.max(x, s);
        y = Math.min(y, e);
        if (x > pos) speech.push({ start: pos, end: x });
        pos = Math.max(pos, y);
      }
      if (e > pos) speech.push({ start: pos, end: e });
    }
    speech = mergeRanges(speech);
    pos = a;
    for (i = 0; i < speech.length; i++) {
      if (speech[i].start - pos >= o.minSilence) gaps.push({ start: pos - a, end: speech[i].start - a });
      pos = Math.max(pos, speech[i].end);
    }
    if (b - pos >= o.minSilence) gaps.push({ start: pos - a, end: b - a });
    return gaps;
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

  root.AutoCut = { DEF: DEF, LIMITS: LIMITS, opts: opts, args: args, filterPath: filterPath,
                   sourceJobs: sourceJobs, sourceArgs: sourceArgs, sourceSilences: sourceSilences,
                   sourceInput: sourceInput, groupStreams: groupStreams, probeArgs: probeArgs,
                   applyProbe: applyProbe, probesNeeded: probesNeeded, jobKey: jobKey, mergeRanges: mergeRanges,
                   parse: parse, snap: snap, plan: plan, stats: stats, clock: clock };
  if (typeof module !== 'undefined') module.exports = root.AutoCut;
})(this);
