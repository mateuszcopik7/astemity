/* Konto pxel.pl: czysta logika dostepu. Bez DOM, bez sieci.
   Ekran (auth-ui.js) pyta api.pxel.pl i zapisuje stan, tu tylko decyzja:
   wpuscic do panelu czy pokazac blokade.

   Stan w localStorage (prtoolkit.auth):
   { token, email, checkedAt, access, tier, expiresAt } - czasy w ms. */
(function (root) {
  'use strict';

  var DAY = 86400000;
  var OFFLINE_DAYS = 7;              // tyle panel dziala bez polaczenia z serwerem
  var CHECK_EVERY = 6 * 3600000;     // ponowne pytanie, gdy panel otwarty dlugo
  var PRODUCT = 'astemity';

  var MESSAGES = {
    invalid_email: 'Niepoprawny adres email.',
    invalid_credentials: 'Zly email lub haslo.',
    email_not_verified: 'Najpierw potwierdz adres email. Wyslalismy link jeszcze raz.',
    too_many_attempts: 'Za duzo prob. Sprobuj ponownie za 15 minut.',
    device_limit: 'Limit 2 komputerow na konto. Usun stary komputer na pxel.pl/konto.',
    unauthorized: 'Sesja wygasla. Zaloguj sie ponownie.',
    network: 'Brak polaczenia z pxel.pl.',
    server_error: 'Blad serwera. Sprobuj pozniej.'
  };

  function message(code) { return MESSAGES[code] || MESSAGES.server_error; }

  /* Co pokazac:
     login      - brak sesji, formularz logowania
     checking   - zalogowany, dostep jeszcze nie sprawdzony
     no_access  - serwer mowi: brak dostepu (nie nadany, odebrany albo wygasl)
     expired    - data konca minela; dziala tez offline
     offline    - ponad 7 dni bez udanego sprawdzenia
     ok         - panel dziala */
  function verdict(s, now) {
    if (!s || !s.token) return 'login';
    if (!s.checkedAt) return 'checking';
    if (!s.access) return 'no_access';
    if (s.expiresAt != null && now >= s.expiresAt) return 'expired';
    if (now - s.checkedAt > OFFLINE_DAYS * DAY) return 'offline';
    return 'ok';
  }

  function copy(s) {
    var o = {}, k;
    for (k in s) if (Object.prototype.hasOwnProperty.call(s, k)) o[k] = s[k];
    return o;
  }

  // Swieza sesja po logowaniu: dostep nieznany do pierwszego /access.
  function loggedIn(token, email) {
    return { token: token, email: email, checkedAt: 0, access: false, tier: null, expiresAt: null };
  }

  /* Wynik GET /access. 200 = nowy stan dostepu. 401 = sesja niewazna,
     wylogowanie. Reszta (siec, 5xx) = stan bez zmian - decyduje wtedy
     czas ostatniego sprawdzenia i data konca. */
  function afterCheck(s, status, body, now) {
    if (status === 200 && body) {
      var o = copy(s);
      o.access = !!body.access;
      o.tier = body.tier || null;
      o.expiresAt = body.expires_at == null ? null : Number(body.expires_at);
      o.checkedAt = now;
      return o;
    }
    if (status === 401) return null;
    return s;
  }

  function needsCheck(s, now) {
    return !!(s && s.token) && (!s.checkedAt || now - s.checkedAt >= CHECK_EVERY);
  }

  // Do kiedy panel dziala bez internetu (pokazywane przy blokadzie offline).
  function offlineUntil(s) { return s && s.checkedAt ? s.checkedAt + OFFLINE_DAYS * DAY : null; }

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDate(ms) {
    var d = new Date(ms);
    return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear();
  }

  // Nazwa komputera na liscie urzadzen w pxel.pl/konto.
  function deviceName(host) {
    var n = String(host || '').replace(/\.local$/i, '').trim().slice(0, 100);
    return n || 'Premiere';
  }

  root.Auth = {
    PRODUCT: PRODUCT, OFFLINE_DAYS: OFFLINE_DAYS, CHECK_EVERY: CHECK_EVERY,
    message: message, verdict: verdict, loggedIn: loggedIn, afterCheck: afterCheck,
    needsCheck: needsCheck, offlineUntil: offlineUntil, fmtDate: fmtDate, deviceName: deviceName
  };
  if (typeof module !== 'undefined') module.exports = root.Auth;
})(this);
