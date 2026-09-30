/* Sondy przeciagania uruchamiane w przegladarce na test/mock.html.
   Odtwarzaja zdarzenia zarejestrowane w Premiere 26.2 (CEP, Chromium 99):
   - pointerdown / pointerup nie przychodza wcale,
   - wcisniecie i puszczenie przychodza jako pointermove z buttons 7 / 6,
   - mousedown / mouseup przychodza poprawnie, ale buttons ma wartosci 7 / 6,
   - blur przychodzi zaraz po wcisnieciu. */
(function () {
  'use strict';

  var PAD = 18, YMIN = -0.45, YMAX = 1.45;
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  // klatki sa co najmniej 33 ms - czekamy na nastepna
  function frame() { return wait(80); }

  // Prawdziwy kursor nad podgladem nie moze mieszac sie w sondy.
  // Tylko na ekranie easingu - reszta ekranow (np. edycja Grid) dziala normalnie.
  ['mousemove', 'mousedown', 'mouseup', 'mouseout'].forEach(function (t) {
    window.addEventListener(t, function (e) {
      if (e.isTrusted && canvas() && !canvas().closest('.screen').hidden) e.stopImmediatePropagation();
    }, true);
  });

  function canvas() { return document.getElementById('preview'); }
  function bez() { return document.getElementById('bez').value; }

  function pg(x, y) {
    var c = canvas(), r = c.getBoundingClientRect(), w = c.clientWidth, h = c.clientHeight;
    return [r.left + PAD + x * (w - 2 * PAD),
            r.top + (h - PAD) - ((y - YMIN) / (YMAX - YMIN)) * (h - 2 * PAD)];
  }

  function mouse(target, type, p, extra) {
    var init = { bubbles: true, cancelable: true, clientX: p[0], clientY: p[1], button: 0 };
    for (var k in (extra || {})) init[k] = extra[k];
    target.dispatchEvent(new MouseEvent(type, init));
  }
  // szum, ktory CEP wysyla obok zdarzen myszy - nie moze niczego zepsuc
  function pointerNoise(target, p, buttons) {
    target.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, clientX: p[0], clientY: p[1], button: -1, buttons: buttons, pointerId: 1
    }));
  }

  // Wcisniecie tak, jak robi to Premiere.
  function press(p) {
    pointerNoise(canvas(), p, 7);
    mouse(canvas(), 'mousedown', p, { buttons: 7 });
    window.dispatchEvent(new Event('blur'));
  }
  function move(target, p) {
    pointerNoise(target, p, 7);
    mouse(target, 'mousemove', p, { buttons: 7 });
  }
  function release(target, p) {
    pointerNoise(target, p, 6);
    mouse(target, 'mouseup', p, { buttons: 6 });
  }

  function drag(from, to, mods) {
    press(pg(from[0], from[1]));
    var p = pg(to[0], to[1]);
    mouse(canvas(), 'mousemove', p, Object.assign({ buttons: 7 }, mods || {}));
    release(canvas(), p);
  }

  async function settleTo(expected) {
    var end = Date.now() + 15000;
    while (Date.now() < end) { if (bez() === expected) return true; await wait(50); }
    return false;
  }

  window.dragProbe = async function () {
    function vals() { return bez().split(',').map(Number); }
    document.querySelector('#presets button[data-name="Smooth"]').click();
    var out = { ustabilizowane: await settleTo('0.42, 0, 0.58, 1'), poSmooth: bez() };

    var v = vals();
    drag([v[0], v[1]], [0.20, 0.80]);                      out.zwykly = bez();
    v = vals();
    drag([v[0], v[1]], [0.90, -0.30], { shiftKey: true }); out.shift = bez();
    v = vals();
    drag([v[2], v[3]], [0.10, 0.25], { altKey: true });    out.alt = bez();
    v = vals();
    drag([v[0], v[1]], [1.90, v[1]]);                      out.pozaPrawo = bez();

    out.nazwa = document.getElementById('curveName').textContent;
    out.oczekiwane = { poSmooth: '0.42, 0, 0.58, 1', zwykly: '0.2, 0.8, 0.58, 1',
                       shift: '0.9, 0.8, 0.58, 1', alt: '0.9, 0.8, 0.58, 0.25',
                       pozaPrawo: 'x1 przyciety do 1' };
    // MouseEvent ma calkowite wspolrzedne - dokladnosc to jeden piksel.
    function near(a, b) {
      var x = a.split(',').map(Number), y = b.split(',').map(Number);
      return x.every(function (n, k) { return Math.abs(n - y[k]) <= 0.015; });
    }
    out.zgodne = out.ustabilizowane && near(out.zwykly, out.oczekiwane.zwykly) &&
                 near(out.shift, out.oczekiwane.shift) && near(out.alt, out.oczekiwane.alt) &&
                 out.pozaPrawo.indexOf('1,') === 0 &&
                 out.shift.split(',')[1] === out.zwykly.split(',')[1] &&   // Shift trzyma Y
                 out.alt.split(',')[2] === out.shift.split(',')[2];         // Alt trzyma X
    return out;
  };

  window.dragOutsideProbe = async function () {
    var outsider = document.querySelector('.bar');
    document.querySelector('#presets button[data-name="Smooth"]').click();
    var out = { start: await settleTo('0.42, 0, 0.58, 1') && bez() };

    // 20 ruchow, pierwsze na wykresie, dalsze na elemencie poza nim
    press(pg(0.42, 0));
    var track = [];
    for (var i = 1; i <= 20; i++) {
      var tx = 0.42 - i * 0.02, ty = i * 0.07;           // konczy na 0.02, 1.4
      move(i < 8 ? canvas() : outsider, pg(tx, ty));
      await frame();                                     // wartosc idzie z klatka
      var v = bez().split(',').map(Number);
      track.push(Math.abs(v[0] - tx) < 0.011 && Math.abs(v[1] - ty) < 0.011);
    }
    out.kazdyRuchSledzony = track.every(Boolean);
    out.poRuchach = bez();

    // puszczenie poza wykresem konczy gest
    release(outsider, pg(0.02, 1.4));
    var after = bez();
    mouse(outsider, 'mousemove', pg(0.9, -0.3), { buttons: 6 });
    out.poPuszczeniuNieRusza = bez() === after;

    // mouseout gestu nie przerywa
    press(pg(0.02, 1.4));
    outsider.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: canvas() }));
    move(outsider, pg(0.6, 0.6));
    await frame();
    out.mouseoutWewnatrzNiePrzerywa = bez().indexOf('0.6, 0.6') === 0;
    release(outsider, pg(0.6, 0.6));

    // sam szum pointer (bez zdarzen myszy) niczego nie rusza
    var przedSzumem = bez();
    pointerNoise(canvas(), pg(0.6, 0.6), 7);
    pointerNoise(outsider, pg(0.2, 0.2), 7);
    pointerNoise(outsider, pg(0.2, 0.2), 6);
    out.szumPointerNieRusza = bez() === przedSzumem;

    out.zgodne = out.kazdyRuchSledzony && out.poPuszczeniuNieRusza &&
                 out.mouseoutWewnatrzNiePrzerywa &&
                 out.szumPointerNieRusza;
    return out;
  };

  /* Klik - ruch bez przycisku - klik. Tak jest plynnie w Premiere, bo ruch
     bez wcisnietego przycisku przychodzi bez opoznienia. Esc cofa. */
  window.carryProbe = async function () {
    var outsider = document.querySelector('.bar');
    document.querySelector('#presets button[data-name="Smooth"]').click();
    var out = { start: await settleTo('0.42, 0, 0.58, 1') && bez() }, i, v, track = [];
    function plain(target, p) { mouse(target, 'mousemove', p, { buttons: 0 }); }
    press(pg(0.42, 0));
    release(canvas(), pg(0.42, 0));
    for (i = 1; i <= 10; i++) {
      plain(i < 6 ? canvas() : outsider, pg(0.42 - i * 0.03, i * 0.1));
      await frame();
      v = bez().split(',').map(Number);
      track.push(Math.abs(v[0] - (0.42 - i * 0.03)) < 0.011 && Math.abs(v[1] - i * 0.1) < 0.011);
    }
    out.niesionySledzi = track.every(Boolean);
    mouse(outsider, 'mousedown', pg(0.12, 1.0), { buttons: 1 });
    mouse(outsider, 'mouseup', pg(0.12, 1.0), { buttons: 0 });
    out.poUpuszczeniu = bez();
    plain(canvas(), pg(0.7, 0.3)); await frame();
    out.poUpuszczeniuNieRusza = bez() === out.poUpuszczeniu;
    out.nazwa = document.getElementById('curveName').textContent;

    // Esc w trakcie niesienia wraca do stanu sprzed chwytu
    var przed = bez();
    press(pg(0.12, 1.0));
    release(canvas(), pg(0.12, 1.0));
    plain(canvas(), pg(0.5, 0.5)); await frame();
    out.wTrakcie = bez();
    window.dispatchEvent(new KeyboardEvent('keydown', { keyCode: 27, key: 'Escape', bubbles: true }));
    await frame();
    out.escCofa = bez() === przed && out.wTrakcie !== przed;
    plain(canvas(), pg(0.8, 0.8)); await frame();
    out.poEscNieRusza = bez() === przed;

    out.zgodne = out.start && out.niesionySledzi && Math.abs(out.poUpuszczeniu.split(',').map(Number)[0] - 0.12) <= 0.011 &&
                 Math.abs(out.poUpuszczeniu.split(',').map(Number)[1] - 1) <= 0.011 &&
                 out.poUpuszczeniuNieRusza && out.nazwa === 'Wlasna' && out.escCofa && out.poEscNieRusza;
    return out;
  };

  // Lista "Co wygladzamy?" - przelaczanie wierszy zdarzeniami jak w CEP.
  window.pickerProbe = async function () {
    var dd = document.getElementById('target');
    function state() {
      return [].map.call(dd.querySelectorAll('li'), function (l) {
        return l.classList.contains('on') ? 1 : 0;
      }).join('');
    }
    function tap(i) {
      var li = dd.querySelector('li[data-i="' + i + '"]'), r = li.getBoundingClientRect();
      var p = [r.left + 10, r.top + 5];
      pointerNoise(li, p, 7);
      mouse(li, 'mousedown', p, { buttons: 7 });
      mouse(li, 'mouseup', p, { buttons: 6 });
    }
    var out = {};
    dd.querySelector('.dd-trigger').click();
    out.otwarta = dd.classList.contains('open');
    out.start = state();
    tap(2); out.poWylaczeniu = state();
    tap(0); out.wszystkieWlaczone = state();
    out.nadalOtwarta = dd.classList.contains('open');
    var p = pg(0.5, 0.5);
    mouse(canvas(), 'mousedown', p, { buttons: 7 });
    mouse(canvas(), 'mouseup', p, { buttons: 6 });
    out.zamknietaKlikiemObok = !dd.classList.contains('open');
    out.zgodne = out.otwarta && out.start === '1111' && out.poWylaczeniu === '0101' &&
                 out.wszystkieWlaczone === '1111' && out.nadalOtwarta && out.zamknietaKlikiemObok;
    return out;
  };
})();
