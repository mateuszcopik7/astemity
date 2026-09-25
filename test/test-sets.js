/* Testy Zestawow Efektow. Uruchom: node test/test-sets.js
   Czesc testow chodzi po prawdziwej bibliotece presetow Premiere.
   Bez niej te testy sie pomijaja, reszta i tak leci. */
var S = require('../js/sets.js');
var fs = require('fs');
var path = require('path');
var fails = 0, skipped = 0;

function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); }
  else { console.log('  FAIL ' + name + (detail ? '  -> ' + detail : '')); fails++; }
}
function skip(name, why) { console.log('  --  ' + name + '  (' + why + ')'); skipped++; }
function near(a, b, eps) { return Math.abs(a - b) < (eps || 1e-6); }

// ---------------------------------------------------------------
console.log('Dlugosc w bajtach:');
check('ASCII', S.byteLen('abc') === 3);
check('polskie znaki', S.byteLen('ĄŁŻ') === 6);
check('emoji (para zastepcza)', S.byteLen('\u{1F600}') === 4);
check('zgodne z Bufferem', S.byteLen('OKRĄGŁE_NAROŻNIKI') === Buffer.byteLength('OKRĄGŁE_NAROŻNIKI'));

// ---------------------------------------------------------------
console.log('Indeks - maly wycinek:');
var mini = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<PremiereData Version="3">',
  '\t<BinTreeItem ObjectID="3" ClassID="x" Version="4">',
  '\t\t<TreeItemBase Version="4">',
  '\t\t\t<Name>Presety</Name>',
  '\t\t</TreeItemBase>',
  '\t</BinTreeItem>',
  '\t<TreeItem ObjectID="5" ClassID="y" Version="3">',
  '\t\t<TreeItemBase Version="4">',
  '\t\t\t<Name>tiny jump</Name>',
  '\t\t</TreeItemBase>',
  '\t</TreeItem>'
].join('\n');
var idx = S.scanIndex(mini);
check('dwa wpisy', idx.length === 2, JSON.stringify(idx));
check('folder oznaczony', idx[0].bin === true);
check('preset nie jest folderem', idx[1].bin === false);
check('nazwa folderu', idx[0].name === 'Presety');
check('nazwa presetu', idx[1].name === 'tiny jump');
check('presetsOnly odsiewa folder', S.presetsOnly(idx).length === 1);
check('koniec wpisu = poczatek nastepnego', idx[0].end === idx[1].start);
check('offset zgadza sie z plikiem',
  mini.slice(idx[1].start, idx[1].start + 10) === '\t<TreeItem',
  JSON.stringify(mini.slice(idx[1].start, idx[1].start + 10)));

console.log('Indeks - strumien po kawalkach:');
var sc = S.makeScanner(), cut = 37;
for (var p = 0; p < mini.length; p += cut) sc.push(mini.slice(p, p + cut));
var streamed = sc.end();
check('ten sam wynik co jednym haustem', JSON.stringify(streamed) === JSON.stringify(idx));

console.log('Szukajka:');
var many = [{ name: 'BLUR_IN (Persona)', bin: false }, { name: 'OKRĄGŁE_NAROŻNIKI', bin: false },
            { name: 'Smooth Bounce LEFT', bin: false }];
check('bez wielkosci liter', S.search(many, 'blur').length === 1);
check('bez diakrytykow', S.search(many, 'okragle').length === 1);
check('z diakrytykami tez', S.search(many, 'OKRĄGŁE').length === 1);
check('pusty tekst nic nie zwraca', S.search(many, '  ').length === 0);
check('limit dziala', S.search(many, 'o', 2).length === 2);

// ---------------------------------------------------------------
console.log('Keyframe i wartosci:');
check('liczba', S.value('102.') === 102);
check('punkt', JSON.stringify(S.value('0.5:0.47')) === '[0.5,0.47]');
check('przelacznik', S.value('true') === true && S.value('false') === false);
check('kolor ARGB (ff00 c000 c000 c000)', JSON.stringify(S.value('18374897589125431296', 5)) ===
      '{"color":[255,192,192,192],"hex":"#C0C0C0"}', JSON.stringify(S.value('18374897589125431296', 5)));
check('pusto', S.value('') === null);
var kf = S.keyframes('914457600000000,95.,5,0,0,0.33,0,0.5;914466109688410,102.,0,0,0,0,0,0;');
check('dwa keyframe', kf.length === 2);
check('czas w tickach', kf[0].t === 914457600000000);
check('interpolacja', kf[0].i === 5 && kf[1].i === 0);
check('uchwyty', near(kf[0].inI, 0.33) && near(kf[0].outI, 0.5));
var kp = S.keyframes('0,0.5:0.4,5,0,0,0.3,0,0.1,5,4,0,0,0,0.01;');
check('punkt z styczna', kp[0].v[1] === 0.4 && kp[0].sOut[1] === 0.01);
check('pusty ciag', S.keyframes('').length === 0);

console.log('Krzywe i wypalanie:');
var lin = [{ t: 0, v: 0, i: 0 }, { t: 1, v: 100, i: 0 }];
check('liniowy zostaje dwoma kluczami', S.bake(lin, 1 / 30).length === 2);
var bez = [{ t: 0, v: 0, i: 5, outS: 0, outI: 0.0001 }, { t: 1, v: 100, i: 5, inS: 0, inI: 1 }];
var bb = S.bake(bez, 1 / 30);
check('bezier: klucz na kazda klatke', bb.length === 31, String(bb.length));
check('bezier: konce trafione', bb[0][1] === 0 && bb[30][1] === 100);
check('bezier: szybki start, wolny koniec', bb[3][1] > 25 && bb[27][1] > 99, bb[3][1] + ' ' + bb[27][1]);
check('bezier: rosnie monotonicznie', bb.every(function (x, i) { return !i || x[1] >= bb[i - 1][1]; }));
var sym = S.ease1(0, 0, 0, 1 / 3, 1, 100, 0, 1 / 3, 0.5);
check('symetryczny ease w polowie = polowa', near(sym, 50, 1e-3), String(sym));
var hold = S.bake([{ t: 0, v: 1, i: 4 }, { t: 1, v: 5, i: 0 }], 0.1);
check('hold trzyma do klatki przed', hold.length === 3 && hold[1][0] === 0.9 && hold[1][1] === 1,
      JSON.stringify(hold));
var pt = S.bake([{ t: 0, v: [0.5, 0.4], i: 5, outS: 0, outI: 0.5 },
                 { t: 1, v: [0.5, 0.5], i: 5, inS: 0, inI: 0.5 }], 0.25);
var mid = S.ease2({ t: 0, v: [0.5, 0.4], outS: 0, outI: 0.5 }, { t: 1, v: [0.5, 0.5], inS: 0, inI: 0.5 }, 0.5);
check('punkt: srodek drogi w polowie czasu', near(mid[1], 0.45, 1e-4), JSON.stringify(mid));
check('punkt: konce trafione', pt[0][1][1] === 0.4 && pt[pt.length - 1][1][1] === 0.5);
var flat = S.bake([{ t: 0, v: 0, i: 5, outS: 50, outI: 1 / 3 }, { t: 2, v: 100, i: 5, inS: 50, inI: 1 / 3 }], 1 / 30);
check('prosta z beziera odchudzona do 2 kluczy', flat.length === 2, String(flat.length));
var out = S.placeKeys([{ t: -0.5, v: 0 }, { t: 0, v: 1 }], 'out', 0, 3);
check('kotwica do konca', out[0].t === 2.5 && out[1].t === 3);
var sc2 = S.placeKeys([{ t: 1, v: 0, outS: 10 }], 'scale', 2, 4);
check('rozciagniety: czas x2, predkosc /2', sc2[0].t === 2 && sc2[0].outS === 5);

console.log('Zrzut z klipu:');
var g = S.fromGrab({ clip: { name: 'A', start: 10, end: 14, inPoint: 5, speed: 1 },
  items: [{ matchName: 'AE.ADBE Geometry2', displayName: 'Transform', media: 'video', intrinsic: false,
            params: [{ index: 8, name: 'Opacity', value: 100,
                       keys: [{ t: 5, v: 0 }, { t: 5.2, v: 100 }] }] },
          { matchName: 'AE.ADBE Gaussian Blur 2', displayName: 'Gaussian Blur', media: 'video',
            params: [{ index: 0, name: 'Blurriness', value: 0,
                       keys: [{ t: 8.5, v: 0 }, { t: 9, v: 40 }] }] }] });
check('kazdy efekt osobno', g.length === 2);
check('czas od inPoint', near(g[0].comps[0].params[0].keys[1].t, 0.2) && g[0].comps[0].anchor === 'in',
      JSON.stringify(g[0].comps[0].params[0].keys));
check('efekt przy koncu kotwiczony do konca', g[1].comps[0].anchor === 'out' &&
      near(g[1].comps[0].params[0].keys[1].t, 0), JSON.stringify(g[1].comps[0]));
var ops = S.buildOps({ items: g }, 2, 1 / 30);
check('buildOps: wyjscie na krotszym klipie konczy sie z klipem',
      near(ops[1].params[0].keys[1][0], 2), JSON.stringify(ops[1].params[0].keys));
var longKeys = [];
for (var q = 0; q < 100; q++) longKeys.push({ t: q, v: q % 2, i: 0 });
var cropped = S.buildOps({ items: [{ kind: 'preset', fmt: 2, comps: [{ anchor: 'in',
  params: [{ index: 0, name: 'x', value: 0, keys: longKeys }] }] }] }, 3.5, 1 / 30)[0].params[0].keys;
check('klucze poza klipem obciete (zostaje po jednym za krawedzia)',
      cropped.length === 5 && cropped[0][0] === 0 && cropped[4][0] === 4, JSON.stringify(cropped));
check('stary zapis rozpoznany', S.stale({ kind: 'preset' }) && !S.stale(g[0]) &&
      !S.stale({ kind: 'effect' }));

// ---------------------------------------------------------------
console.log('sets.json:');
var file = S.emptyFile();
check('pusty plik', file.version === 1 && file.sets.length === 0);
check('smieci w pliku daja pusty', S.loadFile('to nie jest json').sets.length === 0);
var zest = S.newSet('Wejscie');
file.sets.push(zest);
check('zapis i odczyt', S.loadFile(JSON.stringify(file)).sets[0].name === 'Wejscie');
check('znajduje po id', S.findSet(file, zest.id) === zest);
check('nie znajduje obcego id', S.findSet(file, 'brak') === null);
check('pusty zestaw odrzucony', S.validate(zest) === 'Zestaw pusty.');
zest.items = [{ kind: 'effect', matchName: 'A' },
              { kind: 'preset', comps: [{ matchName: 'B' }, { matchName: 'C' }] }];
check('pelny zestaw przechodzi', S.validate(zest) === null);
check('zestaw bez nazwy odrzucony', S.validate({ name: ' ', items: zest.items }) === 'Zestaw bez nazwy.');
check('liczy efekty z presetow', S.countEffects(zest) === 3);
S.moveItem(zest, 0, 1);
check('przestawianie', zest.items[0].kind === 'preset' && zest.items[1].kind === 'effect');
S.moveItem(zest, 0, 9);
check('przestawianie poza zakres nic nie psuje', zest.items.length === 2);
check('nowe id sa rozne', S.newId() !== S.newId());

// ---------------------------------------------------------------
console.log('Prawdziwa biblioteka presetow:');
var LIB = path.join(process.env.HOME || '', 'Documents/Adobe/Premiere Pro/26.0/Profile-' +
          (process.env.USER || ''), 'Effect Presets and Custom Items.prfpset');

if (!fs.existsSync(LIB)) {
  skip('biblioteka', 'brak pliku ' + LIB);
} else {
  var t0 = Date.now();
  var buf = fs.readFileSync(LIB);
  var all = S.scanIndex(buf.toString('utf8'));
  var presets = S.presetsOnly(all);
  console.log('    indeks: ' + all.length + ' wpisow, ' + presets.length +
              ' presetow, ' + (Date.now() - t0) + ' ms');
  check('indeks nie jest pusty', presets.length > 100);
  check('offsety rosna', all.every(function (e, i) { return i === 0 || e.start >= all[i - 1].end; }));

  function readEntry(e) { return buf.slice(e.start, e.end).toString('utf8'); }
  function byName(n) { return presets.filter(function (e) { return e.name === n; })[0]; }

  var tiny = byName('tiny jump');
  if (!tiny) skip('preset "tiny jump"', 'nie ma go w bibliotece');
  else {
    var r = S.parsePreset(readEntry(tiny));
    check('tiny jump parsuje sie', r.ok, r.error);
    check('nazwa z pliku', r.name === 'tiny jump');
    check('jeden komponent', r.comps.length === 1, String(r.comps && r.comps.length));
    check('matchName', r.comps[0].matchName === 'AE.ADBE Geometry2', r.comps[0].matchName);
    check('displayName', r.comps[0].displayName === 'Transform');
    check('media wideo', r.comps[0].media === 'video');
    var sh = r.comps[0].params.filter(function (x) { return x.name === 'Scale Height'; })[0];
    check('parametr Scale Height jest', !!sh);
    check('ma trzy keyframe', sh && sh.keys.length === 3, sh && String(sh.keys.length));
    check('pierwszy keyframe w zerze', sh && near(sh.keys[0].t, 0), sh && String(sh.keys[0].t));
    check('ostatni keyframe po 0.088 s', sh && near(sh.keys[2].t, 0.0882, 0.001),
          sh && String(sh.keys[2].t));
    check('wartosc stala ze StartKeyframe', sh && typeof sh.value === 'number' && sh.value !== 0,
          sh && String(sh.value));
    check('kotwica odczytana', ['in', 'out', 'scale'].indexOf(r.comps[0].anchor) >= 0);
    check('parametry bez keyframe tez wchodza', r.comps[0].params.length > 3,
          String(r.comps[0].params.length));
  }

  var slideIn = presets.filter(function (e) { return /^SLIDE ↓_IN/.test(e.name); })[0];
  var slideOut = presets.filter(function (e) { return /^SLIDE ↓_OUT/.test(e.name); })[0];
  if (!slideIn || !slideOut) skip('presety Persona SLIDE', 'brak w bibliotece');
  else {
    var si = S.parsePreset(readEntry(slideIn)).comps[0], so = S.parsePreset(readEntry(slideOut)).comps[0];
    function par(c, n) { return c.params.filter(function (x) { return x.name === n; })[0]; }
    check('Transform: Skala 100, nie 0', par(si, 'Scale Height').value === 100);
    check('Transform: Krycie 100, nie 0', par(si, 'Opacity').value === 100);
    check('Transform: Pozycja jako punkt', JSON.stringify(par(si, 'Position').keys[0].v) === '[0.5,0.4739583432674408]');
    check('SLIDE IN kotwiczony do poczatku', si.anchor === 'in' && par(si, 'Position').keys[0].t === 0);
    check('SLIDE OUT kotwiczony do konca', so.anchor === 'out' && near(par(so, 'Position').keys[1].t, 0));
  }

  var lum = byName('17th preset');
  if (!lum) skip('preset z Lumetri', 'nie ma go w bibliotece');
  else {
    var rl = S.parsePreset(readEntry(lum));
    check('Lumetri odrzucony', rl.ok === false, JSON.stringify(rl).slice(0, 120));
    check('powod nazwany', /zamknietym bloku/.test(rl.error || ''), rl.error);
    check('odrzut oznaczony jako private data', rl.rejected && rl.rejected[0].privateData === true);
  }

  // Kazdy preset z biblioteki albo sie parsuje, albo mowi dlaczego nie.
  var ok = 0, priv = 0, bad = [];
  presets.forEach(function (e) {
    var res = S.parsePreset(readEntry(e));
    if (res.ok) ok++;
    else if (res.rejected && res.rejected.length && res.rejected[0].privateData) priv++;
    else bad.push(e.name + ': ' + res.error);
  });
  console.log('    presety: ' + ok + ' czytelnych, ' + priv + ' z zamknietym blokiem, ' +
              bad.length + ' niezrozumialych');
  check('czytelnych jest wiekszosc', ok > presets.length / 2, String(ok) + '/' + String(presets.length));
  check('nic nie wybucha bez powodu', bad.length === 0, bad.slice(0, 3).join(' | '));
}

console.log('Plik z kilkoma presetami (atrapa biblioteki):');
console.log('Kolor i Ruch z klipu:');
// Czarny 0xFF00000000000000 przepuszczony przez String() ExtendScript (15 cyfr).
check('stary zapis czarnego wraca czarny', JSON.stringify(S.unpackColor(1.83746864796716e19).color) === '[255,0,0,0]',
      JSON.stringify(S.unpackColor(1.83746864796716e19)));
check('hex koloru', S.unpackColor(1.83746864796716e19).hex === '#000000');
check('dokladny zapis czerwonego', JSON.stringify(S.unpackColor(Number(0xff00ff0000000000n)).color) === '[255,255,0,0]');
var legacy = { kind: 'preset', fmt: 2, grabbed: true, name: 'Drop Shadow', comps: [{ matchName: 'AE.ADBE Drop Shadow',
  displayName: 'Drop Shadow', anchor: 'in', params: [{ index: 0, name: 'Shadow Color', value: 1.83746864796716e19, keys: [] }] }] };
check('stary kolor wykryty', S.legacyColor(legacy) && !S.legacyColor(g[0]));
var lop = S.buildOps({ items: [legacy] }, 2, 1 / 30)[0].params[0];
check('stary kolor idzie jako kanaly', lop.value && JSON.stringify(lop.value.color) === '[255,0,0,0]' && !lop.keys.length,
      JSON.stringify(lop));
var motion = { kind: 'preset', fmt: 2, grabbed: true, name: 'Motion', comps: [{ matchName: 'AE.ADBE Motion',
  displayName: 'Motion', intrinsic: true, anchor: 'in', params: [
    { index: 0, name: 'Position', value: [0.3, 0.5], keys: [] },
    { index: 4, name: 'Rotation', value: 0, keys: [], off: true }] }] };
var mops = S.buildOps({ items: [motion] }, 2, 1 / 30);
check('wylaczony parametr nie idzie do Premiere', mops[0].params.length === 1 && mops[0].params[0].name === 'Position');
motion.comps[0].params[0].off = true;
check('Ruch z samymi wylaczonymi pomijany', S.buildOps({ items: [motion] }, 2, 1 / 30).length === 0);
var fg = S.fromGrab({ clip: { inPoint: 0, speed: 1, start: 0, end: 2 }, items: [{ matchName: 'AE.ADBE Motion',
  displayName: 'Motion', intrinsic: true, media: 'video', params: [{ index: 4, name: 'Rotation', value: 0, keys: [], off: true }] }] });
check('fromGrab zachowuje off', fg[0].comps[0].params[0].off === true);

console.log('Foldery:');
var ff = S.loadFile(JSON.stringify({ version: 1, sets: [{ id: 'a', name: 'A', items: [] },
  { id: 'b', name: 'B', items: [], folder: 'Wejscia' }] }));
check('folder znany tylko z zestawu', JSON.stringify(ff.folders) === '["Wejscia"]');
check('nowy folder, spacje przyciete', S.addFolder(ff, '  Wyjscia  ') === null && ff.folders[1] === 'Wyjscia');
check('duplikat i pusta nazwa odrzucone', !!S.addFolder(ff, 'Wejscia') && !!S.addFolder(ff, '   '));
S.moveSet(ff, 'a', 'Wyjscia');
check('przeniesienie do folderu', JSON.stringify(S.grouped(ff).map(function (g) { return [g.folder, g.sets.map(function (x) { return x.id; })]; })) ===
      '[["Wejscia",["b"]],["Wyjscia",["a"]],["",[]]]');
check('zmiana nazwy przenosi zestawy', S.renameFolder(ff, 'Wyjscia', 'Out') === null && ff.sets[0].folder === 'Out' && ff.folders[1] === 'Out');
check('zmiana na istniejaca nazwe odrzucona', !!S.renameFolder(ff, 'Out', 'Wejscia'));
S.removeFolder(ff, 'Out');
check('usuniecie folderu zostawia zestaw', ff.sets.length === 2 && ff.sets[0].folder === undefined && ff.folders.indexOf('Out') < 0);
S.moveSet(ff, 'b', '');
check('wyjecie z folderu', ff.sets[1].folder === undefined && S.grouped(ff).slice(-1)[0].sets.length === 2);
check('pusty folder przezywa zapis', S.loadFile(JSON.stringify({ sets: [], folders: ['X'] })).folders[0] === 'X');
check('stary sets.json bez folderow', JSON.stringify(S.loadFile(JSON.stringify({ version: 1, sets: [{ id: 'q', name: 'Q', items: [] }] })).folders) === '[]');

var mockLibPath = path.join(__dirname, 'mock-lib.js');
if (!fs.existsSync(mockLibPath)) skip('atrapa biblioteki', 'brak test/mock-lib.js');
else {
  eval(fs.readFileSync(mockLibPath, 'utf8'));
  var mockIdx = S.presetsOnly(S.scanIndex(PT_MOCK_LIB));
  check('dwa presety w atrapie', mockIdx.length === 2, String(mockIdx.length));
  var whole = S.parsePreset(PT_MOCK_LIB, 'plik');
  check('caly plik daje pierwszy preset', whole.ok && whole.name === 'tiny jump',
        whole.ok ? whole.name : whole.error);
  var second = S.parsePreset(PT_MOCK_LIB.slice(mockIdx[1].start, mockIdx[1].end));
  check('drugi wpis to Lumetri i leci w odrzut', second.ok === false);
}

console.log(fails ? '\n' + fails + ' bledow' : '\nWszystko ok' + (skipped ? ' (' + skipped + ' pominietych)' : ''));
process.exit(fails ? 1 : 0);
