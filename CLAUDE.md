# CLAUDE.md — Astemity

## Czym to jest

Panel CEP do Adobe Premiere Pro. Narzedzia do wlasnego montazu: easing
keyframe'ow, wklejanie, emoji, grid, napisy. macOS i Windows.
Od 2026-11-28 darmowy i open source (MIT), repo `mateuszcopik7/astemity`
publiczne, bez konta pxel.pl. Powod: zgloszenie do programu Claude dla
projektow open source. Szczegoly: sekcja "Open source" na koncu pliku.

2026-12-11: logowanie kontem pxel.pl wraca jako OBOWIAZKOWE (wybor uzytkownika).
Kod blokady przywrocony z historii (commit e3e7f74), kod nadal publiczny (MIT).
Dostep ma byc nadawany automatycznie po potwierdzeniu konta (zmiana w Workerze
pxel-konta, kod tylko na Macu). Nowe wydanie dopiero po wdrozeniu auto-dostepu,
inaczej zablokuje wszystkich. Sekcja "Konto pxel.pl" nizej znow obowiazuje.
2026-12-29: 0.5.1 wydane BEZ logowania (wybor uzytkownika) z galezi `wydanie/0.5.1`
od taga v0.5.0. `main` ma logowanie - wydanie wprost z `main` dalej zablokuje wszystkich.
Kolejne poprawki bez logowania: tak samo, galaz `wydanie/X.Y.Z` od ostatniego taga.

Nazwa od 2026-09-19: Astemity (wczesniej PR Toolkit). Zmienione wszystko,
co widac: menu Premiere, instalatory, zip, folder `AstemityImports`, repo
`mateuszcopik7/astemity`. Celowo BEZ zmian identyfikatory wewnetrzne:
`pl.mateusz.prtoolkit` (ID rozszerzenia), klucze `prtoolkit.*` w localStorage,
folder ustawien `pr-toolkit` w `CEP.configDir()`. Ich zmiana = nowe rozszerzenie
dla Premiere i utrata zestawow, presetow i ustawien. Nie ruszac bez migracji.

Szczegoly techniczne kazdego ekranu i decyzje juz podjete: `docs/TECHNICZNE.md`.
Ten plik trzyma zasady projektu i ustalenia dla rzeczy w budowie.

## Zasady

- Teksty UI z polskimi znakami (od 2026-11-28, wybor uzytkownika): `index.html` i napisy w `js/`.
  Bez diakrytykow: identyfikatory, klucze, sciezki, komentarze i caly `jsx/host.jsx`
  (ExtendScript czyta plik w kodowaniu systemu - na Windowsie polskie litery by sie
  rozsypaly). Komunikaty z host.jsx zostaja na razie bez ogonkow. Akcent `#fff700`.
- CEP = Chromium 99. ExtendScript to ES3 - zadnego `let`, `const`, `=>`,
  `JSON` po stronie host.jsx poza wlasnym serializatorem.
- Kazda funkcja w `jsx/host.jsx` zwraca STRING z JSON-em (`ptStr` / `ptFail`).
- Logika czysta w osobnym pliku bez DOM i bez Premiere (`js/subs.js`,
  `js/grid.js`, `js/extras.js`), ekran w `*-ui.js`. Testy node na logice.
- Roznice miedzy macOS a Windows tylko w `js/cep.js` (`platform`, `isWin`,
  `tempDir`, `slash`, `resolveBin`, `restartHint`). Zadnych sciezek do
  programow na sztywno w ekranach.
- Kazde wywolanie ExtendScript blokuje Premiere. Petle robimy WEWNATRZ
  jednego wywolania, nie wysylamy setki wywolan z panelu.

## Ekrany

| Ekran | Stan |
|---|---|
| Easing, Wklejanie | dziala |
| Szkice (Rozdzialy, Beaty, Eksport shortow, SFX) | w budowie; karty w menu wyszarzone (`disabled`), nie da sie wejsc. Odblokowanie: usun `disabled` z karty w index.html |
| Napisy (Groq + SRT) | dziala, sprawdzone w Premiere 2026 na macOS; od 2026-09-28 style (1 slowo, Krotkie, Narasta, Klasyczne), wstawianie jako szablon `.mogrt` i "Wstaw ponownie" bez Groq - sprawdzone w atrapie, `.mogrt` NIEPRZETESTOWANY w Premiere |
| Auto-cut | dziala, sprawdzone w Premiere 2026 na macOS |
| Emoji | dziala; od 2026-09-18 obrazki z paczki PNG, nie z czcionki |
| Grid v2 | zbudowany, NIEPRZETESTOWANY w Premiere; od 2026-09-25 "Zapisz uklad z osi jako preset" (recznie ulozone klipy -> preset) i siatka do recznego ukladania (przyciaganie do komorek, Dopasuj, plynne animacje), sprawdzone w atrapie; od 2026-10-02 suwaki "Odstep miedzy elementami" (poziomo/pionowo, jednorazowo, tez na presecie; `Grid.spread`), sprawdzone w atrapie |
| YouTube (MP4 / MP3) | zbudowany 2026-09-19; yt-dlp + ffmpeg sprawdzone na zywo, ekran w atrapie; NIEPRZETESTOWANY w Premiere |
| Windows (caly panel) | zbudowany, NIEPRZETESTOWANY na Windowsie |
| Konfiguracja (eksport/import, menu > Panel) | zbudowana 2026-09-25, sprawdzona w atrapie |
| Podcast (kamera na mowiacej osobie) | zbudowany 2026-09-28; logika + prawdziwy ffmpeg + ptPodcastApply na atrapie; NIEPRZETESTOWANY w Premiere |
| Klucz Groq (menu > Panel) | 2026-10-26: w budowie (`data-test-only`). Pole + Zapisz: `GROQ_API_KEY` w `.env` panelu (`Config.envWith`), maska `gsk_...1234`, sprawdzenie `curl GET /openai/v1/models` (200 ok, 401 zly). Na tym Macu panel to link do repo - zapis zmienia `.env` w repo. Sprawdzone w atrapie, w Premiere NIESPRAWDZONE. `curlPath` przeniesiony do `CEP.curlPath` |
| Konto pxel.pl (logowanie, blokada) | 2026-10-29: dziala. Atrapa na lokalnym API (logowanie, zly login, brak dostepu, offline 2/8 dni, wygasniecie offline, wylogowanie) i Premiere na macOS (logowanie do api.pxel.pl, panel odblokowany, urzadzenie zapisane). Windows NIESPRAWDZONY. Sekcja "Konto pxel.pl" nizej |
| Lokalna transkrypcja (Napisy, whisper.cpp) | 2026-12-29: wydana w 0.5.1 na Macu i Windowsie. Pobierz + transkrypcja z opublikowanych plikow sprawdzone na Macu poza Premiere; programy na Windowsa sprawdzone na maszynie GitHuba bez karty graficznej. W Premiere, na prawdziwym Windowsie i na GPU przez Vulkan NIESPRAWDZONE. Sekcja "Lokalna transkrypcja" nizej |
| Exploder (tekst na warstwy slow) | 2026-10-05: w budowie (`data-test-only`). Klatka PNG z alfa i podzial sprawdzone w Premiere. Rozbij (wycinanie PNG + wstawianie na os) zbudowany, w Premiere NIESPRAWDZONY. Sekcja "Exploder" nizej |

## Folder roboczy i ekrany w budowie (2026-11-01)

Astemity na tym Macu = symlink `extensions/pl.mateusz.prtoolkit` -> repo
(`bash install.sh`). Zmiana kodu widoczna po Reload, zmiana
`CSXS/manifest.xml` = restart Premiere. W folderze jest `.git`, wiec
`CEP.isDev()` = prawda: updater wylaczony, ekrany w budowie widoczne.
Ustawienia w zwyklym `pr-toolkit`.

Ekran w budowie = karta i grupa z atrybutem `data-test-only` w index.html.
`main.js` pokazuje je tylko przy `CEP.isDev()` albo w atrapie z `?test`
w adresie (`mock.html?test`). W wydaniu (kopia bez `.git`) ukryte.

Panel "Astemity Test" (drugi panel, `tools/install-test.sh`, ustawienia
`pr-toolkit-test`) usuniety 2026-11-01 na prosbe uzytkownika: jeden panel.
Kopia v0.3.10 z `extensions/` przeniesiona do Kosza
(`pl.mateusz.prtoolkit-v0.3.10`), `subs-last.json` z testu przeniesiony
do `pr-toolkit`. Na Windowsie i u kolegow bez zmian - tam jest kopia z wydania.

## Wyglad (2026-09-29)

Prosba uzytkownika: nowoczesny, "apple look", kazda ikona w innym kolorze,
zolta poswiata na tle. Kafelki ikon jak w ustawieniach iOS (gradient w kolorze
narzedzia, bialy znak) - klasa `t-<ekran>` na `.menuIcon`; ta sama ikona
klonowana przy tytule ekranu (`main.js`). Tlo: `body::before` z gradientami,
`position: fixed` (jedna warstwa, przewijanie jej nie rysuje). Karty lekko
przezroczyste (`--surface`), paski przyklejone z rozmyciem (`--bar-bg`,
`--blur`), menu rozwijane i kontrolki pelne. Akcent `#fff700` bez zmian.
Start panelu: JS ok. 0,1 s - nie wymagal zmian.
2026-09-30: bez napisu pod logo. Edytor krzywej (Easing): klik-przesun-klik
jako glowny gest (Premiere opoznia ruch z wcisnietym przyciskiem), rysowanie
raz na klatke, Retina, wygladzanie widocznego uchwytu, Esc cofa. docs/TECHNICZNE.md,
"Edytor krzywej".

## Audyt wszystkich ekranow (2026-09-18)

Sprawdzone w atrapie, nie w Premiere. Co poprawione i dlaczego:

| Zmiana | Powod |
|---|---|
| Globalne `[hidden] { display: none !important }` | Klasy z `display` nadpisywaly `hidden`; wczesniej latane osobno per klasa. |
| Easing: podswietlenie chipa liczone po pokazaniu ekranu | Mierzone w ukrytym ekranie mialo rozmiar 0 - aktywna krzywa byla niewidoczna. |
| Zestawy: ekran przed `globalBar`, dolny pasek jak w innych ekranach | Ekran lezal w HTML za paskiem "Reload" - pasek wisial u gory, status bez paska. Jeden status `zsStatus`, przyciski Stworz / Zapisz / Anuluj na dole. |
| Auto-cut: zmiana ustawien lub zakresu kasuje wynik Sprawdz | "Potnij" cial wedlug starych liczb. |
| Auto-cut: przed cieciem porownanie sekwencji (nazwa, dlugosc, fps) | Plan z jednej sekwencji mogl pojsc na inna. |
| Auto-cut: prog do -10 dB | Prosba uzytkownika. |
| Auto-cut: wynik nad "Zaawansowane", przyciski z `.busy` | Wynik byl pod zwinietymi ustawieniami, brak znaku, ze cos trwa. |
| Grid: `grid-presets.json` w `CEP.configDir()` | Ten sam powod co `sets.json`: robocopy przy aktualizacji na Windowsie. Stary plik czytany awaryjnie. |
| Emoji: dlugosc w wierszu szukajki, wynik wstawienia trzyma sie 2,5 s | Pusty wiersz na jedno pole; najechanie na emoji zaslanialo blad. |
| Windows: `Cmd+` w komunikatach zamieniane na `Ctrl+` w `ExtrasUI.say` | Jeden punkt dla panelu i bledow z host.jsx. |

---

# Aktualizacje z GitHuba

Ustalenia z wywiadu 2026-09-19. Zbudowane 2026-09-19. Od 2026-09-21
wydania leza w PUBLICZNYM repo i panel nie ma juz pola tokenu - patrz
sekcja "Hosting wydan i instalatory" nizej. Sprawdzone:
- `test/test-update.js` - logika bez sieci + prawdziwe ditto na Macu
  (zip jak z release.sh, kopia na folder z `.env`: `.env` i stare pliki zostaja),
- atrapa macOS i Windows: pasek, pobranie z postepem, rozpakowanie,
  kopia (robocopy kod 1 = sukces), sprzatanie temp, folder z `.git` = wylaczone,
- paczka z `git archive`: 49 MB, bez `test/`, `tools/`, `.env`, `install.sh` z +x.
Czeka na: pierwsze wydanie v0.3.0, token, test 0.3.0 -> 0.3.1 na Windowsie.

Zmiana wzgledem planu: plik z wydania w dwoch krokach (z tokenem bez `-L`,
potem podpisany adres bez tokenu) zamiast `curl -L` z tokenem. Stare curl
(Windows 10 1803: 7.55) przekazywaly Authorization na inny host - token
wyciekalby do S3, a S3 odrzuca zapytanie z dwoma metodami autoryzacji.

## Cel

Nowa wersja panelu trafia na Windowsa (i na inne Maki) jednym klikiem
w panelu, bez rozpakowywania zipa i bez `install.bat`. Pelna instalacja
reczna jeszcze tylko raz: wersja 0.3.0, ktora ma juz updater.

## Wejscie

- Prywatne repo GitHub `mateuszcopik7/astemity` na koncie uzytkownika. Zrodlo: ten folder.
- Wydanie (release) z tagiem `vX.Y.Z` i plikiem `astemity-X.Y.Z.zip`.
  Zawartosc zipa taka sama jak dzisiejsza paczka (bez `test/`, `tools/`, `.env`).
- Token GitHub fine-grained: tylko to repo, uprawnienie Contents: read-only.
  Uzytkownik tworzy go sam i wkleja raz w panelu. Zapis w
  `CEP.configDir()/update.json`, nie w folderze panelu i nie w repo.

## Wyjscie

Pliki panelu podmienione w folderze, z ktorego Premiere go laduje
(`CEP.extensionPath()`). Komunikat "Zaktualizowano do X.Y.Z" i przycisk
"Przeladuj" (`CEP.reload()` - host.jsx + strona). Od 0.3.4; wczesniej
komunikat kazal restartowac Premiere.

## Przebieg

1. Start panelu: jedno ciche zapytanie o `releases/latest` (curl + token).
   Blad sieci lub brak tokenu = cisza, bez komunikatu przy starcie.
2. Nowsza wersja niz w `CSXS/manifest.xml` = pasek w menu > Panel, pod tokenem (od 0.3.2; wczesniej u gory menu):
   "Jest 0.3.1 - Aktualizuj". Przycisk "Sprawdz aktualizacje" dziala zawsze
   i wtedy bledy sa pokazane wprost (401 = zly/wygasly token).
3. Klik "Aktualizuj": zip do temp (curl), rozpakowanie (macOS `ditto -V -x -k`,
   Windows `tar -xvf`), kopia na folder panelu (macOS `ditto -V`, Windows
   `robocopy /E` bez `/NFL`) z pominieciem `.env`. Sprzatanie temp.
   Postep rozpakowania i kopii w %: liczba plikow z `tar -tf` wobec linii
   plikow z wyjscia programu (`Update.isFileLine`). Powod: na Windowsie
   kopia ~2000 plikow trwala dlugo bez znaku zycia - wygladalo na zaciecie.
   Liczenie sprawdzone na prawdziwym zipie 0.3.1 na macOS (1953 = 1953);
   format linii `tar -v` / robocopy na Windowsie NIESPRAWDZONY na zywo -
   w najgorszym razie brak procentow, instalacja idzie dalej.
4. Przycisk "Przeladuj" zamiast restartu - sprawdzone na Windowsie
   (0.3.3: Reload plugin wystarczyl). Wyjatek: manifest rozni sie czyms
   poza wersja (`Update.manifestChanged`, stary vs nowy przed kopia) -
   Premiere czyta manifest tylko przy starcie, wiec wtedy komunikat o
   restarcie i bez przycisku. Blad odczytu = restart (bezpieczniej).

Wydanie nowej wersji: na slowo uzytkownika. Skrypt `tools/release.sh`
podbija wersje w manifescie, buduje zip, commit + tag + push, `gh release create`.

## Decyzje i powody

| Decyzja | Powod |
|---|---|
| GitHub, repo z kodem prywatne | Wybor uzytkownika. Kod niewidoczny publicznie; wersje i historia za darmo. |
| Token w panelu (do 2026-09-21) | Prywatne repo nie dalo sie pobrac bez tokenu. Skasowany razem z przejsciem wydan do repo publicznego. |
| Sprawdzanie przy starcie + przycisk | Wybor uzytkownika. Instalacja zawsze na klik. |
| Updater wylaczony, gdy w folderze panelu jest `.git` | Ten Mac pracuje na folderze roboczym przez link - aktualizacja nadpisalaby kod w trakcie pracy. Inny Mac z paczki: updater dziala. Bez recznej flagi. |
| Caly zip przy kazdej wersji (~50 MB) | Najprostsze i zawsze spojne. Paczka roznicowa to osobny mechanizm do utrzymania dla oszczednosci kilkunastu sekund pobierania. |
| curl + systemowe rozpakowanie | curl juz uzywany (Napisy). `tar` jest w Windows 10 1803+, `ditto` na kazdym macOS. Zero nowych zaleznosci. |
| Wydanie tylko na slowo uzytkownika | Wybor uzytkownika. Nic nie idzie na GitHub samo. |
| Logika czysta w `js/update.js` | Zasada projektu: porownanie wersji, wybor pliku z wydania, argumenty curl i kopii, wykrycie `.git` - testy node bez sieci. |

## Zakres odciety

- Automatyczna instalacja bez klikniecia.
- Cofanie do starszej wersji z panelu (mozliwe recznie: zip z GitHuba).
- Usuwanie plikow, ktorych nie ma w nowej wersji. Zostaja, nie przeszkadzaja.
- Aktualizacja programow zewnetrznych (ffmpeg, yt-dlp, deno).
- Kanaly beta/stable.

## Kryterium sukcesu

1. Windows z 0.3.0: po wydaniu 0.3.1 panel po starcie pokazuje pasek,
   jeden klik + Przeladuj = nowa wersja w panelu.
2. `.env` z kluczem Groq, `sets.json` i presety Grid przezywaja aktualizacje.
3. Ten Mac (folder z `.git`): brak paska, brak zapytan do GitHuba.
4. Zly token: przycisk pokazuje czytelny blad, start panelu nie.

## Pliki

    js/update.js        czysta logika: wersje, wydanie, argumenty curl/rozpakowania/kopii
    js/update-ui.js     pasek, przycisk, pole tokenu
    tools/release.sh    wydanie: wersja, zip, tag, gh release
    .gitignore          .env, .DS_Store, tools/cache
    test/test-update.js testy logiki bez sieci
    PRZECZYTAJ-MNIE.txt instalacja reczna, token klik po kliku (w zipie)

---

# YouTube — pobieranie MP4 i MP3

Ustalenia z wywiadu 2026-09-18. Zbudowane 2026-09-19. Sprawdzone:
- `test/test-youtube.js` - logika bez sieci (80+ asercji),
- `YT_LIVE=1 node test/test-youtube.js` - prawdziwe yt-dlp i ffmpeg z argumentami
  z `youtube.js`: fragment 4K Max = dokladnie 10 s H.264 3840x2160, MP3 15 s,
  caly film Szybko = MP4 1080p60 H.264 + AAC (ok. 30 s na calosc),
- `CEP.spawn` + `kill()` na zywym yt-dlp: brak procesow w tle,
- ekran w atrapie: kolejka trzech pozycji, Anuluj, bledy, sprzatanie.
Czeka na test w Premiere (import do binu, `ptYtDir`, PATH przy starcie z Findera).

## Cel

Link do filmu z YouTube wklejony w panelu daje plik w projekcie Premiere:
MP4 w najwyzszej jakosci albo MP3 320 kbps. Bez przechodzenia przez strony
typu "YouTube downloader" i bez recznego importu.

Ryzyko nazwane uzytkownikowi: pobieranie lamie regulamin YouTube, a cudzy
material w filmie grozi Content ID albo strikiem. Decyzja, co pobierac, jest
po stronie uzytkownika.

## Wejscie

Link wklejony w pole na ekranie. Link z `&list=` bierze tylko film z `v=`
(`--no-playlist`). Obslugiwane: `youtube.com/watch`, `youtu.be`, `/shorts/`.

## Wyjscie

Plik w folderze `YouTube` obok `.prproj` (jak `AstemityImports` przy
Wklejaniu), zaimportowany do binu `YouTube` w projekcie. Nazwa:
`<tytul> [<id>].mp4` / `.mp3`, znaki niedozwolone wyciete. Na timeline nic
nie trafia.

## Przebieg

1. Wklejenie linku: `yt-dlp -J --no-playlist` (ok. 3 s). Podglad: miniatura,
   tytul, kanal, dlugosc, najwyzsza rozdzielczosc H.264 i najwyzsza w ogole.
2. Ustawienia tej pozycji:
   - Format: MP4 / MP3.
   - Jakosc MP4 (przelacznik przy kazdym pobraniu):
     **Szybko** - H.264 bez przekodowania, zwykle do 1080p.
     **Max** - najwyzsza rozdzielczosc i fps (4K60 = AV1/VP9), przekodowanie
     do H.264.
   - Fragment od-do (opcjonalnie, `m:ss` albo `h:mm:ss`).
3. "Dodaj do kolejki". Kazda pozycja ma wlasne ustawienia. Kolejka idzie po
   kolei, jedna pozycja naraz.
4. Pobieranie: yt-dlp z `--newline`, panel czyta procent, predkosc, ETA.
5. Obrobka ffmpeg (tez z paskiem postepu, `-progress pipe:1`):
   - MP4 Szybko bez fragmentu: yt-dlp sam skleja avc1 + m4a do MP4, bez ffmpeg.
   - MP4 Szybko z fragmentem / MP4 Max: dokladne ciecie + H.264.
   - Fragment w ogole nie idzie przez pobieranie calosci: `yt-dlp -J -f ...`
     daje adresy strumieni i naglowki, ffmpeg czyta je wprost z `-ss/-to`
     przed kazdym `-i`. Zmierzone: 10 s 4K w 13 s razem z siecia.
   - MP3: ciecie (gdy fragment) + libmp3lame 320 kbps.
6. Import do binu `YouTube` (`ptYtImport`, jedno wywolanie na plik).
7. Pliki posrednie w folderze tymczasowym, sprzatane zawsze, tez po bledzie
   i po Anuluj.

Anuluj: zabija yt-dlp albo ffmpeg razem z procesami potomnymi, pozycja
wraca jako "anulowana". Pozycje czekajace mozna usunac z kolejki.

## Integracje

| Co | Skad | Uwagi |
|---|---|---|
| yt-dlp | macOS: jest (`/opt/homebrew/bin`, 2026.08.19). Windows: `winget install yt-dlp.yt-dlp` | Szukany przez `CEP.resolveBin`, brak = podpowiedz instalacji. |
| deno | macOS: jest. Windows: `winget install DenoLand.Deno` | yt-dlp potrzebuje runtime JS do czesci formatow. Bez niego moze zabraknac najwyzszych jakosci - podpowiedz, nie blokada. |
| ffmpeg | jest (Napisy, Auto-cut) | Ten sam `ExtrasUI.ffmpegPath()`. |
| Premiere | `ptYtImport` w host.jsx | Import do binu po nazwie, jak `ptImportOne`. |

Bez kluczy API, bez kont, bez kosztow.

## Zmierzone, nie zalozone (2026-09-18, Big Buck Bunny 4K60, M2 Pro)

- H.264 (avc1) YouTube daje maksymalnie 1080p60. 1440p i 2160p tylko VP9 i AV1.
- Najlepsze audio: Opus 251 ok. 129 kbps albo AAC 140 ok. 129 kbps.
  Warianty `-drc` (kompresja dynamiki) pomijamy.
- `--download-sections` bez `--force-keyframes-at-cuts` tnie po keyframe'ach:
  prosba o 10 s dala 20 s. Z `--force-keyframes-at-cuts` yt-dlp przekodowuje
  libx264 na ok. 1,6 Mb/s - jakosc do niczego. Dlatego: yt-dlp pobiera
  szerszy kawalek, ffmpeg tnie dokladnie.
- `h264_videotoolbox` 60 Mb/s: 20 s 4K60 AV1 w 12,6 s, czyli ok. 0,6x czasu
  filmu. 10 min 4K60 = ok. 6 min przekodowania.

## Decyzje i powody

| Decyzja | Powod |
|---|---|
| Nowy ekran w panelu, nie skrypt | Wybor uzytkownika. Plik od razu w projekcie. |
| Import do binu, nie na timeline | Wybor uzytkownika. Pobrany film to zwykle material, nie gotowy kawalek osi. |
| Przelacznik Szybko / Max przy kazdym pobraniu | Wybor uzytkownika. Max 4K = minuty przekodowania, 1080p H.264 = od razu. |
| Max przekodowany sprzetowo do H.264 w MP4 | Wybor uzytkownika. Premiere nie czyta VP9, AV1 zalezy od sprzetu. Mac: `h264_videotoolbox`, Windows: `h264_nvenc` gdy dziala (proba jednej klatki), inaczej `libx264 -crf 18`. Bitrate z tabeli rozdzielczosc x fps. |
| MP3 320 kbps | Wybor uzytkownika. Zrodlo ma ok. 129 kbps - 320 nie doda jakosci, ale nie odejmie przy drugim kodowaniu. |
| Folder `YouTube` obok projektu, bin `YouTube` | Wybor uzytkownika. Projekt i media razem, osobno od wklejek. |
| Macos i Windows | Wybor uzytkownika, jak reszta panelu. |
| Tylko jeden film z linku z playlista | Wybor uzytkownika. Bez przypadkowego pobrania 200 plikow. |
| Kolejka z ustawieniami na pozycje | Wybor uzytkownika. |
| Procesy przez `child_process.spawn`, nie `CEP.exec` | `exec` oddaje wynik dopiero na koncu - bez postepu i bez Anuluj. Nowy `CEP.spawn` w cep.js: linie stdout na biezaco, `kill()` z procesami potomnymi (macOS: grupa procesow, Windows: `taskkill /T /F`). |
| Fragment: ffmpeg na adresach strumieni, nie `--download-sections` | Plik z `--download-sections` zaczyna sie na keyframe'ie, a znaczniki czasu sa wyzerowane - nie wiadomo, o ile przyciac. Adresy z `-J` + `-ss/-to` na wejsciu daja ciecie co do klatki. |
| Logika czysta w `js/youtube.js` | Zasada projektu: parsowanie linku, linii postepu, czasu `m:ss`, nazwy pliku, argumenty yt-dlp i ffmpeg, tabela bitrate - testy node bez sieci. |

## Zakres odciety

- Playlisty i kanaly w calosci.
- Napisy, miniatura jako plik, opis filmu.
- Filmy wymagajace logowania: prywatne, dla czlonkow, 18+ (cookies z
  przegladarki). Panel pokazuje blad yt-dlp wprost.
- Transmisje na zywo w trakcie.
- Wstawianie na timeline, wybor toru.
- Formaty inne niz MP4 H.264 i MP3 (WAV, ProRes, WebM).
- Pobieranie rownolegle.
- Automatyczna aktualizacja yt-dlp. Gdy YouTube cos zmieni, blad mowi:
  `brew upgrade yt-dlp` / `winget upgrade yt-dlp.yt-dlp`.

## Kryterium sukcesu

1. Link do filmu 4K daje w binie MP4 H.264 2160p w trybie Max i 1080p
   w trybie Szybko. Oba odtwarzaja sie w Premiere bez renderu audio.
2. MP3 320 kbps z tego samego linku.
3. Fragment 1:20-1:45 daje plik 25 s (+/- 1 klatka).
4. Anuluj w trakcie pobierania i w trakcie przekodowania: brak procesow
   yt-dlp/ffmpeg w tle, brak plikow posrednich.
5. Trzy linki w kolejce schodza po kolei bez klikania.

## Pliki (plan)

    js/youtube.js       czysta logika: link, postep, czas, nazwa, argumenty, bitrate
    js/youtube-ui.js    ekran: podglad, ustawienia, kolejka, postep, Anuluj
    js/cep.js           spawn (strumien linii + kill drzewa procesow)
    jsx/host.jsx        ptYtImport
    test/test-youtube.js  testy logiki bez sieci
    test/mock-premiere.js  atrapa: udawane yt-dlp -J i linie postepu

---

# Auto-cut — wycinanie ciszy

Ustalenia z wywiadu 2026-09-17. Zbudowane tego samego dnia.
Logika i ekran sprawdzone (36 testow + przeklikane w atrapie na obu
systemach). Krok 6 - samo ciecie w Premiere - czeka na test na zywym
programie. Szczegoly dzialania: docs/TECHNICZNE.md, sekcja "Auto-cut".

## Cel

Surowka po nagraniu ma przestoje: zaciecia, przerwy na mysl, poprawki.
Dzisiaj uzytkownik wycina je recznie. Panel ma to zrobic za niego.

Lokalnie, bez AI. Wykrywanie robi ffmpeg (`silencedetect`), ciecia robi
Premiere. Nic nie wychodzi do sieci.

## Wejscie

Aktywna sekwencja. Od 2026-09-26 dzwiek domyslnie wprost z plikow klipow
audio (ffmpeg, bez renderu). Mixdown calej sekwencji - tym samym eksportem,
ktorego uzywa ekran Napisy (`ptSubsExportAudio`, preset WAV mono 16 kHz) -
zostaje jako przelacznik i zapas.

Gdy sa ustawione In/Out, liczymy tylko ten zakres.

## Wyjscie

Pocieta **ta sama** sekwencja: ciche fragmenty usuniete, reszta zsunieta
w lewo. Zadnych nowych sekwencji, zadnych plikow na dysku.

## Przebieg

1. `ptAutoCutInfo` - sekwencja, fps, In/Out, liczba torow.
2. Eksport dzwieku (wspolny kod z Napisami). Panel czeka, az plik
   przestanie rosnac.
3. ffmpeg: `silencedetect=noise=<prog>dB:d=<min>` plus
   `ametadata=mode=print:file=<plik>`. Wykrycia laduja w pliku, nie na
   stderr - `CEP.exec` stderr przy sukcesie wyrzuca.
4. `js/autocut.js` (czysta logika): parsowanie, oddech, laczenie,
   przyciecie do klatek, odwrocenie na liste zakresow do wyciecia, statystyki.
5. Panel pokazuje: ile ciec, ile czasu wylatuje, nowa dlugosc. **Przycisk
   "Sprawdz" konczy tutaj** - nic nie tnie.
6. `ptAutoCutApply(zakresy)` - JEDNO wywolanie, petla w srodku ExtendScript.
   Idzie od konca do poczatku, zeby wczesniejsze czasy zostaly wazne.
7. Sprzata plik WAV i plik z wykryciami. Zawsze, tez po bledzie.

## Parametry

| Co | Domyslnie | Dlaczego |
|---|---|---|
| Prog ciszy | -30 dB | Lapie szum pokoju, nie lapie cichej mowy. Wyzej = wiecej wycietego. |
| Minimalna cisza | 1,5 s | Uzytkownik chce tylko dluzsze przestoje, nie pauzy miedzy zdaniami. |
| Oddech | 0,15 s | Ciecie tuz przy slowie, bez ucinania koncowek i wdechow. |
| Minimalny fragment | 0,3 s | Cisza krotsza od tego po dodaniu oddechu nie jest warta ciecia. |

Wszystko zapamietane w `localStorage` pod `prtoolkit.cut*` i schowane pod
"Zaawansowane" - domyslnie widac tylko sekwencje, wynik i dwa przyciski.

## Decyzje i powody

| Decyzja | Powod |
|---|---|
| `silencedetect` zamiast dekodowania PCM w JS | 30 minut dzwieku to 79 MB probek przez `execFile`. ffmpeg robi DSP w C i oddaje same granice. |
| Wykrycia do pliku (`ametadata`), nie ze stderr | `CEP.exec` na sukcesie oddaje tylko stdout. Dziala tez bez Node. |
| Ciecie na miejscu, nie XML do nowej sekwencji | Auto-cut jest pierwszym krokiem na surowce - nie ma jeszcze montazu, ktory mialby przezyc import. |
| Jedno wywolanie z cala lista zakresow | Koszt siedzi w liczbie wywolan, nie operacji. 150 ciec po jednym = minuty zamrozenia. |
| Bez duplikatu sekwencji | Decyzja uzytkownika - polega na Cmd+Z. |
| Analiza z mixdownu calej sekwencji | Decyzja uzytkownika, mimo ograniczenia przy gameplayu (nizej). |
| Przycisk "Sprawdz" osobno od "Potnij" | Dobranie progu na 30-minutowym materiale musi byc tanie i bez skutkow. |
| Dzwiek z plikow klipow zamiast mixdownu (2026-09-26, domyslne) | Zgloszenie: na Windowsie "strasznie wolny" - eksport mixdownu z Premiere renderuje cala sekwencje. ffmpeg `-vn` na plikach zrodlowych: 10 min w 0,8 s. Mixdown zostaje jako przelacznik i jako automatyczny zapas (zagniezdzone sekwencje, brak pliku). Kosztem: glosnosc i efekty klipow nie sa brane pod uwage. Czeka na test w Premiere na Windowsie. |
| Kazda sciezka audio czytana osobno, bez downmixu (2026-09-28) | Prosba uzytkownika. Plik z OBS ma mikrofon i gre w osobnych strumieniach; `-ac 1` na calym pliku mieszal je i gra zaslaniala pauzy. `AutoCut.groupStreams`: klipy z jednego pliku z tym samym poczatkiem = grupa, n-ty wg toru = n-ty strumien (`-map 0:a:n`) albo n-ty kanal (`pan=mono|c0=cn`) - rozstrzyga proba ffmpeg, czy strumien n-1 istnieje (`js/audio-src.js`). Wybor torow mowy "Mowa na" (`prtoolkit.cutSkip`); mixdown Premiere nadal slucha wszystkiego. Sprawdzone prawdziwym ffmpeg na pliku z 2 strumieniami i na stereo L/P. |
| In/Out czytane na nowo przy powrocie do panelu (2026-09-28) | Zgloszenie "auto-cut ma problem z In/Out". Znaczniki czytane tylko przy wejsciu na ekran - postawione potem na osi zostawialy przycisk In/Out wyszarzony, a brak znacznikow na wejsciu kasowal wybor In/Out. Teraz `ExtrasUI.onReturn` (mysz wjezdza na panel / fokus, max co 1,5 s) odswieza sekwencje; wybor In/Out zostaje zapamietany i wraca ze znacznikami; zakres wchodzi do klucza planu - przesuniete In/Out po Sprawdz kasuje wynik. To samo w Podcast i Napisy. |
| Out przesuwany po cieciu w In/Out (2026-09-28) | Po cieciu material miedzy znacznikami jest krotszy, a Out zostawal w starym miejscu i obejmowal cudzy kawalek. `ptSeqSetOut(Out - suma ciec)`, trzy postacie argumentu sprawdzane odczytem; nieudane = komunikat z docelowym czasem. NIEPRZETESTOWANE w Premiere. |
| Windows: ffmpeg bez okna konsoli, winget bez PATH, razor odporny na przecinek (2026-09-28) | Zgloszenie "duze problemy z auto-cutem na Windows" bez szczegolow. (1) `CEP.exec` (execFile) nie mial `windowsHide` - kazdy przebieg ffmpeg otwieral czarne okno i zabieral fokus. (2) ffmpeg z winget szukany tez w `WinGet/Packages/Gyan.FFmpeg*/.../bin` (`CEP.wingetBins`) - PATH Premiere jest sprzed instalacji, a link w `WinGet/Links` nie zawsze powstaje. (3) Razor: postac, ktora pociela w zlym miejscu (np. "10.4" czytane z przecinkiem), nie przerywa ciecia - probowana jest nastepna (timecode), zla postac zapamietana w `PT_CUT_BAD`. Dodatkowa granica bez dziury nic nie psuje. Sprawdzone w atrapie, NIE na Windowsie. |
| Ucieczki sciezki w filtrze ffmpeg | Na Windowsie `file=C:/...` w `ametadata` psulo filtr na dwukropku. `AutoCut.filterPath`: dwie warstwy ucieczek (opcja, potem opis filtra). Sprawdzone prawdziwym ffmpeg na sciezce z `:`, `'` i `,`. |

## Zakres odciety

- ~~Wskazywanie toru do analizy.~~ Zrobione 2026-09-28 ("Mowa na", tylko
  przy dzwieku z plikow).
- Podgladu fali w panelu nie ma. Podglad to liczby: ile ciec, ile wylatuje.
- Nie wykrywamy wypelniaczy ("yyy", "eee") - to juz nie jest cisza.
- Nie ruszamy muzyki ani efektow na osobnych torach: ripple tnie cala os.

## Niewiadome do sprawdzenia w Premiere

Auto-cut przeszedl prawdziwy test w Premiere 2026 na macOS (2026-09-17) -
tnie poprawnie. Ponizsze ustalenia zostaja jako zapis tego, co i dlaczego
bylo sprawdzane; nie sa juz otwartymi pytaniami.

1. **Rozstrzygniete w Premiere 2026 (macOS).** `razor(String(ticks))` nie
   rzuca bledu i nie tnie; `razor(String(sekundy))` tnie. Dlatego `secs` jest
   pierwsza w `ptCutForms`. Zasada dla calego ekranu: kazda proba sprawdzana
   po skutku, nigdy po braku wyjatku - a przy razorze nie tylko po liczbie
   klipow, ale i po tym, czy granica klipu powstala w zadanym punkcie
   (tolerancja 1.5 klatki).
   Drugi fakt z tej samej sesji: razor klei ciecie do kratki klatek, wiec
   granice klipu i zakres ciszy roznia sie nawet o klatke. Kwalifikacja klipu
   do usuniecia idzie po jego **srodku**, zakresy zaokraglamy do klatek, a
   przesuwanie startuje **tylko** gdy wszystkie usuniecia sie udaly - shift
   po nieudanym usunieciu nadpisuje material (raz sie tak stalo).
2. Czy `remove(ripple, shift)` w QE przesuwa **wszystkie** tory rowno.
   Jesli przesuwa tylko swoj, synchron obrazu z dzwiekiem sie rozjedzie
   i trzeba bedzie: pociac, usunac bez ripple, potem przesunac reszte recznie.
3. Klipy zlinkowane (obraz + dzwiek z kamery) - czy usuniecie jednego
   zabiera drugi.
4. Tory zablokowane i wyciszone - czy ripple je pomija.
5. Ile naprawde trwa 150 ciec w jednym wywolaniu.

## Pliki

    js/autocut.js      czysta logika: parsowanie silencedetect, oddech,
                       przyciecie do klatek, zakresy do wyciecia, statystyki
    js/autocut-ui.js   ekran: eksport, ffmpeg, podglad, zastosowanie
    jsx/host.jsx       ptAutoCutInfo, ptAutoCutSources, ptAutoCutProbe, ptAutoCutApply
    test/test-autocut.js  testy logiki na wygenerowanym dzwieku

Atrapa (`test/mock-premiere.js`) dostaje `MOCK.cut`: sekwencja, fps,
udawane wyjscie ffmpeg, liczba torow i wynik ciecia.

---

# Podcast — kamera na tej osobie, ktora mowi

Prosba uzytkownika 2026-09-28: 2 osoby, kazda na swoim torze audio; panel
ma przypisac tor audio do toru wideo (kamery), pociac oba tory wideo
w tych samych miejscach i wylaczyc widocznosc (Enable) kamery osoby,
ktora w danym miejscu nie mowi. Szczegoly dzialania: docs/TECHNICZNE.md, "Podcast".

## Decyzje i powody

| Decyzja | Powod |
|---|---|
| Mowca po przewadze glosnosci, nie po samej ciszy | Kazdy mikrofon slyszy tez druga osobe (przeslych). Sam prog lapalby przeslych jako mowe. RMS co 0,1 s i "Przewaga" 6 dB nad innymi torami. |
| Cisza i mowienie naraz trzymaja ostatnia osobe | Bez tego kamera skakalaby przy kazdej pauzie. Wide shot odciety - jest tylko tyle kamer, ile osob. |
| Min. ujecie 2 s, ignorowanie wypowiedzi do 0,4 s, wyprzedzenie 0,2 s | Typowy montaz rozmowy: bez migania, kaszel nie przelacza, kamera jest na osobie, zanim zacznie mowic. Wszystko w Zaawansowanych. |
| Enable (`disabled`), nie usuwanie klipow | Prosba uzytkownika ("odznaczona widocznosc"). Da sie recznie wlaczyc z powrotem. Zapis sprawdzany odczytem - ExtendScript nie rzuca, gdy nie przyjmie. |
| Ciecie wszystkich torow par w tych samych punktach | "Ciecie dwustronne" z prosby. Razor z Auto-cut, sprawdzany po skutku. Dzwiek nietkniety. |
| Odczyt z plikow, kazdy tor osobno | Ten sam kod co Auto-cut (`js/audio-src.js`). Wyciszony tor tez sie liczy - mikrofon wycisza sie na czas montazu. |

## Niewiadome do sprawdzenia w Premiere

1. `trackItem.disabled = true` z ExtendScript - czy Premiere 2026 przyjmuje.
   Panel sprawdza odczytem i mowi wprost, gdy nie.
2. Czy razor QE na torze wideo tnie tez zlinkowany dzwiek. Nie szkodzi
   (dzwiek bez przerw), ale zostawia dodatkowe ciecia na torach audio.
3. Ile trwa kilkaset ciec na 2 torach w jednym wywolaniu (godzinny podcast
   to ok. 300-600 ujec).

## Pliki

    js/podcast.js      czysta logika: filtr RMS, poziomy na osi, mowca, ujecia, plan
    js/podcast-ui.js   ekran: pary torow, Sprawdz, Potnij, pasek ujec
    js/audio-src.js    wspolny odczyt dzwieku z plikow (Auto-cut, Podcast)
    jsx/host.jsx       ptPodcastApply (+ ptAutoCutSources, ptAutoCutInfo z listami torow)
    test/test-podcast.js  logika, ptPodcastApply na atrapie, prawdziwy ffmpeg

---

# Napisy animowane — style i szablony .mogrt

Prosba uzytkownika 2026-09-28: "presety z napisami, automatyczne dodawanie
napisow" jak w darmowych produktach ZickFX (zickfx.com). Strona zablokowana
w srodowisku budowy - zrobione na wzor znanych paczek "animated captions"
(TikTok/Hormozi: jedno-trzy slowa, wielkie litery, animacja w szablonie).
Szczegoly: docs/TECHNICZNE.md, "Napisy".

## Decyzje i powody

| Decyzja | Powod |
|---|---|
| Wyglad i animacja z szablonu `.mogrt`, panel daje tekst i czas | ExtendScript nie tworzy grafik ani nie styluje napisow per slowo. Szablon to jedyna droga do animacji, a uzytkownik moze uzyc darmowych paczek (ZickFX i inne). Plikow ZickFX nie kopiujemy. |
| Styl = zestaw ustawien podzialu, widoczny i edytowalny | Jedno miejsce prawdy (pola ekranu). Zmiana pola gasi styl. |
| Narasta: wpis na kazde slowo | Efekt "pojawia sie slowo po slowie" bez szablonu - dziala tez w natywnej sciezce napisow. |
| Karaoke tylko przez szablon | SRT bez kolorow - Premiere zdejmuje znaczniki przy imporcie. |
| Tor szablonow: wolny nad materialem, inaczej nowy | `importMGT` na zajetym miejscu nadpisuje klipy. |
| Porcje po 40 napisow | Postep w panelu przy setkach napisow; petla i tak w ExtendScript. |
| "Wstaw ponownie" z `subs-last.json` | Proba innego stylu bez ponownego eksportu i bez placenia Groq. |
| Tekst w JSON-ie szablonu podmieniany regexem | ExtendScript nie ma JSON; eval + wlasny serializer moglby zgubic pola stylu. Podmiana samego `textEditValue`. |

## Niewiadome do sprawdzenia w Premiere

1. `seq.importMGT(sciezka, ticki jako napis, tor, 0)` - postac czasu. Panel
   szuka klipu na torze po czasie; gdy go nie ma - blad na liscie.
2. Zapis konca klipu (`clip.end = Time`) - trzy postacie, sprawdzane odczytem.
3. Szablony z After Effects: czy `getValue()` pola tekstu to napis, czy JSON.
   Obie postacie obsluzone.
4. Czas 200-500 importow `.mogrt` w jednym projekcie.

## Pliki

    js/subs.js            STYLES, styleOf, grow (narastanie), hold, clips (klipy .mogrt)
    js/subs-ui.js         styl, "Wstaw", szablon i pole, "Wstaw ponownie"
    js/cep.js             mogrtDir, findMogrts
    jsx/host.jsx          ptSubsMogrt (+ ptMgt*)
    test/test-subs-mogrt.js  ptSubsMogrt na atrapie: JSON Premiere, tekst AE, tory, bledy

---

# Lokalna transkrypcja — whisper.cpp w Napisach (2026-11-02, wydana 2026-12-29 w 0.5.1)

Prosba uzytkownika 2026-10-26: lokalna transkrypcja obok Groq, model
wybrany pod jakosc i szybkosc. Napisy bez klucza Groq i bez internetu
(po jednorazowym pobraniu modelu). Wazne przy sprzedazy na Naffy: klient
nie musi zakladac konta w Groq.

## Zmierzone, nie zalozone (2026-11-01, M2 Pro)

Dwa fragmenty po 190 s polskiego Minecrafta z muzyka w tle (GIBBON
Survival #01, jvras 100 dni hardcore). Wzorzec: Groq whisper-large-v3.
"Roznica" = procent slow innych niz w Groq.

| | Parakeet v3 (sherpa-onnx) | whisper.cpp turbo q8_0 | turbo q5_0 | Groq large-v3 |
|---|---|---|---|---|
| Roznica slow | 20,0% / 18,1% | 4,3% / 7,0% | 4,3% / 7,4% | wzorzec |
| Czas na 190 s | 13-17 s (CPU) | 13-18 s (Metal), 40 s bez GPU (`-ng`, 8 watkow) | 16-19 s (Metal) | 2 s |
| RAM | 2,0-2,5 GB, rosnie z dlugoscia | 1,2 GB, stale | 0,9 GB | - |
| Start slowa vs Groq, mediana / p90 | 0,08 / 0,34 s | 0,07-0,11 / 0,37-0,50 s | 0,11-0,17 / 0,50 s | - |
| Pobranie | 464 MB | 874 MB | 574 MB | - |

- Parakeet psuje angielski slang z gry ("kajpa" zamiast cave'a, "neter",
  "crea", "Protę 4") i koncowki ("mamy wioska", "zostań"). Turbo trafia
  "nether", "creepera", "protection 4", "blazy", "itemki".
- Turbo czasem gubi kropke - zdanie zaczyna sie mala litera.
- DTW (`-dtw large.v3.turbo -nfa`) nie poprawia czasow wzgledem tokenow.
- Groq tez ma wade: w jednym fragmencie zgubil polskie litery ("Id mi st
  nie dzi Ja si nie dam nabra"). Dotyczy Napisow juz dzis.

## Przebieg

1. Napisy: nowy wybor "Silnik: Lokalnie / Groq", domyslnie Lokalnie. Wybor
   modelu Groq (Dokladny / Szybki) widoczny tylko przy Groq. Jezyk dziala
   w obu (`-l pl` dla whisper-cli).
2. Lokalnie bez modelu: wiersz "Model lokalny: brak - Pobierz (ok. 880 MB)".
   Pobranie curl z postepem: program whisper-cli dla tej platformy + model.
   Plik do `.part` (`curl -C -` dociaga po przerwaniu), sprawdzenie SHA256,
   dopiero potem zmiana nazwy albo rozpakowanie - przerwane pobieranie nie
   zostawia polowy pliku. Pobierz zmienia sie w Anuluj.
3. Z modelem: wiersz "Model lokalny: gotowy - Usun", Usun na dwa klikniecia
   ("Na pewno?"), jak w Grid i Zestawach.
4. Transkrybuj: eksport audio jak dzis (`ptSubsExportAudio`), ffmpeg do WAV
   16 kHz mono, `whisper-cli -m model -f wav -l <jezyk> -t <watki> -ojf -pp`
   przez `CEP.spawn` (postep w statusie, "Zrob napisy" zmienia sie w
   Anuluj i zabija proces). JSON z
   `-ojf` zamieniany na `{words, segments}` jak z Groq - dalej `saveLast`,
   `place`, style i `.mogrt` bez zmian.

## Integracje

| Co | Skad | Rozmiar |
|---|---|---|
| whisper-cli macOS (arm64 + x86_64, statyczny, Metal wbudowany) | wlasny build z tagu v1.9.5 w GitHub Actions, plik `whisper-cli-macos` w astemity-releases | 16,2 MB |
| whisper-cli Windows x64 (Vulkan + CPU) | wlasny build z tagu v1.9.5 w GitHub Actions (`-DGGML_VULKAN=ON -DGGML_BACKEND_DL=ON`), `whisper-vulkan-win-x64.zip` w astemity-releases | 17,9 MB |
| whisper-cli Windows x64 (tylko CPU, zapas) | `whisper-bin-x64.zip` z ggml-org/whisper.cpp `b5454` (ten sam dzien co v1.9.5), kopia w astemity-releases | 8,9 MB |
| Model `ggml-large-v3-turbo-q8_0.bin` | Hugging Face `ggerganov/whisper.cpp`, SHA256 `317eb69c...e259a1` | 874 MB |

Folder: `whisper/` w `CEP.configDir()` (`pr-toolkit`).

## Decyzje i powody

| Decyzja | Powod |
|---|---|
| whisper.cpp large-v3-turbo, nie Parakeet v3 | Test wyzej: Parakeet 18-20% innych slow, turbo 4-7%. Wybor uzytkownika 2026-11-01 po tescie (wczesniej wybrany Parakeet). |
| q8_0, nie q5_0 | Na Metalu szybszy i dokladniejsze czasy slow. +300 MB pobrania. Wybor uzytkownika. |
| Bez dzielenia na kawalki | Whisper sam liczy okna po 30 s, RAM stale 1,2 GB. Plan z `silencedetect` (potrzebny dla Parakeet) odpada. |
| Czasy slow z tokenow `-ojf`, bez DTW | DTW nic nie dal w tescie. Slowo = tokeny od tokenu ze spacja na poczatku, koniec = koniec ostatniego tokenu. |
| Kopie programow w astemity-releases, osobne wydanie `whisper-1.9.5` z `--latest=false` | macOS nie ma gotowego programu. Paczki `bNNNN` z ggml-org to pre-release, moga zniknac. Updater czyta `releases/latest` - wydanie z programem nie moze go przykryc. SHA256 kazdego pliku w kodzie. |
| Windows: GPU przez Vulkan, wlasny build | Wybor uzytkownika 2026-11-01. Jeden program dla NVIDIA RTX, AMD i Intel, male pobranie. CUDA odrzucona: tylko NVIDIA, paczki 285-685 MB, obie starsze niz obsluga RTX 50 (CUDA 12.8). Gotowego programu z Vulkanem ggml-org nie wydaje. |
| Windows: zapasowo CPU | Gdy wersja Vulkan nie wystartuje (brak `vulkan-1.dll`, stary sterownik), panel uruchamia oficjalny program CPU i mowi o tym w statusie. Oba programy w jednym pobraniu - male. |
| Build programow w GitHub Actions w astemity-releases | Windows nie da sie zbudowac na tym Macu. Repo publiczne = Actions za darmo, kod whisper.cpp jest otwarty. Workflow uruchamiany recznie, tylko na slowo uzytkownika. |
| Domyslnie Lokalnie, Groq zostaje jako przelacznik | Wybor uzytkownika. |
| Pobranie z panelu, nie w instalatorze | Wybor uzytkownika. Zip panelu zostaje maly (~50 MB). |
| Od 2026-12-29 widoczna w wydaniu, na Macu i Windowsie | Prosba uzytkownika: "musi byc whisper wszedzie". Wczesniej w budowie (`data-test-only`), w wydaniu Napisy szly zawsze przez Groq. |
| Programy uruchamiane z folderu `whisper` (`cwd`), w argumentach same nazwy plikow | `whisper-cli` 1.9.5 na Windowsie dostaje argumenty w kodowaniu systemu, a sciezke modelu czyta jako UTF-8 - przy `C:/Users/Łukasz` nie otworzylby modelu. WAV jest na czas pracy przenoszony do tego folderu. |
| Windows bez GPU: watki = rdzenie - 2 | Premiere zostaje responsywny. Przy GPU 4 watki. Zgoda uzytkownika 2026-11-02 ("rob" na plan). |
| Rozmiary i SHA256 programow wpisane po buildzie | Pusty `sha256` w `js/whisper.js` = plik niewydany, Pobierz mowi o tym zamiast pobierac. |
| Licencje: whisper.cpp MIT, model Whisper MIT | Sprzedaz na Naffy dozwolona. Wpis w README. |

## Zakres odciety

- CUDA na Windows (zamiast niej Vulkan).
- Wybor modelu lokalnego - jeden model.
- VAD (`--vad`, model silero 0,9 MB) - dopiero gdy pojawia sie wymyslone
  zdania na muzyce lub ciszy. W tescie ich nie bylo.
- Parakeet i sherpa-onnx.

## Niewiadome do sprawdzenia

1. Windows: czas na prawdziwym laptopie - Vulkan na RTX i sam CPU (M2 Pro
   bez GPU: 40 s na 190 s). Czy build Vulkan sam przechodzi na CPU bez karty.
   RTX 50 na Vulkanie. Wynik Vulkan vs CPU - ten sam tekst?
2. macOS Intel: build x86_64, Metal na starszych GPU - czy dziala i jak szybko.
3. whisper-cli uruchomiony z panelu CEP (Metal z procesu potomnego Premiere).
   Poza panelem sprawdzone: build statyczny, sciezki z polskimi znakami i
   spacjami, postep `whisper_print_progress_callback: progress =  15%`.
4. Film 10-20 min: czas, RAM, wymyslone zdania na muzyce.
5. Vulkan na prawdziwej karcie (NVIDIA, AMD, Intel) - maszyna GitHuba jej nie ma.

Sprawdzone 2026-12-29 w workflow `build-whisper.yml` (model turbo q8_0, folder
`Zażółć Łukasz`, 11 s nagrania): oba programy na Windowsie, 28 s na 4 rdzeniach
bez karty - program Vulkan sam schodzi na procesor. Program na Maca budowany na
`macos-15-intel`: `macos-14` wycofany, maszyny ARM nie byly dostepne.

## Brak Whispera u znajomego (2026-12-29)

Znajomy pobral wydanie 0.5.0 na Windowsa - Napisy bez Whispera. Dwie przyczyny:
wiersz Silnik ukryty w wydaniu i programy nigdy nie opublikowane (pusty SHA256).
Naprawione w 0.5.1. Nowa wersja whisper.cpp: `tools/sync-releases-repo.sh`,
workflow Whisper, rozmiary i SHA256 do `js/whisper.js`, wydanie panelu.
`test/test-whisper.js` nie przechodzi, gdy brakuje sumy albo wiersz jest ukryty -
`release.sh` wtedy nie wyda panelu.

## Kryterium sukcesu

- Film 10 min w Premiere na macOS: napisy lokalnie bez klucza Groq,
  tekst porownywalny z Groq, czas ponizej 1,5 min na M2 Pro.
- Pobierz / Anuluj / Usun dzialaja, po przerwaniu nie zostaje polowa pliku.
- Groq dziala jak przed zmiana.

## Pliki

    js/whisper.js           adresy, rozmiary i SHA256 per platforma, watki,
                            argumenty whisper-cli, JSON -ojf -> {words, segments}, postep
    js/whisper-ui.js        wiersz Model: Pobierz / Anuluj / Usun, uruchomienie
                            whisper-cli (najpierw GPU, potem zapasowy CPU)
    js/subs-ui.js           przelacznik Silnik, ffmpeg do WAV 16 kHz, Anuluj na "Zrob napisy"
    js/cep.js               cpuCount, sha256File, makeExecutable
    index.html, css         wiersze Silnik i Model
    test/test-whisper.js    logika na test/whisper-sample.json (prawdziwy wynik -ojf)
    installer/.github/workflows/build-whisper.yml
                            build w astemity-releases (wysyla tools/sync-releases-repo.sh):
                            macOS universal, Windows Vulkan, kopia CPU z ggml-org,
                            wydanie whisper-1.9.5 --latest=false. build-exe.yml
                            pomija wydania inne niz v*.

---

# Emoji — paczka PNG zamiast czcionki

Do 2026-09-17 ekran rysowal emoji czcionka systemowa na canvasie. Na Windowsie
dawalo to emoji Segoe UI, czyli inny wyglad niz na Macu. Od 2026-09-18 panel
czyta gotowe PNG z `assets/emoji/`, generowane raz na macOS.

## Decyzje i powody

| Decyzja | Powod |
|---|---|
| Paczka PNG, nie czcionka skopiowana na Windows | Czcionka to 183 MB i nieznane wsparcie tabeli `sbix` w Chromium 99 na Windowsie — test wymagalby maszyny uzytkownika, a porazka oznaczalaby stracona robote. Paczka dziala na pewno. |
| Jeden rozmiar: 160 px | Tyle ma najwieksza bitmapa w czcionce Apple. Zmierzone: paczka 1024 px wazylaby 684 MB (sr. 366 KB/plik) i nie miala ani jednego detalu wiecej, a siatka pickera z kafelkami 1024 px zjadlaby ~4 MB pamieci na kafelek. |
| macOS tez czyta z paczki | Jedna sciezka kodu, identyczny PNG na obu systemach, wypadlo sprawdzanie czcionki (`fontChecker`) przy kazdym wejsciu na ekran. |
| Bez odcieni skory | 1650 wariantow potroiloby paczke do ~90 MB przy marginalnym zysku. Kolumna zostaje w `emoji-data.js`, panel jej nie czyta. |
| Generator w JXA (Cocoa), nie w Node | Render bitmap Apple wymaga `NSFont` i `NSBitmapImageRep`. W Node trzeba by natywnego modulu; `osascript -l JavaScript` jest na kazdym Macu, tak jak `bin/clipboard.js`. |
| Adres paczki z tagu `<script>`, nie z `CEP.extensionPath()` | Panel lezy w korzeniu, atrapa w `test/`. Odczyt `src` tagu, ktory zaladowal `pack.js`, daje poprawna baze w obu miejscach bez wiedzy o atrapie w kodzie produkcyjnym. |

## Sprawdzone, nie zalozone

- Glif Apple zajmuje dokladnie kwadrat `rozmiar x rozmiar`, osadzony
  `rozmiar * 0.1875` nad punktem rysowania — zmierzone alfa-bboxem na 20 emoji
  z roznych grup (ZWJ, flagi, keycapy, symbole). Stad brak przycinania po alfa.
- `coveredCharacterSet` + szerokosc `<= 1.35 * rozmiar` wylapuja emoji, ktorych
  czcionka nie ma. Na macOS 26.6.2 nie odpadlo **nic** — 1914 z 1914.
- W JXA `$.NSGraphicsContext.setCurrentContext(ctx)` dziala, a przypisanie
  `.currentContext = ctx` daje pusty obraz. `NSAttributedString.alloc
  .initWithStringAttributes` jest w JXA `undefined` — trzeba `NSString
  .drawAtPointWithAttributes`.

## Zakres odciety

- Odcienie skory (patrz wyzej).
- Automatyczna regeneracja paczki. Uruchamia sie ja recznie po aktualizacji
  macOS; panel bez paczki mowi wprost, jaka komende wpisac.

---

# Zestawy Efektow — skrot na presety i efekty

Ustalenia z wywiadu 2026-09-18. Zbudowane. Pierwszy test w Premiere
(2026-09-18): Transform "nie wchodzil", keyframe'y sie psuly. Przyczyna
znaleziona w pliku, nie w Premiere: parser czytal `CurrentValue`, ktore
w .prfpset jest smieciem (Skala 0, Krycie 0 - klip znikal). Druga wersja
(2026-09-18, po poludniu): wartosci z `StartKeyframe`, punkty `x:y`,
przelaczniki, kolory, kotwica presetu (IN/OUT/skalowany), krzywe bezier
wypalane co klatke, zrzut z klipu probkowany co klatke. Czeka na test
w Premiere.

Poprawka 2026-09-25 (zgloszenie: czarny cien z zestawu wchodzil niebieski).
Kolor z "Pobierz z klipu" szedl jako surowa liczba 64-bit ARGB przez
`String()` ExtendScript, ktory tnie do 15 cyfr - ginal kanal niebieski.
Teraz kanaly `[a, r, g, b]` + `hex` rozkladane w host.jsx (`ptSetsColor`),
zapis `setColorValue` sprawdzany po skutku (`ptSetsSetColor`: odczyt liczby,
przy niezgodnosci inna kolejnosc argumentow, na koncu `setValue` z liczba).
Stare zapisy naprawiane przy nakladaniu (`Sets.fixParam`), edytor prosi
o ponowne pobranie. Ruch i Krycie z klipu pobierane w calosci (takze bez
kluczy); parametry z wartoscia domyslna przychodza wylaczone, w edytorze
kazdy do wlaczenia. Sprawdzone na atrapie, czeka na Premiere.

Drugi test (2026-09-18): czas kluczy dobry (`base.first` = `clipIn`), ale
Transform i blur popsute. Przyczyna z logu: QE wstawia nowy efekt na GORE
listy, a kod bral "ostatni komponent o tej nazwie", czyli stary efekt. Klucze
kilku presetow ladowaly w jednym Transformie, reszta zostawala pusta.
Poprawka: nowy efekt poznajemy po roznicy odciskow komponentow przed i po
dodaniu, efekty dodajemy od konca. Sprawdzone na atrapie
(`test/test-sets-host.js`), czeka na test w Premiere. Log pokazuje
`at` (gdzie wszedl kazdy efekt) i `order` (kolejnosc na klipie).

## Cel

Uzytkownik naklada na klipy te same rzeczy w kolko: kilka swoich presetow plus
kilka zwyklych efektow, po kolei, recznie. Zestaw to skrot: raz zlozony, potem
jeden klik i wszystko wchodzi na wszystkie zaznaczone klipy.

Zestaw jest lista wskaznikow, nie kopia klipu. Nie robimy zrzutu ustawien
z timeline'u.

## Wejscie

1. **Preset z biblioteki Premiere** — szukajka po nazwie, takiej jak w panelu
   Effects. Panel indeksuje `Effect Presets and Custom Items.prfpset`
   strumieniem i trzyma w pamieci same nazwy z pozycja w pliku. Wybrany preset
   czyta po zakresie bajtow i parsuje na miejscu.
2. **Plik `.prfpset` z Findera** — upuszczony na strefe w ekranie. Ta sama
   budowa, ten sam parser. Plik z kilkoma presetami daje pierwszy z nich.
3. **Efekt** — z listy Premiere, z ta sama szukajka. Lista z QE
   (`ptSetsEffectList`), nazwy wyswietlane.
4. **Zrzut z klipu** — "Pobierz z klipu" czyta wszystkie efekty zaznaczonego
   klipu z wartosciami i keyframe'ami (`ptSetsGrab`). Indeksy parametrow
   pochodza z Premiere, wiec przy nakladaniu nic sie nie przesuwa. Dodane na
   prosbe uzytkownika 2026-09-18 po pierwszym tescie: presety z pliku psuly
   Transform i keyframe'y.

## Wyjscie

Zaznaczone klipy w aktywnej sekwencji z nalozonymi efektami. Na dysku tylko
`sets.json`, nic do sieci.

## Przebieg

1. Panel wczytuje `sets.json` z katalogu uzytkownika, pokazuje liste zestawow.
2. "Stworz zestaw" otwiera edytor: nazwa, szukajka, strefa na plik, lista
   pozycji ze strzalkami i krzyzykiem.
3. Dodanie pozycji parsuje preset od razu — blad widac w chwili dodania,
   nie przy nakladaniu.
4. "Zapisz" zapisuje caly `sets.json`. "Anuluj" odrzuca kopie robocza.
5. "Naloz" wysyla zestaw jednym wywolaniem `ptSetsApply`. Petla po zaznaczonych
   klipach i po pozycjach siedzi w ExtendScript.
6. Panel pokazuje: ile klipow, ile efektow, co nie weszlo i dlaczego.

## Format zapisu

`~/Library/Application Support/pr-toolkit/sets.json` na macOS,
`%APPDATA%\pr-toolkit\sets.json` na Windowsie. `CEP.configDir()`.

    { "version": 1, "sets": [ {
        "id": "...", "name": "Wejscie obrazu",
        "items": [
          { "kind": "effect", "displayName": "Gaussian Blur", "media": "video" },
          { "kind": "preset", "name": "tiny jump",
            "comps": [ { "matchName": "AE.ADBE Geometry2",
              "displayName": "Transform", "media": "video",
              "params": [ { "id": 3, "name": "Scale Height", "index": 1,
                "value": 102, "keys": [ { "t": 0, "v": 95 },
                                        { "t": 0.088, "v": 100 } ] } ] } ] }
        ] } ] }

## Budowa pliku .prfpset

Zmierzone na bibliotece uzytkownika, nie zalozone.

- Czysty XML, UTF-8, `<PremiereData Version="3">`. Obiekty leza w kolejnosci
  zaleznosci: `TreeItem` z `<Name>`, potem `FilterPresetItem`, potem
  `FilterPreset`, komponent i parametry. Wpis konczy sie tam, gdzie zaczyna
  sie nastepny `TreeItem` albo `BinTreeItem` — dlatego wystarczy jeden przebieg.
- Biblioteka: 69 423 040 bajtow, 2786 wpisow, 2421 presetow, 365 folderow.
  Parser radzi sobie z 2383, odrzuca 38 z `PremiereFilterPrivateData`.
- Wartosc stala: drugie pole `StartKeyframe`. `CurrentValue` to smiec
  (w 22 704 z 60 202 parametrow inne niz StartKeyframe, np. Skala 0).
  Formaty: `100.` liczba, `0.5:0.5` punkt znormalizowany, `true`/`false`,
  typ kontrolki 5 = kolor 64-bit (po 16 bitow ARGB, wartosc = starszy bajt).
  `Arb*Param` (maski, LUT, krzywe Lumetri) to bloby - pomijane z komunikatem.
- Keyframe: `ticks,wartosc,interp,flagi,inPredkosc,inWplyw,outPredkosc,outWplyw`
  plus dla punktu 2 flagi i styczne przestrzenne `inX,inY,outX,outY`.
  interp: 0 liniowy, 4 hold, 5 bezier. Predkosc w jednostkach na sekunde
  (sprawdzone wzgledem nachylenia odcinkow). Klucze tylko gdy `IsTimeVarying`.
- `<Type>` presetu = kotwica: 1 do poczatku klipu (czas od `AnchorInPoint`),
  2 do konca klipu (czas od `AnchorOutPoint`), 0 rozciagany na dlugosc klipu.
  W bibliotece: 2152 / 145 / 1471. Presety Persona *_OUT to typ 2.
- Indeks calej biblioteki w node: 347 ms. W panelu idzie strumieniem po 1 MB.

## Decyzje i powody

| Decyzja | Powod |
|---|---|
| Presety z indeksu biblioteki, nie z eksportu do pliku | Uzytkownik ma presety w panelu Effects, nie na dysku. Eksport kazdego z osobna to robota reczna przy kazdej pozycji. Indeks to jeden przebieg po pliku, 347 ms, a w pamieci zostaja same nazwy. Zmiana wczesniejszej decyzji "nie parsujemy biblioteki" — tamta zakladala parsowanie calosci w Chromium, a my parsujemy jeden wpis po zakresie bajtow. |
| Strumien plus odczyt zakresu, nie `readFileSync` | 69 MB jako tekst w panelu to okolo 140 MB pamieci. Strumien po 1 MB oddaje watek miedzy kawalkami, a `CEP.readRange` czyta tylko wybrany wpis. |
| Sonda skasowana | Ekran Zestawy Efektow sam mowi, co dostal i czego nie. Osobny ekran do rozpoznania byl droga naokolo. |
| Zestaw nakladany klikiem, nie przeciagnieciem na timeline | CEP nie umie upuszczac na timeline Premiere. Nie ma na to API. |
| Preset odtwarzany z XML, nie nakladany przez Premiere | Premiere nie ma funkcji "nalozy preset na klip". Jedyna droga: przeczytac plik, dodac efekt przez QE, wpisac wartosci. |
| Presety z `PremiereFilterPrivateData` odrzucane przy dodaniu | Stan siedzi w nieprzezroczystym blobie base64 (Lumetri, Warp Stabilizer, Ultra Key). ExtendScript nie ma settera. Uzytkownik: "po prostu nie bedzie opcji dodania Lumetri". |
| Kotwica presetu jak w Premiere | IN liczony od poczatku klipu, OUT od konca, typ 0 rozciagany. Bez tego wyjscia (SLIDE_OUT, 4.4-5.0 s) ladowaly poza krotkim klipem. |
| Krzywa wypalana co klatke, potem odchudzana | ExtendScript nie ustawia uchwytow beziera (sprawdzone przy easingu). Panel liczy krzywa z uchwytow presetu i wstawia klucze liniowe; klucze lezace na prostej (odchylka < 1/5000 zakresu) wypadaja. SLIDE_IN: 19 kluczy. |
| Klucze poza klipem obcinane | Presety 60 s (CS_FAST) mialy 3000 kluczy na klip 3 s. Zostaje po jednym za kazda krawedzia. Max na bibliotece przy klipie 3 s: 160. |
| Nakladanie w dwoch wywolaniach | `ptSetsClips` daje dlugosci i fps, panel liczy klucze na klip (kotwica zalezy od dlugosci), `ptSetsApply` wpisuje. Klipy tej samej dlugosci dziela operacje. |
| Czas w Premiere = czas mediow | `inPoint + czas_na_osi * predkosc`. Wniosek z pliku: `AnchorInPoint` presetu to in-point klipu zrodlowego, a pierwszy klucz lezy dokladnie na nim. Do potwierdzenia w Premiere (pole `base` w logu). Awaryjnie `set.timeBase` = "sekwencja" albo "klip". |
| Zrzut z klipu probkowany co klatke | `getValueAtTime` miedzy kluczami - krzywa 1:1 bez znajomosci uchwytow. Kazdy efekt klipu to osobna pozycja. Ruch i Krycie tylko z parametrami z kluczami, Zmiana czasu pomijana. |
| Nowy efekt po odcisku, nie po nazwie; dodawanie od konca | QE wstawia efekt na gore listy (log z 2026-09-18). Szukanie po nazwie trafialo w stary efekt. Od konca = kolejnosc na klipie jak w zestawie. |
| Efekt inny niz wbudowany zawsze dodawany | Wczesniej istniejacy Transform na klipie byl nadpisywany zamiast dodania drugiego. |
| Stare pozycje odswiezane po nazwie | Zestawy z pierwszej wersji (`fmt` != 2) przy "Naloz" parsuja sie jeszcze raz z biblioteki. Pozycje "Z klipu" w starym zapisie trzeba pobrac ponownie. |
| Nakladanie dodaje na wierzch | Istniejace efekty zostaja. Efekty wbudowane (Ruch, Krycie, Zmiana czasu) nadpisuja wartosci — nie da sie ich dodac drugi raz. |
| Wszystkie zaznaczone klipy naraz, jedno wywolanie | Ta sama zasada co w auto-cucie: koszt siedzi w liczbie wywolan. |
| Zapis w katalogu uzytkownika, nie w katalogu panelu | `install.bat` robi `robocopy /E` — plik obok `index.html` zniknalby przy aktualizacji. |
| Debugger na ekranie | Kazde wywolanie do Premiere (`ptSets*`) ladzie w logu w calosci, z przyciskiem Kopiuj. "Nie dziala" rozstrzygamy z logu, nie zgadywaniem. |
| Kopia zestawu na czas edycji | "Anuluj" ma naprawde cofac, takze po przestawieniu pozycji. |
| Plik .prfpset przez okno wyboru, drop jako dodatek | Drop z Findera w CEP (Chromium 99) niepewny. Przycisk "Z pliku .prfpset" otwiera `cep.fs.showOpenDialog`, a upuszczenie pliku na ten sam przycisk nadal dziala, jesli Premiere je przepusci. |
| Usuwanie bez okien systemowych | Zestaw: drugie klikniecie "Na pewno?" jak w Grid. Pozycja: od razu, z "Cofnij" w statusie. `window.confirm` w CEP wyglada obco. |
| "Naloz" blokuje liste do konca | Podwojny klik nakladal zestaw dwa razy. |
| Kolor jako kanaly + hex, nie liczba | Prosba uzytkownika: "pobrac wartosc w hex i taka sama dodac". Liczba 64-bit nie przezywa `String()` w ExtendScript. |
| Ruch/Krycie z klipu ze wszystkimi parametrami, domyslne wylaczone | Prosba uzytkownika (pozycja, obrot itd.). Wylaczone domyslne = nakladanie nie przesuwa klipow bez potrzeby. |
| Foldery zestawow (2026-09-25) | Prosba uzytkownika: grupowanie i przeciaganie zestawow do folderow. `set.folder` = nazwa, `file.folders` = kolejnosc i puste foldery (`Sets.folderList/addFolder/moveSet/renameFolder/removeFolder/grouped`). Foldery u gory, zwijane (`prtoolkit.setsCollapsed`), pod nimi zestawy bez folderu. Przeciaganie HTML5; klasy w dragstart dopiero po `setTimeout(0)` (zmiana ukladu w dragstart przerywa przeciaganie w Chromium), przerysowanie po drop tez po `setTimeout(0)`. Zapas bez przeciagania: pole "Folder" w edycji zestawu. Usuniecie folderu nie usuwa zestawow. Eksport konfiguracji niesie foldery (`setFolders`). Przeciaganie w samym Premiere NIESPRAWDZONE - Premiere opoznia ruch myszy przy wcisnietym przycisku (patrz Grid). |
| "Wyczysc efekty" i "Reset Ruchu" - dwa osobne przyciski (2026-09-25) | Prosba uzytkownika: czyszczenie z efektow bez ruszania Ruchu, Ruch osobno. `ptSetsClear('fx')`: `getComponentAt(i).remove()` od konca, zapas QE `removeEffects` (odcisk Ruchu/Krycia przed i po - gdy removeEffects je zresetuje, uwaga w statusie). `ptSetsClear('motion')`: Ruch i Krycie do domyslnych bez kluczy, efekty zostaja. Skutek liczony po komponentach. Dwa klikniecia, bo kasuja prace na klipie. Czeka na test w Premiere. |

## Zakres odciety

- Przeciaganie zestawu z panelu na klip w timeline. Niemozliwe w CEP.
- Przeciaganie presetu z panelu Effects do panelu. Sprawdzone w Premiere
  2026-09-18: nie dochodzi do webview, Premiere nie ma API "naloz preset".
  Zastepstwo: przeciagnac na klip w Premiere, "Pobierz z klipu".
- Efekty z private data (Lumetri, Warp) z biblioteki. Ze zrzutu z klipu
  wchodza te parametry, ktore `getValue` oddaje jako liczbe albo tablice.
- Przejscia (transitions). Tylko efekty na klipach.

## Niewiadome do sprawdzenia w Premiere

Kazda konczy sie skutkiem w Premiere, nie brakiem wyjatku.

1. **Baza czasu.** Czy klucz wpisany na `inPoint + t` lezy t sekund od
   poczatku klipu na osi. Log: `base.first` vs `clipIn`.
2. **Interpolacja nowych kluczy.** Panel wola `setInterpolationTypeAtKey(t, 0)`
   (0 = liniowy wg enumu z pliku). Jesli enum inny - przy gestych kluczach
   roznicy nie widac, przy odcinkach liniowych tak.
3. **`setTimeVarying(false)`** czysci stare klucze na Ruchu/Krycie.
   Nadmiarowe klucze (np. dorzucony przez Premiere) panel usuwa i liczy
   w `extraKeys`.
4. **`getValueAtTime`** przy zrzucie z klipu. Bez niego zostaja same klucze
   (notatka w logu).
5. **`setColorValue`** dla kolorow z presetu.

## Pliki

    js/sets.js         czysta logika: indeks, parser .prfpset, kotwice, krzywe,
                       wypalanie i odchudzanie kluczy, zrzut z klipu, sets.json
    js/sets-ui.js      ekran: lista zestawow, edytor, szukajka, drop
    js/cep.js          configDir, writeText, readRange, readChunks, presetLibrary
    jsx/host.jsx       ptSetsEffectList, ptSetsClips, ptSetsApply, ptSetsGrab, ptSetsDiag, ptSetsClear
    test/test-sets.js  testy parsera na prawdziwej bibliotece
    test/test-sets-host.js  ptSetsApply z host.jsx na atrapie Premiere
                       (QE wstawia na gore albo na dol)
    test/mock-lib.js   atrapa biblioteki: wyciety prawdziwy preset plus Lumetri

---

# Hosting wydan i instalatory

Ustalenia z wywiadu 2026-09-21. Zbudowane tego samego dnia. Zastepuje
czesc ustalen z sekcji "Aktualizacje z GitHuba" (token, prywatne wydania).

## Cel

1. Paczki panelu pod publicznym linkiem, za darmo, bez tokenu.
2. Instalator zamiast recznego kopiowania plikow: `.exe` na Windows,
   `.dmg` na macOS.

Odbiorcy: uzytkownik i kilku kolegow. Nie produkt komercyjny.

## Dwa repozytoria

| Repo | Widocznosc | Co trzyma |
|---|---|---|
| `mateuszcopik7/astemity` | prywatne | kod, commity, tagi |
| `mateuszcopik7/astemity-releases` | publiczne | wydania (zip, dmg, exe), instrukcja, `.iss`, workflow |

Kod zostaje prywatny; publiczne sa same paczki. Zawartosc repo publicznego
(README, `installer/astemity.iss`, workflow) jest wersjonowana tutaj,
w `installer/`, i wysylana skryptem `tools/sync-releases-repo.sh`.

## Przebieg wydania

1. `tools/release.sh X.Y.Z "notatki"` - testy, wersja w manifescie, commit,
   tag, push do repo prywatnego.
2. Zip z tagu (bez `test/`, `tools/`, `installer/`, `CLAUDE.md`, `.env`).
3. DMG lokalnie (`installer/build-dmg.sh`, `hdiutil`).
4. `gh release create --repo mateuszcopik7/astemity-releases --target main`
   z zipem i DMG.
5. Opublikowanie wydania uruchamia workflow w repo publicznym: runner
   `windows-latest` pobiera zip z wydania, kompiluje `installer/astemity.iss`
   przez ISCC i dokleja `Astemity-X.Y.Z-instalator.exe` do tego wydania.
   Czas: 2-4 minuty. Podglad: `gh run watch --repo mateuszcopik7/astemity-releases`.

## Co robia instalatory

Windows (`.exe`, Inno Setup 6, bez praw administratora):
kopia do `%APPDATA%\Adobe\CEP\extensions\pl.mateusz.prtoolkit`,
`PlayerDebugMode=1` w `HKCU\Software\Adobe\CSXS.9-12`,
deinstalator w Ustawieniach systemu.

macOS (`.dmg`): `Zainstaluj Astemity.command` robi `defaults write
com.adobe.CSXS.9-12 PlayerDebugMode 1`, `ditto` do
`~/Library/Application Support/Adobe/CEP/extensions/pl.mateusz.prtoolkit`
i zdejmuje kwarantanne (`xattr -dr com.apple.quarantine`).
`Odinstaluj Astemity.command` usuwa panel; link do folderu roboczego
poznaje i kasuje sam link.

Oba deinstalatory pytaja o ustawienia z `CEP.configDir()` (`sets.json`,
presety Grid, `update.json` po starej wersji). Domyslna odpowiedz je
ZOSTAWIA. `.env` z kluczem Groq lezy w folderze panelu, wiec znika razem
z panelem bez pytania - tak samo jak cala reszta plikow panelu.

## Decyzje i powody

| Decyzja | Powod |
|---|---|
| Nowe publiczne repo tylko na wydania | Wybor uzytkownika. Kod zostaje prywatny, paczka ma publiczny link bez tokenu i bez konta GitHub po stronie kolegi. |
| Pole tokenu skasowane z panelu | Publiczne repo nie wymaga autoryzacji. Limit 60 zapytan na godzine na IP jest nieosiagalny przy jednym pytaniu na start. |
| Pobieranie jednym `curl -L`, bez kroku przez 302 | Dwa kroki istnialy tylko po to, zeby token nie wyciekl na S3. Bez tokenu nie ma czego chronic. |
| Bez podpisow cyfrowych, 0 zl | Wybor uzytkownika. SmartScreen i Gatekeeper omijane recznie, opisane w instrukcji dla odbiorcow. |
| `.exe` budowany na GitHub Actions | Inno Setup kompiluje sie tylko na Windowsie, a wydania robimy z Maca. Runner `windows-latest` ma Inno Setup 6 preinstalowany. Darmowe dla repo publicznego. |
| Workflow w repo publicznym, nie prywatnym | Jego wlasny `GITHUB_TOKEN` ma prawo zapisu tylko do swojego repo. Workflow w repo prywatnym musialby dostac osobny PAT do repo publicznego. |
| DMG budowany lokalnie | `hdiutil` jest na Macu, z ktorego robimy wydanie. Zaden runner nie jest potrzebny. |
| Deinstalator PYTA o ustawienia, domyslnie zostawia | Zmiana z 2026-09-21 (wczesniej: zostaw zawsze). Ponowna instalacja ma zastac zestawy i presety. |
| Windows: okno tak/nie zamiast checkboxa w kreatorze | Inno 6 ma strony kreatora tylko w instalatorze; deinstalator ich nie ma. `MsgBox` z `MB_DEFBUTTON2` daje ten sam skutek: domyslna odpowiedz zostawia ustawienia. |
| Deinstalator Windows kasuje caly folder panelu | Aktualizacje dokladaja pliki, ktorych instalator nie zna - samo `[Files]` zostawiloby smieci. |
| Instalator bez praw administratora | CEP czyta rozszerzenia z profilu uzytkownika. Prosba o admina tylko straszy. |
| Zrodlo `.iss` i workflow tutaj, kopia wysylana skryptem | Jedno miejsce prawdy. Repo publiczne nie jest edytowane recznie. |

## Zakres odciety

- Podpisy cyfrowe i notaryzacja u Apple.
- Instalator instalujacy ffmpeg, yt-dlp i deno.
- Aktualizacja przez instalator - od drugiej wersji robi to panel.
- Kanaly beta/stable, cofanie wersji z instalatora.

## Kryterium sukcesu

1. Kolega z linkiem do `releases/latest` instaluje panel dwoma klikami
   i widzi go w Premiere po restarcie.
2. `tools/release.sh` konczy sie wydaniem z trzema plikami: zip, dmg, exe.
3. Deinstalacja na obu systemach zostawia ustawienia, gdy uzytkownik nie
   powie inaczej.

## Stan na 2026-09-21

Zrobione i sprawdzone lokalnie: panel bez tokenu (12/12 testow), DMG
zbudowany i zamontowany (58 MB, skrypty z prawem wykonywania), repo
publiczne zalozone i wypelnione.

NIESPRAWDZONE: kompilacja `.iss` (potrzebne pierwsze wydanie, zeby
workflow ruszyl), instalator na zywym Windowsie, DMG na drugim Macu.

## Pliki

    installer/astemity.iss        instalator Windows (Inno Setup 6)
    installer/build-dmg.sh        obraz DMG dla macOS
    installer/mac/*.command       instalacja i deinstalacja na macOS
    installer/.github/workflows/build-exe.yml  budowa .exe na windows-latest
    installer/README-publiczne.md instrukcja dla odbiorcow = README repo publicznego
    tools/sync-releases-repo.sh   wysylka powyzszych do repo publicznego
    tools/release.sh              wydanie: repo prywatne + publiczne

---

# Exploder — tekst rozbity na warstwy slow

Ustalenia z wywiadu 2026-10-05. Sonda 1 w Premiere 26.2 wykluczyla metode
"kopia tekstu z jednym widocznym slowem" (wyniki nizej). Uzytkownik wybral
metode rastrowa (PNG). Etap 2: sonda klatki (`ptExplodeFrame` +
`ptExplodeRestore`, przycisk Podglad) - sprawdzona w Premiere, PNG ma
alfe (wyniki nizej). Etap 3: podzial pikseli `Explode.segment` - zbudowany,
podglad ramek na ekranie, sprawdzony na prawdziwej klatce. Etap 4: Rozbij
(wycinanie PNG w panelu, `ptExplodeApply` w host.jsx) - zbudowany,
w Premiere NIESPRAWDZONY. Sondy z etapu 1 usuniete z kodu.

## Wynik sondy 2 - klatka (2026-10-05, Premiere 26.2.0)

- QE `exportFramePNG(timecode, sciezka)` dziala i DOPISUJE `.png`: podane
  `x.png` daje plik `x.png.png`. Panel szuka obu nazw.
- PNG w rozdzielczosci sekwencji (1080x1920) z PRAWDZIWA alfa: 2 038 383 px
  przezroczystych, 7608 polprzezroczystych (antyaliasing), 27 609 pelnych.
  Wariant z dwoma tlami niepotrzebny.
- Klatka: srodek klipu, timecode z `Time.getFormatted` (`00:00:02:15`).
- `setMute` + `ptExplodeRestore`: 3 sciezki przywrocone, bez bledu.
  Wszystkie byly wczesniej wlaczone (`muted` = false x3).
- Potwierdzone na klipie z materialem pod tekstem (tekst na V2, wideo na
  V1): PNG identyczny jak bez materialu - `setMute` usuwa obraz innych
  sciezek z klatki.
- Podzial na prawdziwej klatce: 2 linie, 3 slowa, 15 liter - zgodny z
  tekstem.

## Rozbij - przebieg (zbudowany 2026-10-05)

1. Panel: `ptExplodeDir()` zaklada `<folder projektu>/<nazwa>_Astemity/explode`.
2. `ptExplodeTargets()` - zaznaczone klipy wideo w kolejnosci osi.
3. Dla kazdego klipu po kolei: `ptExplodeFrame(path, id)`, czekanie na
   PNG, `ptExplodeRestore`, `Explode.segment`, zapis PNG per kawalek
   (`CEP.writeBase64`). Nazwa `<klip>_<znacznik czasu>_<nr>.png` - nowa
   przy kazdym rozbiciu, Premiere nie podsuwa starej wersji.
4. Jedno wywolanie `ptExplodeApply(job)`: import do binu `Astemity Exploder`,
   kazdy PNG na pierwsza wolna, niezablokowana sciezke nad oryginalem
   (brak = nowa na gorze), in/out obrazu = dlugosc oryginalu, koniec
   poprawiany jak w `ptPlaceFile`, potem `clip.disabled = true` z odczytem.
   `offsets` per warstwa (na razie 0) - miejsce na schodek.
5. Keyframe'y w klipie: ostrzezenie w statusie, rozbicie i tak idzie
   (wyglad ze srodka klipu).

Niesprawdzone w Premiere: `clip.disabled` jako zapis, dlugosc PNG po
`setOutPoint`, czy 1080x1920 PNG wchodzi bez skalowania (ustawienie
"Scale to frame size" nie powinno zmienic obrazu o rozmiarze klatki).

## Podzial pikseli (`Explode.segment`)

Klatka RGBA, tusz = alfa >= 16 (slaba poswiata nie skleja slow). Linie po
pustych wierszach; kawalek nizszy niz 0.35 najwyzszej linii (kropka nad i,
kreska nad o) dolacza do najblizszej linii. W linii kolumny tuszu = litery;
slowa = litery sklejone, gdy przerwa < 0.2 wysokosci linii. Prostokat
wyciecia siega do srodka przerwy z sasiadem i do krawedzi klatki - wszystkie
razem pokrywaja klatke bez nakladania, wiec poswiata i antyaliasing nie
gina. Sprawdzone na tekscie z canvas (Arial bold 90 px, 2 linie): 4 slowa,
19 liter. Z grubym obrysem litery sie stykaja i lacza (zgodnie z metoda).

## Wynik sondy 1 (2026-10-05, Premiere 26.2.0)

- Tekst z Type: `clip.projectItem` = null, wiec `overwriteClip` nie ma czego
  wstawic. ExtendScript nie ma duplikowania klipu. Kopia klipu niemozliwa.
- `Source Text` (komponent `AE.ADBE Text`, parametr 0) z `getValue()` zwraca
  1 znak ("Ő") - dane binarne, nieczytelne. Tekstu i stylu nie da sie odczytac.
  JSON z `textEditValue` jest tylko w szablonach .mogrt.
- Komponenty: Opacity, Motion (z Crop L/T/R/B), Vector Motion, Text
  (Position, Scale, Rotation, Anchor, ...). `getMGTComponent()` = null.

## Metoda rastrowa (wybor uzytkownika 2026-10-05)

Klatka z samym tekstem (inne sciezki wideo wylaczone na czas renderu) do PNG
w rozdzielczosci sekwencji. Panel dzieli piksele na slowa/litery po
przerwach (tresci tekstu nie znamy). Kazde slowo = osobny PNG pelnej klatki
(reszta przezroczysta), wstawiony na sciezke nad oryginalem - pozycja
piksel w piksel. Warstwy nie sa edytowalnym tekstem.

Ustalenia:
| Decyzja | Powod |
|---|---|
| Tylko statyczny tekst, klatka ze srodka klipu | Wybor uzytkownika. Keyframe'y na klipie: ostrzezenie. |
| Podzial automatyczny, staly prog | Wybor uzytkownika (bez podgladu z suwakiem). |
| PNG obok projektu: `<nazwa projektu>_Astemity/explode`, bin `Astemity Exploder` | Wybor uzytkownika. |
| Efekty klipu wypalone w PNG | Wybor uzytkownika. PNG = to, co widac. |
| Litery nachodzace na siebie (kursywa, kerning) laczone w jedna warstwe | Wynika z metody - nie da sie ich rozdzielic po pikselach. |

## Cel

Klip tekstu z narzedzia Type rozbity na osobne warstwy: kazde slowo (albo
litera) na swojej sciezce, w dokladnie tym samym miejscu na ekranie co
w oryginale. Uzytkownik potem animuje kazda warstwe sam.

## Wejscie

- Zaznaczone klipy na osi: natywna grafika tekstowa Premiere (narzedzie
  Type / Essential Graphics). Wiele klipow naraz, kazdy rozbity osobno.
- Ustawienie: jednostka `slowa` albo `litery`.
- Tekst jedno- i wielowierszowy. Zawijanie w polu tekstowym bez znaczenia -
  podzial idzie po pikselach.

## Wyjscie

- Jedna warstwa PNG na slowo (lub litere), ten sam czas startu i konca co
  oryginal, wyglad 1:1 z klatki (efekty wypalone).
- Warstwy na wolnych sciezkach nad oryginalem: najpierw puste miejsca
  w tym przedziale czasu, brakujace sciezki dodawane na gorze.
- Oryginal wylaczony (disabled), nie usuniety.
- Spacje i puste linie nie daja warstw.

## Decyzje i powody

| Decyzja | Powod |
|---|---|
| Nowy ekran w menu, nie sekcja w Napisach | Wybor uzytkownika. |
| Slowa albo litery (przelacznik) | Wybor uzytkownika. Ten sam mechanizm, inny podzial. |
| Wszystkie warstwy z czasem oryginalu, bez schodka | Uzytkownik dopasowuje recznie. Kod dzielenia i wstawiania ma przyjmowac przesuniecie startu per warstwa (na razie 0), zeby schodek byl latwy do dodania. |
| Wolne sciezki nad oryginalem | Wybor uzytkownika: mniej sciezek niz zawsze nowe na gorze. |
| Oryginal wylaczony, nie usuniety | Latwy powrot bez Cmd+Z. |

## Zakres odciety

- Gotowe animacje wejscia (pop, fade, slide, krzywa z Easing) - moze pozniej.
- Schodek czasowy - moze pozniej (patrz decyzje).
- Szablony .mogrt (takze napisy z Astemity) i tekst z After Effects.
- Podzial na linie jako osobny tryb.

## Kryterium sukcesu

Na klipie tekstu z 2-3 liniami, wylaczenie oryginalu i wlaczenie warstw
nie zmienia obrazu na podgladzie (porownanie klatki przed i po, piksel
w piksel). Dziala na kilku zaznaczonych klipach naraz.

## Pliki

- `js/explode.js` - logika czysta: `segment` (podzial pikseli), `alphaStats`.
  Testy: `test/test-explode.js`.
- `js/explode-ui.js` - ekran: Podglad (ramki podzialu), Rozbij (PNG + wstawienie).
- `jsx/host.jsx` (koniec pliku) - `ptExplodeDir`, `ptExplodeTargets`,
  `ptExplodeFrame`, `ptExplodeRestore`, `ptExplodeApply` (cala petla po
  klipach w jednym wywolaniu). Wybor sciezki w host (`ptExplodeTrack`),
  nie w panelu - po kazdej warstwie stan osi sie zmienia.

---

# Konto pxel.pl - dostep do panelu (USUNIETE 2026-11-28, PRZYWROCONE 2026-12-11)

Blokada, logowanie, `js/auth*.js` i `test/test-auth.js` usuniete przy
przejsciu na open source. Ponizej zapis historyczny - nic z tego nie dziala.

Ustalenia 2026-10-28/29. Serwer, baza i strony: `../Strony/pxel-konta/CLAUDE.md`.
Panel od tej zmiany nie jest juz tylko dla jednego uzytkownika: kazdy, kto
go uzywa, loguje sie kontem z pxel.pl, a dostep nadaje wlasciciel w
`pxel.pl/admin`. Ten Mac (folder z `.git`) tez sie loguje - wybor uzytkownika.

## Przebieg

1. Start panelu: blokada (`#authGate`) widoczna od razu, zeby panel nie
   mignal. Jest sesja i swiezy dostep = blokada znika, w tle jedno
   `GET /access?product=astemity`.
2. Brak sesji: formularz email + haslo. Logowanie wysyla `device_id`
   (losowy, `prtoolkit.device`, zostaje po wylogowaniu) i nazwe komputera
   (`CEP.hostName`). Limit 2 komputerow na konto pilnuje serwer.
3. Odpowiedz `/access`: 200 = nowy stan, 401 = wylogowanie, siec/5xx = stan
   bez zmian.
4. Blokada: brak dostepu, data konca minela (takze offline), ponad 7 dni bez
   udanego sprawdzenia. Przyciski "Sprawdz ponownie" i "Wyloguj", linki do
   pxel.pl (`CEP.openUrl`).
5. Co minute ponowna ocena (data konca, limit offline), co 6 h pytanie serwera.
6. Menu > Panel > Konto: email, poziom, data konca, Wyloguj.

## Decyzje i powody

| Decyzja | Powod |
|---|---|
| `fetch`, nie curl | API ma CORS `*` i odpowiada JSON-em. curl w update-ui jest do pobierania plikow. Sprawdzone w Premiere na macOS 2026-10-29: zapytanie z `file://` przechodzi. |
| Stan w localStorage `prtoolkit.auth`, nie w `configDir` | Stan nalezy do instalacji panelu, nie do ustawien przenoszonych eksportem. Eksport konfiguracji go nie niesie. |
| Blokada w dniu konca takze offline | Wybor uzytkownika. Panel zna `expires_at` z ostatniego sprawdzenia. |
| Reload widoczny przy blokadzie | Blokada konczy sie nad paskiem `globalBar`. Po recznej instalacji nowej wersji Reload ma dzialac. |
| Atrapa na localhost pyta `localhost:8787` | Testy bez produkcyjnej bazy. Lokalne API: serwer `pxel-api` w `.claude/launch.json`. |
| Zamek dla uczciwych | Swiadomie: kod panelu jest czytelny, sprawdzenie da sie wyciac. Ustalone przy projekcie kont. |

## Pliki

    js/auth.js         czysta logika: decyzja (login/checking/no_access/expired/offline/ok),
                       odpowiedz serwera, kiedy pytac, komunikaty bledow
    js/auth-ui.js      blokada, logowanie, karta Konto, zapytania do api.pxel.pl
    js/cep.js          hostName, openUrl
    test/test-auth.js  testy logiki bez sieci

## Przed wydaniem

Wydanie z tym kodem zablokuje panel kazdemu bez konta z dostepem. Przed
`release.sh`: koledzy zakladaja konta, wlasciciel nadaje dostep w /admin.
Test w Premiere na tym Macu zrobiony (2026-10-29), Windows jeszcze nie.

---

# Marka i README (2026-11-28)

Prosba uzytkownika: efektowne README na GitHubie i nowe logo, takze w panelu.

| Decyzja | Powod |
|---|---|
| Znak: litera A z dwoch krzywych ease-in-out, poprzeczka to keyframe (romb) z uchwytami | Wybor uzytkownika (kierunek "krzywa easingu"). Nawiazuje do pierwszego narzedzia panelu. |
| Napisy w SVG zamienione na krzywe, czcionka Poppins 700 (OFL) | SVG na GitHubie nie laduje czcionek. SF Pro odrzucone - licencja Apple nie pozwala na logo. |
| Grafiki z kodu: `tools/brand.js` (SVG), `tools/brand-png.sh` (PNG przez Chrome bez okna) | Jedno miejsce prawdy, zmiana koloru czy hasla = jedno uruchomienie. Zaleznosci (opentype.js, @fontsource/poppins) w folderze tymczasowym, nie w repo. |
| `LOGO.png` panelu = `logo-panel.svg` w skali 2x (1340x332) | Wybor uzytkownika: nowe logo tez w panelu. Proporcja 4:1 zamiast 3:1 - CSS `.logo` bez zmian. |
| README w obu repo, PL + EN (`README.md`, `README.en.md`) | Wybor uzytkownika. Prywatne: wizytowka + sekcja dla dewelopera. Publiczne (`installer/README-publiczne*.md`): wizytowka + instalacja. |
| Stary README (dokumentacja techniczna) -> `docs/TECHNICZNE.md` | Tresc bez zmian, odnosniki w tym pliku i komentarzach js poprawione. |
| Zrzuty ekranow z atrapy (`test/mock.html`), blokada konta ukryta na czas zrzutu | Wybor uzytkownika. Zrzuty i GIF w `.github/assets/`, pojedyncze ekrany w `screens/`. Po zmianie wygladu panelu trzeba je zrobic ponownie. |
| Ekrany NIEPRZETESTOWANE w Premiere oznaczone w README jako beta | Uczciwie wobec odbiorcow: Grid, Podcast, YouTube, Zestawy. |
| Ekrany w budowie w sekcji "Wkrotce" | Wybor uzytkownika: lokalna transkrypcja, Exploder, Szkice. |
| Bez CTA do zakupu | Wybor uzytkownika. Tylko informacja o koncie pxel.pl. |
| Zip wydania bez `docs/`, `.github/`, `README.en.md` | Grafiki i dokumentacja nie sa potrzebne panelowi. |
| Sekcja "Wybrane opinie" jako karty SVG (`.github/assets/reviews/{pl,en}-N.svg`, `REVIEWS` w `tools/brand.js`) | Wybor uzytkownika: trzy osobne SVG w tabeli, karty wjezdzaja i gwiazdki sie zapalaja, tekst opinii tylko w `alt`. Opinie od uzytkownika; Piotrek zlagodzony ("Zajebiste" -> "Swietne"). Nowa opinia = wpis w `REVIEWS`, `node tools/brand.js`, komorka w 4 README. |

## Odswiezenie wygladu i polskie znaki (2026-11-28)

Prosba uzytkownika: "przebuduj wyglad, bardziej user friendly". Wywiad: przeszkadza
wyglad ogolnie, zakres = odswiezenie stylu (te same ekrany i uklad), ogonki w UI.

| Decyzja | Powod |
|---|---|
| Poppins 600/700 (`assets/fonts`, woff2, ok. 27 KB) w naglowkach, tytulach menu, etykietach sekcji i przyciskach; tekst ciagly w czcionce systemu | Spojnosc z logo. Tekst ciagly czytelniejszy w czcionce systemu. |
| Kropka stanu i etykiety sekcji jako romb (keyframe) | Motyw z logo, bez zmiany ukladu. |
| Karty z lekkim swiatlem od gory, cieplejszy hover w menu, wyrazniejszy wlaczony segment | Odswiezenie bez ruszania ukladu. |
| Ogonki wstawione automatycznie (slownik pl_PL + przeglad dwuznacznych slow), kod i klucze bez zmian | 600 tekstow - recznie za duzo bledow. Testy przepisane pod nowe teksty. |

Sprawdzone w atrapie (zrzuty), testy node przechodza. W Premiere NIESPRAWDZONE:
czy CEP laduje czcionke z `assets/fonts` i czy polskie znaki w `data-win` dzialaja na Windowsie.

Social preview (`.github/assets/social.png`, 1280x640) ustawia sie recznie:
GitHub > repo > Settings > General > Social preview. API tego nie obsluguje.

---

# Open source (2026-11-28)

Decyzje uzytkownika: panel darmowy, kod publiczny, wszystkie zabezpieczenia zdjete.
Cel: zgloszenie do programu Claude dla projektow open source.

| Decyzja | Powod |
|---|---|
| Repo `astemity` publiczne z cala historia | Wybor uzytkownika. Historia pokazuje prace. Audyt przed publikacja: brak sekretow (w testach tylko atrapy tokenow), jeden commit z prywatnym gmailem w podpisie autora - zaakceptowane. |
| Licencja MIT w `LICENSE` (czysty tekst - GitHub rozpoznaje MIT), wyjatki w `THIRD_PARTY_NOTICES.md` | Wybor uzytkownika. Emoji Apple i Poppins (OFL) wylaczone z MIT. |
| Emoji Apple zostaja w repo | Wybor uzytkownika mimo ryzyka: obrazki naleza do Apple, mozliwe zadanie usuniecia (DMCA). Zapas: Noto Emoji (Apache-2.0) - podmiana paczki PNG, ekran bez zmian. |
| Blokada konta pxel.pl usunieta w calosci | Wybor uzytkownika ("zdejmijmy wszystkie zabezpieczenia"). W menu > Panel karta "Darmowy i open source" z linkiem do repo (`data-url` -> `CEP.openUrl`). Serwer `api.pxel.pl` nietkniety. |
| Wydania dalej w `astemity-releases` | Wybor uzytkownika. Obecne instalacje szukaja aktualizacji tam. |


Wydanie v0.5.0 (2026-11-28): pierwsze bez blokady konta. Zip, DMG i .exe
w `astemity-releases`. Instalacje 0.4.x z aktywnym dostepem aktualizuja sie
paskiem; bez dostepu - ponowna instalacja z instalatora (blokada zaslania pasek).

Program Claude for OSS (claude.com/contact-sales/claude-for-oss, sprawdzone
2026-11-28): 6 miesiecy Claude Ultra. Progi (wystarczy jeden): 500+ zaleznych
repo / 100+ zaleznych paczek / 200 000+ pobran miesiecznie w rejestrze;
committer w projekcie fundacji (CPython, Node, Apache itd.); 100+ PR
zmergowanych w cudzych repo w 12 mies.; 20+ zewnetrznych kontrybutorow
w 12 mies.; OpenSSF criticality >= 0.4. Furtka: "apply anyway" z opisem.
Astemity na 2026-11-28: 0 gwiazdek, 60 pobran wydan, 0 zewnetrznych PR -
zaden prog niespelniony, zostaje tylko furtka.

Odznaka pobran (2026-11-28): workflow `downloads-badge.yml` w astemity-releases
(zrodlo `installer/.github/workflows/`) co godzine liczy pobrania plikow z wydan
`v*` + `OFFLINE: 64` (kopie rozdane poza GitHubem, liczba od uzytkownika) i
zapisuje `downloads.json` na galezi `badges` (jeden commit, push -f). Odznaka
w README publicznym: shields.io/endpoint. Wydania `whisper-*` nie licza sie.
Nowe kopie poza GitHubem = zmiana `OFFLINE` w workflow + sync.
Wysylka workflow wymaga zakresu `workflow` w tokenie gh.
