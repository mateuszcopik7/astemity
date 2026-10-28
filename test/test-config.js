/* Testy eksportu i importu konfiguracji.  node test/test-config.js */
const assert = require('assert');
const C = require('../js/config.js');

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok  ' + name); }

const sets = JSON.stringify({ version: 1, sets: [{ id: 'a', name: 'Cien', items: [] }] });
const grid = JSON.stringify({ version: 1, presets: [{ name: 'Trzy', count: 1, slots: [{ x: 0, y: 0, w: 1, h: 1 }] }] });

t('eksport: tylko klucze panelu, bez sciezek i ekranu', () => {
  const d = C.build({ storage: { 'prtoolkit.gridGap': '24', 'prtoolkit.sfxDir': '"/x"', 'prtoolkit.screen': '"grid"', 'inne': '1' },
                      sets, grid, date: '2026-09-25T10:00:00Z' });
  assert.deepStrictEqual(Object.keys(d.storage), ['prtoolkit.gridGap']);
  assert.strictEqual(d.sets.length, 1);
  assert.strictEqual(d.gridPresets.length, 1);
  assert.strictEqual(d.groqKey, undefined);
  assert.strictEqual(C.fileName(d.created), 'astemity-konfiguracja-2026-09-25.json');
});

t('eksport: klucz Groq tylko na zyczenie', () => {
  const env = '# x\nGROQ_API_KEY = "gsk_1"\n';
  assert.strictEqual(C.build({ env, withKey: false }).groqKey, undefined);
  assert.strictEqual(C.build({ env, withKey: true }).groqKey, 'gsk_1');
  assert.strictEqual(C.build({ env: '', withKey: true }).groqKey, undefined);
});

t('klucz: maska i czyszczenie wklejonego tekstu', () => {
  assert.strictEqual(C.maskKey('gsk_abcdefghijklmnop1234'), 'gsk_...1234');
  assert.strictEqual(C.maskKey('short'), 'sh...');
  assert.strictEqual(C.maskKey(''), '');
  assert.strictEqual(C.cleanKey('  "gsk_1"  '), 'gsk_1');
  assert.strictEqual(C.cleanKey('GROQ_API_KEY = gsk_2\n'), 'gsk_2');
  assert.strictEqual(C.envKey(C.envWith('# x\nGROQ_API_KEY=old\n', 'gsk_3')), 'gsk_3');
});

t('eksport: uszkodzone pliki = puste listy, nie wyjatek', () => {
  const d = C.build({ sets: '{zle', grid: null });
  assert.deepStrictEqual([d.sets, d.gridPresets], [[], []]);
});

t('import: odrzuca obce i nowsze pliki', () => {
  assert(C.parse('nie json').error);
  assert(C.parse('{"a":1}').error);
  assert(C.parse(JSON.stringify({ app: C.APP, version: 99 })).error);
  const ok = C.parse(JSON.stringify(C.build({ sets, grid })));
  assert(!ok.error && ok.sets.length === 1 && ok.gridPresets.length === 1);
});

t('import: zle wpisy pominiete i policzone', () => {
  const r = C.parse(JSON.stringify({ app: C.APP, version: 1, storage: { 'prtoolkit.a': '1', x: '2', 'prtoolkit.b': 3 },
    sets: [{ id: 'a', name: 'A', items: [] }, { name: 'bez id' }],
    gridPresets: [{ name: 'P', count: 2, slots: [{}] }], groqKey: 'z spacja' }));
  assert.deepStrictEqual(Object.keys(r.storage), ['prtoolkit.a']);
  assert.strictEqual(r.sets.length, 1);
  assert.strictEqual(r.gridPresets.length, 0);
  assert.strictEqual(r.bad, 2);
  assert.strictEqual(r.groqKey, '');
});

t('scalanie zestawow: po id albo nazwie podmiana, reszta zostaje', () => {
  const m = C.mergeSets(sets, [{ id: 'z', name: 'Cien', items: [1] }, { id: 'b', name: 'Nowy', items: [] }]);
  assert.deepStrictEqual(m.file.sets.map(s => s.id), ['z', 'b']);
  assert.deepStrictEqual([m.added, m.replaced], [1, 1]);
  assert.strictEqual(C.mergeSets('', [{ id: 'q', name: 'Q', items: [] }]).file.sets.length, 1);
  // foldery: tutejsze zostaja, z pliku dochodza (takze te znane tylko z zestawow)
  const f = C.mergeSets(JSON.stringify({ sets: [], folders: ['A'] }), [{ id: 'x', name: 'X', items: [], folder: 'C' }], ['B', 'A']);
  assert.deepStrictEqual(f.file.folders, ['A', 'B', 'C']);
  const b = C.build({ sets: JSON.stringify({ sets: [], folders: ['A'] }) });
  assert.deepStrictEqual(C.parse(JSON.stringify(b)).setFolders, ['A']);
});

t('scalanie presetow Grid: nazwa + liczba elementow', () => {
  const m = C.mergeGrid(grid, [{ name: 'Trzy', count: 1, slots: [{}] }, { name: 'Trzy', count: 2, slots: [{}, {}] }]);
  assert.deepStrictEqual(m.file.presets.map(p => p.name + p.count), ['Trzy1', 'Trzy2']);
  assert.deepStrictEqual([m.added, m.replaced], [1, 1]);
});

t('.env: podmiana linii albo dopisanie', () => {
  assert.strictEqual(C.envWith('A=1\nGROQ_API_KEY=old\nB=2\n', 'new'), 'A=1\nGROQ_API_KEY=new\nB=2\n');
  assert.strictEqual(C.envWith('A=1', 'new'), 'A=1\nGROQ_API_KEY=new\n');
  assert.strictEqual(C.envWith('', 'new'), 'GROQ_API_KEY=new\n');
});

console.log('\n' + n + ' testow OK');
