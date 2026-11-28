/* YouTube: czysta logika ekranu pobierania. Bez DOM, bez Premiere, bez sieci.
   Link -> id filmu, podsumowanie z `yt-dlp -J`, argumenty yt-dlp i ffmpeg,
   odczyt linii postepu, czas "m:ss", nazwa pliku, bitrate przekodowania.
   Ekran (youtube-ui.js) tylko uruchamia to, co tu wyliczone. */
(function (root) {
  'use strict';

  var ID = /^[A-Za-z0-9_-]{11}$/;
  var NO_DRC = '[format_id!*=-drc]';        // warianty -drc maja sciscieta dynamike
  var PROGRESS = 'download:PTDL|%(info.format_id)s|%(progress.downloaded_bytes)s|' +
                 '%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|' +
                 '%(progress.speed)s|%(progress.eta)s';

  // ---------------------------------------------------------------
  // Link
  // ---------------------------------------------------------------
  /* watch?v=, youtu.be/, /shorts/, /embed/, /live/, m. i music. - wszystko
     sprowadzamy do id. Link z &list= daje sam film (playlisty poza zakresem). */
  function videoId(text) {
    var s = String(text || '').trim(), m;
    if (ID.test(s)) return s;
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    m = /^https?:\/\/(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/|v\/)([A-Za-z0-9_-]{11})/i.exec(s) ||
        /^https?:\/\/youtu\.be\/([A-Za-z0-9_-]{11})/i.exec(s);
    return m ? m[1] : null;
  }

  function watchUrl(id) { return 'https://www.youtube.com/watch?v=' + id; }

  // ---------------------------------------------------------------
  // Czas
  // ---------------------------------------------------------------
  // "80", "1:20", "1:02:03", "1:20.5" -> sekundy. Puste -> null, zle -> NaN.
  function parseTime(text) {
    var s = String(text === undefined || text === null ? '' : text).trim().replace(',', '.');
    if (!s) return null;
    if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(s)) return NaN;
    var parts = s.split(':').map(Number), sec = 0, i;
    for (i = 0; i < parts.length; i++) {
      if (i > 0 && parts[i] >= 60) return NaN;
      sec = sec * 60 + parts[i];
    }
    return sec;
  }

  function clock(sec) {
    var s = Math.max(0, Math.round(Number(sec) || 0)), h = Math.floor(s / 3600),
        m = Math.floor(s % 3600 / 60), r = s % 60;
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return h ? h + ':' + two(m) + ':' + two(r) : m + ':' + two(r);
  }

  /* Fragment od-do wzgledem dlugosci filmu. Zwraca { from, to } albo null
     (caly film) albo { error }. Samo "od" = do konca, samo "do" = od zera. */
  function range(fromText, toText, duration) {
    var a = parseTime(fromText), b = parseTime(toText), d = Number(duration) || 0;
    if (a === null && b === null) return null;
    if (a !== null && isNaN(a)) return { error: 'Zły czas "od" - wpisz np. 1:20.' };
    if (b !== null && isNaN(b)) return { error: 'Zły czas "do" - wpisz np. 1:45.' };
    if (a === null) a = 0;
    if (b === null) b = d;
    if (d && a >= d) return { error: 'Początek za końcem filmu (' + clock(d) + ').' };
    if (d && b > d) b = d;
    if (b - a < 0.5) return { error: 'Fragment musi trwać co najmniej pół sekundy.' };
    if (a === 0 && d && b >= d) return null;             // caly film
    return { from: a, to: b };
  }

  // ---------------------------------------------------------------
  // Podsumowanie filmu z yt-dlp -J
  // ---------------------------------------------------------------
  function best(list) {
    return list.reduce(function (a, f) {
      if (!a) return f;
      var ha = a.height || 0, hf = f.height || 0;
      if (hf !== ha) return hf > ha ? f : a;
      return (f.fps || 0) > (a.fps || 0) ? f : a;
    }, null);
  }

  function isVideo(f) { return f.vcodec && f.vcodec !== 'none' && f.height > 0 && !/^sb/.test(f.format_id || ''); }
  function isH264(f) { return /^avc1/.test(f.vcodec || ''); }

  function summary(j) {
    var fmts = (j && j.formats) || [], vids = fmts.filter(isVideo);
    var sdr = vids.filter(function (f) { return !f.dynamic_range || f.dynamic_range === 'SDR'; });
    var fast = best(sdr.filter(isH264)), max = best(sdr.length ? sdr : vids);
    var thumb = j && j.thumbnail;
    // Miniatura webp nie w kazdym Chromium - jpg z tego samego serwera.
    if (thumb && j.id) thumb = 'https://i.ytimg.com/vi/' + j.id + '/hqdefault.jpg';
    return {
      id: j && j.id, title: (j && j.title) || '', channel: (j && (j.channel || j.uploader)) || '',
      duration: Number(j && j.duration) || 0, thumb: thumb || '',
      live: !!(j && (j.is_live || j.live_status === 'is_live' || j.live_status === 'is_upcoming')),
      fast: fast ? { w: fast.width || 0, h: fast.height, fps: Math.round(fast.fps || 0) } : null,
      max: max ? { w: max.width || 0, h: max.height, fps: Math.round(max.fps || 0),
                   codec: String(max.vcodec).split('.')[0] } : null
    };
  }

  // Etykieta jak na YouTube: krotszy bok, wiec pionowy short 1080x1920 to 1080p.
  function quality(q) {
    if (!q) return '-';
    var p = q.w ? Math.min(q.w, q.h) : q.h;
    return p + 'p' + (q.fps > 30 ? q.fps : '');
  }

  /* Max rowny Szybko (film do 1080p w H.264) - przekodowanie nic nie da,
     wiec Max idzie droga Szybko. */
  function sameAsFast(s) {
    return !!(s && s.fast && s.max && s.fast.h === s.max.h && s.fast.fps >= s.max.fps);
  }

  // ---------------------------------------------------------------
  // Plik
  // ---------------------------------------------------------------
  function fileName(title, id, ext, range) {
    var t = String(title || 'film').replace(/[\\\/:*?"<>|\x00-\x1f]/g, ' ')
      .replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '');
    if (t.length > 80) t = t.slice(0, 80).replace(/\s+\S*$/, '').replace(/[\s.]+$/, '');
    var cut = range ? ' ' + clock(range.from).replace(/:/g, '.') + '-' + clock(range.to).replace(/:/g, '.') : '';
    return (t || 'film') + cut + ' [' + id + '].' + ext;
  }

  // ---------------------------------------------------------------
  // yt-dlp
  // ---------------------------------------------------------------
  /* Wybor formatow:
     mp4 fast - H.264 + AAC, sklejane przez yt-dlp do MP4 bez przekodowania,
     mp4 max  - najwyzsza rozdzielczosc i fps w SDR (AV1/VP9), potem ffmpeg,
     mp3      - najlepsze audio, potem ffmpeg. */
  function formatSpec(item) {
    if (item.format === 'mp3') return { f: 'ba' + NO_DRC + '/b', S: null };
    if (item.mode === 'max') return { f: 'bv*+ba' + NO_DRC + '/b', S: 'hdr:sdr,res,fps' };
    return { f: 'bv*[vcodec^=avc1]+ba[ext=m4a]' + NO_DRC + '/b[ext=mp4]/bv*+ba/b', S: 'res,fps' };
  }

  function baseArgs(item) {
    var f = formatSpec(item), a = ['--no-playlist', '--no-warnings', '-f', f.f];
    if (f.S) a.push('-S', f.S);
    return a;
  }

  function probeArgs(url) { return ['-J', '--no-playlist', '--no-warnings', url]; }

  // Adresy strumieni do ciecia fragmentu (ffmpeg czyta je wprost).
  function streamArgs(item) { return ['-J'].concat(baseArgs(item), [item.url]); }

  // Caly film do pliku tymczasowego. outBase bez rozszerzenia.
  function downloadArgs(item, outBase) {
    var a = baseArgs(item);
    if (item.format === 'mp4' && item.mode !== 'max') a.push('--merge-output-format', 'mp4');
    else a.push('--merge-output-format', 'mkv');
    return a.concat(['--newline', '--progress', '--progress-template', PROGRESS,
                     '--print', 'after_move:PTFILE|%(filepath)s',
                     '--no-part', '--no-mtime', '-o', outBase + '.%(ext)s', item.url]);
  }

  /* Z `yt-dlp -J -f ...` wybrane strumienie: [{ url, headers, kind, w, h, fps }]. */
  function streams(j) {
    var list = j && j.requested_formats ? j.requested_formats : j ? [j] : [];
    return list.filter(function (f) { return f && f.url; }).map(function (f) {
      var h = f.http_headers || {};
      return {
        url: f.url,
        headers: Object.keys(h).map(function (k) { return k + ': ' + h[k] + '\r\n'; }).join(''),
        kind: f.vcodec && f.vcodec !== 'none' ? (f.acodec && f.acodec !== 'none' ? 'av' : 'v') : 'a',
        w: f.width || 0, h: f.height || 0, fps: f.fps || 0, vcodec: f.vcodec || '', acodec: f.acodec || ''
      };
    });
  }

  // Linia postepu yt-dlp -> { format, done, total, speed, eta } albo null.
  function parseDl(line) {
    var p = String(line).trim().split('|'), n = function (v) { var x = Number(v); return isFinite(x) ? x : null; };
    if (p[0] !== 'PTDL' || p.length < 7) return null;
    return { format: p[1], done: n(p[2]) || 0, total: n(p[3]) || n(p[4]), speed: n(p[5]), eta: n(p[6]) };
  }

  function parseFile(line) {
    var m = /^PTFILE\|(.+)$/.exec(String(line).trim());
    return m ? m[1] : null;
  }

  // ---------------------------------------------------------------
  // ffmpeg
  // ---------------------------------------------------------------
  /* Bitrate przekodowania: ok. 0,14 bita na piksel na klatke. 4K60 = 70 Mb/s,
     1080p30 = 8,7 Mb/s. Zmierzone: videotoolbox przy 60M dal 48,6 Mb/s. */
  function bitrate(w, h, fps) {
    var bits = (w || h * 16 / 9) * h * (fps || 30) * 0.14;
    return Math.round(Math.min(100e6, Math.max(4e6, bits)) / 1e6);
  }

  /* Koder H.264: videotoolbox na Macu, nvenc na Windowsie gdy dziala,
     inaczej libx264. */
  function videoCodec(encoder, mbps) {
    if (encoder === 'libx264') return ['-c:v', 'libx264', '-preset', 'fast', '-crf', '18'];
    return ['-c:v', encoder, '-b:v', mbps + 'M', '-maxrate', Math.round(mbps * 1.5) + 'M',
            '-bufsize', (mbps * 2) + 'M'];
  }

  /* inputs: [{ path | url, headers, kind }] - jeden plik (caly film) albo
     osobne strumienie (fragment prosto z YouTube). range: { from, to } | null.
     Ciecie przed -i przy przekodowaniu jest co do klatki. */
  function encodeArgs(item, inputs, out, opts) {
    var a = ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y'], vIn = -1, aIn = -1, v;
    opts = opts || {};
    inputs.forEach(function (s, i) {
      if (s.headers) a.push('-headers', s.headers);
      if (item.range) a.push('-ss', String(item.range.from), '-to', String(item.range.to));
      a.push('-i', s.url || s.path);
      if (vIn < 0 && s.kind !== 'a') vIn = i;
      if (aIn < 0 && s.kind !== 'v') aIn = i;
    });
    if (item.format === 'mp3') {
      a.push('-map', (aIn < 0 ? 0 : aIn) + ':a:0', '-vn', '-c:a', 'libmp3lame', '-b:a', '320k');
    } else {
      v = inputs[vIn < 0 ? 0 : vIn];
      a.push('-map', (vIn < 0 ? 0 : vIn) + ':v:0');
      if (aIn >= 0) a.push('-map', aIn + ':a:0?');
      a = a.concat(videoCodec(opts.encoder || 'libx264', bitrate(v.w, v.h || 1080, v.fps)),
                   ['-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart']);
    }
    return a.concat(['-progress', 'pipe:1', '-nostats', out]);
  }

  // "out_time_us=12345678" -> sekundy przetworzone.
  function parseFf(line) {
    var m = /^out_time_(?:us|ms)=(\d+)/.exec(String(line).trim());
    return m ? Number(m[1]) / 1e6 : null;
  }

  // Co trzeba zrobic z pozycja: 'stream' (fragment), 'download' + opcjonalnie 'encode'.
  function steps(item) {
    if (item.range) return ['stream'];
    if (item.format === 'mp4' && item.mode !== 'max') return ['download'];
    return ['download', 'encode'];
  }

  // Blad yt-dlp po ludzku. Ostatnia linia "ERROR: ..." zostaje w nawiasie.
  function explain(err) {
    var s = String(err || ''), m = /ERROR:\s*(?:\[[^\]]+\]\s*[\w-]+:\s*)?(.+)/.exec(s), msg = m ? m[1].trim() : s.trim();
    if (/Sign in to confirm your age|age-restricted/i.test(s)) return 'Film 18+ - wymaga logowania, poza zakresem panelu.';
    if (/Private video|members-only|Join this channel/i.test(s)) return 'Film prywatny albo dla członków - wymaga logowania.';
    if (/Video unavailable|This video is not available|removed/i.test(s)) return 'Film niedostępny (usunięty albo zablokowany w regionie).';
    if (/Sign in to confirm you.re not a bot/i.test(s)) return 'YouTube pyta, czy nie jesteś botem. Zaktualizuj yt-dlp i spróbuj za chwilę.';
    if (/HTTP Error 403|Requested format is not available|nsig|signature/i.test(s)) {
      return 'YouTube zmienił coś po swojej stronie - zaktualizuj yt-dlp. (' + msg.slice(0, 160) + ')';
    }
    return msg.slice(0, 300) || 'yt-dlp zakończył się błędem.';
  }

  root.YouTube = {
    videoId: videoId, watchUrl: watchUrl, parseTime: parseTime, clock: clock, range: range,
    summary: summary, quality: quality, sameAsFast: sameAsFast, fileName: fileName,
    probeArgs: probeArgs, streamArgs: streamArgs, downloadArgs: downloadArgs, streams: streams,
    parseDl: parseDl, parseFile: parseFile, bitrate: bitrate, encodeArgs: encodeArgs,
    parseFf: parseFf, steps: steps, explain: explain
  };
  if (typeof module !== 'undefined') module.exports = root.YouTube;
})(this);
