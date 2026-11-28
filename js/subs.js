/* Napisy: czysta logika bez Premiere i bez DOM.
   Wejscie to slowa z czasami (Groq, format zgodny z OpenAI), wyjscie
   to napisy i plik SRT. Testy: node test/test-subs.js */
(function (root) {
  'use strict';

  var LANGS = [
    { code: 'pl', name: 'Polski' },
    { code: 'en', name: 'Angielski' },
    { code: 'de', name: 'Niemiecki' },
    { code: 'es', name: 'Hiszpański' },
    { code: 'fr', name: 'Francuski' },
    { code: 'pt', name: 'Portugalski' }
  ];

  var MODELS = [
    { id: 'whisper-large-v3', name: 'Whisper large v3', desc: 'dokładniejszy, 0,111 USD/h' },
    { id: 'whisper-large-v3-turbo', name: 'Whisper large v3 turbo', desc: 'tańszy, 0,04 USD/h' }
  ];

  var DEF = {
    mode: 'words',     // 'words' = licz slowa, 'chars' = licz znaki w linii
    words: 5,
    chars: 42,
    lines: 2,
    gap: 0.6,          // pauza w mowie, ktora zawsze konczy napis
    maxDur: 6,         // dluzszy napis dzielimy nawet bez pauzy
    minDur: 0.7,       // za krotkie napisy trudno przeczytac
    sentences: true,   // kropka, znak pytania i wykrzyknik koncza napis
    fillers: false,
    noPunct: false,
    upper: false,
    build: false,      // napis narasta slowo po slowie (kazde slowo = nowy wpis)
    hold: false        // napis trzyma sie do nastepnego, gdy przerwa krotsza niz gap
  };

  /* Style w stylu paczek "animated captions" (TikTok, Hormozi, karaoke).
     Styl to tylko zestaw ustawien ponizej - wyglad i animacje daje szablon
     .mogrt albo styl sciezki napisow w Premiere. */
  var STYLES = [
    { id: 'word', name: '1 słowo', desc: 'Jedno słowo naraz, wielkie litery',
      set: { mode: 'words', words: 1, upper: true, noPunct: true, build: false, hold: true } },
    { id: 'short', name: 'Krótkie', desc: 'Po 3 słowa, wielkie litery (TikTok, shorty)',
      set: { mode: 'words', words: 3, upper: true, noPunct: true, build: false, hold: true } },
    { id: 'build', name: 'Narasta', desc: 'Zdanie pojawia się słowo po słowie',
      set: { mode: 'words', words: 6, upper: false, noPunct: true, build: true, hold: true } },
    { id: 'classic', name: 'Klasyczne', desc: 'Do 42 znaków w linii, 2 linie, jak w filmie',
      set: { mode: 'chars', chars: 42, lines: 2, upper: false, noPunct: false, build: false, hold: false } }
  ];

  // Styl, ktoremu odpowiadaja ustawienia, albo '' (wlasne).
  function styleOf(o) {
    var i, k, st, ok;
    o = opts(o);
    for (i = 0; i < STYLES.length; i++) {
      st = STYLES[i].set; ok = true;
      for (k in st) if (st.hasOwnProperty(k) && o[k] !== st[k]) ok = false;
      if (ok) return STYLES[i].id;
    }
    return '';
  }

  function style(id) {
    for (var i = 0; i < STYLES.length; i++) if (STYLES[i].id === id) return STYLES[i];
    return null;
  }

  var LIMITS = { words: [1, 20], chars: [10, 80], lines: [1, 2] };

  /* Wtracenia. Waskie wzorce, zeby nie zjadac prawdziwych slow:
     polskie "a", "o", "e" i angielskie "a" musza przezyc. */
  var FILLER = /^(y{2,}|e{2,}|m{2,}|a{3,}|o{3,}|hm+|mhm+|ehm+|eee|yhy|aha|uhm?|um+|uh+|er+m?)$/i;

  var PUNCT = /[.,;:!?…"”„«»()\-–—]/g;
  var ENDS = /[.!?…]$/;

  function num(v, lo, hi, fallback) {
    var n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
    if (typeof n !== 'number' || !isFinite(n)) return fallback;
    return Math.min(hi, Math.max(lo, n));
  }

  function opts(o) {
    o = o || {};
    var out = {}, k;
    for (k in DEF) if (DEF.hasOwnProperty(k)) out[k] = o[k] === undefined ? DEF[k] : o[k];
    out.mode = out.mode === 'chars' ? 'chars' : 'words';
    out.words = Math.round(num(out.words, LIMITS.words[0], LIMITS.words[1], DEF.words));
    out.chars = Math.round(num(out.chars, LIMITS.chars[0], LIMITS.chars[1], DEF.chars));
    out.lines = Math.round(num(out.lines, LIMITS.lines[0], LIMITS.lines[1], DEF.lines));
    out.gap = num(out.gap, 0, 10, DEF.gap);
    out.maxDur = num(out.maxDur, 1, 30, DEF.maxDur);
    out.minDur = num(out.minDur, 0, 5, DEF.minDur);
    ['sentences', 'fillers', 'noPunct', 'upper', 'build', 'hold'].forEach(function (k) { out[k] = !!out[k]; });
    return out;
  }

  /* Slowa z odpowiedzi Groq/OpenAI (verbose_json + timestamp_granularities
     word). Zapas: gdy slow nie ma, bierzemy segmenty - napis bedzie wtedy
     tak dlugi jak caly segment. */
  function parse(data) {
    var src = null, kind = 'words';
    if (!data || typeof data !== 'object') return { words: [], kind: 'none' };
    if (data.words instanceof Array && data.words.length) src = data.words;
    else if (data.segments instanceof Array && data.segments.length) { src = data.segments; kind = 'segments'; }
    if (!src) return { words: [], kind: 'none' };
    var out = [], i, w, text, a, b;
    for (i = 0; i < src.length; i++) {
      w = src[i];
      text = String(w.word === undefined ? (w.text === undefined ? '' : w.text) : w.word).trim();
      a = Number(w.start); b = Number(w.end);
      if (!text || !isFinite(a) || !isFinite(b)) continue;
      if (b < a) b = a;
      out.push({ text: text, start: a, end: b });
    }
    return { words: out, kind: out.length ? kind : 'none' };
  }

  function bare(text) { return text.replace(PUNCT, '').replace(/\s+/g, ''); }

  // Obrobka pojedynczych slow przed podzialem na napisy.
  function clean(words, o) {
    o = opts(o);
    var out = [], i, w, text;
    for (i = 0; i < words.length; i++) {
      w = words[i];
      text = String(w.text);
      if (o.fillers && FILLER.test(bare(text))) continue;
      if (o.noPunct) {
        text = text.replace(PUNCT, '').trim();
        if (!text) continue;
      }
      if (o.upper) text = text.toUpperCase();
      out.push({ text: text, start: w.start, end: w.end });
    }
    return out;
  }

  /* Lamanie na linie: zachlannie, slowa nie dzielimy.
     null = nie zmiescilo sie w zadanej liczbie linii. */
  function wrap(words, chars, lines) {
    var rows = [''], i, word, row;
    for (i = 0; i < words.length; i++) {
      word = String(words[i].text);
      row = rows[rows.length - 1];
      if (!row) { rows[rows.length - 1] = word; continue; }
      if ((row + ' ' + word).length <= chars) { rows[rows.length - 1] = row + ' ' + word; continue; }
      if (rows.length >= lines) return null;
      rows.push(word);
    }
    return rows;
  }

  function fits(words, o) {
    if (o.mode === 'words') return words.length <= o.words;
    return !!wrap(words, o.chars, o.lines);
  }

  // Napis konczy sie po pauzie, po kropce, po limicie i po maxDur.
  function group(words, o) {
    o = opts(o);
    var caps = [], cur = [], i, w, prev;

    function flush() {
      if (!cur.length) return;
      var rows = o.mode === 'chars' ? (wrap(cur, o.chars, o.lines) || [cur.map(txt).join(' ')])
                                    : [cur.map(txt).join(' ')];
      caps.push({ start: cur[0].start, end: cur[cur.length - 1].end, lines: rows,
                  text: rows.join('\n'), words: cur.length, items: cur });
      cur = [];
    }
    function txt(w) { return w.text; }

    for (i = 0; i < words.length; i++) {
      w = words[i];
      prev = cur.length ? cur[cur.length - 1] : null;
      if (prev && (w.start - prev.end >= o.gap || w.end - cur[0].start > o.maxDur)) flush();
      if (cur.length && !fits(cur.concat([w]), o)) flush();
      cur.push(w);
      // Jedno slowo dluzsze niz caly limit: zostaje samo w napisie.
      if (cur.length === 1 && !fits(cur, o)) flush();
      else if (o.sentences && ENDS.test(w.text)) flush();
    }
    flush();
    return pace(o.build ? grow(caps, o) : caps, o);
  }

  /* Narastanie: napis z n slowami -> n wpisow, kazdy o slowo dluzszy.
     Wpis trwa do poczatku nastepnego slowa, ostatni do konca napisu. */
  function grow(caps, o) {
    var out = [], i, j, c, part, rows;
    for (i = 0; i < caps.length; i++) {
      c = caps[i];
      for (j = 0; j < c.items.length; j++) {
        part = c.items.slice(0, j + 1);
        rows = o.mode === 'chars' ? (wrap(part, o.chars, o.lines) || [part.map(function (w) { return w.text; }).join(' ')])
                                  : [part.map(function (w) { return w.text; }).join(' ')];
        out.push({ start: c.items[j].start, end: j + 1 < c.items.length ? c.items[j + 1].start : c.end,
                   lines: rows, text: rows.join('\n'), words: j + 1, items: part, step: true, last: j + 1 === c.items.length });
      }
    }
    return out;
  }

  /* Za krotkie napisy wydluzamy, ale nigdy na nastepny napis.
     hold: napis zostaje do nastepnego, gdy przerwa krotsza niz gap -
     bez migania pustego ekranu miedzy slowami. Kroki narastania trzymaja
     sie zawsze, bo to ten sam napis. */
  function pace(caps, o) {
    var i, c, next;
    for (i = 0; i < caps.length; i++) {
      c = caps[i];
      next = caps[i + 1];
      if (next && (c.step && !c.last || o.hold && next.start - c.end < o.gap)) c.end = Math.max(c.end, next.start);
      if (c.end - c.start < o.minDur && !(c.step && !c.last)) {
        c.end = c.start + o.minDur;
        if (next && c.end > next.start) c.end = Math.max(c.start + 0.05, next.start);
      } else if (next && c.end > next.start) c.end = next.start;
    }
    return caps;
  }

  function pad(n, len) {
    var s = String(n);
    while (s.length < len) s = '0' + s;
    return s;
  }

  function stamp(sec) {
    var ms = Math.round(Math.max(0, sec) * 1000);
    return pad(Math.floor(ms / 3600000), 2) + ':' + pad(Math.floor(ms / 60000) % 60, 2) + ':' +
           pad(Math.floor(ms / 1000) % 60, 2) + ',' + pad(ms % 1000, 3);
  }

  /* SRT. offset = poczatek zakresu na osi czasu, bo transkrybowany plik
     zaczyna sie od punktu In, a napisy musza trafic w sekwencje. */
  function srt(caps, offset) {
    var off = num(offset, 0, 1e9, 0), out = [], i, c;
    for (i = 0; i < caps.length; i++) {
      c = caps[i];
      out.push(String(i + 1));
      out.push(stamp(c.start + off) + ' --> ' + stamp(c.end + off));
      out.push(c.text);
      out.push('');
    }
    return out.join('\n');
  }

  /* Klipy .mogrt na osi: sekundy od poczatku sekwencji, granice na klatkach,
     bez nakladania (szablon wstawiony na zajete miejsce nadpisuje poprzedni).
     Linie laczone \r - tak lamie tekst After Effects i Essential Graphics. */
  function clips(caps, offset, fps) {
    var off = num(offset, 0, 1e9, 0), f = fps > 0 ? fps : 0, fr = f ? 1 / f : 0.001, out = [], i, c, s, e, prev;
    function snap(t) { return f ? Math.round(t * f) / f : Math.round(t * 1000) / 1000; }
    for (i = 0; i < caps.length; i++) {
      c = caps[i];
      s = +snap(c.start + off).toFixed(6);
      e = +snap(c.end + off).toFixed(6);
      prev = out[out.length - 1];
      if (prev && s < prev.e) {
        if (s - prev.s >= fr - 1e-9) prev.e = s;
        else s = prev.e;
      }
      if (e - s < fr - 1e-9) e = s + fr;
      out.push({ s: +s.toFixed(6), e: +e.toFixed(6), t: c.lines.join('\r') });
    }
    return out;
  }

  // Jednym wywolaniem: odpowiedz API -> { caps, srt, stats }.
  function build(data, o, offset) {
    var p = parse(data), cfg = opts(o);
    var caps = group(clean(p.words, cfg), cfg);
    return {
      kind: p.kind,
      words: p.words.length,
      caps: caps,
      srt: srt(caps, offset),
      stats: stats(caps)
    };
  }

  function stats(caps) {
    var i, longest = 0, total = 0, c;
    for (i = 0; i < caps.length; i++) {
      c = caps[i];
      total += c.end - c.start;
      c.lines.forEach(function (r) { if (r.length > longest) longest = r.length; });
    }
    return { count: caps.length, seconds: Math.round(total * 10) / 10, longestLine: longest };
  }

  // Nazwa pliku SRT z nazwy sekwencji - bez znakow, ktorych nie lubi system.
  function fileName(seqName, lang) {
    var base = String(seqName || 'sekwencja').replace(/[\/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
    return (base || 'sekwencja') + '.' + (lang || 'pl') + '.srt';
  }

  root.Subs = { LANGS: LANGS, MODELS: MODELS, DEF: DEF, LIMITS: LIMITS, FILLER: FILLER,
                STYLES: STYLES, style: style, styleOf: styleOf, grow: grow, clips: clips,
                opts: opts, parse: parse, clean: clean, wrap: wrap, group: group,
                stamp: stamp, srt: srt, build: build, stats: stats, fileName: fileName };
  if (typeof module !== 'undefined') module.exports = root.Subs;
})(this);
