/* JXA: odczyt schowka macOS dla wklejania.
   osascript -l JavaScript clipboard.js <folder_na_obrazy>
   Wypisuje JSON: {files:[...]} | {files:[png]} (zapisany obraz) | {files:[]} */
ObjC.import('AppKit');

function run(argv) {
  var pb = $.NSPasteboard.generalPasteboard;
  var files = [], i;

  // Pliki skopiowane w Finderze.
  var urls = pb.readObjectsForClassesOptions($([$.NSURL]),
    $({ NSPasteboardURLReadingFileURLsOnlyKey: true })).js || [];
  for (i = 0; i < urls.length; i++) files.push(urls[i].path.js);
  if (files.length) return JSON.stringify({ files: files, source: 'finder' });

  // Obraz (screenshot, "kopiuj obraz" z przegladarki): PNG albo TIFF -> PNG.
  var data = pb.dataForType('public.png');
  if (data.isNil()) {
    var tiff = pb.dataForType('public.tiff');
    if (tiff.isNil()) return JSON.stringify({ files: [] });
    data = $.NSBitmapImageRep.imageRepWithData(tiff)
      .representationUsingTypeProperties(4 /* PNG */, $({}));
  }

  var dir = argv[0];
  $.NSFileManager.defaultManager
    .createDirectoryAtPathWithIntermediateDirectoriesAttributesError(dir, true, $(), $());
  var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
  var name = 'Wklejka ' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
             ' ' + p(d.getHours()) + '.' + p(d.getMinutes()) + '.' + p(d.getSeconds());
  var fm = $.NSFileManager.defaultManager, path = dir + '/' + name + '.png', n = 2;
  while (fm.fileExistsAtPath(path)) path = dir + '/' + name + ' (' + (n++) + ').png';
  if (!data.writeToFileAtomically(path, true)) {
    return JSON.stringify({ error: 'Nie udalo sie zapisac obrazu: ' + path });
  }
  return JSON.stringify({ files: [path], source: 'image' });
}
