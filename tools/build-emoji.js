/* Buduje js/emoji-data.js z emojibase-data (MIT), wersja w EMOJIBASE.
   Zrodla w tools/cache/{pl,en}.json:
     curl -sfL -o tools/cache/pl.json https://cdn.jsdelivr.net/npm/emojibase-data@17.0.0/pl/compact.json
     curl -sfL -o tools/cache/en.json https://cdn.jsdelivr.net/npm/emojibase-data@17.0.0/en/compact.json
   Uruchom:  node tools/build-emoji.js */
const fs = require('fs'), path = require('path');

const EMOJIBASE = '17.0.0';
const cache = path.join(__dirname, 'cache');
const pl = JSON.parse(fs.readFileSync(path.join(cache, 'pl.json'), 'utf8'));
const en = JSON.parse(fs.readFileSync(path.join(cache, 'en.json'), 'utf8'));
const enBy = new Map(en.map(e => [e.hexcode, e]));

// Grupy emojibase; 2 (odcienie skory jako osobne znaki) pomijamy.
const GROUPS = [
  { id: 0, name: 'Buzki', icon: '😀' },
  { id: 1, name: 'Ludzie', icon: '👋' },
  { id: 3, name: 'Zwierzeta', icon: '🐻' },
  { id: 4, name: 'Jedzenie', icon: '🍔' },
  { id: 5, name: 'Podroze', icon: '🚗' },
  { id: 6, name: 'Aktywnosci', icon: '⚽' },
  { id: 7, name: 'Przedmioty', icon: '💡' },
  { id: 8, name: 'Symbole', icon: '❤️' },
  { id: 9, name: 'Flagi', icon: '🏁' }
];
const TONES = ['1F3FB', '1F3FC', '1F3FD', '1F3FE', '1F3FF'];

// 5 wariantow z jednym odcieniem; pary z dwoma roznymi odcieniami pomijamy.
function toneVariants(skins) {
  if (!skins) return null;
  const out = [];
  for (const s of skins) {
    const used = [...new Set(s.hexcode.split('-').filter(c => TONES.includes(c)))];
    if (used.length === 1 && !out[TONES.indexOf(used[0])]) out[TONES.indexOf(used[0])] = s.unicode;
  }
  return out.length === 5 && out.every(Boolean) ? out : null;
}

const groupIds = new Set(GROUPS.map(g => g.id));
const list = pl
  .filter(e => groupIds.has(e.group))
  .sort((a, b) => a.order - b.order)
  .map(e => {
    const x = enBy.get(e.hexcode) || {};
    const tags = [...new Set([...(e.tags || []), ...(x.tags || [])])].join(' ');
    const row = [e.unicode, e.hexcode, e.label, x.label || '', tags, e.group];
    const tones = toneVariants(e.skins);
    if (tones) row.push(tones);
    return row;
  });

const out = '/* Wygenerowane przez tools/build-emoji.js z emojibase-data ' + EMOJIBASE + ' (MIT).\n' +
  '   Wiersz: [znak, hexcode, nazwa PL, nazwa EN, tagi PL+EN, grupa, odcienie?]. Nie edytuj recznie. */\n' +
  '(function (root) {\n' +
  '  root.EMOJI_DATA = ' + JSON.stringify({ version: EMOJIBASE, groups: GROUPS, list }) + ';\n' +
  "  if (typeof module !== 'undefined' && module.exports) module.exports = root.EMOJI_DATA;\n" +
  '})(this);\n';

fs.writeFileSync(path.join(__dirname, '..', 'js', 'emoji-data.js'), out);
console.log('js/emoji-data.js: ' + list.length + ' emoji, ' +
  list.filter(r => r[6]).length + ' z odcieniami, ' + Math.round(out.length / 1024) + ' KB');
