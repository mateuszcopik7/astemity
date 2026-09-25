/* Menu > Panel: eksport i import konfiguracji (js/config.js).
   Eksport zapisuje jeden plik .json, import dopisuje zestawy i presety,
   nadpisuje ustawienia ekranow i przed zmiana robi kopie obecnego stanu. */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var SETS = 'sets.json', GRID = 'grid-presets.json', ENV = '.env', BACKUP = 'kopia-przed-importem.json';

  function say(msg, kind) { ExtrasUI.say('cfgStatus', msg, kind); }
  function cfgFile(name) { return CEP.configDir() + '/' + name; }
  function envPath() { return CEP.extensionPath() + '/' + ENV; }
  function readOr(p) { try { return CEP.fileExists(p) ? CEP.readText(p) : ''; } catch (e) { return ''; } }
  function today() { return new Date().toISOString(); }

  function storage() {
    var out = {}, i, k;
    try {
      for (i = 0; i < localStorage.length; i++) {
        k = localStorage.key(i);
        if (Config.storable(k)) out[k] = localStorage.getItem(k);
      }
    } catch (e) {}
    return out;
  }

  function version() {
    var v = el('upVer') && el('upVer').textContent;
    return v && v !== '?' ? v : '';
  }

  function snapshot(withKey) {
    var gridText = readOr(cfgFile(GRID)) || readOr(CEP.extensionPath() + '/' + GRID);   // stary plik obok panelu
    return Config.build({ storage: storage(), sets: readOr(cfgFile(SETS)), grid: gridText,
                          env: withKey ? readOr(envPath()) : '', withKey: withKey,
                          platform: CEP.isWin() ? 'windows' : 'macos', version: version(), date: today() });
  }

  function exportCfg() {
    var withKey = el('cfgKey').checked, fs = window.cep && window.cep.fs, data, name, path = null, r;
    try { data = snapshot(withKey); } catch (e) { say(String(e.message || e), 'err'); return; }
    name = Config.fileName(data.created);
    if (fs && fs.showSaveDialogEx) {
      r = fs.showSaveDialogEx('Zapisz konfiguracje', CEP.homeDir() + '/Desktop', ['json'], name);
      if (!r || r.err || !r.data) return;           // anulowane
      path = String(r.data);
      if (!/\.json$/i.test(path)) path += '.json';
    } else {
      path = CEP.homeDir() + '/Desktop/' + name;
    }
    try { CEP.writeText(path, JSON.stringify(data, null, 2) + '\n'); }
    catch (e) { say(String(e.message || e), 'err'); return; }
    say('Zapisano: ' + path + '\n' + data.sets.length + ' zestawow, ' + data.gridPresets.length +
        ' presetow Grid, ' + Object.keys(data.storage).length + ' ustawien' +
        (data.groqKey ? ', klucz Groq - nie wysylaj tego pliku nikomu.' : '.'), 'ok');
  }

  function importCfg() {
    var fs = window.cep && window.cep.fs, r, text, cfg, sets, grid, k, n = 0, msg;
    if (!fs) { say('Brak okna wyboru plikow - ' + CEP.restartHint() + '.', 'err'); return; }
    r = fs.showOpenDialog(false, false, 'Plik konfiguracji Astemity', CEP.homeDir() + '/Desktop', ['json']);
    if (!r || r.err || !r.data || !r.data.length) return;
    try { text = CEP.readText(String(r.data[0])); } catch (e) { say(String(e.message || e), 'err'); return; }
    cfg = Config.parse(text);
    if (cfg.error) { say(cfg.error, 'err'); return; }
    try {
      // Kopia obecnego stanu - import da sie cofnac, importujac ja z powrotem.
      CEP.writeText(cfgFile(BACKUP), JSON.stringify(snapshot(false), null, 2) + '\n');
      if (cfg.sets.length || cfg.setFolders.length) {
        sets = Config.mergeSets(readOr(cfgFile(SETS)), cfg.sets, cfg.setFolders);
        CEP.writeText(cfgFile(SETS), JSON.stringify(sets.file, null, 2) + '\n');
      }
      if (cfg.gridPresets.length) {
        grid = Config.mergeGrid(readOr(cfgFile(GRID)) || readOr(CEP.extensionPath() + '/' + GRID), cfg.gridPresets);
        CEP.writeText(cfgFile(GRID), JSON.stringify(grid.file, null, 2) + '\n');
      }
      for (k in cfg.storage) {
        try { localStorage.setItem(k, cfg.storage[k]); n++; } catch (e) {}
      }
      if (cfg.groqKey) CEP.writeText(envPath(), Config.envWith(readOr(envPath()), cfg.groqKey));
    } catch (e) { say('Import przerwany: ' + (e.message || e), 'err'); return; }
    msg = 'Zaimportowano' + (cfg.from ? ' (z ' + cfg.from + (cfg.created ? ', ' + cfg.created.slice(0, 10) : '') + ')' : '') + ':\n' +
      (sets ? 'zestawy: ' + sets.added + ' nowych, ' + sets.replaced + ' podmienionych\n' : '') +
      (grid ? 'presety Grid: ' + grid.added + ' nowych, ' + grid.replaced + ' podmienionych\n' : '') +
      'ustawienia: ' + n + (cfg.groqKey ? '\nklucz Groq zapisany' : '') +
      (cfg.bad ? '\npominiete uszkodzone wpisy: ' + cfg.bad : '') +
      '\nKopia poprzedniego stanu: ' + cfgFile(BACKUP) + '\nPrzeladuj panel, zeby ekrany wczytaly nowe dane.';
    say(msg, 'ok');
    el('cfgReload').hidden = false;
  }

  function init() {
    if (!el('cfgExport')) return;
    el('cfgExport').onclick = exportCfg;
    el('cfgImport').onclick = importCfg;
    el('cfgReload').onclick = function () { CEP.reload(); };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
