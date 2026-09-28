/* Dzwiek wprost z plikow klipow - wspolne dla Auto-cut i Podcast.
   Kazda sciezka audio z Premiere czytana osobno: najpierw proba, czy
   grupa klipow z jednego pliku to osobne strumienie (OBS) czy kanaly
   jednego strumienia (rejestrator), potem przebiegi ffmpeg jeden po drugim.
   Logika argumentow i przeliczen: js/autocut.js. */
(function (root) {
  'use strict';

  var WAIT = 20 * 60 * 1000;

  // Ustawia c.sel klipom z grup wieloklipowych. Zwraca obietnice.
  function prepare(bin, clips) {
    var list = AutoCut.probesNeeded(AutoCut.groupStreams(clips)), i = 0;
    return (function next() {
      if (i >= list.length) return Promise.resolve(clips);
      var p = list[i++];
      return CEP.exec(bin, AutoCut.probeArgs(p.path, p.n - 1), { timeout: 60000 }).then(function (r) {
        AutoCut.applyProbe(clips, p.path, !r.error);
        return next();
      });
    })();
  }

  /* Przebiegi po kolei. argsOf(job, outFile) daje argumenty ffmpeg, wynik
     (plik z ametadata) laduje w job.text. onStep(i, n) - do statusu. */
  function run(bin, jobs, argsOf, tmp, onStep) {
    var i = 0;
    return (function next() {
      if (i >= jobs.length) return Promise.resolve(jobs);
      var j = jobs[i++], out = tmp();
      if (onStep) onStep(i, jobs.length);
      return CEP.exec(bin, argsOf(j, out), { timeout: WAIT }).then(function (x) {
        var txt = '';
        if (CEP.stat(out).exists) { try { txt = CEP.readText(out); } catch (e) {} }
        CEP.removeFile(out);
        if (x.error) throw 'ffmpeg (' + j.path.split(/[\\/]/).pop() + '): ' + x.error;
        j.text = txt;
        return next();
      });
    })();
  }

  // Klipy bez pliku z wybranych torow jako tekst do uwag.
  function badText(bad, tracks) {
    var list = (bad || []).filter(function (b) { return !tracks || tracks.indexOf(b.track) >= 0; });
    return list.length ? list.slice(0, 3).map(function (b) { return 'A' + b.track + ' ' + b.name + ' (' + b.why + ')'; })
      .join(', ') + (list.length > 3 ? '...' : '') : '';
  }

  root.AudioSrc = { prepare: prepare, run: run, badText: badText };
})(this);
