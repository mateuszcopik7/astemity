/* Konto pxel.pl: logowanie i blokada panelu. Decyzje w auth.js.
   Panel pyta api.pxel.pl przy starcie i co 6 h. Bez sieci dziala 7 dni od
   ostatniego udanego sprawdzenia, a w dniu konca dostepu blokuje sie takze
   offline. Zamek dla uczciwych: kod panelu da sie zmienic. */
(function () {
  'use strict';

  var el = function (id) { return document.getElementById(id); };
  var say = function (id, msg, kind) { ExtrasUI.say(id, msg, kind); };
  var KEY = 'prtoolkit.auth';
  var DEVICE_KEY = 'prtoolkit.device';   // zostaje po wylogowaniu: ten sam komputer = to samo urzadzenie
  // Atrapa na localhost gada z lokalnym API (wrangler dev), panel w Premiere z produkcja.
  var API = location.hostname === 'localhost' ? 'http://localhost:8787' : 'https://api.pxel.pl';
  var TICK_MS = 60000;
  var TITLES = {
    checking: 'Sprawdzam dostęp',
    no_access: 'Brak dostępu',
    expired: 'Dostęp wygasł',
    offline: 'Połącz się z internetem'
  };

  var state = load();
  var checking = null;

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; }
  }
  function save(s) {
    state = s;
    try {
      if (s) localStorage.setItem(KEY, JSON.stringify(s));
      else localStorage.removeItem(KEY);
    } catch (e) {}
  }

  function deviceId() {
    var id = null;
    try { id = localStorage.getItem(DEVICE_KEY); } catch (e) {}
    if (!id) {
      id = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (b) {
        return (b < 16 ? '0' : '') + b.toString(16);
      }).join('');
      try { localStorage.setItem(DEVICE_KEY, id); } catch (e) {}
    }
    return id;
  }

  // Zawsze { status, body }. Blad sieci = status 0.
  function request(method, path, body) {
    var headers = {};
    if (state && state.token) headers.Authorization = 'Bearer ' + state.token;
    if (body) headers['Content-Type'] = 'application/json';
    return fetch(API + path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return null; }).then(function (b) { return { status: r.status, body: b }; });
      }, function () { return { status: 0, body: null }; });
  }

  function errorOf(r) { return Auth.message(r.status ? r.body && r.body.error : 'network'); }

  function check() {
    if (!state || !state.token) return Promise.resolve(null);
    if (checking) return checking;
    var token = state.token;
    checking = request('GET', '/access?product=' + Auth.PRODUCT).then(function (r) {
      checking = null;
      // W trakcie wylogowanie albo inne konto - odpowiedz jest nieaktualna.
      if (!state || state.token !== token) return r;
      save(Auth.afterCheck(state, r.status, r.body, Date.now()));
      render();
      return r;
    });
    return checking;
  }

  function render() {
    var v = Auth.verdict(state, Date.now());
    el('authGate').hidden = v === 'ok';
    el('authLogin').hidden = v !== 'login';
    el('authLock').hidden = v === 'ok' || v === 'login';
    if (TITLES[v]) {
      el('authTitle').textContent = TITLES[v];
      el('authText').textContent = lockText(v);
    }
    account();
  }

  function lockText(v) {
    if (v === 'checking') return 'Łączę się z pxel.pl.';
    if (v === 'no_access') return 'Konto ' + state.email + ' nie ma dostępu do Astemity. Nada go albo przedłuży administrator.';
    if (v === 'expired') return 'Dostęp skończył się ' + Auth.fmtDate(state.expiresAt) + '. Przedłużyć go może administrator.';
    return 'Bez internetu panel działa ' + Auth.OFFLINE_DAYS + ' dni od ostatniego sprawdzenia (' + Auth.fmtDate(state.checkedAt) + ').';
  }

  // Karta "Konto" w menu > Panel.
  function account() {
    el('acEmail').textContent = state && state.token ? state.email : '-';
    var info = '';
    if (state && state.access) {
      info = 'Dostęp ' + (state.tier === 'pro' ? 'Pro' : 'Free') +
        (state.expiresAt == null ? ', bez limitu czasu.' : ' do ' + Auth.fmtDate(state.expiresAt) + '.');
    }
    el('acInfo').textContent = info;
  }

  function logout() {
    var done = function () { save(null); say('authStatus', ''); render(); };
    request('POST', '/auth/logout').then(done, done);
  }

  el('authLogin').onsubmit = function (e) {
    e.preventDefault();
    var email = el('authEmail').value.trim().toLowerCase(), pass = el('authPass').value, btn = el('authGo');
    if (!email || !pass) { say('authStatus', 'Wpisz email i hasło.', 'err'); return; }
    btn.classList.add('busy');
    say('authStatus', 'Loguję...');
    request('POST', '/auth/login', {
      email: email, password: pass, device_id: deviceId(), device_name: Auth.deviceName(CEP.hostName())
    }).then(function (r) {
      btn.classList.remove('busy');
      if (r.status !== 200) { say('authStatus', errorOf(r), 'err'); return; }
      el('authPass').value = '';
      say('authStatus', '');
      save(Auth.loggedIn(r.body.token, email));
      render();
      check().then(function (c) {
        if (c && c.status !== 200 && c.status !== 401) say('authLockStatus', errorOf(c), 'err');
      });
    });
  };

  el('authRetry').onclick = function () {
    var btn = el('authRetry');
    btn.classList.add('busy');
    say('authLockStatus', '');
    check().then(function (r) {
      btn.classList.remove('busy');
      if (r && r.status !== 200 && r.status !== 401) say('authLockStatus', errorOf(r), 'err');
    });
  };

  el('authOut').onclick = logout;
  el('acOut').onclick = logout;

  [].forEach.call(document.querySelectorAll('.authLinks [data-url]'), function (b) {
    b.onclick = function () { CEP.openUrl(b.dataset.url); };
  });

  // Co minute: data konca i limit offline. Co 6 h: pytanie serwera.
  setInterval(function () {
    if (Auth.needsCheck(state, Date.now())) check();
    else render();
  }, TICK_MS);

  render();
  check();
})();
