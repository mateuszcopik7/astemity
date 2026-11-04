/* Menu > Panel: eksport i import konfiguracji (js/config.js).
   Eksport zapisuje jeden plik .json, import dopisuje zestawy i presety,
   nadpisuje ustawienia ekranow i przed zmiana robi kopie obecnego stanu.
   Tu tez karta klucza Groq (na razie tylko z folderu roboczego). */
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

  // --- Klucz Groq: zapis w .env panelu, sprawdzenie w Groq ---

  function showKey() {
    var key = Config.envKey(readOr(envPath()));
    el('gqState').textContent = key ? Config.maskKey(key) : 'brak';
  }

  /* GET /models z kluczem: 200 = dziala, 401 = zly klucz. Klucz idzie
     plikiem -K jak w Napisach, nie w argumentach procesu. */
  function checkKey(key) {
    var bin = CEP.curlPath(), conf = CEP.tempDir() + '/astemity-groq-check.conf';
    if (!bin) return Promise.resolve('Zapisany, ale nie sprawdzony - brak programu curl.');
    CEP.writeText(conf, 'header = "Authorization: Bearer ' + key + '"\n');
    return CEP.exec(bin, ['-sS', '-K', conf, '-o', CEP.tempDir() + '/astemity-groq-check.json',
                          '-w', '%{http_code}', 'https://api.groq.com/openai/v1/models'], { timeout: 20000 }).then(function (r) {
      CEP.removeFile(conf);
      CEP.removeFile(CEP.tempDir() + '/astemity-groq-check.json');
      var code = String(r.out || '').replace(/\s/g, '').slice(-3);
      if (code === '200') return null;
      if (code === '401') throw 'Groq odrzucil klucz (401). Sprawdz, czy skopiowales calosc.';
      throw 'Zapisany, ale Groq nie odpowiedzial' + (r.error ? ': ' + r.error : ' (HTTP ' + (code || '?') + ')') + '.';
    });
  }

  function saveKey() {
    var key = Config.cleanKey(el('gqKey').value);
    if (!key) { ExtrasUI.say('gqStatus', 'Wklej klucz z console.groq.com.', 'err'); return; }
    if (/\s/.test(key)) { ExtrasUI.say('gqStatus', 'Klucz nie moze zawierac spacji.', 'err'); return; }
    try { CEP.writeText(envPath(), Config.envWith(readOr(envPath()), key)); }
    catch (e) { ExtrasUI.say('gqStatus', 'Nie zapisalem .env: ' + (e.message || e), 'err'); return; }
    el('gqKey').value = '';
    showKey();
    el('gqSave').disabled = true;
    ExtrasUI.say('gqStatus', 'Zapisany. Sprawdzam w Groq...', '');
    checkKey(key).then(function (warn) {
      ExtrasUI.say('gqStatus', warn || 'Klucz dziala. Napisy uzyja go od razu.', warn ? 'warn' : 'ok');
    }, function (e) {
      ExtrasUI.say('gqStatus', String(e), 'err');
    }).then(function () { el('gqSave').disabled = false; });
  }

  function init() {
    if (!el('cfgExport')) return;
    el('cfgExport').onclick = exportCfg;
    el('cfgImport').onclick = importCfg;
    el('cfgReload').onclick = function () { CEP.reload(); };
    if (el('gqSave')) {
      showKey();
      el('gqSave').onclick = saveKey;
      el('gqKey').onkeydown = function (e) { if (e.key === 'Enter') saveKey(); };
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
