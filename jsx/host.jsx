/* ExtendScript (ES3) - jedyna warstwa dotykajaca Premiere.
   Kazda funkcja zwraca STRING z JSON-em. Panel parsuje. */

// --- maly serializer, ExtendScript nie ma JSON ---
function ptStr(v) {
    var i, parts;
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'number') return isFinite(v) ? String(v) : 'null';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    if (v instanceof Array) {
        parts = [];
        for (i = 0; i < v.length; i++) parts.push(ptStr(v[i]));
        return '[' + parts.join(',') + ']';
    }
    if (typeof v === 'object') {
        parts = [];
        for (i in v) if (v.hasOwnProperty(i)) parts.push('"' + i + '":' + ptStr(v[i]));
        return '{' + parts.join(',') + '}';
    }
    return '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, ' ') + '"';
}

function ptFail(msg) { return ptStr({ ok: false, error: String(msg) }); }

function ptSeq() {
    var s = app.project ? app.project.activeSequence : null;
    if (!s) throw 'Brak aktywnej sekwencji. Otworz sekwencje w Premiere.';
    return s;
}

var PT_TICKS_PER_SEC = 254016000000;

// Dlugosc klatki sekwencji w sekundach. null, gdy API nic nie zwroci.
function ptFrameDur(seq) {
    try {
        var tb = Number(seq.timebase);            // ticki na klatke
        if (tb > 0) return tb / PT_TICKS_PER_SEC;
    } catch (e) {}
    try {
        var st = seq.getSettings();
        if (st && st.videoFrameRate && st.videoFrameRate.seconds > 0) return st.videoFrameRate.seconds;
    } catch (e) {}
    return null;
}

// Tozsamosc klipu: nodeId, a gdy go brak - poczatek w tickach.
function ptClipId(clip) {
    try { if (clip.nodeId) return String(clip.nodeId); } catch (e) {}
    return String(clip.start.ticks);
}

/* Pierwszy zaznaczony klip na sciezkach wideo.
   seq.getSelection() zwraca od razu zaznaczone elementy. Przejscie po
   wszystkich klipach z isSelected() na dlugim timeline blokuje Premiere
   na setki ms - zostaje tylko jako zapas dla starszych wersji. */
function ptSelectedClip() {
    var seq = ptSeq(), t, c, tr, sel = null, i, it, unknown = false;
    try { sel = seq.getSelection(); } catch (e) {}
    if (sel && sel.length !== undefined) {
        for (i = 0; i < sel.length; i++) {
            it = sel[i];
            if (!it) continue;
            if (it.mediaType === undefined) { unknown = true; continue; }
            if (String(it.mediaType) === 'Video') return { clip: it, track: 'v', index: ptClipId(it) };
        }
        if (!unknown) throw 'Nie zaznaczono klipu na sciezce wideo.';
    }
    for (t = 0; t < seq.videoTracks.numTracks; t++) {
        tr = seq.videoTracks[t];
        for (c = 0; c < tr.clips.numItems; c++) {
            if (tr.clips[c].isSelected()) {
                return { clip: tr.clips[c], track: t, index: c };
            }
        }
    }
    throw 'Nie zaznaczono klipu na sciezce wideo.';
}

// Czas keyframe'a -> sekundy (Time albo liczba, zaleznie od wersji API).
function ptSec(k) {
    if (k === null || k === undefined) return null;
    if (typeof k === 'number') return k;
    if (k.seconds !== undefined) return k.seconds;
    if (k.ticks !== undefined) return Number(k.ticks) / 254016000000;
    return null;
}

/* DIAGNOSTYKA: pelna struktura zaznaczonego klipu.
   Sluzy do ustalenia realnych nazw i indeksow, bez zgadywania. */
function ptDescribeSelection() {
    try {
        var sel = ptSelectedClip(), clip = sel.clip;
        var comps = [], i, j, comp, prop, keys, entry, pentry;

        for (i = 0; i < clip.components.numItems; i++) {
            comp = clip.components[i];
            entry = { index: i, displayName: null, matchName: null, props: [] };
            try { entry.displayName = comp.displayName; } catch (e) {}
            try { entry.matchName = comp.matchName; } catch (e) {}

            for (j = 0; j < comp.properties.numItems; j++) {
                prop = comp.properties[j];
                pentry = { index: j, displayName: null, matchName: null,
                           timeVarying: false, keyCount: 0, sample: null };
                try { pentry.displayName = prop.displayName; } catch (e) {}
                try { pentry.matchName = prop.matchName; } catch (e) {}
                try { pentry.timeVarying = prop.isTimeVarying(); } catch (e) {}
                try { keys = prop.getKeys(); pentry.keyCount = keys ? keys.length : 0; } catch (e) {}
                try { pentry.sample = ptStr(prop.getValue()); } catch (e) {}
                entry.props.push(pentry);
            }
            comps.push(entry);
        }
        return ptStr({ ok: true, track: sel.track, clipIndex: sel.index,
                       clipName: String(clip.name), frameDur: ptFrameDur(ptSeq()),
                       components: comps });
    } catch (e) { return ptFail(e); }
}

/* Zwraca odcinki (pary sasiednich keyframe'ow) dla wskazanej wlasciwosci. */
function ptReadSegments(compIdx, propIdx) {
    try {
        var sel = ptSelectedClip();
        var prop = sel.clip.components[compIdx].properties[propIdx];
        if (!prop.isTimeVarying()) throw 'Ta wlasciwosc nie ma keyframe\'ow.';
        var keys = prop.getKeys();
        if (!keys || keys.length < 2) throw 'Potrzebne min. 2 keyframe\'y, znaleziono ' + (keys ? keys.length : 0) + '.';
        var out = [], i, t, v;
        for (i = 0; i < keys.length; i++) {
            t = ptSec(keys[i]);
            v = null;
            try { v = prop.getValueAtKey(keys[i]); } catch (e) {
                try { v = prop.getValueAtKey(t); } catch (e2) {}
            }
            out.push({ time: t, value: v });
        }
        return ptStr({ ok: true, keys: out, frameDur: ptFrameDur(ptSeq()) });
    } catch (e) { return ptFail(e); }
}

/* Wstawia wyliczone keyframe'y. baked = JSON [[time,value],...] z panelu. */
function ptApplyKeys(compIdx, propIdx, bakedJson) {
    try {
        var sel = ptSelectedClip();
        var prop = sel.clip.components[compIdx].properties[propIdx];
        var baked = eval('(' + bakedJson + ')');   // ES3: brak JSON.parse
        if (!baked || !baked.length) throw 'Brak keyframe\'ow do wstawienia.';

        var i, t, v, last = baked.length - 1, added = 0;
        app.enableQE && app.enableQE();
        for (i = 0; i < baked.length; i++) {
            t = baked[i][0];
            v = baked[i][1];
            try { prop.addKey(t); } catch (e) {}
            try { prop.setValueAtKey(t, v, i === last); added++; } catch (e) {}
        }
        return ptStr({ ok: true, added: added });
    } catch (e) { return ptFail(e); }
}

/* Czysci wszystkie posrednie keyframe'y miedzy first a last (undo easingu). */
function ptClearBetween(compIdx, propIdx) {
    try {
        var sel = ptSelectedClip();
        var prop = sel.clip.components[compIdx].properties[propIdx];
        var keys = prop.getKeys();
        if (!keys || keys.length < 3) return ptStr({ ok: true, removed: 0 });
        var i, removed = 0;
        for (i = keys.length - 2; i >= 1; i--) {
            try { prop.removeKey(keys[i]); removed++; } catch (e) {
                try { prop.removeKey(ptSec(keys[i])); removed++; } catch (e2) {}
            }
        }
        return ptStr({ ok: true, removed: removed });
    } catch (e) { return ptFail(e); }
}

/* Lekki odcisk stanu: tylko to, co potrzebne zeby wykryc zmiane.
   Bez displayName i bez getValue - to najdrozsze czesci opisu. */
function ptFingerprint() {
    try {
        var sel = ptSelectedClip(), clip = sel.clip;
        var counts = [], i, j, comp, keys;
        for (i = 0; i < clip.components.numItems; i++) {
            comp = clip.components[i];
            for (j = 0; j < comp.properties.numItems; j++) {
                // getKeys tylko na parametrach z keyframe'ami - reszta i tak ma 0,
                // a to wywolanie idzie co sekunde na glownym watku Premiere.
                keys = null;
                if (ptKeyed(comp.properties[j])) {
                    try { keys = comp.properties[j].getKeys(); } catch (e) {}
                }
                counts.push(keys ? keys.length : 0);
            }
        }
        return ptStr({ ok: true, id: sel.track + '/' + sel.index + '/' +
                       String(clip.name) + '/' + String(clip.start.ticks) + '/' + counts.join(',') });
    } catch (e) { return ptFail(e); }
}

/* Podpina sie pod zdarzenia Premiere i przekazuje je do panelu jako
   zdarzenie CSXS. Idempotentne - drugie wywolanie nic nie robi. */
function ptInstallListeners() {
    try {
        if ($.global.__ptListeners) return ptStr({ ok: true, already: true });
        if (typeof CSXSEvent === 'undefined') throw 'Brak CSXSEvent - panel nie dziala w CEP.';

        var fire = function (what) {
            return function () {
                try {
                    var ev = new CSXSEvent();
                    ev.type = 'pl.mateusz.prtoolkit.changed';
                    ev.data = what;
                    ev.dispatch();
                } catch (e) {}
            };
        };

        var names = ['onActiveSequenceSelectionChanged',
                     'onActiveSequenceStructureChanged',
                     'onActiveSequenceChanged',
                     'onSequenceActivated'];
        var bound = [], i;
        for (i = 0; i < names.length; i++) {
            try { if (app.bind(names[i], fire(names[i]))) bound.push(names[i]); } catch (e) {}
        }
        $.global.__ptListeners = true;
        return ptStr({ ok: true, bound: bound });
    } catch (e) { return ptFail(e); }
}

/* Sonda API: sprawdza, ktore metody obiektu Property naprawde istnieja
   w tej wersji Premiere. Rozstrzyga, czy da sie ustawiac uchwyty easingu
   zamiast wypalac keyframe'y. */
function ptProbeProperty(compIdx, propIdx) {
    try {
        var sel = ptSelectedClip();
        var prop = sel.clip.components[compIdx].properties[propIdx];

        var methods = [];
        try {
            var refl = prop.reflect.methods, i;
            for (i = 0; i < refl.length; i++) methods.push(String(refl[i].name));
        } catch (e) { methods.push('reflect niedostepny: ' + e); }

        var interesting = ['setInterpolationTypeAtKey', 'setTemporalEaseInfluence',
                           'setTemporalEaseVelocity', 'getTemporalEaseInfluence',
                           'getTemporalEaseVelocity', 'setSpatialTangent',
                           'getSpatialTangent', 'setTimeInterpolationType'];
        var has = {}, j, k;
        for (j = 0; j < interesting.length; j++) {
            has[interesting[j]] = (typeof prop[interesting[j]] === 'function');
        }

        // Proba odczytu na zywym keyframie - typeof moze klamac.
        var live = {};
        try {
            var keys = prop.getKeys();
            if (keys && keys.length) {
                try { live.easeInfluence = ptStr(prop.getTemporalEaseInfluence(keys[0])); }
                catch (e) { live.easeInfluence = 'blad: ' + e; }
                try { live.easeVelocity = ptStr(prop.getTemporalEaseVelocity(keys[0])); }
                catch (e) { live.easeVelocity = 'blad: ' + e; }
            } else { live.note = 'brak keyframe\'ow do proby'; }
        } catch (e) { live.note = 'blad: ' + e; }

        return ptStr({ ok: true, methods: methods, has: has, live: live });
    } catch (e) { return ptFail(e); }
}

/* Sonda API wklejania: sprawdza, bez zadnych efektow ubocznych, ktore
   metody potrzebne do wklejania obrazu na tor istnieja w tej wersji
   Premiere. Rozstrzyga overwriteClip vs insertClip, importFiles,
   getPlayerPosition - przed napisaniem ptPasteImage na stale. */
function ptProbeImport() {
    try {
        var out = { ok: true, has: {}, types: {}, arity: {}, notes: [] };

        try { out.has.importFiles = (typeof app.project.importFiles === 'function'); }
        catch (e) { out.notes.push('app.project.importFiles: ' + e); }

        var seq = null;
        try { seq = ptSeq(); } catch (e) { out.notes.push('sekwencja: ' + e); }

        if (seq) {
            try { out.has.getPlayerPosition = (typeof seq.getPlayerPosition === 'function'); }
            catch (e) { out.notes.push('seq.getPlayerPosition: ' + e); }

            try {
                var pos = seq.getPlayerPosition();
                out.types.playerPosition = typeof pos;
                out.types.playerPositionHasTicks = !!(pos && pos.ticks !== undefined);
                out.types.playerPositionHasSeconds = !!(pos && pos.seconds !== undefined);
                if (pos && pos.ticks !== undefined) out.types.playerPositionTicksSample = String(pos.ticks);
            } catch (e) { out.notes.push('getPlayerPosition() wywolanie: ' + e); }

            // Metody na poziomie sekwencji - insertClip/overwriteClip/addTracks
            // moga byc tu, nie na Track, dokumentacja Adobe jest w tej sprawie niespojna.
            try {
                out.has.seqOverwriteClip = (typeof seq.overwriteClip === 'function');
                out.has.seqInsertClip = (typeof seq.insertClip === 'function');
                out.has.addTracks = (typeof seq.addTracks === 'function');
                if (out.has.seqOverwriteClip) out.arity.seqOverwriteClip = seq.overwriteClip.length;
                if (out.has.seqInsertClip) out.arity.seqInsertClip = seq.insertClip.length;
                if (out.has.addTracks) out.arity.addTracks = seq.addTracks.length;
            } catch (e) { out.notes.push('seq metody: ' + e); }

            try {
                var refl = seq.reflect.methods, i, names = [];
                for (i = 0; i < refl.length; i++) names.push(String(refl[i].name));
                out.seqMethods = names;
            } catch (e) { out.notes.push('seq.reflect: ' + e); }

            try { out.types.videoTrackCount = seq.videoTracks ? seq.videoTracks.numTracks : null; }
            catch (e) { out.notes.push('videoTracks.numTracks: ' + e); }

            try {
                var topIdx = seq.videoTracks && seq.videoTracks.numTracks > 0 ? seq.videoTracks.numTracks - 1 : -1;
                var track = topIdx >= 0 ? seq.videoTracks[topIdx] : null;
                if (track) {
                    out.types.topTrackIndex = topIdx;
                    out.has.overwriteClip = (typeof track.overwriteClip === 'function');
                    out.has.insertClip = (typeof track.insertClip === 'function');
                    if (out.has.overwriteClip) out.arity.trackOverwriteClip = track.overwriteClip.length;
                    if (out.has.insertClip) out.arity.trackInsertClip = track.insertClip.length;

                    try {
                        var refl2 = track.reflect.methods, j, names2 = [];
                        for (j = 0; j < refl2.length; j++) names2.push(String(refl2[j].name));
                        out.trackMethods = names2;
                    } catch (e2) { out.notes.push('track.reflect: ' + e2); }

                    try {
                        out.types.topTrackClipCount = track.clips ? track.clips.numItems : null;
                        if (track.clips && track.clips.numItems > 0) {
                            var clip = track.clips[0];
                            out.types.clipHasStart = !!(clip.start);
                            out.types.clipHasEnd = !!(clip.end);
                            out.types.clipStartTicks = clip.start ? String(clip.start.ticks) : null;
                            out.types.clipEndTicks = clip.end ? String(clip.end.ticks) : null;
                            try {
                                var refl3 = clip.reflect.properties, k, names3 = [];
                                for (k = 0; k < refl3.length; k++) names3.push(String(refl3[k].name));
                                out.clipProps = names3;
                            } catch (e4) { out.notes.push('clip.reflect: ' + e4); }
                        }
                    } catch (e3) { out.notes.push('track.clips: ' + e3); }
                } else {
                    out.notes.push('brak sciezki wideo do sondy');
                }
            } catch (e) { out.notes.push('videoTracks[top]: ' + e); }
        }

        try {
            var rootItem = app.project.rootItem;
            out.types.rootChildrenCount = rootItem ? rootItem.children.numItems : null;
        } catch (e) { out.notes.push('rootItem.children: ' + e); }

        return ptStr(out);
    } catch (e) { return ptFail(e); }
}

/* ---------------- Wklejanie ----------------
   Panel czyta schowek (bin/clipboard.js), zapisuje obraz do AstemityImports
   i podaje tu liste sciezek. Tu: import, wybor toru, overwrite.
   Kazdy krok, ktorego API jest niepewne, jest sprawdzany po wykonaniu. */

var PT_IMPORT_NAME = 'AstemityImports';
var PT_STILL_SEC = 3;
var PT_STILL_EXT = /\.(png|jpe?g|gif|tiff?|bmp|psd|webp|heic|tga|exr)$/i;

// Folder AstemityImports obok pliku projektu. Panel zapisuje tam screenshoty.
function ptImportDir() {
    try {
        var p = app.project ? String(app.project.path) : '';
        if (!p || !/\.prproj$/i.test(p)) throw 'Zapisz projekt - wklejki laduja obok pliku .prproj.';
        var dir = new Folder(new File(p).parent.fsName + '/' + PT_IMPORT_NAME);
        if (!dir.exists && !dir.create()) throw 'Nie udalo sie utworzyc folderu: ' + dir.fsName;
        return ptStr({ ok: true, dir: dir.fsName });
    } catch (e) { return ptFail(e); }
}

// Bin w panelu Project (domyslnie AstemityImports) - znajdz albo zaloz.
function ptImportBin(name) {
    var root = app.project.rootItem, i, it;
    name = name || PT_IMPORT_NAME;
    for (i = 0; i < root.children.numItems; i++) {
        it = root.children[i];
        if (it.type === ProjectItemType.BIN && String(it.name) === name) return it;
    }
    return root.createBin(name);
}

function ptSamePath(a, b) {
    return new File(a).fsName === new File(b).fsName;
}

function ptFindInBin(bin, path) {
    var i, it;
    for (i = 0; i < bin.children.numItems; i++) {
        it = bin.children[i];
        try { if (it.type !== ProjectItemType.BIN && ptSamePath(it.getMediaPath(), path)) return it; }
        catch (e) {}
    }
    return null;
}

// Ten sam plik wklejony drugi raz nie dubluje sie w projekcie.
function ptImportOne(bin, path) {
    var it = ptFindInBin(bin, path);
    if (it) return it;
    if (!new File(path).exists) throw 'Plik nie istnieje: ' + path;
    app.project.importFiles([path], true, bin, false);
    it = ptFindInBin(bin, path);
    if (!it) throw 'Premiere nie zaimportowal pliku: ' + path;
    return it;
}

function ptTicks(t) { return Number(t.ticks); }

function ptTimeOf(ticks) {
    var t = new Time();
    t.ticks = String(Math.round(ticks));
    return t;
}

// Dlugosc w tickach, jaka klip dostanie na timeline.
function ptItemTicks(item, isStill, stillSec) {
    if (isStill) {
        try { item.setInPoint(0, 4); item.setOutPoint(stillSec, 4); } catch (e) {}
    }
    var d = 0;
    try { d = ptTicks(item.getOutPoint(1)) - ptTicks(item.getInPoint(1)); } catch (e) {}
    if (!(d > 0)) try { d = ptTicks(item.getOutPoint()) - ptTicks(item.getInPoint()); } catch (e) {}
    if (!(d > 0)) {
        // Nieznana dlugosc: dla bezpieczenstwa sprawdzamy dlugie okno,
        // zeby overwrite na pewno niczego nie nadpisal.
        return { ticks: 60 * PT_TICKS_PER_SEC, known: false };
    }
    return { ticks: d, known: true };
}

function ptTrackFree(track, from, to) {
    var i, c;
    for (i = 0; i < track.clips.numItems; i++) {
        c = track.clips[i];
        if (ptTicks(c.start) < to && ptTicks(c.end) > from) return false;
    }
    return true;
}

// Odcisk wszystkich klipow audio - do wykrycia, co overwrite dopisal.
function ptAudioPrint(seq) {
    var out = {}, t, i, c, tr;
    for (t = 0; t < seq.audioTracks.numTracks; t++) {
        tr = seq.audioTracks[t];
        for (i = 0; i < tr.clips.numItems; i++) {
            c = tr.clips[i];
            out[t + ':' + c.start.ticks + ':' + c.end.ticks + ':' + c.name] = true;
        }
    }
    return out;
}

// Nowy tor wideo na samej gorze. QE DOM - jedyna droga w ExtendScript.
function ptAddTopTrack(seq) {
    var before = seq.videoTracks.numTracks, qs, tries, i;
    app.enableQE();
    qs = qe.project.getActiveSequence();
    tries = [
        function () { qs.addTracks(1, before, 0); },
        function () { qs.addTracks(1, before, 0, 1, 0, 0, 0, 0); }
    ];
    for (i = 0; i < tries.length; i++) {
        try { tries[i](); } catch (e) {}
        if (seq.videoTracks.numTracks > before) return seq.videoTracks.numTracks - 1;
    }
    throw 'Nie udalo sie dodac nowego toru wideo.';
}

// Klip naszego pliku zaczynajacy sie w "at" (tolerancja pol klatki).
function ptPlacedClip(track, item, at, tol) {
    var i, c;
    for (i = 0; i < track.clips.numItems; i++) {
        c = track.clips[i];
        if (Math.abs(ptTicks(c.start) - at) > tol) continue;
        try { if (!ptSamePath(c.projectItem.getMediaPath(), item.getMediaPath())) continue; }
        catch (e) { continue; }
        return c;
    }
    return null;
}

// Pierwszy tor audio wolny w [from, to) - tam overwrite moze wrzucic dzwiek.
function ptFreeAudio(seq, from, to) {
    var t;
    for (t = 0; t < seq.audioTracks.numTracks; t++) {
        if (ptTrackFree(seq.audioTracks[t], from, to)) return t;
    }
    return seq.audioTracks.numTracks;
}

/* Sygnatury overwriteClip sa w dokumentacji niespojne, wiec probujemy
   kolejnych wariantow i po kazdym sprawdzamy timeline. Jesli klip pojawil
   sie gdzie indziej - stop, zadnych dalszych prob. */
function ptOverwrite(seq, vIdx, item, at, len, tol) {
    var track = seq.videoTracks[vIdx], errs = [], c, i, n;
    var tries = [
        ['track.overwriteClip(Time)', function () { track.overwriteClip(item, ptTimeOf(at)); }],
        ['seq.overwriteClip', function () {
            seq.overwriteClip(item, ptTimeOf(at), vIdx, ptFreeAudio(seq, at, at + len));
        }],
        ['track.overwriteClip(sek)', function () { track.overwriteClip(item, at / PT_TICKS_PER_SEC); }]
    ];
    for (i = 0; i < tries.length; i++) {
        n = track.clips.numItems;
        try { tries[i][1](); } catch (e) { errs.push(tries[i][0] + ': ' + e); }
        c = ptPlacedClip(track, item, at, tol);
        if (c) return c;
        if (track.clips.numItems !== n) {
            throw tries[i][0] + ' wstawil klip w zlym miejscu - cofnij Cmd+Z.';
        }
    }
    throw 'Nie udalo sie wstawic klipu. ' + errs.join(' | ');
}

/* Jeden plik od "at": najwyzszy tor, a gdy w tym miejscu cos lezy - nowy
   tor nad nim. Zawsze overwrite w pustym miejscu, audio usuwane.
   Zwraca { clip, track, sec, still, name }; ostrzezenia dopisuje do warnings. */
function ptPlaceFile(seq, bin, path, at, stillSec, tol, warnings) {
    var still = PT_STILL_EXT.test(path), item = ptImportOne(bin, path);
    var len = ptItemTicks(item, still, stillSec), vIdx, clip, want, audio0, audio1, k, t, j, ac;
    if (!len.known) warnings.push('nieznana dlugosc: ' + item.name);

    vIdx = seq.videoTracks.numTracks - 1;
    if (vIdx < 0 || !ptTrackFree(seq.videoTracks[vIdx], at, at + len.ticks)) {
        vIdx = ptAddTopTrack(seq);
    }

    audio0 = ptAudioPrint(seq);
    clip = ptOverwrite(seq, vIdx, item, at, len.ticks, tol);

    // Obraz: dokladnie stillSec, niezaleznie od ustawien projektu.
    if (still) {
        want = at + stillSec * PT_TICKS_PER_SEC;
        if (Math.abs(ptTicks(clip.end) - want) > tol) {
            try { clip.end = ptTimeOf(want); } catch (e) {}
            clip = ptPlacedClip(seq.videoTracks[vIdx], item, at, tol) || clip;
        }
    }

    // Bez audio: usun to, co overwrite dopisal na torach audio.
    audio1 = ptAudioPrint(seq);
    for (t = 0; t < seq.audioTracks.numTracks; t++) {
        for (j = seq.audioTracks[t].clips.numItems - 1; j >= 0; j--) {
            ac = seq.audioTracks[t].clips[j];
            k = t + ':' + ac.start.ticks + ':' + ac.end.ticks + ':' + ac.name;
            if (audio0[k]) continue;
            if (Math.abs(ptTicks(ac.start) - at) <= tol) {
                try { ac.remove(false, false); } catch (e) { warnings.push('audio zostalo: ' + e); }
            }
        }
    }
    for (k in audio0) {
        if (audio0.hasOwnProperty(k) && !audio1[k]) {
            warnings.push('zmienilo sie istniejace audio - sprawdz timeline (Cmd+Z)');
            break;
        }
    }

    return { clip: clip, track: vIdx + 1, still: still, name: String(item.name),
             sec: (ptTicks(clip.end) - ptTicks(clip.start)) / PT_TICKS_PER_SEC };
}

/* Wkleja pliki kolejno od playheada. pathsJson = JSON tablicy sciezek. */
// stillSec: dlugosc obrazow w sekundach (brak = PT_STILL_SEC).
/* ---------------------------------------------------------------
   YOUTUBE: folder YouTube obok projektu i import do binu YouTube.
   Pobieranie i przekodowanie robi panel (yt-dlp, ffmpeg).
   --------------------------------------------------------------- */
var PT_YT_NAME = 'YouTube';

function ptYtDir() {
    try {
        var p = app.project ? String(app.project.path) : '';
        if (!p || !/\.prproj$/i.test(p)) throw 'Zapisz projekt - pliki z YouTube laduja obok pliku .prproj.';
        var dir = new Folder(new File(p).parent.fsName + '/' + PT_YT_NAME);
        if (!dir.exists && !dir.create()) throw 'Nie udalo sie utworzyc folderu: ' + dir.fsName;
        return ptStr({ ok: true, dir: dir.fsName });
    } catch (e) { return ptFail(e); }
}

function ptYtImport(path) {
    try {
        var it = ptImportOne(ptImportBin(PT_YT_NAME), String(path));
        return ptStr({ ok: true, name: String(it.name), bin: PT_YT_NAME });
    } catch (e) { return ptFail(e); }
}

function ptPasteImport(pathsJson, stillSec) {
    try {
        stillSec = Number(stillSec) > 0 ? Number(stillSec) : PT_STILL_SEC;
        var paths = eval('(' + pathsJson + ')');   // ES3: brak JSON.parse; dane z naszego panelu
        if (!paths || !paths.length) throw 'Brak plikow do wklejenia.';
        var seq = ptSeq(), bin = ptImportBin();
        var tol = (Number(seq.timebase) || PT_TICKS_PER_SEC / 30) / 2;
        var at = ptTicks(seq.getPlayerPosition());
        var placed = [], warnings = [], i, r;

        for (i = 0; i < paths.length; i++) {
            r = ptPlaceFile(seq, bin, paths[i], at, stillSec, tol, warnings);
            placed.push({ name: r.name, track: r.track, sec: r.sec, still: r.still });
            at = ptTicks(r.clip.end);
        }
        return ptStr({ ok: true, placed: placed, warnings: warnings });
    } catch (e) { return ptFail(e); }
}

/* ---------------------------------------------------------------
   NARZEDZIA DODATKOWE (szkielety): Rozdzialy, Beaty, Eksport shortow.
   Logika (formatowanie, analiza, laczenie w bloki) jest w js/extras.js.
   Tu tylko odczyt i zapis w Premiere.
   --------------------------------------------------------------- */

function ptSecOf(t) { return Number(t.ticks) / PT_TICKS_PER_SEC; }

// Wszystkie markery sekwencji. Petla ograniczona numMarkers - getNextMarker
// na ostatnim markerze bywa roznie obslugiwany.
function ptMarkerList(seq) {
    var ms = seq.markers, out = [], m = ms.getFirstMarker(), i;
    for (i = 0; m && i < ms.numMarkers; i++) {
        out.push(m);
        m = ms.getNextMarker(m);
    }
    return out;
}

function ptReadMarkers() {
    try {
        var seq = ptSeq(), list = ptMarkerList(seq), out = [], i, m, color;
        for (i = 0; i < list.length; i++) {
            m = list[i];
            color = null;
            try { color = m.getColorByIndex(); } catch (e) {}
            out.push({ sec: ptSecOf(m.start), name: String(m.name || ''),
                       comment: String(m.comments || ''), color: color });
        }
        var zero = 0;
        try { zero = Number(seq.zeroPoint) / PT_TICKS_PER_SEC; } catch (e) {}
        return ptStr({ ok: true, markers: out, end: ptSecOf({ ticks: seq.end }),
                       zero: zero, seq: String(seq.name) });
    } catch (e) { return ptFail(e); }
}

// Zaznaczony klip audio: plik zrodlowy i fragment, ktory lezy na timeline.
function ptSelectedAudio() {
    try {
        var seq = ptSeq(), sel = seq.getSelection(), i, c, speed = 1;
        for (i = 0; sel && i < sel.length; i++) {
            c = sel[i];
            if (!c || String(c.mediaType) !== 'Audio') continue;
            try { speed = c.getSpeed(); } catch (e) {}
            return ptStr({ ok: true, name: String(c.name), path: String(c.projectItem.getMediaPath()),
                           srcIn: ptSecOf(c.inPoint), srcOut: ptSecOf(c.outPoint),
                           start: ptSecOf(c.start), end: ptSecOf(c.end), speed: speed });
        }
        throw 'Zaznacz klip na sciezce audio (muzyke).';
    } catch (e) { return ptFail(e); }
}

var PT_BEAT_PREFIX = 'Beat ';

// Usuwa markery beatow z poprzedniej analizy (po nazwie).
function ptClearBeatMarkers() {
    try {
        var seq = ptSeq(), list = ptMarkerList(seq), n = 0, i;
        for (i = 0; i < list.length; i++) {
            if (String(list[i].name).indexOf(PT_BEAT_PREFIX) !== 0) continue;
            seq.markers.deleteMarker(list[i]);
            n++;
        }
        return ptStr({ ok: true, removed: n });
    } catch (e) { return ptFail(e); }
}

// Markery na podanych sekundach timeline'u. secsJson = JSON tablicy liczb.
function ptAddBeatMarkers(secsJson, colorIdx) {
    try {
        var seq = ptSeq(), secs = eval('(' + secsJson + ')'), i, m, n = 0;   // dane z naszego panelu
        for (i = 0; i < secs.length; i++) {
            m = seq.markers.createMarker(secs[i]);
            if (!m) continue;
            m.name = PT_BEAT_PREFIX + (i + 1);
            try { m.setColorByIndex(colorIdx); } catch (e) {}
            n++;
        }
        return ptStr({ ok: true, added: n });
    } catch (e) { return ptFail(e); }
}

// Wszystkie klipy na torach wideo - panel laczy je w bloki.
function ptTimelineClips() {
    try {
        var seq = ptSeq(), out = [], t, i, tr, c;
        for (t = 0; t < seq.videoTracks.numTracks; t++) {
            tr = seq.videoTracks[t];
            for (i = 0; i < tr.clips.numItems; i++) {
                c = tr.clips[i];
                out.push({ start: ptSecOf(c.start), end: ptSecOf(c.end), track: t + 1 });
            }
        }
        return ptStr({ ok: true, clips: out, seq: String(seq.name) });
    } catch (e) { return ptFail(e); }
}

// SZKIELET: eksport blokow do Media Encodera. Niepodlaczone, czeka na decyzje
// (preset, folder, nazwy plikow). Kierunek: seq.setInPoint/setOutPoint na blok,
// app.encoder.encodeSequence(seq, plik, preset, 1 /* in-out */, 1).
function ptQueueExports(blocksJson) {
    return ptFail('Eksport jeszcze niepodlaczony - szkielet.');
}

/* ---------------- Grid ----------------
   Uklad liczy panel (js/grid.js). Tu: rozmiary, wstawienie plikow od
   playheada (kazdy na swoim torze), Pozycja + Skala w efekcie Ruch
   i opcjonalnie efekt Przyciecie. Dodanie efektu wymaga QE - zwykle API
   ExtendScript nie umie dodac efektu do klipu. */

function ptGridFrame(seq) {
    var w = 0, h = 0, st;
    try { w = Number(seq.frameSizeHorizontal); h = Number(seq.frameSizeVertical); } catch (e) {}
    if (!(w > 0 && h > 0)) {
        try { st = seq.getSettings(); w = Number(st.videoFrameWidth); h = Number(st.videoFrameHeight); } catch (e) {}
    }
    if (!(w > 0 && h > 0)) throw 'Nie udalo sie odczytac rozmiaru sekwencji.';
    return { w: w, h: h, name: String(seq.name) };
}

// Rozmiar klatki z metadanych projektu: "1920 x 1080 (1.0)". null = nieznany.
function ptItemSize(item) {
    var md = '', m, s;
    try { md = String(item.getProjectMetadata()); } catch (e) { return null; }
    m = md.match(/Column\.Intrinsic\.VideoInfo>([^<]*)</);
    if (!m) return null;
    s = m[1].match(/(\d+)\s*x\s*(\d+)(?:\s*\(([\d.]+)\))?/);
    if (!s) return null;
    return { w: Number(s[1]), h: Number(s[2]), par: s[3] && Number(s[3]) > 0 ? Number(s[3]) : 1 };
}

function ptGridEntry(base, item) {
    var size = null;
    try { size = ptItemSize(item); } catch (e) {}
    if (size) { base.w = size.w; base.h = size.h; base.par = size.par; }
    return base;
}

// Zaznaczone klipy wideo po id. Wstawianie plikow moze zmienic zaznaczenie,
// wiec czytamy je przed nim.
function ptSelectedById(seq) {
    var out = {}, sel = null, i, c;
    try { sel = seq.getSelection(); } catch (e) {}
    for (i = 0; sel && i < sel.length; i++) {
        c = sel[i];
        if (c && String(c.mediaType) === 'Video') out[ptClipId(c)] = c;
    }
    return out;
}

// Klip po id na wszystkich torach - dla klipow juz nie zaznaczonych.
function ptFindClip(seq, id) {
    var t, i, tr, c;
    for (t = 0; t < seq.videoTracks.numTracks; t++) {
        tr = seq.videoTracks[t];
        for (i = 0; i < tr.clips.numItems; i++) {
            c = tr.clips[i];
            if (ptClipId(c) === id) return c;
        }
    }
    return null;
}

function ptGridInfo() {
    try { return ptStr({ ok: true, frame: ptGridFrame(ptSeq()) }); }
    catch (e) { return ptFail(e); }
}

function ptGridSelection() {
    try {
        var seq = ptSeq(), sel = null, out = [], i, c;
        try { sel = seq.getSelection(); } catch (e) {}
        for (i = 0; sel && i < sel.length; i++) {
            c = sel[i];
            if (!c || String(c.mediaType) !== 'Video') continue;
            out.push(ptGridEntry({ id: ptClipId(c), name: String(c.name), start: ptSecOf(c.start) },
                                 c.projectItem));
        }
        return ptStr({ ok: true, frame: ptGridFrame(seq), clips: out });
    } catch (e) { return ptFail(e); }
}

// Import bez wstawiania - panel potrzebuje rozmiarow do ukladu.
function ptGridImport(pathsJson) {
    try {
        var paths = eval('(' + pathsJson + ')'), bin = ptImportBin(), out = [], i, it;   // dane z naszego panelu
        for (i = 0; i < paths.length; i++) {
            it = ptImportOne(bin, paths[i]);
            out.push(ptGridEntry({ path: paths[i], name: String(it.name),
                                   still: PT_STILL_EXT.test(paths[i]) }, it));
        }
        return ptStr({ ok: true, files: out });
    } catch (e) { return ptFail(e); }
}

function ptMotion(clip) {
    var i, c, mn, dn;
    for (i = 0; i < clip.components.numItems; i++) {
        c = clip.components[i];
        mn = ''; dn = '';
        try { mn = String(c.matchName); } catch (e) {}
        try { dn = String(c.displayName); } catch (e) {}
        if (mn === 'AE.ADBE Motion' || dn === 'Motion' || dn === 'Ruch') return c;
    }
    throw 'klip nie ma efektu Ruch';
}

function ptKeyed(p) {
    try { return !!p.isTimeVarying(); } catch (e) { return false; }
}

function ptNum(v) { return typeof v === 'number' && isFinite(v); }

function ptVal(p) {
    try { return p.getValue(); } catch (e) { return null; }
}

/* Ruch: 0 Pozycja, 1 Skala, 2 Szerokosc skali, 3 Skalowanie proporcjonalne,
   5 Punkt zaczepienia. Indeksy sprawdzane po typie wartosci, nie zgadywane.
   Pozycja w ExtendScript bywa znormalizowana (0.5, 0.5 = srodek) albo w px -
   jednostke rozpoznajemy po biezacej wartosci. */
function ptSetMotion(clip, it, frame) {
    var pr = ptMotion(clip).properties, pos = pr[0], sc = pr[1];
    var before = ptVal(pos), a, px, v, after, out = { notes: [] };
    if (!before || !ptNum(before[0]) || !ptNum(before[1])) throw 'nieznany format Pozycji: ' + ptStr(before);
    if (!ptNum(ptVal(sc))) throw 'nieznany format Skali: ' + ptStr(ptVal(sc));
    if (ptKeyed(pos) || ptKeyed(sc)) throw 'Pozycja albo Skala ma keyframe\'y - pominiety';

    px = before[0] > 2 || before[1] > 2;
    v = px ? [it.x, it.y] : [it.x / frame.w, it.y / frame.h];
    pos.setValue(v, true);
    sc.setValue(it.scale, true);

    // Przy wylaczonym skalowaniu proporcjonalnym Skala to wysokosc, a szerokosc osobno.
    if (pr.numItems > 3 && typeof ptVal(pr[3]) === 'boolean' && ptNum(ptVal(pr[2])) && !ptKeyed(pr[2])) {
        try { pr[2].setValue(it.scale, true); } catch (e) { out.notes.push('szerokosc skali: ' + e); }
    }

    if (pr.numItems > 5) {
        a = ptVal(pr[5]);
        if (a && ptNum(a[0]) && ptNum(a[1]) &&
            !(Math.abs(a[0] - 0.5) < 0.01 && Math.abs(a[1] - 0.5) < 0.01) &&
            !(Math.abs(a[0] - it.w / 2) < 1 && Math.abs(a[1] - it.h / 2) < 1)) {
            out.notes.push('przesuniety punkt zaczepienia ' + ptStr(a) + ' - pozycja moze sie nie zgadzac');
        }
    }

    after = ptVal(pos);
    if (!after || Math.abs(after[0] - v[0]) > 0.001 * (px ? frame.w : 1) ||
        Math.abs(after[1] - v[1]) > 0.001 * (px ? frame.h : 1)) {
        out.notes.push('Pozycja po zapisie: ' + ptStr(after) + ', oczekiwano ' + ptStr(v));
    }
    if (Math.abs(ptVal(sc) - it.scale) > 0.01) {
        out.notes.push('Skala po zapisie: ' + ptVal(sc) + ', oczekiwano ' + it.scale);
    }
    out.units = px ? 'px' : 'norm';
    out.before = before;
    out.after = after;
    return out;
}

// Nazwy efektu Przyciecie w roznych jezykach Premiere.
var PT_CROP_NAMES = ['Crop', 'Przyci\u0119cie', 'Kadrowanie', 'Przytnij', 'Rogner', 'Zuschneiden', 'Recortar'];

function ptCropComp(clip) {
    var i, c, mn, dn, k;
    for (i = 0; i < clip.components.numItems; i++) {
        c = clip.components[i];
        mn = ''; dn = '';
        try { mn = String(c.matchName); } catch (e) {}
        try { dn = String(c.displayName); } catch (e) {}
        if (/crop/i.test(mn)) return c;
        for (k = 0; k < PT_CROP_NAMES.length; k++) if (dn === PT_CROP_NAMES[k]) return c;
    }
    return null;
}

// Indeks toru wideo, na ktorym lezy klip o danym id. -1 = nie ma.
function ptClipTrack(seq, id) {
    var t, i, tr;
    for (t = 0; t < seq.videoTracks.numTracks; t++) {
        tr = seq.videoTracks[t];
        for (i = 0; i < tr.clips.numItems; i++) if (ptClipId(tr.clips[i]) === id) return t;
    }
    return -1;
}

// Ten sam klip w QE: tor po indeksie, klip po poczatku (QE liczy tez puste miejsca).
function ptQeItem(t, clip, tol) {
    var tr = qe.project.getActiveSequence().getVideoTrackAt(t), st = ptTicks(clip.start);
    var sec = st / PT_TICKS_PER_SEC, i, it, v;
    for (i = 0; i < tr.numItems; i++) {
        it = tr.getItemAt(i);
        if (!it || String(it.type) === 'Empty') continue;
        v = NaN;
        try { v = Number(it.start.ticks); } catch (e) {}
        if (isFinite(v) && Math.abs(v - st) <= tol) return it;
        if (!isFinite(v)) {
            try { v = Number(it.start.secs); } catch (e) {}
            if (isFinite(v) && Math.abs(v - sec) <= tol / PT_TICKS_PER_SEC) return it;
        }
    }
    return null;
}

function ptCropEffect() {
    var i, e;
    for (i = 0; i < PT_CROP_NAMES.length; i++) {
        e = null;
        try { e = qe.project.getVideoEffectByName(PT_CROP_NAMES[i]); } catch (x) {}
        if (e) return e;
    }
    throw 'nie znaleziono efektu Przyciecie (szukane: ' + PT_CROP_NAMES.join(', ') + ')';
}

/* Przyciecie: 0 Lewo, 1 Gora, 2 Prawo, 3 Dol, w % zrodla.
   crop = null: istniejace Przyciecie wyzerowane (uklad liczony bez kadrowania).
   Klip szukany po id za kazdym razem - po dodaniu efektu stary obiekt
   nie widzi nowego komponentu. */
function ptSetCrop(seq, id, crop, tol) {
    var clip = ptFindClip(seq, id), comp, pr, vals, k, v, t, qi, out = { notes: [] }, any = false;
    if (!clip) throw 'nie ma go juz na osi';
    comp = ptCropComp(clip);
    if (!crop) {
        if (!comp) return null;
        pr = comp.properties;
        for (k = 0; k < 4 && k < pr.numItems; k++) {
            if (ptNum(ptVal(pr[k])) && ptVal(pr[k]) !== 0) any = true;
        }
        if (!any) return null;
        for (k = 0; k < 4; k++) {
            if (ptKeyed(pr[k])) throw 'Przyciecie ma keyframe\'y - wylacz je albo wlacz Kadruj';
        }
        for (k = 0; k < 4; k++) pr[k].setValue(0, true);
        out.notes.push('wyzerowano Przyciecie (Kadruj wylaczone)');
        return out;
    }
    if (!comp) {
        t = ptClipTrack(seq, id);
        if (t < 0) throw 'nie ma go juz na osi';
        app.enableQE();
        qi = ptQeItem(t, clip, tol);
        if (!qi) throw 'QE nie znalazl klipu na torze V' + (t + 1);
        qi.addVideoEffect(ptCropEffect());
        clip = ptFindClip(seq, id);
        comp = clip && ptCropComp(clip);
        if (!comp) throw 'Przyciecie nie zostalo dodane';
        out.added = true;
    }
    pr = comp.properties;
    if (pr.numItems < 4) throw 'nieznany uklad Przyciecia (' + pr.numItems + ' wlasciwosci)';
    out.names = [];
    for (k = 0; k < 4; k++) {
        try { out.names.push(String(pr[k].displayName)); } catch (e) { out.names.push('?'); }
        if (!ptNum(ptVal(pr[k]))) throw 'nieznany format Przyciecia: ' + ptStr(ptVal(pr[k]));
        if (ptKeyed(pr[k])) throw 'Przyciecie ma keyframe\'y - pominiety';
    }
    vals = [crop.l, crop.t, crop.r, crop.b];
    out.after = [];
    for (k = 0; k < 4; k++) {
        pr[k].setValue(vals[k], true);
        v = ptVal(pr[k]);
        out.after.push(v);
        if (!ptNum(v) || Math.abs(v - vals[k]) > 0.01) {
            out.notes.push('Przyciecie ' + out.names[k] + ' po zapisie: ' + v + ', oczekiwano ' + vals[k]);
        }
    }
    return out;
}

/* Uklad z osi: Ruch i Przyciecie zaznaczonego klipu tak, jak je widac.
   Surowe wartosci - jednostki (px / znormalizowane) rozpoznaje panel
   (Grid.fromPose). Parametr z keyframe'ami: wartosc z playheada. */
function ptGridPose(clip, at, notes) {
    var val = function (p, name) {
        var v = null;
        if (ptKeyed(p)) {
            try { v = p.getValueAtTime(at); } catch (e) {}
            notes.push(name + ' ma keyframe\'y - wzieta wartosc z playheada');
        }
        return v === null || v === undefined ? ptVal(p) : v;
    };
    var pr = ptMotion(clip).properties, pos = val(pr[0], 'Pozycja'), sc = val(pr[1], 'Skala');
    var out = { pos: pos, scale: sc, scaleW: null, anchor: null, rot: 0, crop: null }, comp, cp, k, v;
    if (!pos || !ptNum(pos[0]) || !ptNum(pos[1])) throw 'nieznany format Pozycji: ' + ptStr(pos);
    if (!ptNum(sc)) throw 'nieznany format Skali: ' + ptStr(sc);
    if (pr.numItems > 3 && ptVal(pr[3]) === false && ptNum(ptVal(pr[2]))) out.scaleW = val(pr[2], 'Szerokosc skali');
    if (pr.numItems > 4 && ptNum(ptVal(pr[4]))) out.rot = val(pr[4], 'Obrot');
    if (pr.numItems > 5) {
        v = ptVal(pr[5]);
        if (v && ptNum(v[0]) && ptNum(v[1])) out.anchor = [v[0], v[1]];
    }
    comp = ptCropComp(clip);
    if (comp && comp.properties.numItems >= 4) {
        cp = [];
        for (k = 0; k < 4; k++) {
            v = val(comp.properties[k], 'Przyciecie');
            cp.push(ptNum(v) ? v : 0);
        }
        out.crop = cp;
    }
    return out;
}

function ptGridLayout() {
    try {
        var seq = ptSeq(), sel = null, out = [], at = null, i, c, e;
        try { sel = seq.getSelection(); } catch (x) {}
        try { at = seq.getPlayerPosition(); } catch (x) {}
        for (i = 0; sel && i < sel.length; i++) {
            c = sel[i];
            if (!c || String(c.mediaType) !== 'Video') continue;
            e = ptGridEntry({ id: ptClipId(c), name: String(c.name), start: ptSecOf(c.start), notes: [] },
                            c.projectItem);
            try { e.pose = ptGridPose(c, at, e.notes); } catch (x) { e.error = String(x); }
            out.push(e);
        }
        return ptStr({ ok: true, frame: ptGridFrame(seq), clips: out });
    } catch (e) { return ptFail(e); }
}

/* plan = { frame: {w,h}, stillSec, crop: bool,
           items: [{ clip: id | path, name, w, h, x, y, scale, crop: {l,t,r,b} | null }] }
   x, y = srodek w px sekwencji. Pliki trafiaja od playheada, kazdy na swoj tor.
   Blad jednego elementu nie zatrzymuje reszty. */
function ptGridApply(planJson) {
    try {
        var plan = eval('(' + planJson + ')');   // dane z naszego panelu
        var seq = ptSeq(), frame = ptGridFrame(seq);
        if (plan.frame.w !== frame.w || plan.frame.h !== frame.h) {
            throw 'Sekwencja ma teraz ' + frame.w + 'x' + frame.h + ', uklad liczony dla ' +
                  plan.frame.w + 'x' + plan.frame.h + '. Wejdz na ekran Grid ponownie.';
        }
        var stillSec = Number(plan.stillSec) > 0 ? Number(plan.stillSec) : PT_STILL_SEC;
        var tol = (Number(seq.timebase) || PT_TICKS_PER_SEC / 30) / 2;
        var at = ptTicks(seq.getPlayerPosition());
        var byId = ptSelectedById(seq), found = [], done = [], warnings = [];
        var bin = null, i, it, clip, r, entry;

        for (i = 0; i < plan.items.length; i++) {
            it = plan.items[i];
            found[i] = it.clip ? (byId[it.clip] || ptFindClip(seq, it.clip)) : null;
        }

        for (i = 0; i < plan.items.length; i++) {
            it = plan.items[i];
            entry = { n: i + 1, name: it.name, ok: false };
            try {
                if (it.path) {
                    bin = bin || ptImportBin();
                    r = ptPlaceFile(seq, bin, it.path, at, stillSec, tol, warnings);
                    clip = r.clip;
                    entry.placed = true;
                    entry.track = r.track;
                    entry.sec = r.sec;
                } else {
                    clip = found[i];
                    if (!clip) throw 'nie ma go juz na osi';
                }
                entry.id = ptClipId(clip);
                entry.motion = ptSetMotion(clip, it, frame);
                try { entry.crop = ptSetCrop(seq, entry.id, plan.crop ? it.crop : null, tol); }
                catch (e) { throw 'Przyciecie: ' + e; }
                entry.ok = true;
            } catch (e) { entry.error = String(e); }
            done.push(entry);
        }
        return ptStr({ ok: true, items: done, warnings: warnings });
    } catch (e) { return ptFail(e); }
}

/* ---------------- Napisy ----------------
   Panel eksportuje dzwiek sekwencji, wysyla go do Groq i sklada SRT
   (js/subs.js). Tu tylko to, czego panel sam nie zrobi: dane sekwencji,
   eksport audio presetem Premiere i import SRT na nowa sciezke napisow. */

// Presety audio, ktore Premiere ma u siebie. Kolejnosc = preferencja.
var PT_SUBS_PRESETS = ['WAV_Mono_16bit_16kHz.epr', 'RawPCM_mono_16khz_nometadata.epr',
                       'Wave48mono16.epr', 'AIFF48mono16.epr'];

// Folder z presetami wewnatrz paczki Premiere. Sciezka liczona, nie wpisana.
function ptPresetDir() {
    var roots = [], i, j, f, sub = ['/Contents/Settings/EncoderPresets', '/Settings/EncoderPresets'];
    try { if (Folder.appPackage) roots.push(Folder.appPackage.fsName); } catch (e) {}
    try { if (app.path) roots.push(String(app.path)); } catch (e) {}
    try { if (app.path) roots.push(new Folder(String(app.path)).parent.fsName); } catch (e) {}
    for (i = 0; i < roots.length; i++) {
        for (j = 0; j < sub.length; j++) {
            f = new Folder(roots[i] + sub[j]);
            if (f.exists) return f;
        }
    }
    throw 'Nie znalazlem presetow eksportu w paczce Premiere.';
}

function ptSubsPreset() {
    var dir = ptPresetDir(), i, f, list;
    for (i = 0; i < PT_SUBS_PRESETS.length; i++) {
        f = new File(dir.fsName + '/' + PT_SUBS_PRESETS[i]);
        if (f.exists) return f.fsName;
    }
    // Zapas: cokolwiek mono z tego folderu.
    list = dir.getFiles(function (x) { return x instanceof File && /mono.*\.epr$/i.test(x.name); });
    if (list && list.length) return list[0].fsName;
    throw 'Brak presetu audio w ' + dir.fsName;
}

/* Punkty In/Out sekwencji w sekundach. Premiere zwraca je roznie zaleznie
   od wersji, wiec probujemy Time, potem liczbe. Brak zakresu = cala
   sekwencja, i wtedy offset napisow wynosi 0. */
function ptSeqMarks(seq) {
    var a = null, b = null, end = 0;
    try { end = Number(seq.end) / PT_TICKS_PER_SEC; } catch (e) {}
    try { a = Number(seq.getInPointAsTime().ticks) / PT_TICKS_PER_SEC; } catch (e) {}
    try { b = Number(seq.getOutPointAsTime().ticks) / PT_TICKS_PER_SEC; } catch (e) {}
    if (a === null || !isFinite(a)) { try { a = Number(seq.getInPoint()); } catch (e) { a = null; } }
    if (b === null || !isFinite(b)) { try { b = Number(seq.getOutPoint()); } catch (e) { b = null; } }
    if (!isFinite(a)) a = null;
    if (!isFinite(b)) b = null;
    return { a: a, b: b, end: end };
}

function ptSubsRange(seq) {
    var m = ptSeqMarks(seq), a = m.a, b = m.b, end = m.end;
    var has = a !== null && b !== null && b - a > 0.05 && !(a <= 0.001 && b >= end - 0.5);
    return { hasInOut: has, inSec: has ? a : 0, outSec: has ? b : end, end: end };
}

// Separator sciezki tego systemu. Premiere na Windowsie nie zawsze
// przyjmie ukosnik w przod, wiec do jego wlasnych API skladamy natywnie.
function ptSep() {
    return String(Folder.fs) === 'Windows' ? '\\' : '/';
}

function ptProjectDir() {
    var p = app.project ? String(app.project.path) : '';
    if (!p || !/\.prproj$/i.test(p)) return null;
    return new File(p).parent.fsName;
}

function ptSubsInfo() {
    try {
        var seq = ptSeq(), r = ptSubsRange(seq), fd = ptFrameDur(seq);
        return ptStr({ ok: true, seq: String(seq.name), fps: fd ? 1 / fd : null,
                       hasInOut: r.hasInOut, inSec: r.inSec, outSec: r.outSec, end: r.end,
                       projectDir: ptProjectDir(), tempDir: Folder.temp.fsName });
    } catch (e) { return ptFail(e); }
}

/* Eksport dzwieku sekwencji do pliku WAV 16 kHz mono. Premiere renderuje
   asynchronicznie - tu tylko start, na plik czeka panel (sprawdza rozmiar).
   workAreaType: 0 = cala sekwencja, 1 = od In do Out. */
function ptSubsExportAudio(useInOut) {
    try {
        var seq = ptSeq(), r = ptSubsRange(seq), want = !!useInOut && r.hasInOut;
        var preset = ptSubsPreset(), wa = want ? 1 : 0, res = null, method = null, errs = [];
        var out = Folder.temp.fsName + ptSep() + 'prtoolkit-subs-' + (new Date()).getTime() + '.wav';
        var f = new File(out);
        if (f.exists && !f.remove()) throw 'Nie moge nadpisac pliku: ' + out;

        try {
            res = seq.exportAsMediaDirect(out, preset, wa);
            method = 'exportAsMediaDirect';
        } catch (e) { errs.push('exportAsMediaDirect: ' + e); }

        if (!method) {
            try {
                if (app.encoder.launchEncoder) app.encoder.launchEncoder();
                res = app.encoder.encodeSequence(seq, out, preset, wa, 0);
                method = 'encodeSequence';
            } catch (e2) { errs.push('encodeSequence: ' + e2); }
        }
        if (!method) throw 'Nie udalo sie uruchomic eksportu. ' + errs.join(' | ');

        return ptStr({ ok: true, path: out, preset: preset, method: method, result: String(res),
                       inOut: want, offset: want ? r.inSec : 0,
                       seconds: (want ? r.outSec - r.inSec : r.end), notes: errs });
    } catch (e) { return ptFail(e); }
}

/* Nowa sciezka napisow z zaimportowanego SRT. Nazwa metody i liczba
   argumentow roznia sie miedzy wersjami - probujemy po kolei. */
function ptCaptionTrack(seq, item, startTicks) {
    var tries = [
        ['createCaptionTrack(item, start)', function () { return seq.createCaptionTrack(item, startTicks); }],
        ['createCaptionTrack(item, start, 0)', function () { return seq.createCaptionTrack(item, startTicks, 0); }],
        ['createCaptionTrack(item)', function () { return seq.createCaptionTrack(item); }]
    ], i, r, errs = [];
    for (i = 0; i < tries.length; i++) {
        try {
            r = tries[i][1]();
            if (r === false) { errs.push(tries[i][0] + ': false'); continue; }
            return { ok: true, how: tries[i][0], result: String(r), notes: errs };
        } catch (e) { errs.push(tries[i][0] + ': ' + e); }
    }
    return { ok: false, notes: errs };
}

/* Import SRT i wstawienie go na nowa sciezke napisow. Czasy w pliku sa juz
   liczone od poczatku sekwencji, wiec sciezka zaczyna sie w zerze.
   Gdy API napisow nie zadziala, plik i tak zostaje w binie - do recznego
   przeciagniecia. */
function ptSubsImport(srtPath) {
    try {
        var seq = ptSeq(), bin = ptImportBin(), item, track;
        if (!new File(srtPath).exists) throw 'Nie ma pliku SRT: ' + srtPath;
        item = ptImportOne(bin, srtPath);
        track = ptCaptionTrack(seq, item, '0');
        return ptStr({ ok: true, name: String(item.name), bin: PT_IMPORT_NAME,
                       track: track.ok, how: track.how || null, notes: track.notes });
    } catch (e) { return ptFail(e); }
}

/* ---------------- Napisy jako grafika .mogrt ----------------
   Jeden klip szablonu na napis: importMGT w punkcie, tekst do pierwszego
   pola tekstowego szablonu (albo pola o podanej nazwie), koniec klipu na
   koniec napisu. Wyglad i animacja (pop, podswietlenie) siedza w szablonie.
   Panel wysyla porcje po kilkadziesiat napisow - petla jest tutaj.
   Wszystko sprawdzane po skutku: klip na torze, tekst odczytany, koniec. */

var PT_MGT_END = null;       // postac czasu, ktora przeszla przy ustawianiu konca

// Tekst w JSON-ie szablonu: cudzyslow, backslash, nowa linia jako \r.
function ptMgtEsc(t) {
    return String(t).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r\n|\r|\n/g, '\\r');
}

// Pola tekstowe szablonu: te, ktorych wartosc jest napisem.
function ptMgtTexts(comp) {
    var out = [], props, i, p, v;
    if (!comp) return out;
    props = comp.properties;
    for (i = 0; i < props.numItems; i++) {
        p = props[i];
        try { v = p.getValue(); } catch (e) { continue; }
        if (typeof v === 'string') out.push(p);
    }
    return out;
}

function ptMgtParam(clip, want) {
    var comp = null, list, i;
    try { comp = clip.getMGTComponent(); } catch (e) {}
    list = ptMgtTexts(comp);
    if (!list.length) return null;
    if (!want) return list[0];
    for (i = 0; i < list.length; i++) if (String(list[i].displayName) === want) return list[i];
    return null;
}

/* Szablon z Premiere trzyma tekst w JSON-ie ({"textEditValue": "..."}),
   szablon z After Effects czesto jako goly napis. Podmieniamy tylko tekst,
   styl w JSON-ie zostaje. Udane = odczyt zawiera nowy tekst. */
function ptMgtSetText(p, text) {
    var v = String(p.getValue()), esc = ptMgtEsc(text), nv, back;
    if (/"textEditValue"\s*:\s*"/.test(v)) {
        nv = v.replace(/("textEditValue"\s*:\s*")(?:[^"\\]|\\.)*(")/, function (m, a, b) { return a + esc + b; });
        p.setValue(nv, true);
        back = String(p.getValue());
        return back.indexOf('"' + esc + '"') >= 0;
    }
    nv = String(text).replace(/\r\n|\n/g, '\r');
    p.setValue(nv, true);
    return String(p.getValue()) === nv;
}

function ptMgtEndForms(sec) {
    return [['time', function () { var t = new Time(); t.seconds = sec; return t; }],
            ['ticks', function () { return String(Math.round(sec * PT_TICKS_PER_SEC)); }],
            ['secs', function () { return sec; }]];
}

// Koniec klipu na "sec". Sprawdzone odczytem, dobra postac idzie pierwsza.
function ptMgtSetEnd(clip, sec, tol) {
    var forms = ptMgtEndForms(sec), i, f, list = [];
    for (i = 0; i < forms.length; i++) if (forms[i][0] === PT_MGT_END) list.push(forms[i]);
    for (i = 0; i < forms.length; i++) if (forms[i][0] !== PT_MGT_END) list.push(forms[i]);
    for (i = 0; i < list.length; i++) {
        f = list[i];
        try { clip.end = f[1](); } catch (e) { continue; }
        if (Math.abs(ptTicks(clip.end) / PT_TICKS_PER_SEC - sec) <= tol) { PT_MGT_END = f[0]; return true; }
    }
    return false;
}

// Klip zaczynajacy sie w "at" (ticki) - gdy importMGT nic nie zwrocil.
function ptMgtAt(track, at, tol) {
    var i, c;
    for (i = 0; i < track.clips.numItems; i++) {
        c = track.clips[i];
        if (Math.abs(ptTicks(c.start) - at) <= tol) return c;
    }
    return null;
}

/* Tor na napisy: wolny w [from, to) i nad kazdym torem z materialem
   w tym zakresie. Brak takiego = nowy tor na gorze. */
function ptMgtTrack(seq, from, to) {
    var n = seq.videoTracks.numTracks, top = -1, i;
    for (i = 0; i < n; i++) if (!ptTrackFree(seq.videoTracks[i], from, to)) top = i;
    for (i = top + 1; i < n; i++) {
        if (ptTrackFree(seq.videoTracks[i], from, to) && !ptCutLocked(seq.videoTracks[i])) return { idx: i, added: false };
    }
    return { idx: ptAddTopTrack(seq), added: true };
}

/* job = { path, track: -1 (sam wybierz) | indeks od 0, param: '' | nazwa pola,
           from, to (sekundy, caly zakres napisow - do wyboru toru),
           items: [{ s, e, t }] } */
function ptSubsMogrt(jobJson) {
    try {
        var job = eval('(' + jobJson + ')');     // dane z naszego panelu
        var seq = ptSeq(), fd = ptFrameDur(seq), frame = (fd || 1 / 60) * PT_TICKS_PER_SEC, tol = frame / 2;
        var out = { ok: true, placed: 0, texts: 0, ends: 0, errors: [], track: job.track, added: false, fields: null, endHow: null };
        var tr, track, i, it, at, clip, p, list, k;
        if (!new File(job.path).exists) throw 'Nie ma pliku szablonu: ' + job.path;
        if (job.track < 0) {
            tr = ptMgtTrack(seq, job.from * PT_TICKS_PER_SEC, job.to * PT_TICKS_PER_SEC);
            out.track = tr.idx; out.added = tr.added;
        }
        if (!(out.track >= 0 && out.track < seq.videoTracks.numTracks)) throw 'Nie ma toru V' + (out.track + 1) + '.';
        track = seq.videoTracks[out.track];
        if (ptCutLocked(track)) throw 'Tor V' + (out.track + 1) + ' jest zablokowany.';

        for (i = 0; i < job.items.length; i++) {
            it = job.items[i];
            at = Math.round(it.s * PT_TICKS_PER_SEC);
            clip = null;
            try { clip = seq.importMGT(job.path, String(at), out.track, 0); }
            catch (e) { if (!out.placed && i === 0) throw 'importMGT: ' + e; if (out.errors.length < 20) out.errors.push(it.s.toFixed(2) + ' s: importMGT ' + e); }
            if (!clip || typeof clip.getMGTComponent !== 'function' || Math.abs(ptTicks(clip.start) - at) > tol) clip = ptMgtAt(track, at, tol);
            if (!clip) { if (out.errors.length < 20) out.errors.push(it.s.toFixed(2) + ' s: szablon nie wszedl na tor'); continue; }
            out.placed++;
            if (out.fields === null) {
                // Nazwy pol z pierwszego klipu - do diagnostyki i do wyboru w panelu.
                out.fields = [];
                try {
                    list = ptMgtTexts(clip.getMGTComponent());
                    for (k = 0; k < list.length; k++) out.fields.push(String(list[k].displayName));
                } catch (e) {}
                if (!out.fields.length) throw 'Szablon nie ma pola tekstowego, ktore da sie ustawic z panelu.';
            }
            p = ptMgtParam(clip, job.param);
            if (!p) throw 'Szablon nie ma pola "' + job.param + '". Pola: ' + out.fields.join(', ');
            try { if (ptMgtSetText(p, it.t)) out.texts++; else if (out.errors.length < 20) out.errors.push(it.s.toFixed(2) + ' s: tekst nie przyjety'); }
            catch (e) { if (out.errors.length < 20) out.errors.push(it.s.toFixed(2) + ' s: tekst ' + e); }
            if (ptMgtSetEnd(clip, it.e, tol / PT_TICKS_PER_SEC)) out.ends++;
            else if (out.errors.length < 20) out.errors.push(it.s.toFixed(2) + ' s: nie da sie ustawic konca');
        }
        out.endHow = PT_MGT_END;
        return ptStr(out);
    } catch (e) { return ptFail(e); }
}

/* ---------------- Auto-cut ----------------
   Panel wykrywa cisze w eksportowanym dzwieku (ffmpeg silencedetect)
   i przysyla tu gotowa liste zakresow do wyciecia z osi. Tu dzieje sie
   tylko ciecie: razor na granicach, usuniecie tego, co w srodku,
   przesuniecie reszty w lewo.

   Jedno wywolanie robi wszystko. Kazde wywolanie ExtendScript blokuje
   Premiere, wiec petla musi siedziec po tej stronie, nie w panelu. */

// Wszystkie tory sekwencji w jednej liscie, z indeksem i rodzajem.
function ptCutTracks(seq) {
    var out = [], i;
    for (i = 0; i < seq.videoTracks.numTracks; i++) {
        out.push({ kind: 'V', idx: i, track: seq.videoTracks[i] });
    }
    for (i = 0; i < seq.audioTracks.numTracks; i++) {
        out.push({ kind: 'A', idx: i, track: seq.audioTracks[i] });
    }
    return out;
}

function ptCutLocked(track) {
    try { return !!track.isLocked(); } catch (e) {}
    try { return !!track.locked; } catch (e) {}
    return false;
}

// Ten sam tor w QE - tylko tam jest razor.
function ptCutQeTrack(t) {
    var qs = qe.project.getActiveSequence();
    return t.kind === 'V' ? qs.getVideoTrackAt(t.idx) : qs.getAudioTrackAt(t.idx);
}

function ptTicksOf(t) { try { return Number(t.ticks); } catch (e) { return NaN; } }

// Rowne z dokladnoscia do milisekundy - ptTimeOf zaokragla, wiec tyle wystarczy.
function ptCutSame(a, b) { return isFinite(a) && Math.abs(a - b) <= PT_TICKS_PER_SEC / 1000; }

// Timecode HH:MM:SS:FF - jedna z postaci czasu, ktora razor moze przyjac.
function ptCutTc(secs, fps) {
    if (!(fps > 0) || !(secs >= 0)) return null;
    var r = Math.round(fps), f = Math.round(secs * fps), ff = f % r, s = Math.floor(f / r);
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return p(Math.floor(s / 3600)) + ':' + p(Math.floor(s / 60) % 60) + ':' + p(s % 60) + ':' + p(ff);
}

/* WAZNE dla calego tego bloku: ExtendScript w Premiere nie rzuca wyjatku,
   gdy poda mu sie zle zbudowany argument - po prostu nic sie nie dzieje.
   Dlatego kazda proba jest sprawdzana PO SKUTKU (liczba klipow na torze,
   pozycja klipu), a nie po tym, ze nie bylo bledu. Pierwsza postac, ktora
   naprawde zadziala, zostaje zapamietana i idzie pierwsza przy nastepnych. */

var PT_CUT_RAZOR = null;

function ptCutForms(ticks, fps, zeroSec) {
    var secs = ticks / PT_TICKS_PER_SEC;
    // 'secs' pierwsza, bo to ona przeszla w prawdziwym Premiere 2026 (macOS).
    return [['secs', String(secs)],
            ['ticks', String(Math.round(ticks))],
            ['tc', ptCutTc(secs, fps)],
            ['tc0', zeroSec ? ptCutTc(secs + zeroSec, fps) : null]];
}

// Sprawdzona postac idzie pierwsza, reszta zostaje jako zapas.
function ptCutOrder(forms, first) {
    var out = [], i;
    for (i = 0; i < forms.length; i++) if (forms[i][0] === first) out.push(forms[i]);
    for (i = 0; i < forms.length; i++) if (forms[i][0] !== first) out.push(forms[i]);
    return out;
}

/* Ciecie jednego toru w jednym punkcie. Udalo sie = tor ma o klip wiecej
   ORAZ powstala granica klipu w tym punkcie. Sam wzrost licznika nie
   wystarcza: postac czasu, ktorej Premiere nie czyta po naszemu, moze pociac
   gdzie indziej i tez podniesie licznik. Zwraca nazwe postaci; z '!' z przodu,
   gdy pociol, ale nie tam gdzie kazalismy. */
/* Postacie, ktore pociely w zlym miejscu (np. "12.5" czytane z przecinkiem
   jako separatorem na Windowsie z polskimi ustawieniami). Nie proba ich drugi raz. */
var PT_CUT_BAD = {};

/* Zle miejsce ciecia nie przerywa: dodatkowa granica klipu bez dziury nic
   nie psuje (usuwanie idzie po srodku klipu, przesuwanie po poczatku),
   wiec probujemy kolejnej postaci. '!' tylko wtedy, gdy zadna nie trafila. */
function ptCutRazor(track, qeTrack, ticks, fps, zeroSec, tol) {
    var forms = ptCutForms(ticks, fps, zeroSec), i, before, wrong = null;
    if (PT_CUT_RAZOR) forms = ptCutOrder(forms, PT_CUT_RAZOR);
    for (i = 0; i < forms.length; i++) {
        if (forms[i][1] === null || PT_CUT_BAD[forms[i][0]]) continue;
        before = track.clips.numItems;
        try { qeTrack.razor(forms[i][1]); } catch (e) { continue; }
        if (track.clips.numItems <= before) continue;
        if (ptCutEdgeAt(ptCutItems(track), ticks, tol)) {
            PT_CUT_RAZOR = forms[i][0];
            return forms[i][0];
        }
        if (forms[i][0] !== PT_CUT_RAZOR) PT_CUT_BAD[forms[i][0]] = true;
        wrong = forms[i][0];
    }
    return wrong ? '!' + wrong : null;
}

// Czas przyklejony do najblizszej granicy klatki.
function ptCutSnap(ticks, fd) {
    if (!(fd > 0)) return ticks;
    var step = fd * PT_TICKS_PER_SEC;
    return Math.round(ticks / step) * step;
}

/* Czy na torze jest granica klipu w tym punkcie - dowod, ze razor ciol TAM,
   gdzie kazalismy. Premiere klei ciecie do kratki klatek, wiec tolerancja
   liczona jest w klatkach, nie w tickach. */
function ptCutEdgeAt(items, ticks, tol) {
    var i;
    for (i = 0; i < items.length; i++) {
        if (Math.abs(items[i].start - ticks) <= tol) return true;
        if (Math.abs(items[i].end - ticks) <= tol) return true;
    }
    return false;
}

/* Czy SRODEK klipu lezy w wycinanym zakresie. Srodek, nie brzegi: razor klei
   sie do kratki klatek, wiec brzeg klipu i brzeg zakresu nie musza sie zgadzac
   co do ticka. Poprzednia wersja wymagala zawierania z zapasem pol klatki i
   dlatego w prawdziwym Premiere nie zakwalifikowala ani jednego klipu. */
function ptCutMidIn(rec, cuts) {
    var mid = (rec.start + rec.end) / 2, i;
    for (i = 0; i < cuts.length; i++) {
        if (mid > cuts[i].start && mid < cuts[i].end) return i;
    }
    return -1;
}

// Klipy toru jako zwykle liczby. Puste miejsca pomijamy.
function ptCutItems(track) {
    var out = [], i, c, a, b;
    for (i = 0; i < track.clips.numItems; i++) {
        c = track.clips[i];
        if (!c) continue;
        a = ptTicksOf(c.start); b = ptTicksOf(c.end);
        if (!isFinite(a) || !isFinite(b) || b <= a) continue;
        out.push({ clip: c, start: a, end: b });
    }
    out.sort(function (x, y) { return x.start - y.start; });
    return out;
}

// Czy punkt lezy w srodku ktoregos klipu - tylko tam razor ma co ciac.
function ptCutInside(items, ticks, pad) {
    var i;
    for (i = 0; i < items.length; i++) {
        if (ticks > items[i].start + pad && ticks < items[i].end - pad) return true;
    }
    return false;
}

/* Usuniecie klipu. Ripple robimy sami - wbudowany przesunalby tylko swoj
   tor i obraz rozjechalby sie z dzwiekiem. */
function ptCutRemove(track, rec) {
    var forms = [['remove(false,false)', function (c) { c.remove(false, false); }],
                 ['remove(0,0)', function (c) { c.remove(0, 0); }],
                 ['remove()', function (c) { c.remove(); }]], i, before;
    for (i = 0; i < forms.length; i++) {
        before = track.clips.numItems;
        try { forms[i][1](rec.clip); } catch (e) { continue; }
        if (track.clips.numItems < before) return forms[i][0];
    }
    return null;
}

/* Przesuniecie klipu w lewo o delta tickow. Zwraca nazwe postaci, ktora
   zadzialala; z dopiskiem, gdy klip przy okazji zmienil dlugosc. */
function ptCutShift(rec, delta) {
    if (delta <= 0) return 'zero';
    var want = rec.start - delta, len = rec.end - rec.start, i, now, forms;
    forms = [['move(Time)', function () { rec.clip.move(ptTimeOf(-delta)); }],
             ['start/end=', function () {
                 rec.clip.start = ptTimeOf(want);
                 rec.clip.end = ptTimeOf(want + len);
             }]];
    for (i = 0; i < forms.length; i++) {
        try { forms[i][1](); } catch (e) { continue; }
        now = ptTicksOf(rec.clip.start);
        if (!ptCutSame(now, want)) continue;
        if (!ptCutSame(ptTicksOf(rec.clip.end) - now, len)) return forms[i][0] + ' (dlugosc sie zmienila)';
        return forms[i][0];
    }
    return null;
}

// Ile ciec konczy sie przed tym punktem - o tyle klip jedzie w lewo.
function ptCutShiftAt(cuts, ticks) {
    var sum = 0, i;
    for (i = 0; i < cuts.length; i++) {
        if (cuts[i].end <= ticks) sum += cuts[i].end - cuts[i].start;
        else break;
    }
    return sum;
}

// Tory do wyboru w panelu: numer od 1, nazwa, liczba klipow, wyciszony.
function ptTrackList(list) {
    var out = [], i, tr, nm, n, m;
    for (i = 0; i < list.numTracks; i++) {
        tr = list[i];
        nm = ''; n = 0; m = false;
        try { nm = String(tr.name); } catch (e) {}
        try { n = tr.clips.numItems; } catch (e) {}
        try { m = !!tr.isMuted(); } catch (e) {}
        out.push({ n: i + 1, name: nm, clips: n, muted: m });
    }
    return out;
}

function ptAutoCutInfo() {
    try {
        var seq = ptSeq(), r = ptSubsRange(seq), fd = ptFrameDur(seq), t = ptCutTracks(seq);
        var i, locked = 0, items = 0;
        for (i = 0; i < t.length; i++) {
            if (ptCutLocked(t[i].track)) locked++;
            try { items += t[i].track.clips.numItems; } catch (e) {}
        }
        return ptStr({ ok: true, seq: String(seq.name), fps: fd ? 1 / fd : null,
                       hasInOut: r.hasInOut, inSec: r.inSec, outSec: r.outSec, end: r.end,
                       video: seq.videoTracks.numTracks, audio: seq.audioTracks.numTracks,
                       audioTracks: ptTrackList(seq.audioTracks), videoTracks: ptTrackList(seq.videoTracks),
                       locked: locked, items: items, tempDir: Folder.temp.fsName });
    } catch (e) { return ptFail(e); }
}

/* Szybka droga Auto-cut: zamiast renderowac mixdown w Premiere, panel
   czyta dzwiek wprost z plikow klipow audio (ffmpeg, bez dekodowania
   obrazu - 10 min nagrania w ok. 1 s). Tu tylko lista: plik, miejsce na
   osi, punkt wejscia w pliku i predkosc. Pomijane: tory wyciszone i klipy
   wylaczone. Klip bez pliku (zagniezdzona sekwencja, grafika) trafia do
   bad - panel wraca wtedy do eksportu z Premiere. */
function ptAutoCutSources(useInOut, withMuted) {
    try {
        var seq = ptSeq(), r = ptSubsRange(seq), want = !!useInOut && r.hasInOut;
        var a = want ? r.inSec : 0, b = want ? r.outSec : r.end, out = [], bad = [], muted = 0;
        var t, i, tr, c, pi, path, st, en, sp, name, off, no = function (why) { bad.push({ name: name, track: t + 1, why: why }); };
        for (t = 0; t < seq.audioTracks.numTracks; t++) {
            tr = seq.audioTracks[t];
            off = false;
            try { off = !!tr.isMuted(); } catch (e) {}
            if (off && !withMuted) { muted++; continue; }
            for (i = 0; i < tr.clips.numItems; i++) {
                c = tr.clips[i];
                st = ptSecOf(c.start);
                en = ptSecOf(c.end);
                if (en <= a || st >= b) continue;
                try { if (c.disabled) continue; } catch (e) {}
                name = '';
                try { name = String(c.name); } catch (e) {}
                pi = null; path = '';
                try { pi = c.projectItem; } catch (e) {}
                try { if (pi && pi.isSequence && pi.isSequence()) { no('sekwencja'); continue; } } catch (e) {}
                try { path = pi ? String(pi.getMediaPath()) : ''; } catch (e) {}
                if (!path || !(new File(path)).exists) { no(path ? 'brak pliku' : 'bez pliku'); continue; }
                sp = 1;
                try { sp = Number(c.getSpeed()); } catch (e) {}
                try { if (c.isSpeedReversed && c.isSpeedReversed()) { no('odwrocony'); continue; } } catch (e) {}
                if (!(sp > 0)) sp = 1;
                out.push({ path: path, name: name, track: t + 1, start: st, end: en,
                           inPoint: ptSecOf(c.inPoint), speed: sp });
            }
        }
        return ptStr({ ok: true, from: a, to: b, clips: out, bad: bad, mutedTracks: muted });
    } catch (e) { return ptFail(e); }
}

/* Out sekwencji na "sec" - po Auto-cut w zakresie In/Out material w srodku
   skrocil sie, a znacznik zostal w starym miejscu i obejmowalby cudzy
   kawalek. Postac argumentu rozna miedzy wersjami - sprawdzane odczytem. */
function ptSeqSetOut(sec) {
    try {
        var seq = ptSeq(), fd = ptFrameDur(seq), tol = (fd || 1 / 60) / 2 + 1e-6, errs = [], i, m;
        var tries = [
            ['secs', function () { seq.setOutPoint(sec); }],
            ['ticks', function () { seq.setOutPoint(String(Math.round(sec * PT_TICKS_PER_SEC))); }],
            ['time', function () { var t = new Time(); t.seconds = sec; seq.setOutPoint(t); }]
        ];
        for (i = 0; i < tries.length; i++) {
            try { tries[i][1](); } catch (e) { errs.push(tries[i][0] + ': ' + e); continue; }
            m = ptSeqMarks(seq);
            if (m.b !== null && Math.abs(m.b - sec) <= tol) return ptStr({ ok: true, out: m.b, how: tries[i][0] });
            errs.push(tries[i][0] + ': odczyt ' + m.b);
        }
        return ptStr({ ok: false, error: 'Nie udalo sie przesunac Out.', notes: errs });
    } catch (e) { return ptFail(e); }
}

/* ---------------- Podcast ----------------
   Kto mowi, ten w kadrze. Panel liczy ujecia (js/podcast.js), tu:
   1. razor na wszystkich torach wideo z par w kazdej granicy ujecia
      (i na brzegach zakresu In/Out) - ta sama maszyneria co Auto-cut,
      sprawdzana po skutku,
   2. kazdy klip tych torow w zakresie: Enable wlaczony, gdy srodek klipu
      lezy w ujeciu jego toru, wylaczony w pozostalych.
   plan = { from, to, video: [nr toru], segs: [{ start, end, v }] } w sekundach.
   Klipy audio zostaja nietkniete - dzwiek gra caly czas. */
function ptPodcastApply(planJson) {
    try {
        var plan = eval('(' + planJson + ')');   // dane z naszego panelu
        var seq = ptSeq(), fd = ptFrameDur(seq), fps = fd ? 1 / fd : 0, zeroSec = 0;
        var frame = fd ? fd * PT_TICKS_PER_SEC : PT_TICKS_PER_SEC / 60, pad = frame / 2, tol = frame * 1.5;
        var from = ptCutSnap(plan.from * PT_TICKS_PER_SEC, fd), to = ptCutSnap(plan.to * PT_TICKS_PER_SEC, fd);
        var bounds = [], segs = [], notes = [], out = { ok: true, tracks: [], razors: 0, misses: 0, on: 0, off: 0, notes: notes };
        var i, j, k, v, t, qt, items, tk, res, rec, mid, seg, want, got;
        if (!plan.segs || !plan.segs.length) throw 'Brak ujec.';
        try { zeroSec = Number(seq.zeroPoint) / PT_TICKS_PER_SEC; } catch (e) {}
        if (!isFinite(zeroSec)) zeroSec = 0;

        for (i = 0; i < plan.segs.length; i++) {
            segs.push({ start: ptCutSnap(plan.segs[i].start * PT_TICKS_PER_SEC, fd),
                        end: ptCutSnap(plan.segs[i].end * PT_TICKS_PER_SEC, fd), v: plan.segs[i].v });
            if (i > 0) bounds.push(segs[i].start);
        }
        bounds.push(from, to);

        for (i = 0; i < plan.video.length; i++) {
            v = plan.video[i];
            if (!(v >= 1 && v <= seq.videoTracks.numTracks)) throw 'Nie ma toru V' + v + '.';
            if (ptCutLocked(seq.videoTracks[v - 1])) throw 'Tor V' + v + ' jest zablokowany - odblokuj go.';
        }

        app.enableQE();
        // 1. Ciecia. Od konca, jak w Auto-cut.
        bounds.sort(function (x, y) { return y - x; });
        for (i = 0; i < plan.video.length; i++) {
            v = plan.video[i];
            t = { kind: 'V', idx: v - 1, track: seq.videoTracks[v - 1] };
            var rep = { v: v, razors: 0, on: 0, off: 0, clips: 0 };
            out.tracks.push(rep);
            items = ptCutItems(t.track);
            if (!items.length) { notes.push('V' + v + ': pusty tor'); continue; }
            qt = null;
            try { qt = ptCutQeTrack(t); } catch (e) { notes.push('QE V' + v + ': ' + e); }
            if (!qt) continue;
            for (j = 0; j < bounds.length; j++) {
                tk = bounds[j];
                if (j > 0 && ptCutSame(tk, bounds[j - 1])) continue;
                if (!ptCutInside(items, tk, pad)) continue;
                res = ptCutRazor(t.track, qt, tk, fps, zeroSec, tol);
                if (res === null) notes.push('razor V' + v + ' @' + (tk / PT_TICKS_PER_SEC).toFixed(2) + ' nic nie zrobil');
                else if (res.charAt(0) === '!') { out.misses++; notes.push('razor V' + v + ' @' + (tk / PT_TICKS_PER_SEC).toFixed(2) + ' pociol obok'); }
                else { out.razors++; rep.razors++; }
            }
        }
        if (out.misses) {
            out.ok = false;
            out.error = 'Razor pociol nie w tych punktach (' + out.misses + ' razy). Widocznosci nie ruszam - cofnij Cmd+Z.';
            return ptStr(out);
        }

        // 2. Widocznosc. Srodek klipu decyduje (razor klei do klatek).
        for (i = 0; i < out.tracks.length; i++) {
            rep = out.tracks[i];
            items = ptCutItems(seq.videoTracks[rep.v - 1]);
            for (j = 0; j < items.length; j++) {
                rec = items[j];
                mid = (rec.start + rec.end) / 2;
                if (mid < from || mid > to) continue;
                seg = null;
                for (k = 0; k < segs.length; k++) {
                    if (mid >= segs[k].start && mid < segs[k].end) { seg = segs[k]; break; }
                }
                if (!seg) continue;
                want = seg.v !== rep.v;           // true = wylaczony
                rep.clips++;
                try { rec.clip.disabled = want; } catch (e) { notes.push('V' + rep.v + ' disabled: ' + e); }
                got = null;
                try { got = !!rec.clip.disabled; } catch (e) {}
                if (got !== want) {
                    out.ok = false;
                    out.error = 'Premiere nie przyjal wylaczenia klipu (Enable) - ta wersja nie pozwala na to ze skryptu.';
                    notes.push('V' + rep.v + ' @' + (rec.start / PT_TICKS_PER_SEC).toFixed(2) + ': disabled=' + got + ', chcialem ' + want);
                    return ptStr(out);
                }
                if (want) { rep.off++; out.off++; } else { rep.on++; out.on++; }
            }
        }
        return ptStr(out);
    } catch (e) { return ptFail(e); }
}

/* Co w tej wersji Premiere w ogole istnieje. Panel wola to raz przed
   pierwszym cieciem i wrzuca wynik do Diagnostyki. Klipu szukamy na
   dowolnym torze, nie tylko na V1 - V1 bywa puste. */
function ptAutoCutProbe() {
    try {
        var seq = ptSeq(), out = { ok: true, has: {}, notes: [] }, qs = null, tr = null;
        var tracks = ptCutTracks(seq), it = null, i;
        out.has.enableQE = (typeof app.enableQE === 'function');
        try { app.enableQE(); qs = qe.project.getActiveSequence(); } catch (e) { out.notes.push('qe: ' + e); }
        out.has.qeSequence = !!qs;
        if (qs) {
            try { tr = qs.getVideoTrackAt(0); } catch (e) { out.notes.push('getVideoTrackAt: ' + e); }
            out.has.qeVideoTrack = !!tr;
            if (tr) {
                out.has.razor = (typeof tr.razor === 'function');
                if (tr.razor) out.arityRazor = tr.razor.length;
            }
            try { out.has.qeAudioTrack = !!qs.getAudioTrackAt(0); } catch (e) {}
        }
        out.items = [];
        for (i = 0; i < tracks.length; i++) {
            var n = 0;
            try { n = tracks[i].track.clips.numItems; } catch (e) {}
            out.items.push(tracks[i].kind + (tracks[i].idx + 1) + ':' + n);
            if (!it && n > 0) it = tracks[i].track.clips[0];
        }
        if (it) {
            out.has.itemRemove = (typeof it.remove === 'function');
            if (it.remove) out.arityRemove = it.remove.length;
            out.has.itemMove = (typeof it.move === 'function');
            if (it.move) out.arityMove = it.move.length;
            try { out.has.itemStartWritable = !!it.start; } catch (e) {}
        } else {
            out.notes.push('Sekwencja jest pusta - nie sprawdzilem remove ani move.');
        }
        out.has.trackIsLocked = (seq.videoTracks.numTracks > 0 &&
                                 typeof seq.videoTracks[0].isLocked === 'function');
        return ptStr(out);
    } catch (e) { return ptFail(e); }
}

/* Wycina zakresy z osi. cutsJson: [[startSec, endSec], ...] posortowane,
   bez nachodzenia - panel to gwarantuje (js/autocut.js).
   dryRun: nic nie tnie, tylko liczy, co by ruszylo. */
function ptAutoCutApply(cutsJson, dryRun) {
    try {
        var raw = eval('(' + cutsJson + ')');   // ES3: brak JSON.parse; dane z naszego panelu
        if (!raw || !raw.length) throw 'Brak zakresow do wyciecia.';

        var seq = ptSeq(), tracks = ptCutTracks(seq), notes = [], i, j, k, r, res, delta;
        var cuts = [], removed = 0, shifted = 0, razors = 0, skipped = 0, tried = 0, misses = 0, want = 0;
        var how = { razor: null, remove: null, shift: null };
        var fd = ptFrameDur(seq), fps = fd ? 1 / fd : 0, zeroSec = 0;
        var frame = fd ? fd * PT_TICKS_PER_SEC : PT_TICKS_PER_SEC / 60;
        var pad = frame / 2, tol = frame * 1.5;

        try { zeroSec = Number(seq.zeroPoint) / PT_TICKS_PER_SEC; } catch (e) {}
        if (!isFinite(zeroSec)) zeroSec = 0;

        /* Zakresy kleimy do kratki klatek. Razor i tak ciol by na klatce, a tak
           granice klipow zgadzaja sie z zakresami co do ticka i przesuniecia na
           wszystkich torach wypadaja identycznie. Oddech 0.15 s z panelu jest
           dluzszy od klatki, wiec zaokraglenie nie zjada mowy. */
        for (i = 0; i < raw.length; i++) {
            var ca = ptCutSnap(raw[i][0] * PT_TICKS_PER_SEC, fd);
            var cb = ptCutSnap(raw[i][1] * PT_TICKS_PER_SEC, fd);
            if (cb - ca >= frame) cuts.push({ start: ca, end: cb });
        }
        if (!cuts.length) throw 'Po zaokragleniu do klatek nie zostal zaden zakres dluzszy od klatki.';

        if (dryRun) {
            for (i = 0; i < tracks.length; i++) {
                if (ptCutLocked(tracks[i].track)) { skipped++; continue; }
                shifted += ptCutItems(tracks[i].track).length;
            }
            return ptStr({ ok: true, dryRun: true, cuts: cuts.length, tracks: tracks.length - skipped,
                           items: shifted, lockedTracks: skipped, notes: notes });
        }

        app.enableQE();

        /* 1. Razor na obu granicach kazdego ciecia, na kazdym torze.
              Od konca, zeby wczesniejsze czasy pozostaly wazne. Pomijamy tory
              puste i punkty, ktore nie leza w zadnym klipie - inaczej nie da
              sie odroznic "razor nie umie" od "tu nie ma co ciac". */
        var plan = [];
        for (i = 0; i < tracks.length; i++) {
            if (ptCutLocked(tracks[i].track)) { skipped++; continue; }
            var items = ptCutItems(tracks[i].track);
            var name = tracks[i].kind + (tracks[i].idx + 1);
            var p = { t: tracks[i], name: name, items: items, rz: 0, rm: 0, sh: 0 };
            plan.push(p);
            if (!items.length) continue;
            var qt = null;
            try { qt = ptCutQeTrack(tracks[i]); } catch (e) { notes.push('QE tor ' + name + ': ' + e); }
            if (!qt) continue;
            for (j = cuts.length - 1; j >= 0; j--) {
                for (k = 0; k < 2; k++) {
                    var tk = k === 0 ? cuts[j].end : cuts[j].start;
                    if (!ptCutInside(items, tk, pad)) continue;
                    tried++;
                    res = ptCutRazor(tracks[i].track, qt, tk, fps, zeroSec, tol);
                    if (res === null) {
                        notes.push('razor ' + name + ' @' + (tk / PT_TICKS_PER_SEC).toFixed(2) +
                                   ' nic nie zrobil (zadna postac czasu nie przeszla)');
                    } else if (res.charAt(0) === '!') {
                        misses++;
                        notes.push('razor ' + name + ' @' + (tk / PT_TICKS_PER_SEC).toFixed(2) +
                                   ' pociol, ale nie w tym punkcie (postac ' + res.substring(1) + ')');
                    } else { razors++; p.rz++; }
                }
            }
        }
        how.razor = PT_CUT_RAZOR;

        if (!tried) {
            return ptStr({ ok: false, error: 'Nie ma czego ciac: w wyliczonych zakresach nie ma zadnego klipu. ' +
                           'Sprawdz, czy tniesz te sekwencje, ktora analizowales.',
                           cuts: cuts.length, notes: notes, tracks: ptCutDet(plan) });
        }
        if (!razors) {
            return ptStr({ ok: false, error: 'Razor w tej wersji Premiere nie przyjal zadnej postaci czasu - ' +
                           'nic nie zostalo pociete, projekt jest nietkniety.',
                           cuts: cuts.length, razorTries: tried, notes: notes,
                           tracks: ptCutDet(plan) });
        }
        if (misses) {
            return ptStr({ ok: false, error: 'Razor pociol nie w tych punktach, o ktore prosilem (' + misses +
                           ' z ' + tried + ' prob). Nic nie usuwam i nic nie przesuwam - cofnij Cmd+Z tyle razy, ' +
                           'ile ciec widzisz na osi.', cuts: cuts.length, razors: razors, razorTries: tried,
                           removed: 0, shifted: 0, how: how, tracks: ptCutDet(plan), notes: notes });
        }

        /* 2. Usuwamy to, co wypadlo w srodku ciec - na WSZYSTKICH torach.
              Przesuwanie czeka, az kazde zaplanowane usuniecie sie uda:
              przesuniecie po nieudanym usunieciu nadpisaloby material. */
        for (i = 0; i < plan.length; i++) {
            var pr = plan[i], list = ptCutItems(pr.t.track);
            for (j = 0; j < list.length; j++) {
                r = list[j];
                if (ptCutMidIn(r, cuts) < 0) continue;
                want++;
                res = ptCutRemove(pr.t.track, r);
                if (res) { removed++; pr.rm++; how.remove = res; }
                else notes.push('nie umiem usunac klipu ' + pr.name + ' @' +
                                (r.start / PT_TICKS_PER_SEC).toFixed(2));
            }
        }

        if (removed < want) {
            return ptStr({ ok: false, error: (removed ? 'Usunalem tylko ' + removed + ' z ' + want +
                           ' klipow ciszy.' : 'Zadna znana postac remove() nie usunela klipu w tej wersji Premiere.') +
                           ' Nic nie przesuwam - przesuniecie po nieudanym usunieciu nadpisaloby material. Cofnij Cmd+Z.',
                           cuts: cuts.length, razors: razors, razorTries: tried, removed: removed,
                           removeWanted: want, shifted: 0, how: how, tracks: ptCutDet(plan), notes: notes });
        }
        if (!want) {
            return ptStr({ ok: false, error: 'Po cieciu zaden klip nie wypadl w srodku zakresu ciszy - ' +
                           'nie bylo czego usuwac. Na osi zostaly same ciecia, cofnij Cmd+Z.',
                           cuts: cuts.length, razors: razors, razorTries: tried, removed: 0, removeWanted: 0,
                           shifted: 0, how: how, tracks: ptCutDet(plan), notes: notes });
        }

        /* 3. Reszta jedzie w lewo o sume ciec przed nia - kazdy tor o tyle samo,
              wiec obraz nie rozjezdza sie z dzwiekiem. Tor czytamy na nowo, juz
              po usunieciach: co zostalo, to klipy do przesuniecia. */
        for (i = 0; i < plan.length; i++) {
            var ps = plan[i], keep = ptCutItems(ps.t.track);
            for (j = 0; j < keep.length; j++) {
                r = keep[j];
                delta = ptCutShiftAt(cuts, r.start);
                if (delta <= 0) continue;
                res = ptCutShift(r, delta);
                if (res === null) notes.push('nie umiem przesunac klipu ' + ps.name + ' @' +
                                             (r.start / PT_TICKS_PER_SEC).toFixed(2));
                else if (res !== 'zero') {
                    shifted++; ps.sh++; how.shift = res;
                    if (/dlugosc/.test(res)) notes.push('klip ' + ps.name + ' @' +
                        (r.start / PT_TICKS_PER_SEC).toFixed(2) + ' zmienil dlugosc przy przesuwaniu - sprawdz go');
                }
            }
        }

        return ptStr({ ok: true, cuts: cuts.length, razors: razors, razorTries: tried, removed: removed,
                       removeWanted: want, shifted: shifted, lockedTracks: skipped, how: how,
                       tracks: ptCutDet(plan), notes: notes });
    } catch (e) { return ptFail(e); }
}

// Krotki raport na tor do Diagnostyki: ile mial klipow, ile ciec, usuniec, przesuniec.
function ptCutDet(plan) {
    var out = [], i, p;
    for (i = 0; i < plan.length; i++) {
        p = plan[i];
        out.push(p.name + ' klipy=' + p.items.length + ' rz=' + p.rz + ' rm=' + p.rm + ' sh=' + p.sh);
    }
    return out;
}

function ptPing() {
    try {
        return ptStr({ ok: true, app: String(app.version), project: String(app.project.name) });
    } catch (e) { return ptFail(e); }
}

/* --- Zestawy Efektow ---------------------------------------------------
   Zestaw to lista pozycji: efekt z listy Premiere albo preset odczytany
   z pliku .prfpset. Nakladanie idzie jednym wywolaniem na wszystkie
   zaznaczone klipy - koszt siedzi w liczbie wywolan, nie w robocie. */

// Zaznaczone klipy z torow wideo i audio, z torem i indeksem - po nich
// siegamy potem do tego samego klipu w QE i do swiezego obiektu po zmianie.
function ptSetsSelection(seq) {
    var out = [], t, i, tr, c;
    for (t = 0; t < seq.videoTracks.numTracks; t++) {
        tr = seq.videoTracks[t];
        for (i = 0; i < tr.clips.numItems; i++) {
            c = tr.clips[i];
            if (c.isSelected && c.isSelected()) out.push({ clip: c, track: t, index: i, media: 'video' });
        }
    }
    for (t = 0; t < seq.audioTracks.numTracks; t++) {
        tr = seq.audioTracks[t];
        for (i = 0; i < tr.clips.numItems; i++) {
            c = tr.clips[i];
            if (c.isSelected && c.isSelected()) out.push({ clip: c, track: t, index: i, media: 'audio' });
        }
    }
    return out;
}

// Obiekt klipu po dodaniu efektu przez QE - stary moze nie widziec zmiany.
function ptSetsFresh(seq, entry) {
    try {
        var tr = entry.media === 'audio' ? seq.audioTracks[entry.track] : seq.videoTracks[entry.track];
        var c = tr.clips[entry.index];
        if (c && ptTicks(c.start) === ptTicks(entry.clip.start)) return c;
    } catch (e) {}
    return entry.clip;
}

function ptSetsSpeed(clip) {
    var s = 1;
    try { s = Math.abs(Number(clip.getSpeed())); } catch (e) {}
    return s > 0 ? s : 1;
}

function ptSetsSec(t) {
    try { return Number(t.seconds); } catch (e) { return 0; }
}

// Ten sam klip w QE. Wideo i audio maja osobne tory, reszta tak samo.
function ptSetsQeItem(entry, tol) {
    var qs = qe.project.getActiveSequence();
    var tr = entry.media === 'audio' ? qs.getAudioTrackAt(entry.track) : qs.getVideoTrackAt(entry.track);
    var st = ptTicks(entry.clip.start), i, it, v;
    for (i = 0; i < tr.numItems; i++) {
        it = tr.getItemAt(i);
        if (!it || String(it.type) === 'Empty') continue;
        v = NaN;
        try { v = Number(it.start.ticks); } catch (e) {}
        if (isFinite(v) && Math.abs(v - st) <= tol) return it;
    }
    return null;
}

// Ostatni komponent o danym matchName (albo nazwie) - swiezo dodany efekt
// laduje na dole listy.
function ptSetsComp(clip, matchName, displayName) {
    var i, c, mn, dn;
    for (i = clip.components.numItems - 1; i >= 0; i--) {
        c = clip.components[i];
        mn = ''; dn = '';
        try { mn = String(c.matchName); } catch (e) {}
        try { dn = String(c.displayName); } catch (e) {}
        if (matchName && mn === matchName) return c;
        if (displayName && dn === displayName) return c;
    }
    return null;
}

// Lista efektow do szukajki. QE oddaje nazwy wyswietlane.
function ptSetsEffectList() {
    var out = { ok: true, video: [], audio: [], notes: [] };
    try { app.enableQE(); } catch (e) { out.notes.push('enableQE: ' + e); }
    if (typeof qe === 'undefined' || !qe) return ptFail('QE niedostepne - zrestartuj Premiere.');
    ptSetsNames(function () { return qe.project.getVideoEffectList(); }, out.video, out.notes, 'wideo');
    ptSetsNames(function () { return qe.project.getAudioEffectList(); }, out.audio, out.notes, 'audio');
    if (!out.video.length && !out.audio.length) return ptFail('QE nie oddalo listy efektow.');
    return ptStr(out);
}

function ptSetsNames(get, into, notes, label) {
    var list = null, n = 0, i, e, nm;
    try { list = get(); } catch (err) { notes.push(label + ': ' + err); return; }
    if (!list) { notes.push(label + ': pusta lista'); return; }
    try { n = Number(list.numItems); } catch (err) {}
    if (!(n > 0)) { try { n = Number(list.length); } catch (err) {} }
    for (i = 0; i < n; i++) {
        e = null;
        try { e = list[i]; } catch (err) { continue; }
        if (e === null || e === undefined) continue;
        nm = '';
        if (typeof e === 'string') nm = String(e);
        else { try { nm = String(e.name); } catch (err) {} }
        if (nm && nm !== 'undefined') into.push(nm);
    }
}

/* Zaznaczone klipy: dlugosc na osi i fps. Panel liczy z tego klucze
   dla kazdego klipu (kotwica do konca, preset skalowany). */
function ptSetsClips() {
    try {
        var seq = ptSeq(), sel = ptSetsSelection(seq), out = [], i, c;
        if (!sel.length) throw 'Zaznacz klipy na osi.';
        for (i = 0; i < sel.length; i++) {
            c = sel[i].clip;
            out.push({ media: sel[i].media, track: sel[i].track, name: String(c.name),
                       start: ptSetsSec(c.start), end: ptSetsSec(c.end),
                       dur: ptSetsSec(c.end) - ptSetsSec(c.start),
                       inPoint: ptSetsSec(c.inPoint), speed: ptSetsSpeed(c) });
        }
        return ptStr({ ok: true, fd: ptFrameDur(seq) || (1 / 30), clips: out });
    } catch (e) { return ptFail(e); }
}

/* Odcisk komponentu: nazwa, klucze i wartosci. QE wstawia nowy efekt na gore
   listy, nie na dol, wiec "ostatni o tej nazwie" to czesto stary efekt.
   Nowy poznajemy po pierwszym miejscu, gdzie odciski przed i po sie roznia.
   Gdy sasiedzi sa identyczni, wybor miedzy nimi nie zmienia obrazu. */
function ptSetsSig(c) {
    var s = '', pr, j, p, ks;
    try { s = String(c.matchName); } catch (e) {}
    try {
        pr = c.properties;
        for (j = 0; j < pr.numItems; j++) {
            p = pr[j];
            s += '|';
            if (ptKeyed(p)) {
                ks = null;
                try { ks = p.getKeys(); } catch (e) {}
                s += 'k' + (ks ? ks.length : '?') + ':';
            }
            s += String(ptVal(p));
        }
    } catch (e) {}
    return s;
}

function ptSetsSigs(clip) {
    var out = [], i;
    for (i = 0; i < clip.components.numItems; i++) out.push(ptSetsSig(clip.components[i]));
    return out;
}

function ptSetsNewIndex(before, after) {
    var i;
    for (i = 0; i < before.length; i++) if (before[i] !== after[i]) return i;
    return after.length - 1;
}

function ptSetsOrder(clip) {
    var out = [], i;
    for (i = 0; i < clip.components.numItems; i++) {
        try { out.push(String(clip.components[i].displayName)); } catch (e) { out.push('?'); }
    }
    return out;
}

/* Premiere szuka efektu po nazwie wyswietlanej. Wbudowane (Ruch, Krycie)
   juz sa na klipie - te nadpisujemy. Kazdy inny efekt dodajemy na wierzch,
   nawet gdy klip ma juz taki sam. */
function ptSetsAddComp(seq, entry, op, tol, warn) {
    var fx = null, name = '', tries, n, t, qi, before, clip, have;
    if (op.intrinsic) {
        have = ptSetsComp(entry.clip, op.matchName, op.displayName);
        if (have) return { comp: have, added: false };
        return { comp: null, error: (op.displayName || op.matchName) + ': brak na klipie.' };
    }
    tries = [op.displayName, op.matchName];
    if (op.matchName) tries.push(String(op.matchName).replace(/^AE\.ADBE /, ''));
    for (n = 0; n < tries.length && !fx; n++) {
        t = tries[n];
        if (!t) continue;
        name = t;
        try {
            fx = entry.media === 'audio' ? qe.project.getAudioEffectByName(t)
                                         : qe.project.getVideoEffectByName(t);
        } catch (e) { warn.push(t + ': getEffectByName ' + e); }
    }
    if (!fx) return { comp: null, error: 'Premiere nie zna efektu "' +
        (op.displayName || op.matchName) + '" (probowane: ' + tries.join(', ') + ').' };
    qi = ptSetsQeItem(entry, tol);
    if (!qi) return { comp: null, error: 'QE nie znalazl klipu na torze ' + (entry.track + 1) + '.' };
    before = ptSetsSigs(entry.clip);
    try {
        if (entry.media === 'audio') qi.addAudioEffect(fx); else qi.addVideoEffect(fx);
    } catch (e) { return { comp: null, error: name + ': ' + e }; }
    clip = ptSetsFresh(seq, entry);
    entry.clip = clip;
    if (clip.components.numItems <= before.length) return { comp: null, error: name + ' nie zostal dodany.' };
    n = ptSetsNewIndex(before, ptSetsSigs(clip));
    have = clip.components[n];
    try {
        if (op.matchName && String(have.matchName) !== op.matchName)
            warn.push(name + ': nowy efekt na pozycji ' + n + ' to ' + String(have.matchName));
    } catch (e) {}
    return { comp: have, added: true, at: n };
}

// Wlasciwosc po indeksie z presetu, sprawdzona nazwa. Gdy nazwa sie nie
// zgadza, szukamy po nazwie - wartosc nie pojdzie w zly parametr.
function ptSetsProp(pr, par) {
    var p = null, nm = '', i;
    if (par.index >= 0 && par.index < pr.numItems) {
        p = pr[par.index];
        if (!par.name) return p;
        try { nm = String(p.displayName); } catch (e) {}
        if (nm === par.name) return p;
    }
    if (par.name) {
        for (i = 0; i < pr.numItems; i++) {
            try { if (String(pr[i].displayName) === par.name) return pr[i]; } catch (e) {}
        }
    }
    return p;
}

function ptSetsStatic(prop, v, name, warn) {
    if (v === null || v === undefined) return;
    if (typeof v === 'object' && !(v instanceof Array) && v.color) { ptSetsSetColor(prop, v.color, name, warn); return; }
    try { prop.setValue(v, true); } catch (e) { warn.push(name + ': setValue ' + e); }
}

/* Kolor [a, r, g, b]. Sprawdzany po skutku: po zapisie czytamy surowa
   liczbe (ten sam uklad ARGB co w .prfpset) i porownujemy kanaly. Gdy sie
   nie zgadza, probujemy innej kolejnosci argumentow setColorValue, na koncu
   setValue z liczba. Bez odczytu (getValue nie daje liczby) - pierwsza forma. */
function ptSetsSetColor(prop, c, name, warn) {
    var forms = [
        ['argb', function () { prop.setColorValue(c[0], c[1], c[2], c[3], true); }],
        ['bgra', function () { prop.setColorValue(c[3], c[2], c[1], c[0], true); }],
        ['rgba', function () { prop.setColorValue(c[1], c[2], c[3], c[0], true); }],
        ['liczba', function () { prop.setValue(ptPackColor(c), true); }]
    ], i, got, err = '', last = null;
    for (i = 0; i < forms.length; i++) {
        try { forms[i][1](); } catch (e) { err = String(e); continue; }
        got = ptSetsReadColor(prop);
        if (!got) return;
        last = got;
        if (ptSameColor(got, c)) {
            if (i > 0) warn.push(name + ': kolor wszedl forma ' + forms[i][0]);
            return;
        }
    }
    if (last) {
        try { forms[0][1](); } catch (e) {}
        warn.push(name + ': kolor po zapisie ' + ptStr(ptSetsReadColor(prop)) + ', oczekiwano ' + ptStr(c));
    } else warn.push(name + ': setColorValue ' + err);
}

// Parametr jest kolorem (tak mowi zestaw), wiec kazda liczba to ARGB -
// takze mala, np. przezroczysty niebieski po zlej kolejnosci argumentow.
function ptSetsReadColor(prop) {
    var v = ptVal(prop);
    return ptNum(v) && v >= 0 ? ptUnpackColor(v) : null;
}

// Double gubi najmlodsze bity - ostatni kanal z tolerancja.
function ptSameColor(a, b) {
    return Math.abs(a[0] - b[0]) <= 1 && Math.abs(a[1] - b[1]) <= 1 &&
           Math.abs(a[2] - b[2]) <= 1 && Math.abs(a[3] - b[3]) <= 8;
}

function ptPackColor(c) {
    return c[0] * 72057594037927936 + c[1] * 1099511627776 + c[2] * 16777216 + c[3] * 256;
}

/* Klucze przychodza wypalone: [czas od poczatku klipu, wartosc], liniowo.
   Stare klucze na parametrze znikaja (Ruch/Krycie nadpisujemy w calosci),
   a klucz, ktory Premiere dorzuca sam przy wlaczeniu zmiennosci, usuwamy. */
function ptSetsWrite(prop, par, toMedia, tol, warn) {
    var n = par.keys.length, want = [], i, t, ks, j, ts, hit, removed = 0;
    if (!n) { ptSetsStatic(prop, par.value, par.name, warn); return 0; }
    try { if (prop.isTimeVarying()) prop.setTimeVarying(false); } catch (e) {}
    ptSetsStatic(prop, par.keys[0][1], par.name, warn);
    try { prop.setTimeVarying(true); } catch (e) { warn.push(par.name + ': setTimeVarying ' + e); return 0; }
    for (i = 0; i < n; i++) {
        t = toMedia(par.keys[i][0]);
        want.push(t);
        try { prop.addKey(t); } catch (e) { warn.push(par.name + ': addKey ' + e); }
        try { prop.setValueAtKey(t, par.keys[i][1], i === n - 1); }
        catch (e) { warn.push(par.name + ': setValueAtKey ' + e); }
        try { prop.setInterpolationTypeAtKey(t, 0, false); } catch (e) {}
    }
    try { ks = prop.getKeys(); } catch (e) { ks = null; }
    for (i = 0; ks && i < ks.length; i++) {
        ts = ptSec(ks[i]);
        hit = false;
        for (j = 0; j < want.length && !hit; j++) if (Math.abs(ts - want[j]) <= tol) hit = true;
        if (hit) continue;
        try { prop.removeKey(ks[i]); removed++; } catch (e) {
            try { prop.removeKey(ts); removed++; } catch (e2) {}
        }
    }
    return removed;
}

/* plan = { timeBase: "in" | "sekwencja" | "klip", count: N,
            ops: [ [op, ...], ... ], clips: [indeks w ops dla kazdego klipu] }
   op = { matchName, displayName, media, intrinsic, params: [{ index, name, value, keys }] }
   Czas klucza w Premiere to czas mediow: inPoint + czas_na_osi * predkosc. */
function ptSetsApply(planJson) {
    var plan, seq, sel, fd, tol, i, j, k, entry, ops, op, res, out, add, pr, prop, zero, sp, toMedia;
    try {
        plan = eval('(' + planJson + ')');
        if (!plan || !plan.ops || !plan.clips) throw 'Pusty plan.';
        seq = ptSeq();
        app.enableQE();
        fd = ptFrameDur(seq) || (1 / 30);
        tol = fd * PT_TICKS_PER_SEC / 2;
        sel = ptSetsSelection(seq);
        if (!sel.length) throw 'Zaznacz klipy na osi.';
        if (sel.length !== plan.count) throw 'Zaznaczenie zmienilo sie w trakcie - kliknij Naloz jeszcze raz.';

        out = { ok: true, clips: sel.length, results: [], base: null, timeBase: plan.timeBase };
        for (i = 0; i < sel.length; i++) {
            entry = sel[i];
            ops = plan.ops[plan.clips[i]];
            sp = ptSetsSpeed(entry.clip);
            zero = plan.timeBase === 'klip' ? 0 :
                   plan.timeBase === 'sekwencja' ? ptSetsSec(entry.clip.start) : ptSetsSec(entry.clip.inPoint);
            toMedia = (function (z, s, tb) {
                return function (t) { return tb === 'in' ? z + t * s : z + t; };
            })(zero, sp, plan.timeBase);
            res = { clip: String(entry.clip.name), zero: zero, speed: sp, applied: [], failed: [],
                    warnings: [], extraKeys: 0, at: [] };
            // QE wstawia efekt na gore listy - od konca, zeby kolejnosc
            // na klipie byla taka jak w zestawie.
            for (j = ops.length - 1; j >= 0; j--) {
                op = ops[j];
                if (op.media && op.media !== entry.media) continue;
                add = ptSetsAddComp(seq, entry, op, tol, res.warnings);
                if (!add.comp) { res.failed.unshift(add.error); continue; }
                res.applied.unshift((op.displayName || op.matchName) + (add.added ? '' : ' (nadpisany)'));
                if (add.at !== undefined) res.at.unshift(add.at);
                pr = add.comp.properties;
                for (k = 0; k < op.params.length; k++) {
                    prop = ptSetsProp(pr, op.params[k]);
                    if (!prop) { res.warnings.push(op.params[k].name + ': brak parametru ' + op.params[k].index); continue; }
                    res.extraKeys += ptSetsWrite(prop, op.params[k], toMedia, fd * sp / 2, res.warnings);
                }
            }
            res.order = ptSetsOrder(entry.clip);
            out.results.push(res);
        }
        out.base = ptSetsReadFirstKeys(sel[0].clip);
        return ptStr(out);
    } catch (e) { return ptFail(e); }
}

/* Czyszczenie zaznaczonych klipow, dwa osobne przyciski w panelu:
   what = 'fx'     - wszystkie dodane efekty znikaja, Ruch i Krycie zostaja,
   what = 'motion' - Ruch i Krycie wracaja do domyslnych bez keyframe'ow,
                     efekty zostaja.
   Zmiany czasu nie ruszamy. Usuwanie przez QE - metody sprawdzane po skutku
   (liczba komponentow), nie po braku wyjatku. */
function ptSetsClear(what) {
    var seq, sel, fd, tol, i, entry, out = { ok: true, clips: [] }, res, frame = null;
    try {
        seq = ptSeq();
        app.enableQE();
        fd = ptFrameDur(seq) || (1 / 30);
        tol = fd * PT_TICKS_PER_SEC / 2;
        sel = ptSetsSelection(seq);
        if (!sel.length) throw 'Zaznacz klipy na osi.';
        try { frame = ptGridFrame(seq); } catch (e) {}
        for (i = 0; i < sel.length; i++) {
            entry = sel[i];
            res = { clip: String(entry.clip.name), removed: 0, left: [], reset: [], notes: [] };
            if (what !== 'motion') {
                try { ptSetsStrip(seq, entry, tol, res); } catch (e) { res.notes.push(String(e)); }
                entry.clip = ptSetsFresh(seq, entry);
            }
            if (what === 'motion') {
                try { ptSetsResetIntrinsic(entry.clip, frame, res); } catch (e) { res.notes.push('Ruch/Krycie: ' + e); }
            }
            out.clips.push(res);
        }
        return ptStr(out);
    } catch (e) { return ptFail(e); }
}

// Komponenty do usuniecia: wszystko poza wbudowanymi (Ruch, Krycie, Zmiana czasu, Glosnosc...).
function ptSetsExtra(clip) {
    var out = [], i, c, mn, dn;
    for (i = 0; i < clip.components.numItems; i++) {
        c = clip.components[i];
        mn = ''; dn = '';
        try { mn = String(c.matchName); } catch (e) {}
        try { dn = String(c.displayName); } catch (e) {}
        if (!ptSetsIntrinsic(mn, dn)) out.push({ i: i, name: dn || mn });
    }
    return out;
}

function ptSetsStrip(seq, entry, tol, res) {
    var before = ptSetsExtra(entry.clip), qi, n, k, comp, left, moSig, moAfter;
    if (!before.length) return;
    qi = ptSetsQeItem(entry, tol);
    if (!qi) throw 'QE nie znalazl klipu na torze ' + (entry.track + 1);
    // 1. Po jednym od konca: indeks QE = indeks komponentu na klipie.
    //    Najpierw ta droga, bo rusza tylko wskazane efekty.
    for (k = before.length - 1; k >= 0; k--) {
        comp = null;
        try { comp = qi.getComponentAt(before[k].i); } catch (e) {}
        if (!comp) continue;
        try {
            if (comp.remove) comp.remove();
            else if (comp.removeEffect) comp.removeEffect();
        } catch (e) { res.notes.push(before[k].name + ': ' + e); }
    }
    entry.clip = ptSetsFresh(seq, entry);
    left = ptSetsExtra(entry.clip);
    // 2. Zapas: removeEffects na calym klipie. Moze tez zresetowac Ruch
    //    i Krycie - sprawdzamy odciskiem i mowimy o tym.
    if (left.length) {
        moSig = ptSetsIntrinsicSig(entry.clip);
        qi = ptSetsQeItem(entry, tol) || qi;
        try { if (qi.removeEffects) qi.removeEffects(); } catch (e) { res.notes.push('removeEffects: ' + e); }
        entry.clip = ptSetsFresh(seq, entry);
        left = ptSetsExtra(entry.clip);
        moAfter = ptSetsIntrinsicSig(entry.clip);
        if (moAfter !== moSig) res.notes.push('Premiere zresetowal tez Ruch/Krycie (removeEffects) - Cmd+Z cofa');
    }
    res.removed = before.length - left.length;
    for (n = 0; n < left.length; n++) res.left.push(left[n].name);
}

function ptSetsIntrinsicSig(clip) {
    var s = '', i, c, mn, dn;
    for (i = 0; i < clip.components.numItems; i++) {
        c = clip.components[i];
        mn = ''; dn = '';
        try { mn = String(c.matchName); } catch (e) {}
        try { dn = String(c.displayName); } catch (e) {}
        if (ptSetsMoOp(mn, dn)) s += ptSetsSig(c) + '#';
    }
    return s;
}

// Ruch i Krycie: bez kluczy, wartosci domyslne. Pozycja i punkt zaczepienia
// w tych samych jednostkach, w jakich Premiere je oddaje (px albo 0-1).
function ptSetsResetIntrinsic(clip, frame, res) {
    var i, c, mn, dn, kind, pr, j, v, want, src = null;
    try { src = ptItemSize(clip.projectItem); } catch (e) {}
    for (i = 0; i < clip.components.numItems; i++) {
        c = clip.components[i];
        mn = ''; dn = '';
        try { mn = String(c.matchName); } catch (e) {}
        try { dn = String(c.displayName); } catch (e) {}
        kind = ptSetsMoOp(mn, dn);
        if (!kind) continue;
        pr = c.properties;
        for (j = 0; j < pr.numItems; j++) {
            v = ptVal(pr[j]);
            want = ptSetsDefaultValue(kind, j, v, frame, src);
            if (want === null) continue;
            try { if (ptKeyed(pr[j])) pr[j].setTimeVarying(false); } catch (e) {}
            if (ptSetsIsDefault(kind, j, ptVal(pr[j]), frame, src)) continue;
            try { pr[j].setValue(want, true); res.reset.push(String(pr[j].displayName)); }
            catch (e) { res.notes.push(String(pr[j].displayName) + ': ' + e); }
        }
    }
}

// Wartosc domyslna parametru Ruchu/Krycia albo null (nie ruszac, np. tryb mieszania).
function ptSetsDefaultValue(kind, j, v, frame, src) {
    var mid = function (p, size) {
        if (!(p instanceof Array) || p.length < 2) return null;
        if (Math.abs(p[0]) <= 2 && Math.abs(p[1]) <= 2) return [0.5, 0.5];
        return size ? [size.w / 2, size.h / 2] : null;
    };
    if (kind === 'opacity') return j === 0 ? 100 : null;
    if (j === 0) return mid(v, frame);
    if (j === 5) return mid(v, src);
    if (j === 1 || j === 2) return 100;
    if (j === 3) return typeof v === 'boolean' ? true : null;
    if (j === 4 || j === 6) return ptNum(v) ? 0 : null;
    return null;
}

// Pierwsze klucze z klipu po zapisie - w logu widac, gdzie wyladowaly.
function ptSetsReadFirstKeys(clip) {
    var i, j, c, pr, keys, k, out;
    try {
        for (i = 0; i < clip.components.numItems; i++) {
            c = clip.components[i];
            pr = c.properties;
            for (j = 0; j < pr.numItems; j++) {
                if (!ptKeyed(pr[j])) continue;
                keys = pr[j].getKeys();
                if (!keys || !keys.length) continue;
                out = { comp: String(c.displayName), prop: String(pr[j].displayName), n: keys.length,
                        first: ptSec(keys[0]), last: ptSec(keys[keys.length - 1]),
                        clipStart: ptSetsSec(clip.start), clipEnd: ptSetsSec(clip.end),
                        clipIn: ptSetsSec(clip.inPoint), clipOut: ptSetsSec(clip.outPoint) };
                return out;
            }
        }
    } catch (e) {}
    return null;
}

/* Diagnostyka. Realny stan zaznaczonego klipu i to, czy Premiere zna
   efekty po nazwie. Niczego nie zmienia. */
function ptSetsDiag() {
    var out = { ok: true, qe: {}, clip: null, names: {}, notes: [] }, seq, sel, i, j, c, pr, p, comp, k;
    try {
        try { app.enableQE(); } catch (e) { out.notes.push('enableQE: ' + e); }
        seq = ptSeq();
        out.seqName = String(seq.name);
        out.fd = ptFrameDur(seq);

        var vl = [], al = [];
        ptSetsNames(function () { return qe.project.getVideoEffectList(); }, vl, out.notes, 'wideo');
        ptSetsNames(function () { return qe.project.getAudioEffectList(); }, al, out.notes, 'audio');
        out.qe = { video: vl.length, audio: al.length, sampleVideo: vl.slice(0, 8) };

        var probe = ['Transform', 'Gaussian Blur', 'Gaussian Blur (Legacy)', 'Drop Shadow', 'AE.ADBE Geometry2'];
        for (i = 0; i < probe.length; i++) {
            var got = null;
            try { got = qe.project.getVideoEffectByName(probe[i]); } catch (e) {}
            out.names[probe[i]] = !!got;
        }

        sel = ptSetsSelection(seq);
        out.selected = sel.length;
        if (!sel.length) { out.notes.push('nic nie zaznaczone'); return ptStr(out); }

        c = sel[0].clip;
        out.clip = { media: sel[0].media, track: sel[0].track, name: String(c.name), comps: [],
                     start: ptSetsSec(c.start), end: ptSetsSec(c.end), inPoint: ptSetsSec(c.inPoint),
                     outPoint: ptSetsSec(c.outPoint), speed: ptSetsSpeed(c) };
        for (i = 0; i < c.components.numItems; i++) {
            comp = c.components[i];
            var ci = { matchName: '', displayName: '', props: [] };
            try { ci.matchName = String(comp.matchName); } catch (e) {}
            try { ci.displayName = String(comp.displayName); } catch (e) {}
            pr = comp.properties;
            for (j = 0; j < pr.numItems && j < 30; j++) {
                p = pr[j];
                var pi = { i: j };
                try { pi.name = String(p.displayName); } catch (e) {}
                pi.keyed = ptKeyed(p);
                pi.value = ptVal(p);
                if (pi.keyed) {
                    var ks = null, t = [];
                    try { ks = p.getKeys(); } catch (e) {}
                    for (k = 0; ks && k < ks.length && k < 6; k++) t.push(ptSec(ks[k]));
                    pi.keys = t;
                }
                ci.props.push(pi);
            }
            out.clip.comps.push(ci);
        }
        return ptStr(out);
    } catch (e) { return ptFail(e); }
}

/* Zrzut z klipu. Zamiast przepisywac klucze (bez uchwytow beziera, bo
   ExtendScript ich nie oddaje) probkujemy wartosc co klatke miedzy
   pierwszym a ostatnim kluczem - krzywa wychodzi 1:1, jakakolwiek byla.
   Ruch i Krycie: wszystkie parametry, takze bez kluczy. Te z wartoscia
   domyslna przychodza wylaczone (off), zeby nie nadpisac pozycji i skali
   na innych klipach bez potrzeby - w edytorze da sie je wlaczyc.
   Inne wbudowane (Glosnosc) tylko z kluczami. Zmiany czasu nie ruszamy. */
function ptSetsGrab() {
    var out = { ok: true, items: [], skipped: [], notes: [] }, seq, sel, c, i, j, k, sp, fd, step, frame = null, src = null;
    try {
        seq = ptSeq();
        sel = ptSetsSelection(seq);
        if (!sel.length) throw 'Zaznacz klip na osi.';
        c = sel[0].clip;
        fd = ptFrameDur(seq) || (1 / 30);
        sp = ptSetsSpeed(c);
        step = fd * sp;
        try { frame = ptGridFrame(seq); } catch (e) {}
        try { src = ptItemSize(c.projectItem); } catch (e) {}
        out.clip = { name: String(c.name), media: sel[0].media, start: ptSetsSec(c.start),
                     end: ptSetsSec(c.end), inPoint: ptSetsSec(c.inPoint), speed: sp };

        for (i = 0; i < c.components.numItems; i++) {
            var comp = c.components[i], mn = '', dn = '', pr, params = [], intr, kind, any = false;
            try { mn = String(comp.matchName); } catch (e) {}
            try { dn = String(comp.displayName); } catch (e) {}
            if (mn === 'AE.ADBE Time Remapping') continue;
            intr = ptSetsIntrinsic(mn, dn);
            kind = ptSetsMoOp(mn, dn);
            pr = comp.properties;
            for (j = 0; j < pr.numItems; j++) {
                var p = pr[j], v = ptVal(p), keys = [], nm = '', keyed = ptKeyed(p), col, par;
                try { nm = String(p.displayName); } catch (e) {}
                if (kind && !keyed) {
                    if (v === null || v === undefined) continue;
                    if (typeof v === 'object' && !(v instanceof Array)) continue;
                    par = { index: j, name: nm, value: v, keys: [] };
                    if (ptSetsIsDefault(kind, j, v, frame, src)) par.off = true;
                    else any = true;
                    params.push(par);
                    continue;
                }
                if (intr && !keyed) continue;
                col = ptSetsColor(p, v);
                if (col) {
                    if (keyed) out.notes.push(nm + ': kolor z keyframe\'ami - wziety staly');
                    params.push({ index: j, name: nm, value: col, keys: [] });
                    any = true;
                    continue;
                }
                if (keyed) keys = ptSetsSample(p, step, out.notes, nm);
                if (v === null && !keys.length) continue;
                if (typeof v === 'object' && v !== null && !(v instanceof Array)) continue;
                params.push({ index: j, name: nm, value: v, keys: keys });
                any = true;
            }
            if (!any) {
                if (!intr) out.skipped.push((dn || mn) + ': brak czytelnych parametrow');
                continue;
            }
            out.items.push({ matchName: mn, displayName: dn, media: sel[0].media,
                             intrinsic: intr, params: params });
        }
        return ptStr(out);
    } catch (e) { return ptFail(e); }
}

/* Kolor. getValue oddaje 64-bitowa liczbe (po 16 bitow na kanal ARGB,
   wartosc 8-bitowa w starszym bajcie - ten sam uklad co w .prfpset).
   Double nie trzyma jej w calosci, a String() w ExtendScript tnie do 15
   cyfr - gubil sie kanal niebieski (czarny cien wracal granatowy).
   Dlatego rozklad na kanaly tutaj, przed String(). Najmlodsze bity (B +-7)
   uzupelnia getColorValue, jesli zgadza sie z liczba - w dokumentowanej
   kolejnosci albo odwrotnej. Bez liczby: samo getColorValue. */
function ptSetsColor(p, v) {
    var c = null, i, ok, num, rev;
    num = typeof v === 'number' && v > 4294967295;
    if (!num && !(typeof v === 'object' && v !== null && !(v instanceof Array))) return null;
    try { c = p.getColorValue(); } catch (e) {}
    ok = !!c && c.length === 4;
    for (i = 0; ok && i < 4; i++) ok = ptNum(c[i]) && c[i] >= 0 && c[i] <= 255;
    if (ok) c = [Math.round(c[0]), Math.round(c[1]), Math.round(c[2]), Math.round(c[3])];
    if (!num) return ok ? ptColorOut(c) : null;
    v = ptUnpackColor(v);
    if (ok) {
        if (ptSameColor(v, c)) return ptColorOut(c);
        rev = [c[3], c[2], c[1], c[0]];
        if (ptSameColor(v, rev)) return ptColorOut(rev);
    }
    return ptColorOut(v);
}

// { color: [a, r, g, b], hex: "#RRGGBB" } - hex do podgladu, zapis idzie z kanalow.
function ptColorOut(c) {
    var h = '#', i, x;
    for (i = 1; i < 4; i++) {
        x = c[i].toString(16).toUpperCase();
        h += x.length < 2 ? '0' + x : x;
    }
    return { color: c, hex: h };
}

// Liczba 64-bit ARGB -> [a, r, g, b], pole 16-bit po polu od najstarszego.
function ptUnpackColor(v) {
    var out = [], i, sh, c;
    for (i = 3; i >= 0; i--) {
        sh = Math.pow(2, i * 16);
        c = Math.floor(v / sh);
        c = c < 0 ? 0 : (c > 65535 ? 65535 : c);
        out.push(Math.floor(c / 256));
        v -= c * sh;
    }
    return out;
}

// Klucze parametru jako probki co klatke (czas mediow, sekundy).
function ptSetsSample(p, step, notes, nm) {
    var ks = null, ts = [], out = [], k, t, v, n;
    try { ks = p.getKeys(); } catch (e) {}
    for (k = 0; ks && k < ks.length; k++) ts.push(ptSec(ks[k]));
    if (!ts.length) return out;
    for (k = 0; k < ts.length; k++) {
        v = null;
        try { v = p.getValueAtKey(ks[k]); } catch (e) { try { v = p.getValueAtKey(ts[k]); } catch (e2) {} }
        out.push({ t: ts[k], v: v });
        if (k === ts.length - 1) break;
        for (n = 1; ts[k] + n * step < ts[k + 1] - step / 2 && n < 2000; n++) {
            t = ts[k] + n * step;
            try { v = p.getValueAtTime(t); } catch (e) {
                notes.push(nm + ': getValueAtTime ' + e + ' - same klucze');
                n = 2000;
                continue;
            }
            out.push({ t: t, v: v });
        }
    }
    return out;
}

// Ruch albo Krycie - te pobieramy w calosci, nie tylko z kluczami.
function ptSetsMoOp(mn, dn) {
    if (mn === 'AE.ADBE Motion' || dn === 'Motion' || dn === 'Ruch') return 'motion';
    if (mn === 'AE.ADBE Opacity' || dn === 'Opacity' || dn === 'Krycie') return 'opacity';
    return '';
}

/* Wartosc domyslna Ruchu i Krycia: takiej nie ma po co przenosic.
   Ruch: 0 Pozycja (srodek kadru), 1 Skala 100, 2 Szerokosc skali 100,
   3 Skalowanie proporcjonalne wl., 4 Obrot 0, 5 Punkt zaczepienia (srodek
   zrodla), 6 Filtr migotania 0. Krycie: 0 Krycie 100, reszta (tryb
   mieszania) tylko na zyczenie. Pozycja bywa znormalizowana albo w px. */
function ptSetsIsDefault(kind, j, v, frame, src) {
    var near = function (a, b) { return Math.abs(a - b) < 1e-4; };
    var mid = function (p, size) {
        if (!(p instanceof Array) || p.length < 2) return false;
        if (near(p[0], 0.5) && near(p[1], 0.5)) return true;
        return !!size && Math.abs(p[0] - size.w / 2) < 0.5 && Math.abs(p[1] - size.h / 2) < 0.5;
    };
    if (kind === 'opacity') return j === 0 ? ptNum(v) && near(v, 100) : true;
    if (j === 0) return mid(v, frame);
    if (j === 5) return mid(v, src);
    if (j === 1 || j === 2) return ptNum(v) && near(v, 100);
    if (j === 3) return v === true;
    if (j === 4 || j === 6) return ptNum(v) && near(v, 0);
    return true;
}

function ptSetsIntrinsic(mn, dn) {
    return mn === 'AE.ADBE Motion' || mn === 'AE.ADBE Opacity' ||
           mn === 'AE.ADBE Time Remapping' || dn === 'Motion' || dn === 'Opacity' ||
           dn === 'Volume' || dn === 'Channel Volume' || dn === 'Panner';
}


/* ---------------- Exploder ----------------
   Tekst rozbity na warstwy metoda rastrowa. Panel prosi o klatke kazdego
   zaznaczonego klipu (ptExplodeFrame), sam dzieli piksele i zapisuje PNG
   per slowo albo litera, potem jednym wywolaniem ptExplodeApply wstawia
   je na os. Ustalenia: CLAUDE.md, sekcja "Exploder". */
var PT_EXPLODE_BIN = 'Astemity Exploder';

// Sciezka wideo klipu po id. -1, gdy brak.
function ptTrackOf(seq, clip) {
    var id = ptClipId(clip), t, c, tr;
    for (t = 0; t < seq.videoTracks.numTracks; t++) {
        tr = seq.videoTracks[t];
        for (c = 0; c < tr.clips.numItems; c++) if (ptClipId(tr.clips[c]) === id) return t;
    }
    return -1;
}

// Folder na PNG: <folder projektu>/<nazwa projektu>_Astemity/explode.
function ptExplodeDir() {
    try {
        var base = ptProjectDir(), name, top, dir;
        if (!base) throw 'Zapisz projekt - PNG laduja obok pliku .prproj.';
        name = String(app.project.name).replace(/\.prproj$/i, '');
        top = new Folder(base + ptSep() + name + '_Astemity');
        if (!top.exists && !top.create()) throw 'Nie udalo sie utworzyc folderu: ' + top.fsName;
        dir = new Folder(top.fsName + ptSep() + 'explode');
        if (!dir.exists && !dir.create()) throw 'Nie udalo sie utworzyc folderu: ' + dir.fsName;
        return ptStr({ ok: true, dir: dir.fsName });
    } catch (e) { return ptFail(e); }
}

// Zaznaczone klipy wideo w kolejnosci osi.
function ptExplodeTargets() {
    try {
        var seq = ptSeq(), sel = null, out = [], i, c;
        try { sel = seq.getSelection(); } catch (e) {}
        for (i = 0; sel && i < sel.length; i++) {
            c = sel[i];
            if (!c || String(c.mediaType) !== 'Video') continue;
            out.push({ id: ptClipId(c), name: String(c.name), start: ptTicks(c.start) });
        }
        if (!out.length) out.push({ id: ptClipId(ptSelectedClip().clip), name: '', start: 0 });
        out.sort(function (a, b) { return a.start - b.start; });
        return ptStr({ ok: true, clips: out });
    } catch (e) { return ptFail(e); }
}

/* Klatka ze srodka klipu do PNG przez QE exportFramePNG, z wylaczonymi
   wszystkimi innymi sciezkami wideo. Zapis moze isc w tle, wiec stan
   sciezek wraca dopiero w ptExplodeRestore, gdy panel zobaczy plik.
   id = klip po ptClipId; brak = pierwszy zaznaczony. */
function ptExplodeFrame(path, id) {
    var seq, clip, t, out = { ok: true, notes: [] }, muted = [], i, tr, m;
    try {
        seq = ptSeq();
        clip = id ? ptFindClip(seq, id) : ptSelectedClip().clip;
        if (!clip) throw 'Nie znaleziono klipu na osi.';
        t = ptTrackOf(seq, clip);
        if (t < 0) throw 'Nie znaleziono sciezki klipu.';
    } catch (e) { return ptFail(e); }
    for (i = 0; i < seq.videoTracks.numTracks; i++) {
        tr = seq.videoTracks[i]; m = false;
        try { m = !!tr.isMuted(); } catch (e) { out.notes.push('isMuted V' + (i + 1) + ': ' + e); }
        muted.push(m);
        if (i !== t && !m) { try { tr.setMute(1); } catch (e) { out.notes.push('setMute V' + (i + 1) + ': ' + e); } }
    }
    out.muted = muted;
    try {
        var st = seq.getSettings(), fr = (ptFrameDur(seq) || 0.04) * PT_TICKS_PER_SEC;
        var mid = Math.floor((ptTicks(clip.start) + ptTicks(clip.end)) / 2 / fr) * fr, tc, qs;
        out.id = ptClipId(clip);
        out.name = String(clip.name);
        out.track = t;
        out.frame = { w: st.videoFrameWidth, h: st.videoFrameHeight };
        out.keyed = [];
        for (i = 0; i < clip.components.numItems; i++) {
            var c = clip.components[i], j;
            for (j = 0; j < c.properties.numItems; j++) {
                try { if (c.properties[j].isTimeVarying()) out.keyed.push(String(c.displayName) + '/' + String(c.properties[j].displayName)); } catch (e) {}
            }
        }
        tc = ptTimeOf(mid).getFormatted(st.videoFrameRate, st.videoDisplayFormat);
        out.timecode = String(tc);
        app.enableQE();
        qs = qe.project.getActiveSequence();
        try { out.exported = String(qs.exportFramePNG(tc, path)); } catch (e) { out.notes.push('exportFramePNG: ' + e); }
        return ptStr(out);
    } catch (e) {
        ptExplodeRestore(ptStr(muted));
        return ptFail(e);
    }
}

// Przywraca wyciszenie sciezek wideo zapisane w ptExplodeFrame.
function ptExplodeRestore(mutedJson) {
    try {
        var muted = eval('(' + mutedJson + ')'), seq = ptSeq(), i, n = 0;   // dane z naszego panelu
        for (i = 0; i < muted.length && i < seq.videoTracks.numTracks; i++) {
            try { seq.videoTracks[i].setMute(muted[i] ? 1 : 0); n++; } catch (e) {}
        }
        return ptStr({ ok: true, restored: n });
    } catch (e) { return ptFail(e); }
}

// Pierwsza wolna, niezablokowana sciezka nad "origin" w [from, to).
// Brak = nowa na gorze.
function ptExplodeTrack(seq, origin, from, to) {
    var t, tr;
    for (t = origin + 1; t < seq.videoTracks.numTracks; t++) {
        tr = seq.videoTracks[t];
        if (ptTrackFree(tr, from, to) && !ptCutLocked(tr)) return t;
    }
    return ptAddTopTrack(seq);
}

/* job = { clips: [{ id, files: [sciezki PNG w kolejnosci czytania],
                     offsets: [przesuniecie startu w sekundach, na razie 0] }] }
   Kazdy PNG: wolna sciezka nad oryginalem, czas oryginalu (+ offset).
   Oryginal wylaczony. Wszystkie klipy w jednym wywolaniu. */
function ptExplodeApply(jobJson) {
    try {
        var job = eval('(' + jobJson + ')');     // dane z naszego panelu
        var seq = ptSeq(), bin = ptImportBin(PT_EXPLODE_BIN), out = { ok: true, clips: 0, layers: 0, warnings: [] };
        var tol = (ptFrameDur(seq) || 0.04) * PT_TICKS_PER_SEC / 2, k;
        for (k = 0; k < job.clips.length; k++) ptExplodeOne(seq, bin, job.clips[k], tol, out);
        return ptStr(out);
    } catch (e) { return ptFail(e); }
}

function ptExplodeOne(seq, bin, it, tol, out) {
    var clip = ptFindClip(seq, it.id), origin, from, to, i, item, at, len, v, placed, want;
    if (!clip) { out.warnings.push('nie ma klipu na osi: ' + it.id); return; }
    origin = ptTrackOf(seq, clip);
    from = ptTicks(clip.start); to = ptTicks(clip.end);
    try { app.project.importFiles(it.files, true, bin, false); } catch (e) { out.warnings.push('import: ' + e); }
    for (i = 0; i < it.files.length; i++) {
        item = ptImportOne(bin, it.files[i]);
        at = from + Math.round(((it.offsets && it.offsets[i]) || 0) * PT_TICKS_PER_SEC);
        len = to - at;
        if (len <= tol) { out.warnings.push('warstwa poza klipem: ' + item.name); continue; }
        ptItemTicks(item, true, len / PT_TICKS_PER_SEC);
        v = ptExplodeTrack(seq, origin, at, to);
        placed = ptOverwrite(seq, v, item, at, len, tol);
        want = at + len;
        if (Math.abs(ptTicks(placed.end) - want) > tol) {
            try { placed.end = ptTimeOf(want); } catch (e) {}
            placed = ptPlacedClip(seq.videoTracks[v], item, at, tol) || placed;
            if (Math.abs(ptTicks(placed.end) - want) > tol) out.warnings.push('dlugosc rozna od oryginalu: ' + item.name);
        }
        out.layers++;
    }
    // Oryginal po wstawieniu - overwrite moze podmienic obiekt klipu.
    clip = ptFindClip(seq, it.id) || clip;
    try { clip.disabled = true; } catch (e) {}
    if (clip.disabled !== true) out.warnings.push('nie udalo sie wylaczyc oryginalu: ' + clip.name);
    out.clips++;
}
