/* Testy logiki dostepu (konto pxel.pl). Bez sieci. Uruchom: node test/test-auth.js */
var A = require('../js/auth.js');
var fails = 0;

function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); }
  else { console.log('  FAIL ' + name + (detail !== undefined ? '  -> ' + detail : '')); fails++; }
}

var DAY = 86400000, now = Date.UTC(2026, 9, 29, 12);
var ok = { token: 't', email: 'a@b.pl', checkedAt: now - 1000, access: true, tier: 'free', expiresAt: null };
function w(extra) { var o = JSON.parse(JSON.stringify(ok)), k; for (k in extra) o[k] = extra[k]; return o; }

console.log('Decyzja:');
check('brak stanu = login', A.verdict(null, now) === 'login');
check('brak tokenu = login', A.verdict(w({ token: null }), now) === 'login');
check('swieze logowanie = checking', A.verdict(A.loggedIn('t', 'a@b.pl'), now) === 'checking');
check('dostep bez konca = ok', A.verdict(ok, now) === 'ok');
check('brak dostepu', A.verdict(w({ access: false }), now) === 'no_access');
check('data konca w przyszlosci = ok', A.verdict(w({ expiresAt: now + DAY }), now) === 'ok');
check('data konca minela = expired (takze offline)', A.verdict(w({ expiresAt: now - 1 }), now) === 'expired');
check('dokladnie w chwili konca = expired', A.verdict(w({ expiresAt: now }), now) === 'expired');
check('7 dni offline = jeszcze ok', A.verdict(w({ checkedAt: now - 7 * DAY }), now) === 'ok');
check('7 dni i 1 ms offline = offline', A.verdict(w({ checkedAt: now - 7 * DAY - 1 }), now) === 'offline');
check('koniec przed limitem offline wygrywa', A.verdict(w({ checkedAt: now - 2 * DAY, expiresAt: now - DAY }), now) === 'expired');

console.log('Odpowiedz serwera:');
var s = A.afterCheck(A.loggedIn('t', 'a@b.pl'), 200, { access: true, tier: 'pro', expires_at: now + DAY }, now);
check('200: dostep, poziom, koniec, czas sprawdzenia', s.access && s.tier === 'pro' && s.expiresAt === now + DAY && s.checkedAt === now, JSON.stringify(s));
check('200: token i email zostaja', s.token === 't' && s.email === 'a@b.pl');
check('200 bez dostepu', A.verdict(A.afterCheck(ok, 200, { access: false, tier: null, expires_at: null }, now), now) === 'no_access');
check('200 bez konca = null', A.afterCheck(ok, 200, { access: true, tier: 'free', expires_at: null }, now).expiresAt === null);
check('401 = wylogowanie', A.afterCheck(ok, 401, { error: 'unauthorized' }, now) === null);
check('siec (0) = bez zmian', A.afterCheck(ok, 0, null, now) === ok);
check('500 = bez zmian', A.afterCheck(ok, 500, { error: 'server_error' }, now) === ok);
check('stan wejsciowy nie zmieniony', ok.tier === 'free' && ok.checkedAt === now - 1000);

console.log('Kiedy pytac:');
check('swieze logowanie = pytaj', A.needsCheck(A.loggedIn('t', 'x'), now));
check('sprawdzone przed chwila = nie', !A.needsCheck(ok, now));
check('po 6 h = pytaj', A.needsCheck(w({ checkedAt: now - A.CHECK_EVERY }), now));
check('bez tokenu = nie', !A.needsCheck(w({ token: null }), now) && !A.needsCheck(null, now));

console.log('Reszta:');
check('offlineUntil = sprawdzenie + 7 dni', A.offlineUntil(ok) === ok.checkedAt + 7 * DAY);
check('offlineUntil bez sprawdzenia = null', A.offlineUntil(A.loggedIn('t', 'x')) === null);
check('data DD.MM.RRRR', /^\d\d\.\d\d\.\d{4}$/.test(A.fmtDate(now)), A.fmtDate(now));
check('nazwa komputera bez .local', A.deviceName('Mateuszs-MacBook-Pro.local') === 'Mateuszs-MacBook-Pro');
check('pusta nazwa = Premiere', A.deviceName('') === 'Premiere' && A.deviceName(null) === 'Premiere');
check('komunikat znany i nieznany', A.message('device_limit').indexOf('Limit') === 0 && A.message('xyz') === A.message('server_error'));
check('komunikaty bez diakrytykow', !/[^\x00-\x7f]/.test(['invalid_email', 'invalid_credentials', 'email_not_verified',
  'too_many_attempts', 'device_limit', 'unauthorized', 'network', 'server_error'].map(A.message).join(' ')));

console.log(fails ? '\n' + fails + ' FAIL' : '\nwszystko ok');
process.exit(fails ? 1 : 0);
