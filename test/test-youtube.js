/* Testy logiki ekranu YouTube. Bez sieci. Uruchom: node test/test-youtube.js
   Prawdziwe pobieranie (siec, yt-dlp, ffmpeg): YT_LIVE=1 node test/test-youtube.js */
var Y = require('../js/youtube.js');
var cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
var fails = 0;

function check(name, cond, detail) {
  if (cond) { console.log('  ok  ' + name); }
  else { console.log('  FAIL ' + name + (detail !== undefined ? '  -> ' + detail : '')); fails++; }
}

console.log('Link:');
var ID = 'aqz-KE-bpKQ';
[
  'https://www.youtube.com/watch?v=' + ID,
  'https://www.youtube.com/watch?v=' + ID + '&list=PL123&index=4',
  'https://www.youtube.com/watch?feature=share&v=' + ID,
  'youtube.com/watch?v=' + ID,
  'https://youtu.be/' + ID + '?si=abc&t=30',
  'https://www.youtube.com/shorts/' + ID,
  'https://m.youtube.com/watch?v=' + ID,
  'https://music.youtube.com/watch?v=' + ID,
  'https://www.youtube.com/embed/' + ID,
  'https://www.youtube.com/live/' + ID + '?feature=share',
  '  ' + ID + '  '
].forEach(function (u) { check(u.trim(), Y.videoId(u) === ID, Y.videoId(u)); });
['https://vimeo.com/123', 'https://www.youtube.com/playlist?list=PL123', 'https://www.youtube.com/@kanal',
 'nie link', '', 'https://youtube.com.evil.com/watch?v=' + ID].forEach(function (u) {
  check('odrzuca: ' + (u || '(puste)'), Y.videoId(u) === null, Y.videoId(u));
});
check('link do filmu bez playlisty', Y.watchUrl(ID) === 'https://www.youtube.com/watch?v=' + ID);

console.log('Czas:');
check('80', Y.parseTime('80') === 80);
check('1:20', Y.parseTime('1:20') === 80);
check('1:02:03', Y.parseTime('1:02:03') === 3723);
check('1:20,5', Y.parseTime('1:20,5') === 80.5);
check('puste = null', Y.parseTime('') === null && Y.parseTime('  ') === null);
check('1:75 zle', isNaN(Y.parseTime('1:75')));
check('abc zle', isNaN(Y.parseTime('abc')));
check('zegar 0:05', Y.clock(5) === '0:05');
check('zegar 10:35', Y.clock(635) === '10:35');
check('zegar 1:02:03', Y.clock(3723) === '1:02:03');

console.log('Fragment:');
check('bez pol = caly film', Y.range('', '', 635) === null);
check('0 do konca = caly film', Y.range('0:00', '10:35', 635) === null);
var r = Y.range('1:20', '1:45', 635);
check('1:20-1:45', r && r.from === 80 && r.to === 105, JSON.stringify(r));
r = Y.range('10:00', '', 635);
check('samo od = do konca', r && r.from === 600 && r.to === 635, JSON.stringify(r));
r = Y.range('', '0:30', 635);
check('samo do = od zera', r && r.from === 0 && r.to === 30, JSON.stringify(r));
r = Y.range('10:00', '20:00', 635);
check('koniec przyciety do dlugosci', r && r.to === 635, JSON.stringify(r));
check('od za koncem = blad', !!Y.range('11:00', '', 635).error);
check('od po do = blad', !!Y.range('1:45', '1:20', 635).error);
check('zly zapis = blad', !!Y.range('1:2x', '', 635).error);

console.log('Podsumowanie filmu:');
function fmt(id, vcodec, h, fps, extra) {
  var f = { format_id: id, vcodec: vcodec, acodec: 'none', height: h, width: Math.round(h * 16 / 9), fps: fps };
  Object.keys(extra || {}).forEach(function (k) { f[k] = extra[k]; });
  return f;
}
var j = {
  id: ID, title: 'Big Buck Bunny', channel: 'Blender', duration: 635,
  thumbnail: 'https://i.ytimg.com/vi_webp/' + ID + '/maxresdefault.webp', live_status: 'not_live',
  formats: [
    { format_id: 'sb0', vcodec: 'none', acodec: 'none', height: 180 },
    { format_id: '251', vcodec: 'none', acodec: 'opus', abr: 129 },
    fmt('299', 'avc1.64002a', 1080, 60), fmt('298', 'avc1.4d4020', 720, 60),
    fmt('303', 'vp9', 1080, 60), fmt('401', 'av01.0.13M.08', 2160, 60),
    fmt('337', 'vp09.02.51.10', 2160, 60, { dynamic_range: 'HDR10' }),
    fmt('315', 'vp9', 2160, 60, { dynamic_range: 'SDR' })
  ]
};
var s = Y.summary(j);
check('tytul i kanal', s.title === 'Big Buck Bunny' && s.channel === 'Blender');
check('szybko = 1080p60 H.264', s.fast && s.fast.h === 1080 && s.fast.fps === 60, JSON.stringify(s.fast));
check('max = 2160p60 SDR', s.max && s.max.h === 2160 && s.max.fps === 60 && s.max.codec !== 'vp09', JSON.stringify(s.max));
check('miniatura jpg', /hqdefault\.jpg$/.test(s.thumb), s.thumb);
check('nie live', s.live === false);
check('etykieta 1080p60', Y.quality(s.fast) === '1080p60');
check('etykieta pionowa 1080x1920 = 1080p', Y.quality({ w: 1080, h: 1920, fps: 30 }) === '1080p');
check('max inny niz szybko', !Y.sameAsFast(s));
var small = Y.summary({ id: ID, formats: [fmt('22', 'avc1', 720, 30), fmt('247', 'vp9', 720, 30)] });
check('film 720p: max = szybko', Y.sameAsFast(small));
check('live wykryty', Y.summary({ id: ID, live_status: 'is_live', formats: [] }).live);

console.log('Nazwa pliku:');
check('zwykla', Y.fileName('Big Buck Bunny', ID, 'mp4') === 'Big Buck Bunny [' + ID + '].mp4');
check('znaki zakazane', Y.fileName('A/B: "C"? <D>|E*', ID, 'mp3') === 'A B C D E [' + ID + '].mp3',
      Y.fileName('A/B: "C"? <D>|E*', ID, 'mp3'));
check('fragment w nazwie', Y.fileName('X', ID, 'mp4', { from: 80, to: 105 }) === 'X 1.20-1.45 [' + ID + '].mp4',
      Y.fileName('X', ID, 'mp4', { from: 80, to: 105 }));
check('dlugi tytul uciety', Y.fileName(new Array(40).join('slowo '), ID, 'mp4').length < 100);
check('pusty tytul', Y.fileName('...', ID, 'mp4') === 'film [' + ID + '].mp4');

console.log('Argumenty yt-dlp:');
var item = { url: Y.watchUrl(ID), format: 'mp4', mode: 'fast' };
var a = Y.downloadArgs(item, '/tmp/x').join(' ');
check('szybko: tylko avc1 + m4a', /bv\*\[vcodec\^=avc1\]\+ba\[ext=m4a\]/.test(a), a);
check('szybko: MP4', /--merge-output-format mp4/.test(a));
check('bez playlisty', /--no-playlist/.test(a));
check('bez -drc', /format_id!\*=-drc/.test(a));
check('postep i sciezka koncowa', /--progress-template/.test(a) && /after_move:PTFILE/.test(a));
a = Y.downloadArgs({ url: item.url, format: 'mp4', mode: 'max' }, '/tmp/x').join(' ');
check('max: najwyzsza SDR', /-S hdr:sdr,res,fps/.test(a) && /--merge-output-format mkv/.test(a), a);
a = Y.downloadArgs({ url: item.url, format: 'mp3' }, '/tmp/x').join(' ');
check('mp3: samo audio', /-f ba\[/.test(a), a);
check('kroki: szybko caly = sam download', Y.steps({ format: 'mp4', mode: 'fast' }).join() === 'download');
check('kroki: max = download + encode', Y.steps({ format: 'mp4', mode: 'max' }).join() === 'download,encode');
check('kroki: fragment = stream', Y.steps({ format: 'mp4', mode: 'fast', range: { from: 1, to: 2 } }).join() === 'stream');

console.log('Postep:');
var d = Y.parseDl('PTDL|251|3072|10202210|NA|331495.58|30');
check('linia yt-dlp', d && d.format === '251' && d.done === 3072 && d.total === 10202210 && d.eta === 30, JSON.stringify(d));
d = Y.parseDl('PTDL|401|100|NA|5000|NA|NA');
check('total z estymaty, NA = null', d && d.total === 5000 && d.speed === null, JSON.stringify(d));
check('inna linia = null', Y.parseDl('[download] Destination: x') === null);
check('sciezka koncowa', Y.parseFile('PTFILE|/tmp/a b.mp4') === '/tmp/a b.mp4');
check('ffmpeg out_time_us', Y.parseFf('out_time_us=12500000') === 12.5);
check('ffmpeg inna linia', Y.parseFf('fps=60') === null);

console.log('Strumienie i ffmpeg:');
var st = Y.streams({ requested_formats: [
  { url: 'https://v', vcodec: 'av01', acodec: 'none', width: 3840, height: 2160, fps: 60,
    http_headers: { 'User-Agent': 'UA', Accept: '*/*' } },
  { url: 'https://a', vcodec: 'none', acodec: 'opus', http_headers: { 'User-Agent': 'UA' } }] });
check('dwa strumienie', st.length === 2 && st[0].kind === 'v' && st[1].kind === 'a');
check('naglowki CRLF', st[0].headers === 'User-Agent: UA\r\nAccept: */*\r\n', JSON.stringify(st[0].headers));
check('pojedynczy format', Y.streams({ url: 'https://a', vcodec: 'none', acodec: 'opus' }).length === 1);
var e = Y.encodeArgs({ format: 'mp4', mode: 'max', range: { from: 80, to: 105 } }, st, '/tmp/o.mp4',
                     { encoder: 'h264_videotoolbox' });
var ej = e.join(' ');
check('ciecie przed kazdym -i', ej.split('-ss 80 -to 105 -i').length === 3, ej);
check('mapowanie obraz + dzwiek', /-map 0:v:0 -map 1:a:0\?/.test(ej), ej);
check('videotoolbox 70M dla 4K60', /-c:v h264_videotoolbox -b:v 70M/.test(ej), ej);
check('postep na stdout', /-progress pipe:1/.test(ej));
check('wyjscie na koncu', e[e.length - 1] === '/tmp/o.mp4');
e = Y.encodeArgs({ format: 'mp3' }, [{ path: '/tmp/a.webm', kind: 'a' }], '/tmp/o.mp3').join(' ');
check('mp3 320k', /-vn -c:a libmp3lame -b:a 320k/.test(e) && !/-ss/.test(e), e);
e = Y.encodeArgs({ format: 'mp4', mode: 'max' }, [{ path: '/tmp/a.mkv', kind: 'av', w: 1920, h: 1080, fps: 30 }],
                 '/tmp/o.mp4', { encoder: 'libx264' }).join(' ');
check('libx264 crf 18', /-c:v libx264 -preset fast -crf 18/.test(e), e);
check('jeden plik: obraz i dzwiek z 0', /-map 0:v:0 -map 0:a:0\?/.test(e), e);
check('bitrate 1080p30 ~9M', Y.bitrate(1920, 1080, 30) === 9, Y.bitrate(1920, 1080, 30));
check('bitrate min 4M', Y.bitrate(640, 360, 30) === 4);

console.log('Bledy:');
check('18+', /18\+/.test(Y.explain('ERROR: [youtube] x: Sign in to confirm your age')));
check('prywatny', /prywatny/.test(Y.explain('ERROR: [youtube] x: Private video')));
check('403 = aktualizacja', /zaktualizuj yt-dlp/.test(Y.explain('ERROR: unable to download video data: HTTP Error 403: Forbidden')));
check('inny blad bez zmian', Y.explain('ERROR: [youtube] abc: Cos dziwnego') === 'Cos dziwnego',
      Y.explain('ERROR: [youtube] abc: Cos dziwnego'));

// ---------------------------------------------------------------
// Na zywo: prawdziwe yt-dlp i ffmpeg z argumentami z youtube.js.
// ---------------------------------------------------------------
function live() {
  var ytdlp = '/opt/homebrew/bin/yt-dlp', ffmpeg = '/opt/homebrew/bin/ffmpeg';
  var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-yt-')), url = Y.watchUrl(ID);
  function probe(file) {
    return cp.execFileSync('/opt/homebrew/bin/ffprobe', ['-v', 'error', '-show_entries',
      'stream=codec_name,width,height:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  }
  console.log('Na zywo (' + dir + '):');
  var sum = Y.summary(JSON.parse(cp.execFileSync(ytdlp, Y.probeArgs(url), { encoding: 'utf8', maxBuffer: 64e6 })));
  check('podsumowanie z YouTube', sum.fast.h === 1080 && sum.max.h === 2160, JSON.stringify([sum.fast, sum.max]));

  // Fragment Max 4K: strumienie wprost do ffmpeg, dokladnie 10 s.
  var it = { url: url, format: 'mp4', mode: 'max', range: { from: 60, to: 70 } };
  var list = Y.streams(JSON.parse(cp.execFileSync(ytdlp, Y.streamArgs(it), { encoding: 'utf8', maxBuffer: 64e6 })));
  var out = dir + '/max.mp4';
  cp.execFileSync(ffmpeg, Y.encodeArgs(it, list, out, { encoder: 'h264_videotoolbox' }), { stdio: 'ignore' });
  var p = JSON.parse(probe(out));
  check('fragment max: H.264 3840x2160', p.streams[0].codec_name === 'h264' && p.streams[0].width === 3840, JSON.stringify(p.streams));
  check('fragment max: 10 s', Math.abs(Number(p.format.duration) - 10) < 0.05, p.format.duration);
  check('fragment max: jest dzwiek', p.streams.some(function (x) { return x.codec_name === 'aac'; }));

  // MP3 fragment.
  it = { url: url, format: 'mp3', range: { from: 5, to: 20 } };
  list = Y.streams(JSON.parse(cp.execFileSync(ytdlp, Y.streamArgs(it), { encoding: 'utf8', maxBuffer: 64e6 })));
  out = dir + '/a.mp3';
  cp.execFileSync(ffmpeg, Y.encodeArgs(it, list, out), { stdio: 'ignore' });
  p = JSON.parse(probe(out));
  check('mp3: 15 s', p.streams[0].codec_name === 'mp3' && Math.abs(Number(p.format.duration) - 15) < 0.1, probe(out));

  // Caly film Szybko: yt-dlp sam skleja do MP4 1080p60 H.264.
  var dl = cp.execFileSync(ytdlp, Y.downloadArgs({ url: url, format: 'mp4', mode: 'fast' }, dir + '/fast'),
                           { encoding: 'utf8', maxBuffer: 64e6 });
  var file = dl.split('\n').map(Y.parseFile).filter(Boolean)[0];
  var prog = dl.split('\n').map(Y.parseDl).filter(Boolean);
  check('szybko: linie postepu', prog.length > 3, prog.length);
  check('szybko: sciezka z --print', !!file && fs.existsSync(file), file);
  p = JSON.parse(probe(file));
  check('szybko: 1080 H.264 + AAC w MP4', p.streams[0].codec_name === 'h264' && p.streams[0].height === 1080 &&
        p.streams.some(function (x) { return x.codec_name === 'aac'; }) && /\.mp4$/.test(file), JSON.stringify(p.streams));
  fs.readdirSync(dir).forEach(function (f) { fs.unlinkSync(path.join(dir, f)); });
  fs.rmdirSync(dir);
}
if (process.env.YT_LIVE) live();

console.log(fails ? fails + ' bledow' : 'Wszystko przeszlo');
process.exit(fails ? 1 : 0);
