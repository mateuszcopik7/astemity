/* Zestawy Efektow - czysta logika, bez DOM.
   Trzy rzeczy: indeks biblioteki presetow, parser jednego presetu
   i obsluga pliku sets.json. Testy: test/test-sets.js. */
(function (root) {
  'use strict';

  // Premiere liczy czas w tickach. Stala z dokumentacji, potwierdzona
  // na bibliotece: AnchorInPoint 914457600000000 = 3600 s.
  var TICKS = 254016000000;

  // Wersja zapisu pozycji presetu. Starsze czytaly CurrentValue (smieci).
  var FMT = 2;

  // Bez tego efektu nie odtworzymy - stan siedzi w blobie base64,
  // a ExtendScript nie ma na niego settera.
  var PRIVATE = 'PremiereFilterPrivateData';

  // ---------------------------------------------------------------
  // Indeks biblioteki
  // ---------------------------------------------------------------
  /* Plik ma 69 MB, wiec nie wczytujemy go w calosci. Przez strumien lecą
     linie, a my zapisujemy tylko pozycje wpisow. Kolejnosc w pliku jest
     kolejnoscia zaleznosci: TreeItem z nazwa, potem FilterPresetItem,
     potem FilterPreset i komponenty. Wpis konczy sie tam, gdzie zaczyna
     sie nastepny. */

  // Dlugosc tekstu w bajtach UTF-8. Bez Buffera, zeby plik dzialal
  // tak samo w panelu i w tescie node.
  function byteLen(s) {
    var n = 0, i, c;
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c < 0x80) n += 1;
      else if (c < 0x800) n += 2;
      else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; }  // para zastepcza
      else n += 3;
    }
    return n;
  }

  var RE_ITEM = /^\s*<(TreeItem|BinTreeItem) ObjectID="(\d+)"/;
  var RE_BIN = /^\s*<BinTreeItem /;

  function makeScanner() {
    var out = [], pos = 0, cur = null, wantName = false, tail = '';

    function pushLine(line) {
      var m = RE_ITEM.exec(line), nm;
      if (m) {
        if (cur) { cur.end = pos; out.push(cur); }
        cur = { id: Number(m[2]), name: '', bin: RE_BIN.test(line), start: pos, end: 0 };
        wantName = true;
      } else if (wantName && line.indexOf('<Name>') >= 0) {
        nm = line.replace(/^[\s\S]*<Name>/, '').replace(/<\/Name>[\s\S]*$/, '');
        cur.name = unesc(nm);
        wantName = false;
      }
      pos += byteLen(line) + 1;  // +1 za znak konca linii
    }

    return {
      // Kawalek ze strumienia urywa sie w srodku linii - ogon czeka
      // na dalszy ciag, inaczej znacznik rozpada sie na dwie polowki.
      push: function (text) {
        var lines = (tail + String(text)).split('\n'), i;
        tail = lines.pop();
        for (i = 0; i < lines.length; i++) pushLine(lines[i]);
      },
      end: function (totalBytes) {
        if (tail) { pushLine(tail); pos -= 1; tail = ''; }  // ostatnia linia bez konca
        if (cur) { cur.end = typeof totalBytes === 'number' ? totalBytes : pos; out.push(cur); }
        cur = null;
        return out;
      }
    };
  }

  // Caly plik naraz - wygodne w tescie, w panelu idzie strumieniem.
  function scanIndex(text) {
    var s = makeScanner();
    s.push(text);
    return s.end();
  }

  // Do szukajki liczy sie tylko preset, nie folder.
  function presetsOnly(entries) {
    var out = [], i;
    for (i = 0; i < entries.length; i++) {
      if (!entries[i].bin && entries[i].name) out.push(entries[i]);
    }
    return out;
  }

  // Szukanie bez wielkosci liter i bez diakrytykow - nazwy presetow
  // bywaja pisane i tak, i tak.
  function fold(s) {
    return String(s).toLowerCase()
      .replace(/[ąĄ]/g, 'a').replace(/[ćĆ]/g, 'c').replace(/[ęĘ]/g, 'e')
      .replace(/[łŁ]/g, 'l').replace(/[ńŃ]/g, 'n').replace(/[óÓ]/g, 'o')
      .replace(/[śŚ]/g, 's').replace(/[żźŻŹ]/g, 'z');
  }

  function search(entries, query, limit) {
    var q = fold(query).replace(/^\s+|\s+$/g, ''), out = [], i;
    if (!q) return [];
    for (i = 0; i < entries.length && out.length < (limit || 40); i++) {
      if (fold(entries[i].name).indexOf(q) >= 0) out.push(entries[i]);
    }
    return out;
  }

  // ---------------------------------------------------------------
  // Parser jednego presetu
  // ---------------------------------------------------------------
  /* Wycinek jest maly (setki linii), wiec idziemy wyrazeniami regularnymi.
     DOMParser dalby to samo, ale nie dziala w tescie node. */

  function unesc(s) {
    return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }

  function tag(xml, name) {
    var m = new RegExp('<' + name + '>([\\s\\S]*?)</' + name + '>').exec(xml);
    return m ? unesc(m[1]) : null;
  }

  function attrRef(xml, name) {
    var m = new RegExp('<' + name + ' ObjectRef="(\\d+)"').exec(xml);
    return m ? Number(m[1]) : null;
  }

  // Rozbija wycinek na obiekty po ObjectID. Blok konczy sie tam,
  // gdzie zaczyna sie nastepny obiekt.
  function objects(xml) {
    var re = /<([A-Za-z]+) ObjectID="(\d+)"/g, map = {}, hits = [], m, i, to;
    while ((m = re.exec(xml))) hits.push({ tag: m[1], id: Number(m[2]), at: m.index });
    for (i = 0; i < hits.length; i++) {
      to = i + 1 < hits.length ? hits[i + 1].at : xml.length;
      map[hits[i].id] = { tag: hits[i].tag, xml: xml.slice(hits[i].at, to) };
    }
    return map;
  }

  function num(s) {
    var v = parseFloat(s);
    return isFinite(v) ? v : null;
  }

  // Kolor to 64 bity, po 16 na kanal ARGB. Wartosc 8-bitowa = starszy bajt.
  // Liczba jest za duza na double, stad BigInt.
  function color(raw) {
    var b, out = [], i;
    if (typeof BigInt === 'undefined' || !/^\d+$/.test(raw)) return null;
    b = BigInt(raw);
    for (i = 3; i >= 0; i--) out.push(Number((b >> BigInt(i * 16 + 8)) & BigInt(255)));
    return colorOut(out);
  }

  // { color: [a, r, g, b], hex: "#RRGGBB" } - Premiere dostaje kanaly (setColorValue),
  // hex jest do podgladu w edytorze.
  function colorOut(c) {
    var h = '#', i, x;
    for (i = 1; i < 4; i++) {
      x = c[i].toString(16).toUpperCase();
      h += x.length < 2 ? '0' + x : x;
    }
    return { color: c, hex: h };
  }

  /* Wartosc parametru z pliku: "100." liczba, "0.5:0.5" punkt (znormalizowany,
     tak samo jak w ExtendScript), "true"/"false" przelacznik, typ 5 kolor. */
  function value(raw, ctype) {
    var parts;
    if (raw === null || raw === undefined || raw === '') return null;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if (ctype === 5) return color(raw);
    if (raw.indexOf(':') > 0) {
      parts = raw.split(':').map(num);
      return parts.indexOf(null) >= 0 ? null : parts;
    }
    return num(raw);
  }

  /* Keyframe: "ticks,wartosc,interp,flagi,inPredkosc,inWplyw,outPredkosc,outWplyw"
     plus dla punktu: 2 flagi i styczne przestrzenne (inX,inY,outX,outY).
     interp: 0 liniowy, 4 hold, 5 bezier. Predkosc w jednostkach na sekunde.
     Czas zostaje w tickach - przeliczenie zalezy od kotwicy presetu. */
  function keyframes(raw, ctype) {
    var out = [], list, i, f, t, v, k;
    if (!raw) return out;
    list = raw.split(';');
    for (i = 0; i < list.length; i++) {
      if (!list[i]) continue;
      f = list[i].split(',');
      t = num(f[0]);
      v = value(f[1], ctype);
      if (t === null || v === null) continue;
      k = { t: t, v: v, i: num(f[2]) || 0, inS: num(f[4]) || 0, inI: num(f[5]) || 0,
            outS: num(f[6]) || 0, outI: num(f[7]) || 0 };
      if (f.length >= 14) {
        k.sIn = [num(f[10]) || 0, num(f[11]) || 0];
        k.sOut = [num(f[12]) || 0, num(f[13]) || 0];
      }
      out.push(k);
    }
    return out;
  }

  /* CurrentValue w pliku to smiec (Skala 0, Krycie 0) - prawdziwa wartosc
     stala siedzi w StartKeyframe. Parametry Arb* (maski, LUT, krzywe) to bloby
     bez settera w ExtendScript - pomijamy i mowimy o tym. */
  function params(map, compXml, zeroTicks, skipped) {
    var re = /<Param Index="(\d+)" ObjectRef="(\d+)"/g, out = [], m, o, kf, cur, ctype, start, i;
    while ((m = re.exec(compXml))) {
      o = map[Number(m[2])];
      if (!o) continue;
      if (/^Arb/.test(o.tag)) {
        if (tag(o.xml, 'Name')) skipped.push(tag(o.xml, 'Name'));
        continue;
      }
      ctype = num(tag(o.xml, 'ParameterControlType'));
      start = tag(o.xml, 'StartKeyframe');
      cur = value(start ? start.split(',')[1] : null, ctype);
      kf = tag(o.xml, 'IsTimeVarying') === 'true' ? keyframes(tag(o.xml, 'Keyframes'), ctype) : [];
      if (ctype === 5 && kf.length) { cur = kf[0].v; kf = []; }   // kolor bez animacji
      for (i = 0; i < kf.length; i++) kf[i].t = (kf[i].t - zeroTicks) / TICKS;
      if (cur === null && !kf.length) continue;
      out.push({
        id: num(tag(o.xml, 'ParameterID')),
        name: tag(o.xml, 'Name') || '',
        index: Number(m[1]),
        value: cur,
        keys: kf
      });
    }
    return out;
  }

  /* Wycinek z biblioteki albo caly plik .prfpset z Findera - ta sama
     budowa, wiec ta sama funkcja. Zwraca pozycje zestawu albo powod
     odrzucenia. */
  function parsePreset(xml, fallbackName) {
    var map = objects(xml), id, o, item, refs, re, m, comps = [], rejected = [],
        name = null, itemXml = null, i;

    for (id in map) {
      if (map[id].tag === 'TreeItem' && name === null) name = tag(map[id].xml, 'Name');
      // Plik z kilkoma presetami: bierzemy pierwszy, nie ostatni.
      if (map[id].tag === 'FilterPresetItem' && itemXml === null) itemXml = map[id].xml;
    }
    if (!name) name = fallbackName || 'Preset';
    if (!itemXml) return { ok: false, error: 'To nie jest preset - brak FilterPresetItem.' };

    refs = [];
    re = /<FilterPreset Index="\d+" ObjectRef="(\d+)"/g;
    while ((m = re.exec(itemXml))) refs.push(Number(m[1]));
    if (!refs.length) return { ok: false, error: 'Preset pusty - brak FilterPreset.' };

    for (i = 0; i < refs.length; i++) {
      o = map[refs[i]];
      if (!o) continue;
      item = readFilter(map, o.xml);
      if (item.ok) comps.push(item.comp); else rejected.push(item);
    }

    if (!comps.length) {
      return { ok: false, error: rejected.length ? rejected[0].error : 'Preset bez komponentow.',
               name: name, rejected: rejected };
    }
    return { ok: true, kind: 'preset', fmt: FMT, name: name, comps: comps, rejected: rejected };
  }

  /* Kotwica presetu (<Type>): 1 = do poczatku klipu, 2 = do konca klipu,
     0 = skalowany do dlugosci klipu. Tak samo jak "Preset Type" w Premiere. */
  function readFilter(map, presetXml) {
    var matchName = tag(presetXml, 'FilterMatchName'),
        type = num(tag(presetXml, 'Type')) || 0,
        aIn = num(tag(presetXml, 'AnchorInPoint')) || 0,
        aOut = num(tag(presetXml, 'AnchorOutPoint')) || 0,
        ref = attrRef(presetXml, 'Component'), comp = ref !== null ? map[ref] : null,
        anchor, skipped = [], out;

    if (!comp) return { ok: false, error: 'Brak komponentu dla ' + matchName + '.' };
    if (comp.xml.indexOf(PRIVATE) >= 0) {
      return { ok: false, error: 'Efekt trzyma ustawienia w zamknietym bloku (' +
               (tag(comp.xml, 'DisplayName') || matchName) + '). Panel go nie odtworzy.',
               matchName: matchName, privateData: true };
    }
    anchor = type === 2 ? 'out' : type === 1 ? 'in' : 'scale';
    if (anchor === 'scale' && !(aOut > aIn)) anchor = 'in';
    out = {
      matchName: matchName || tag(comp.xml, 'MatchName'),
      displayName: tag(comp.xml, 'DisplayName') || matchName,
      instanceName: tag(comp.xml, 'InstanceName') || '',
      media: comp.tag === 'AudioFilterComponent' ? 'audio' : 'video',
      intrinsic: tag(comp.xml, 'Intrinsic') === 'true',
      anchor: anchor,
      span: (aOut - aIn) / TICKS,
      params: params(map, comp.xml, anchor === 'out' ? aOut : aIn, skipped)
    };
    if (skipped.length) out.skipped = skipped;
    return { ok: true, comp: out };
  }

  // ---------------------------------------------------------------
  // Keyframe'y na konkretny klip
  // ---------------------------------------------------------------
  /* Premiere nie pozwala skryptom ustawic uchwytow beziera (sprawdzone przy
     easingu). Krzywa liczymy wiec tutaj i wypalamy klucz na kazda klatke -
     Premiere renderuje tylko klatki, wiec obraz wychodzi ten sam. */

  function cubic(a, b, c, d, s) {
    var u = 1 - s;
    return u * u * u * a + 3 * u * u * s * b + 3 * u * s * s * c + s * s * s * d;
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  // Jedna os: uchwyt wychodzacy = wplyw * dlugosc odcinka, nachylenie = predkosc.
  function ease1(t1, y1, outS, outI, t2, y2, inS, inI, t) {
    var T = t2 - t1, oi = clamp01(outI), ii = clamp01(inI),
        x1 = t1 + oi * T, x2 = t2 - ii * T, c1 = y1 + outS * oi * T, c2 = y2 - inS * ii * T,
        lo = 0, hi = 1, s, n;
    for (n = 0; n < 40; n++) {
      s = (lo + hi) / 2;
      if (cubic(t1, x1, x2, t2, s) < t) lo = s; else hi = s;
    }
    return cubic(y1, c1, c2, y2, (lo + hi) / 2);
  }

  // Punkt: droga po krzywej przestrzennej, tempo po krzywej czasowej.
  function ease2(a, b, t) {
    var p0 = a.v, p3 = b.v, so = a.sOut || [0, 0], si = b.sIn || [0, 0],
        p1 = [p0[0] + so[0], p0[1] + so[1]], p2 = [p3[0] + si[0], p3[1] + si[1]],
        N = 48, pts = [], cum = [0], i, s, L, d, j, f;
    for (i = 0; i <= N; i++) {
      s = i / N;
      pts.push([cubic(p0[0], p1[0], p2[0], p3[0], s), cubic(p0[1], p1[1], p2[1], p3[1], s)]);
      if (i) cum.push(cum[i - 1] + Math.sqrt(Math.pow(pts[i][0] - pts[i - 1][0], 2) +
                                             Math.pow(pts[i][1] - pts[i - 1][1], 2)));
    }
    L = cum[N];
    if (L < 1e-9) return p0.slice();
    d = ease1(a.t, 0, a.outS, a.outI, b.t, L, b.inS, b.inI, t);
    d = d < 0 ? 0 : d > L ? L : d;
    for (j = 1; j < N && cum[j] < d; j++) {}
    f = cum[j] > cum[j - 1] ? (d - cum[j - 1]) / (cum[j] - cum[j - 1]) : 0;
    return [pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * f,
            pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * f];
  }

  function numeric(v) {
    if (typeof v === 'number') return true;
    return v instanceof Array && v.length === 2 && typeof v[0] === 'number';
  }

  // Czas klucza na klipie o dlugosci dur: sekundy od poczatku klipu.
  function placeKeys(keys, anchor, span, dur) {
    var k = anchor === 'scale' && span > 0 && dur > 0 ? dur / span : 1,
        off = anchor === 'out' ? dur : 0, out = [], i, x, y, p;
    for (i = 0; i < keys.length; i++) {
      x = keys[i];
      y = {};
      for (p in x) if (x.hasOwnProperty(p)) y[p] = x[p];
      y.t = off + x.t * k;
      y.inS = (x.inS || 0) / k;
      y.outS = (x.outS || 0) / k;
      out.push(y);
    }
    return out;
  }

  function r6(v) { return Math.round(v * 1e6) / 1e6; }
  function rv(v) { return v instanceof Array ? [r6(v[0]), r6(v[1])] : typeof v === 'number' ? r6(v) : v; }

  /* Lista [czas, wartosc] do wpisania liniowo. Odcinek liniowy zostaje dwoma
     kluczami, bezier dostaje klucz na kazda klatke, hold trzyma wartosc do
     klatki przed nastepnym kluczem. */
  function bake(keys, fd, limit) {
    var out = [], i, a, b, n, from, to, t, last;
    if (!keys.length) return out;
    limit = limit || 3000;
    for (i = 0; i < keys.length - 1; i++) {
      a = keys[i];
      b = keys[i + 1];
      out.push([r6(a.t), rv(a.v)]);
      if (b.t - a.t <= 1e-9) continue;
      if (a.i === 4 || !numeric(a.v) || !numeric(b.v)) {
        if (b.t - fd > a.t + fd / 2) out.push([r6(b.t - fd), rv(a.v)]);
        continue;
      }
      if (a.i !== 5) continue;
      from = Math.floor(a.t / fd + 1e-6) + 1;
      to = Math.ceil(b.t / fd - 1e-6) - 1;
      for (n = from; n <= to && out.length < limit; n++) {
        t = n * fd;
        out.push([r6(t), rv(typeof a.v === 'number'
          ? ease1(a.t, a.v, a.outS, a.outI, b.t, b.v, b.inS, b.inI, t) : ease2(a, b, t))]);
      }
    }
    last = keys[keys.length - 1];
    out.push([r6(last.t), rv(last.v)]);
    return thin(out);
  }

  /* Klucz na kazda klatke jest dokladny, ale kazdy to wywolanie w Premiere.
     Wyrzucamy te, ktore leza na prostej miedzy sasiadami (odchylka ponizej
     1/5000 zakresu wartosci) - obraz ten sam, kluczy wielokrotnie mniej. */
  function thin(pts) {
    var dims = pts.length && pts[0][1] instanceof Array ? 2 : 1, lo = [], hi = [], eps = [],
        keep = [], stack = [[0, pts.length - 1]], i, d, seg, a, b, far, fi, dev, f, v, out = [];
    if (pts.length < 3 || (typeof pts[0][1] !== 'number' && dims === 1)) return pts;
    for (d = 0; d < dims; d++) { lo[d] = Infinity; hi[d] = -Infinity; }
    for (i = 0; i < pts.length; i++) {
      if (!numeric(pts[i][1])) return pts;
      for (d = 0; d < dims; d++) {
        v = dims === 2 ? pts[i][1][d] : pts[i][1];
        if (v < lo[d]) lo[d] = v;
        if (v > hi[d]) hi[d] = v;
      }
    }
    for (d = 0; d < dims; d++) eps[d] = Math.max((hi[d] - lo[d]) / 5000, 1e-9);
    keep[0] = keep[pts.length - 1] = true;
    while (stack.length) {
      seg = stack.pop();
      a = seg[0]; b = seg[1];
      if (b - a < 2) continue;
      far = 0; fi = -1;
      for (i = a + 1; i < b; i++) {
        f = (pts[i][0] - pts[a][0]) / ((pts[b][0] - pts[a][0]) || 1);
        for (d = 0; d < dims; d++) {
          v = dims === 2 ? [pts[a][1][d], pts[b][1][d], pts[i][1][d]] : [pts[a][1], pts[b][1], pts[i][1]];
          dev = Math.abs(v[0] + (v[1] - v[0]) * f - v[2]) / eps[d];
          if (dev > far) { far = dev; fi = i; }
        }
      }
      if (far > 1) { keep[fi] = true; stack.push([a, fi], [fi, b]); }
    }
    for (i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
    return out;
  }

  // Klucze poza klipem nic nie zmieniaja w obrazie - zostaje po jednym
  // z kazdej strony, zeby przejscie przez krawedz klipu bylo to samo.
  function crop(keys, dur) {
    var a = 0, b = keys.length - 1;
    if (!(dur > 0) || keys.length < 3) return keys;
    while (a < b && keys[a + 1].t <= 0) a++;
    while (b > a && keys[b - 1].t >= dur) b--;
    return keys.slice(a, b + 1);
  }

  var INTRINSIC = { 'AE.ADBE Motion': 1, 'AE.ADBE Opacity': 1, 'AE.ADBE Time Remapping': 1 };

  /* Kolor z "Pobierz z klipu" sprzed poprawki: surowa liczba 64-bit ARGB,
     ktora ExtendScript przycial do 15 cyfr. Starsze kanaly sa dokladne,
     niebieski przyblizony - stad zaokraglanie kanal po kanale i ostrzezenie
     w edytorze. Bez tego setValue z ta liczba dawal niebieski zamiast czarnego. */
  function packed(v) { return typeof v === 'number' && v > 4294967295; }

  function unpackColor(v) {
    var out = [], i, sh, c;
    for (i = 3; i >= 0; i--) {
      sh = Math.pow(2, i * 16 + 8);
      c = Math.round(v / sh);
      c = c < 0 ? 0 : (c > 255 ? 255 : c);
      out.push(c);
      v -= c * sh;
    }
    return colorOut(out);
  }

  function legacyColor(item) {
    var i, j, p, k;
    for (i = 0; item.comps && i < item.comps.length; i++) {
      for (j = 0; j < (item.comps[i].params || []).length; j++) {
        p = item.comps[i].params[j];
        if (packed(p.value)) return true;
        for (k = 0; k < (p.keys || []).length; k++) if (packed(p.keys[k].v)) return true;
      }
    }
    return false;
  }

  // Parametr gotowy do Premiere: stary kolor z liczby zamieniony na kanaly, bez kluczy.
  function fixParam(p) {
    var keys = p.keys || [], v = p.value;
    if (keys.length && packed(keys[0].v)) return { value: unpackColor(keys[0].v), keys: [] };
    if (packed(v)) return { value: unpackColor(v), keys: [] };
    return { value: v, keys: keys };
  }

  /* Operacje na jeden klip: kazdy komponent z gotowymi kluczami w sekundach
     od poczatku klipu. Klipy o tej samej dlugosci dostaja te same operacje. */
  function buildOps(set, dur, fd) {
    var ops = [], i, j, it, comps, c, ps, k, p;
    for (i = 0; i < set.items.length; i++) {
      it = set.items[i];
      comps = it.kind === 'preset' ? it.comps : [it];
      for (j = 0; j < comps.length; j++) {
        c = comps[j];
        ps = [];
        for (k = 0; c.params && k < c.params.length; k++) {
          if (c.params[k].off) continue;
          p = fixParam(c.params[k]);
          ps.push({ index: c.params[k].index, name: c.params[k].name, value: p.value,
                    keys: bake(crop(placeKeys(p.keys, c.anchor || 'in', c.span, dur), dur), fd) });
        }
        // Ruch albo Krycie z samymi wylaczonymi parametrami - nie ma czego nadpisac.
        if (!ps.length && (c.intrinsic || INTRINSIC[c.matchName])) continue;
        ops.push({ matchName: c.matchName || '', displayName: c.displayName || '',
                   media: c.media || 'video', intrinsic: !!(c.intrinsic || INTRINSIC[c.matchName]),
                   params: ps });
      }
    }
    return ops;
  }

  /* Zrzut z klipu na pozycje zestawu. Host oddaje czasy surowe (czas mediow)
     i probki co klatke, wiec krzywa jest juz wypalona. Efekt z kluczami tylko
     w drugiej polowie klipu kotwiczymy do konca - to wyjscie, nie wejscie. */
  function fromGrab(r) {
    var inP = r.clip.inPoint || 0, sp = r.clip.speed || 1, dur = (r.clip.end - r.clip.start) || 0,
        out = [], i, j, k, c, params, min, anchor, p, keys;
    for (i = 0; i < r.items.length; i++) {
      c = r.items[i];
      params = [];
      min = null;
      for (j = 0; j < c.params.length; j++) {
        p = c.params[j];
        keys = [];
        for (k = 0; k < p.keys.length; k++) {
          keys.push({ t: (p.keys[k].t - inP) / sp, v: p.keys[k].v, i: 0 });
          if (min === null || keys[k].t < min) min = keys[k].t;
        }
        params.push({ index: p.index, name: p.name, value: p.value, keys: keys });
        if (p.off) params[params.length - 1].off = true;
      }
      anchor = min !== null && dur > 0 && min > dur / 2 ? 'out' : 'in';
      if (anchor === 'out') {
        for (j = 0; j < params.length; j++) {
          for (k = 0; k < params[j].keys.length; k++) params[j].keys[k].t -= dur;
        }
      }
      out.push({ kind: 'preset', fmt: FMT, grabbed: true, name: c.displayName,
                 comps: [{ matchName: c.matchName, displayName: c.displayName, media: c.media,
                           intrinsic: !!c.intrinsic, anchor: anchor, params: params }] });
    }
    return out;
  }

  // Pozycja zapisana starym parserem (wartosci z CurrentValue) - do odswiezenia.
  function stale(item) { return item.kind === 'preset' && item.fmt !== FMT; }

  // ---------------------------------------------------------------
  // sets.json
  // ---------------------------------------------------------------
  function emptyFile() { return { version: 1, sets: [], folders: [] }; }

  function loadFile(text) {
    var data;
    if (!text) return emptyFile();
    try { data = JSON.parse(text); } catch (e) { return emptyFile(); }
    if (!data) return emptyFile();
    return { version: 1, sets: data.sets instanceof Array ? data.sets : [],
             folders: folderList({ sets: data.sets || [], folders: data.folders || [] }) };
  }

  // ---------------------------------------------------------------
  // Foldery: set.folder = nazwa, file.folders = kolejnosc i puste foldery.
  // Zestaw bez folderu lezy pod folderami.
  // ---------------------------------------------------------------
  function cleanName(n) { return String(n || '').replace(/\s+/g, ' ').replace(/^ | $/g, ''); }

  // Wszystkie foldery: zapisane w kolejnosci, potem te znane tylko z zestawow.
  function folderList(file) {
    var out = [], seen = {}, add = function (n) {
      n = cleanName(n);
      if (n && !seen[n]) { seen[n] = true; out.push(n); }
    };
    (file.folders || []).forEach(add);
    (file.sets || []).forEach(function (s) { add(s.folder); });
    return out;
  }

  function addFolder(file, name) {
    name = cleanName(name);
    if (!name) return 'Wpisz nazwe folderu.';
    if (name.length > 40) return 'Nazwa folderu do 40 znakow.';
    file.folders = folderList(file);
    if (file.folders.indexOf(name) >= 0) return 'Folder "' + name + '" juz jest.';
    file.folders.push(name);
    return null;
  }

  // Zestaw do folderu ('' = bez folderu). Nieznany folder powstaje.
  function moveSet(file, id, folder) {
    var s = findSet(file, id);
    folder = cleanName(folder);
    if (!s) return false;
    if (folder) { s.folder = folder; file.folders = folderList(file); }
    else delete s.folder;
    return true;
  }

  function renameFolder(file, from, to) {
    to = cleanName(to);
    if (!to) return 'Wpisz nazwe folderu.';
    if (to !== from && folderList(file).indexOf(to) >= 0) return 'Folder "' + to + '" juz jest.';
    file.folders = folderList(file).map(function (f) { return f === from ? to : f; });
    file.sets.forEach(function (s) { if (s.folder === from) s.folder = to; });
    return null;
  }

  // Usuniecie folderu nie usuwa zestawow - wracaja do listy bez folderu.
  function removeFolder(file, name) {
    file.sets.forEach(function (s) { if (s.folder === name) delete s.folder; });
    file.folders = folderList(file).filter(function (f) { return f !== name; });
  }

  // Lista do narysowania: najpierw foldery po kolei, na koncu zestawy bez folderu.
  function grouped(file) {
    var names = folderList(file), out = [], at = {};
    names.forEach(function (n, i) { at[n] = i; out.push({ folder: n, sets: [] }); });
    out.push({ folder: '', sets: [] });
    file.sets.forEach(function (s) {
      var i = at[cleanName(s.folder)];
      out[i === undefined ? names.length : i].sets.push(s);
    });
    return out;
  }

  function newId() {
    return 'z' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
  }

  function newSet(name) { return { id: newId(), name: name || 'Nowy zestaw', items: [] }; }

  function findSet(file, id) {
    for (var i = 0; i < file.sets.length; i++) if (file.sets[i].id === id) return file.sets[i];
    return null;
  }

  function moveItem(set, from, to) {
    var it;
    if (from < 0 || from >= set.items.length || to < 0 || to >= set.items.length) return set;
    it = set.items.splice(from, 1)[0];
    set.items.splice(to, 0, it);
    return set;
  }

  // Zestaw bez nazwy albo bez pozycji nie ma po co isc do Premiere.
  function validate(set) {
    if (!set || !String(set.name || '').replace(/^\s+|\s+$/g, '')) return 'Zestaw bez nazwy.';
    if (!set.items || !set.items.length) return 'Zestaw pusty.';
    return null;
  }

  // Ile efektow wejdzie na klip - preset moze miec ich kilka.
  function countEffects(set) {
    var n = 0, i;
    for (i = 0; i < set.items.length; i++) {
      n += set.items[i].kind === 'preset' ? (set.items[i].comps || []).length : 1;
    }
    return n;
  }

  var api = {
    TICKS: TICKS, byteLen: byteLen, makeScanner: makeScanner, scanIndex: scanIndex,
    presetsOnly: presetsOnly, search: search, fold: fold,
    parsePreset: parsePreset, objects: objects, keyframes: keyframes, value: value,
    FMT: FMT, ease1: ease1, ease2: ease2, placeKeys: placeKeys, bake: bake, buildOps: buildOps,
    fromGrab: fromGrab, stale: stale, legacyColor: legacyColor, unpackColor: unpackColor,
    emptyFile: emptyFile, loadFile: loadFile, newSet: newSet, newId: newId,
    folderList: folderList, addFolder: addFolder, moveSet: moveSet, renameFolder: renameFolder,
    removeFolder: removeFolder, grouped: grouped,
    findSet: findSet, moveItem: moveItem, validate: validate, countEffects: countEffects
  };

  // Zawsze globalnie: z --enable-nodejs panel tez ma `module`.
  root.Sets = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(this);
