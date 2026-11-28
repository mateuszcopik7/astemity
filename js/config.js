/* Przenoszenie konfiguracji miedzy komputerami: jeden plik JSON z
   ustawieniami ekranow (localStorage), zestawami efektow (sets.json),
   presetami Grid (grid-presets.json) i opcjonalnie kluczem Groq (.env).
   Czysta logika - bez DOM i bez plikow. Dziala w panelu i w Node (testy). */
(function (root) {
  'use strict';

  var APP = 'astemity-config';
  var VERSION = 1;
  var PREFIX = 'prtoolkit.';
  // Sciezki i stan chwilowy nie maja sensu na innym komputerze.
  var SKIP = { 'prtoolkit.sfxDir': 1, 'prtoolkit.screen': 1, 'prtoolkit.subsMogrt': 1, 'prtoolkit.subsMogrts': 1 };

  function storable(key) {
    return typeof key === 'string' && key.indexOf(PREFIX) === 0 && !SKIP[key];
  }

  function parseJson(text) {
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { return null; }
  }

  // Klucz Groq z tresci .env. Pusty = brak.
  function envKey(text) {
    var m = /^[ \t]*GROQ_API_KEY[ \t]*=[ \t]*(.+)$/m.exec(String(text || ''));
    return m ? String(m[1]).trim().replace(/^['"]|['"]$/g, '') : '';
  }

  // .env z nowym kluczem: podmiana linii albo dopisanie, reszta pliku zostaje.
  function envWith(text, key) {
    var t = String(text || ''), line = 'GROQ_API_KEY=' + key;
    if (/^[ \t]*GROQ_API_KEY[ \t]*=.*$/m.test(t)) return t.replace(/^[ \t]*GROQ_API_KEY[ \t]*=.*$/m, line);
    return t + (t && !/\n$/.test(t) ? '\n' : '') + line + '\n';
  }

  // Klucz do pokazania w panelu: poczatek i 4 ostatnie znaki.
  function maskKey(key) {
    var k = String(key || '');
    if (!k) return '';
    return k.length <= 12 ? k.slice(0, 2) + '...' : k.slice(0, 4) + '...' + k.slice(-4);
  }

  // Klucz wklejony przez uzytkownika: bez spacji, cudzyslowow i "GROQ_API_KEY=".
  function cleanKey(text) {
    return String(text || '').trim().replace(/^GROQ_API_KEY[ \t]*=[ \t]*/, '').replace(/^['"]|['"]$/g, '').trim();
  }

  /* src = { storage: {klucz: surowy tekst}, sets: tekst sets.json,
             grid: tekst grid-presets.json, env: tekst .env | null,
             withKey: bool, platform, version, date } */
  function build(src) {
    var out = { app: APP, version: VERSION, created: src.date || '', from: src.platform || '',
                panel: src.version || '', storage: {}, sets: [], gridPresets: [] }, k, s, g, key;
    for (k in src.storage || {}) {
      if (storable(k) && typeof src.storage[k] === 'string') out.storage[k] = src.storage[k];
    }
    s = parseJson(src.sets);
    if (s && s.sets instanceof Array) out.sets = s.sets;
    if (s && s.folders instanceof Array) out.setFolders = s.folders;
    g = parseJson(src.grid);
    if (g && g.presets instanceof Array) out.gridPresets = g.presets;
    if (src.withKey) {
      key = envKey(src.env);
      if (key) out.groqKey = key;
    }
    return out;
  }

  // Plik z dysku: sprawdzony, zanim cokolwiek zostanie nadpisane.
  function parse(text) {
    var d = parseJson(text), k, bad = 0;
    if (!d || typeof d !== 'object') return { error: 'To nie jest plik konfiguracji (zły JSON).' };
    if (d.app !== APP) return { error: 'To nie jest plik konfiguracji Astemity.' };
    if (!(d.version >= 1)) return { error: 'Nieznana wersja pliku konfiguracji.' };
    if (d.version > VERSION) return { error: 'Plik z nowszej wersji panelu - najpierw zaktualizuj panel.' };
    var cfg = { storage: {}, sets: [], setFolders: [], gridPresets: [], groqKey: '', created: d.created || '', from: d.from || '' };
    (d.setFolders instanceof Array ? d.setFolders : []).forEach(function (f) {
      if (typeof f === 'string' && f.trim()) cfg.setFolders.push(f.trim());
    });
    for (k in d.storage || {}) {
      if (storable(k) && typeof d.storage[k] === 'string') cfg.storage[k] = d.storage[k];
    }
    (d.sets instanceof Array ? d.sets : []).forEach(function (s) {
      if (s && typeof s.id === 'string' && typeof s.name === 'string' && s.items instanceof Array) cfg.sets.push(s);
      else bad++;
    });
    (d.gridPresets instanceof Array ? d.gridPresets : []).forEach(function (p) {
      if (p && typeof p.name === 'string' && p.slots instanceof Array && p.count === p.slots.length) cfg.gridPresets.push(p);
      else bad++;
    });
    if (typeof d.groqKey === 'string' && /^\S+$/.test(d.groqKey)) cfg.groqKey = d.groqKey;
    cfg.bad = bad;
    return cfg;
  }

  /* Zestawy: import dopisuje, a zestaw o tym samym id albo tej samej nazwie
     podmienia. Wlasne zestawy z tego komputera zostaja. Foldery: suma,
     najpierw tutejsze, potem nowe z pliku. */
  function mergeSets(localText, incoming, folders) {
    var cur = parseJson(localText), list = cur && cur.sets instanceof Array ? cur.sets.slice() : [], added = 0, replaced = 0;
    var fl = (cur && cur.folders instanceof Array ? cur.folders : []).slice();
    (folders || []).concat(incoming.map(function (s) { return s.folder; })).forEach(function (f) {
      if (typeof f === 'string' && f && fl.indexOf(f) < 0) fl.push(f);
    });
    incoming.forEach(function (s) {
      var at = -1, i;
      for (i = 0; i < list.length && at < 0; i++) {
        if (list[i].id === s.id || list[i].name === s.name) at = i;
      }
      if (at >= 0) { list[at] = s; replaced++; } else { list.push(s); added++; }
    });
    return { file: { version: 1, sets: list, folders: fl }, added: added, replaced: replaced };
  }

  // Presety Grid: klucz to nazwa + liczba elementow, jak w panelu.
  function mergeGrid(localText, incoming) {
    var cur = parseJson(localText), list = cur && cur.presets instanceof Array ? cur.presets.slice() : [], added = 0, replaced = 0;
    incoming.forEach(function (p) {
      var at = -1, i;
      for (i = 0; i < list.length && at < 0; i++) {
        if (list[i].name === p.name && list[i].count === p.count) at = i;
      }
      if (at >= 0) { list[at] = p; replaced++; } else { list.push(p); added++; }
    });
    return { file: { version: 1, presets: list }, added: added, replaced: replaced };
  }

  function fileName(date) {
    return 'astemity-konfiguracja-' + String(date || '').slice(0, 10) + '.json';
  }

  var api = { APP: APP, VERSION: VERSION, storable: storable, envKey: envKey, envWith: envWith, maskKey: maskKey, cleanKey: cleanKey,
              build: build, parse: parse, mergeSets: mergeSets, mergeGrid: mergeGrid, fileName: fileName };
  root.Config = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(this);
