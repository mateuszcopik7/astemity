/* Generator paczki emoji. Rysuje kazde emoji czcionka Apple Color Emoji
   i zapisuje PNG do assets/emoji/<rozmiar>/emoji-<HEX>.png.
   Paczka jedzie z panelem na Windows - dzieki niej emoji wygladaja tak samo
   na obu systemach (Windows sam ma tylko Segoe UI Emoji).

   Uruchamiaj z katalogu panelu, na macOS:
     osascript -l JavaScript bin/emoji-pack.js          (pomija juz zrobione)
     osascript -l JavaScript bin/emoji-pack.js --force  (rysuje wszystko od nowa)

   Powtorz po aktualizacji macOS - nowy system ma nowa wersje czcionki.

   Geometria: kazdy glif Apple zajmuje dokladnie kwadrat <rozmiar>x<rozmiar>
   osadzony <rozmiar>*0.1875 nad punktem rysowania (sprawdzone na 20 emoji
   z roznych grup, wlacznie z ZWJ i flagami). Stad plaskie rysowanie w punkcie
   (0, -rozmiar*0.1875) i zero przycinania po alfa. */
ObjC.import('Cocoa');

var FONT = 'AppleColorEmoji';
var SIZES = [160];            // najwiekszy rozmiar, jaki ma czcionka Apple - wiecej to juz tylko powiekszenie
var BASELINE = 0.1875;        // odstep dolu glifu od punktu rysowania, w rozmiarach czcionki
var WIDE = 1.35;              // szerzej niz tyle = czcionka rozbila sekwencje na kilka glifow
var IGNORED = { 0xFE0F: 1, 0xFE0E: 1, 0x200D: 1 };   // selektory i laczniki nie maja wlasnych glifow

var fm = $.NSFileManager.defaultManager;
var cwd = ObjC.unwrap(fm.currentDirectoryPath);
var force = ObjC.unwrap($.NSProcessInfo.processInfo.arguments).indexOf('--force') >= 0;

function die(msg) { throw new Error(msg); }

function readText(path) {
  var s = $.NSString.stringWithContentsOfFileEncodingError(path, $.NSUTF8StringEncoding, null);
  return s.isNil() ? null : ObjC.unwrap(s);
}

function mkdir(path) {
  fm.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(path, true, $(), null);
}

// ---------------------------------------------------------------
// Dane
// ---------------------------------------------------------------
var src = readText(cwd + '/js/emoji-data.js');
if (!src) die('Nie widze js/emoji-data.js - uruchom z katalogu panelu (pr-toolkit).');
var DATA = (new Function(src + '\nreturn this.EMOJI_DATA;')).call({});
var list = DATA.list;

// ---------------------------------------------------------------
// Czcionka
// ---------------------------------------------------------------
var fonts = {}, attrs = {};
SIZES.forEach(function (s) {
  fonts[s] = $.NSFont.fontWithNameSize(FONT, s);
  if (fonts[s].isNil()) die('Ten system nie ma czcionki ' + FONT + '.');
  attrs[s] = $.NSDictionary.dictionaryWithObjectForKey(fonts[s], $.NSFontAttributeName);
});
var covered = fonts[160].coveredCharacterSet;

// Emoji jest w czcionce, gdy zna kazdy jego znak i rysuje calosc jednym glifem.
function drawable(ch) {
  var cps = Array.from(ch).map(function (c) { return c.codePointAt(0); }), i, cp;
  for (i = 0; i < cps.length; i++) {
    cp = cps[i];
    if (IGNORED[cp] || (cp >= 0xE0020 && cp <= 0xE007F)) continue;   // E0020-E007F: znaczniki flag regionalnych
    if (!covered.longCharacterIsMember(cp)) return false;
  }
  return $(ch).sizeWithAttributes(attrs[160]).width <= 160 * WIDE;
}

// ---------------------------------------------------------------
// Render
// ---------------------------------------------------------------
function png(ch, size, path) {
  var rep = $.NSBitmapImageRep.alloc
    .initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(
      $(), size, size, 8, 4, true, false, $.NSCalibratedRGBColorSpace, 0, 0);
  var ctx = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep);
  $.NSGraphicsContext.saveGraphicsState;
  $.NSGraphicsContext.setCurrentContext(ctx);     // przypisanie .currentContext daje pusty obraz
  $(ch).drawAtPointWithAttributes($.NSMakePoint(0, -size * BASELINE), attrs[size]);
  $.NSGraphicsContext.restoreGraphicsState;
  return rep.representationUsingTypeProperties($.NSPNGFileType, $({}))
    .writeToFileAtomically($(path), true);
}

// ---------------------------------------------------------------
var out = cwd + '/assets/emoji';
SIZES.forEach(function (s) { mkdir(out + '/' + s); });

var hex = [], skipped = [], made = 0, kept = 0, bytes = 0, t0 = $.NSDate.date;

list.forEach(function (row, i) {
  var ch = row[0], h = row[1], ok = true;
  if (!drawable(ch)) { skipped.push(h + ' ' + ch); return; }
  SIZES.forEach(function (s) {
    var path = out + '/' + s + '/emoji-' + h + '.png';
    if (!force && fm.fileExistsAtPath(path)) { kept++; }
    else if (png(ch, s, path)) { made++; }
    else { ok = false; }
    var attr = fm.attributesOfItemAtPathError(path, $());
    if (!attr.isNil()) bytes += Number(ObjC.unwrap(attr.objectForKey('NSFileSize'))) || 0;
  });
  if (!ok) { skipped.push(h + ' ' + ch + ' (blad zapisu)'); return; }
  hex.push(h);
  if ((i + 1) % 250 === 0) console.log('  ' + (i + 1) + ' / ' + list.length);
});

var pack = {
  generated: ObjC.unwrap($.NSDate.date.description).slice(0, 19),
  macos: ObjC.unwrap($.NSProcessInfo.processInfo.operatingSystemVersionString),
  sizes: SIZES,
  hex: hex
};
// Plik JS, nie JSON: panel laduje go zwyklym <script>, bez fetch
// (w Premiere strona lezy na file://, a tam fetch nie dziala).
var body = '/* Wygenerowane przez bin/emoji-pack.js. Nie edytuj recznie. */\n' +
  '(function (root) {\n  root.EMOJI_PACK = ' + JSON.stringify(pack) + ';\n' +
  '  if (typeof module !== \'undefined\' && module.exports) module.exports = root.EMOJI_PACK;\n})(this);\n';
$(body).writeToFileAtomicallyEncodingError(out + '/pack.js', true, $.NSUTF8StringEncoding, null);

console.log('emoji: ' + hex.length + ' z ' + list.length +
            ' | narysowane ' + made + ', zostawione ' + kept +
            ' | ' + Math.round(bytes / 1048576) + ' MB' +
            ' | ' + Math.round(-t0.timeIntervalSinceNow) + ' s');
if (skipped.length) console.log('pominiete (czcionka ich nie ma): ' + skipped.join(', '));
