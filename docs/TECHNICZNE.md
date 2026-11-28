# Astemity - dokumentacja techniczna

Panel CEP do Adobe Premiere Pro. Etap 1: easing keyframe'ow.

## Dlaczego CEP, a nie UXP

Zweryfikowane w binarce Premiere 26.2: API keyframe'ow (`addKey`,
`setValueAtKey`, `getKeys`, `removeKey`, `setInterpolationTypeAtKey`)
istnieje wylacznie w ExtendScript. UXP go nie udostepnia, wiec Adobe UXP
Developer Tools nie odpali tego panelu i nie ma sensu przepisywac go na UXP.

## Dlaczego wypalane keyframe'y

Premiere nie pozwala skryptom ustawiac uchwytow beziera. Da sie ustawic tylko
tryb (Linear / Bezier / Hold), nie ksztalt krzywej. Dlatego panel liczy krzywa
w JS i wstawia kilkanascie do kilkudziesieciu liniowych keyframe'ow, ktore ja
odwzorowuja. Efekt na ekranie jest identyczny.

## Instalacja

macOS:

    ./install.sh

Windows (najlepiej prawym przyciskiem > Uruchom jako administrator - bez tego
zamiast linku robi kopie):

    install.bat

Restart Premiere, potem: **Okno > Rozszerzenia > Astemity**.
Gdyby panel sie nie pojawil: `./install.sh copy` i restart jeszcze raz.

Oba instalatory wlaczaja PlayerDebugMode (macOS: `defaults`, Windows: rejestr
`HKCU\Software\Adobe\CSXS.N`) - panel jest niepodpisany i bez tego Premiere
go nie wczyta.

## Dwa systemy

Panel chodzi na macOS i na Windowsie z tego samego kodu. Roznice siedza
w jednym miejscu - `js/cep.js`:

| Funkcja | Co robi |
|---|---|
| `CEP.platform()` / `CEP.isWin()` | system: `os.platform()` z Node, a bez Node z `navigator` |
| `CEP.tempDir()` | folder tymczasowy, zawsze z ukosnikami w przod |
| `CEP.resolveBin(nazwa, podpowiedzi)` | szuka programu: najpierw typowe miejsca, potem katalogi z PATH; na Windowsie dokleja `.exe` |
| `CEP.slash(sciezka)` | backslashe na ukosniki w przod |
| `CEP.restartHint()` | "Cmd+Q" albo "zamknij i odpal ponownie" |

Reguly, ktorych sie trzymamy:

- Zadnej sciezki do programu na sztywno w kodzie ekranu. Zawsze `resolveBin`.
  Premiere odpalone z Findera ani z menu Start nie widzi calego PATH.
- Sciezki, ktore panel sklada sam, ida z ukosnikami w przod. Windows je przyjmuje.
- Sciezki, ktore dostaje **Premiere** (eksport, import), skladamy natywnie -
  `ptSep()` w `jsx/host.jsx`.
- Teksty ze skrotami klawiszowymi w `index.html` maja `data-win`
  (albo `data-win-title`); `winHints()` w `js/extras-ui.js` podmienia je na Windowsie.

Co jest rozne po stronie systemu:

| | macOS | Windows |
|---|---|---|
| Schowek | `bin/clipboard.js` (JXA, `osascript`) | `bin/clipboard.ps1` (PowerShell, STA) |
| curl | `/usr/bin/curl` | `System32\curl.exe` (Windows 10 1803+) |
| ffmpeg | Homebrew, `/usr/local`, `/usr/bin` | winget, choco, scoop, `C:\ffmpeg\bin`, PATH |
| Emoji | paczka PNG (`assets/emoji/`, generowana na macOS) | ta sama paczka |

Oba skrypty schowka wypisuja ten sam JSON: `{files:[...], source:'finder'|'image'}`.
PowerShell potrafi zwinac jednoelementowa tablice do samej wartosci, wiec
`readClipboard` zawsze przepuszcza wynik przez `[].concat`.

## Uzycie

1. Ustaw dwa keyframe'y na dowolnej wlasciwosci klipu (np. Skala).
2. Zaznacz klip na timeline - panel odczyta go sam.
3. **Co wygladzamy?** - domyslnie wszystkie atrybuty, przelacznikami wybierasz dowolny zestaw.
4. Wybierz krzywa, kliknij **Zastosuj easing** (albo Enter).
5. Przycisk ze strzalka obok cofa: usuwa keyframe'y posrednie z wybranych
   atrybutow, zostawiajac dwa skrajne.

## Gestosc keyframe'ow

Ustawiana automatycznie: **jeden keyframe na klatke** sekwencji. Premiere
renderuje tylko klatki, wiec liniowa interpolacja miedzy keyframe'ami lezacymi
na klatkach niczego nie gubi - krzywa jest odwzorowana dokladnie. fps panel
czyta z `sequence.timebase` (awaryjnie `getSettings().videoFrameRate`).

Limit: 120 keyframe'ow na przejscie. Gdy fps nie da sie odczytac, panel wraca
do stalych 24 i pokazuje to w naglowku wykresu.

## Auto-odczyt

Przelacznik **Auto** w naglowku (wlaczony domyslnie, stan zapamietany) trzyma panel w zgodzie z timeline'em
dwoma droga naraz:

- **Zdarzenia Premiere** - `onActiveSequenceSelectionChanged`,
  `onActiveSequenceStructureChanged`, `onActiveSequenceChanged`,
  `onSequenceActivated`. Lapia klikniecie w klip i zmiany struktury sekwencji.
- **Sondaz co 1 s** - porownuje lekki odcisk stanu (nazwa klipu, pozycja,
  liczby keyframe'ow). Potrzebny, bo Premiere NIE wysyla zdarzenia przy
  zmianie keyframe'ow w Effect Controls. `getKeys` tylko na parametrach
  z keyframe'ami (`isTimeVarying`). Po 10 pytaniach bez zmiany odstep rosnie
  do 2 s; zmiana odcisku, zdarzenie Premiere albo wyjscie kursora z panelu
  wraca do 1 s. Nastepne pytanie idzie dopiero po odpowiedzi na poprzednie,
  ukryty panel (`document.hidden`) nie pyta wcale.

Gdyby sondaz przeszkadzal, wylacz **Auto** i odswiezaj ikona obok nazwy klipu.

## Co wygladzamy?

Lista rozwijana z przelacznikami, wybor wielokrotny. Menu zostaje otwarte
przy przelaczaniu; zamyka je klik obok, Esc albo ponowny klik w przycisk.

- **Wszystkie atrybuty** wlacza albo wylacza wszystko naraz. W tym trybie
  nowe animowane wlasciwosci wchodza do wyboru same.
- Wylaczenie pojedynczego atrybutu gasi "Wszystkie"; wlaczenie ostatniego
  brakujacego zapala je z powrotem.
- Przycisk listy pokazuje podsumowanie, np. `Krycie, Skala  2/3`.
- Nic nie wybrane = przyciski Zastosuj i Cofnij nieaktywne.
- Wybor przezywa auto-odswiezenie. Zmiana klipu wraca do "Wszystkie".
- Klawiatura: strzalki, Spacja/Enter przelacza, Esc zamyka.

## Edytor krzywej

Presety sa punktem wyjscia - klikniecie ladauje preset do edytora, potem
dociagasz go po swojemu.

- Kliknij uchwyt, przesun mysz (bez trzymania przycisku), kliknij, zeby
  upuscic. Esc w trakcie cofa. Zwykle przeciaganie tez dziala, ale w Premiere
  jest opoznione (nizej) - klik-przesun-klik jest plynny.
- **Shift** - ruch tylko w poziomie (blokada osi Y).
- **Alt** - ruch tylko w pionie (blokada osi X).
- X uchwytow jest przyciete do 0..1, Y siega -0.45..1.45, wiec overshoot
  i undershoot sa mozliwe.
- W sekcji **Zaawansowane**: pole beziera (przyjmuje wklejone liczby, np.
  z cubic-bezier.com), zapisywanie wlasnych krzywych i diagnostyka.
- Zapisane krzywe pojawiaja sie w "Moje krzywe". Usuwanie: x na kafelku
  po najechaniu.
- Ostatnio uzyta krzywa wraca po restarcie Premiere.

Bounce nie jest bezierem, wiec nie ma uchwytow i nie da sie go zapisac
jako wlasna krzywa.

## Interfejs

Zawsze ciemny, niezaleznie od motywu systemu i Premiere. Akcent `#FFF700`.
Wszystkie kolory,
promienie i odstepy sa tokenami na `:root` - nic nie jest wpisane na sztywno
w komponencie, wiec zmiana motywu to zmiana jednego bloku.

Ruch stoi na wlasnej sprezynie (`js/spring.js`), bez zadnych bibliotek.
Parametryzacja jak u Apple: `response` (jak szybko dochodzi do celu, w sekundach)
i `damping` (1.0 = bez przeskoku). Sprezyna jest przerywalna - zmiana celu w locie
zachowuje predkosc, wiec nic nie przeskakuje.

Gdzie jest uzyta:

- przejscie miedzy krzywymi po kliknieciu presetu (chwyt uchwytu je przerywa),
- lista atrybutow wyrastajaca z przycisku (tu przejscia CSS - otwarcie to nie gest),
- podswietlacz zaznaczonego presetu, przesuwajacy sie miedzy kafelkami,
- powiekszenie chwyconego uchwytu.

Edytor i lista "Co wygladzamy?" uzywaja wylacznie zdarzen myszy
(`mousedown` / `mousemove` / `mouseup`). Zmierzone w Premiere 26.2 (CEP,
Chromium 99): `pointerdown` i `pointerup` nie przychodza wcale - wcisniecie
dociera jako `pointermove` z `buttons=7`, puszczenie jako `pointermove`
z `buttons=6`. Z tego samego powodu panel nie ufa `e.buttons`, a `blur`
(przychodzi zaraz po kliknieciu) niczego nie konczy.

W trakcie gestu ruch jest sluchany na `window`, wiec dziala poza wykresem.
Gest konczy `mouseup`.

Wykres: jeden canvas, bez gradientu (spowalnial panel w Premiere), rysowanie
tylko przy zmianie i najwyzej raz na klatke (`requestAnimationFrame` zbiera
ruchy myszy). Bufor w pikselach urzadzenia - ostre linie na Retinie. Uchwyt
najechany rosnie, chwycony zmienia sie w kolo z obwodka w akcencie, kursor
nie przeskakuje na srodek uchwytu przy chwycie. Widoczny uchwyt dochodzi do
celu wykladniczo (ok. 35 ms) - rzadkie zdarzenia nie skacza, liczby w polu
beziera ida od razu. Shift = poziomo, Alt = pionowo.
Zmierzone w Premiere: przy wcisnietym przycisku Premiere oddaje ruch myszy
z opoznieniem 0.5-1.6 s (dzieje sie to poza panelem). Dlatego od 2026-09-30
glowny gest to klik-przesun-klik (ruch bez przycisku przychodzi od razu),
jak w edycji Grid. Sondy w atrapie: `dragProbe`, `dragOutsideProbe`,
`carryProbe` (test/drag-probe.js).

Inne ustalenia wydajnosci, ktore zostaja:
- auto-odswiezanie milczy, gdy kursor jest w panelu (i 1,5 s po ostatnim
  ruchu w nim) - kazde wywolanie ExtendScript blokuje glowny watek Premiere,
- zaznaczony klip z `seq.getSelection()` zamiast przegladania wszystkich
  klipow przez `isSelected()`,
- nazwa "Wlasna", podswietlenie presetow i zapis stanu po puszczeniu uchwytu.

**Reload plugin** (pasek na samym dole, na kazdym ekranie) wczytuje od nowa host.jsx i caly panel -
po zmianach w kodzie nie trzeba zamykac panelu. Wyjatek: zmiana w
manifest.xml wymaga restartu Premiere.

Gdy przeciaganie w Premiere nie dziala: Zaawansowane > **Test myszy**, potem **Skopiuj test**,
przeciagnij uchwyt w ciagu 8 s i wklej wynik z Diagnostyki. Widac tam wersje
Chromium w CEP i dokladnie, jakie zdarzenia docieraja.

Trzy sygnaly dostepnosci sa obsluzone osobno: `prefers-reduced-motion`
(przejscia znikaja, wartosci ustawiaja sie od razu), `prefers-reduced-transparency`
(naglowek przestaje byc przezroczysty) i `prefers-contrast`.

### Niezaleznosc od fps

Czas miedzy klatkami sprezyna dzieli na podkroki 1/240 s. Ruch trwa tyle samo
przy 120 i przy 5 klatkach na sekunde - gdy Premiere jest zajety, animacja
jest mniej plynna, ale nie zwalnia.

### Prog zatrzymania sprezyny

`precision` dobiera sie do skali wartosci. Bezier chodzi w zakresie 0..1
i domyslne `0.0005` jest w sam raz; pozycja w pikselach chodzi w setkach,
wiec podswietlacz presetow uzywa `0.05`. Za ciasny prog dla duzych wartosci
oznacza petle `requestAnimationFrame`, ktora nigdy nie gasnie - w zadokowanym
panelu to stale obciazenie procesora.

## Wklejanie

Ekran Wklejanie wstawia na timeline przy playheadzie pliki skopiowane
w Finderze (Cmd+C) albo obraz ze schowka (screenshot Cmd+Ctrl+Shift+4).
Wyzwalacz: przycisk "Wklej ze schowka", nie Cmd+V.

Przebieg:
1. `ptImportDir()` - folder `AstemityImports` obok pliku .prproj (projekt
   musi byc zapisany).
2. Panel uruchamia przez Node `osascript -l JavaScript bin/clipboard.js <folder>`
   (asynchronicznie). Skrypt zwraca liste plikow z Findera albo zapisuje obraz
   jako `Wklejka RRRR-MM-DD GG.MM.SS.png` w tym folderze.
3. `ptPasteImport(json, stillSec)` importuje do binu `AstemityImports` (bez
   duplikatow) i wstawia pliki kolejno, kazdy za poprzednim. `stillSec` -
   dlugosc obrazow (brak = 3 s).

Reguly: najwyzszy tor wideo; gdy w zakresie wstawienia cos lezy - nowy tor na
gorze. Zawsze overwrite w pustym miejscu. Obraz 3 s, wideo naturalna dlugosc,
audio usuwane. Pliki z Findera sa importowane z ich oryginalnego miejsca.

Node w panelu wymaga `--enable-nodejs` i `--mixed-context` w manifest.xml -
po zmianie manifestu restart Premiere przez Cmd+Q (Reload nie wystarczy).
Bez Node `CEP.exec` uzywa wbudowanego `cep.process` (tylko tekst na stdout,
pelna sciezka programu). Przy bledzie Diagnostyka pokazuje `env`: czy panel
ma Node (`node`, `cep_node`, `windowRequire`) i `cep.process`.

Pulapka: z `--enable-nodejs` panel ma globalne `module`. Pliki wspolne z testami
(easing.js, spring.js, extras.js) musza zawsze ustawiac zmienne na `window`,
a `module.exports` tylko dodatkowo - inaczej main.js pada i menu nie dziala.
Atrapa udaje `module`, zeby to wylapac.

## Emoji

Ekran Emoji wstawia emoji Apple jako PNG na playheadzie. Dziala offline.

- **Obrazki biora sie z paczki `assets/emoji/160/emoji-<hexcode>.png`** -
  1914 plikow, 48 MB, jeden rozmiar 160 px. Tyle ma najwieksza bitmapa
  w czcionce Apple; wiecej to juz samo powiekszenie (plik 1024 px wazylby
  366 KB zamiast 27 KB i nie mialby ani jednego detalu wiecej).
- Paczka jedzie z panelem na Windows, dlatego oba systemy pokazuja i wstawiaja
  dokladnie te same emoji. Windows sam ma tylko Segoe UI Emoji. Ta sama paczka
  zasila siatke pickera (zmniejszona stylem) i ikony zakladek - to, co widzisz
  w siatce, jest tym, co wyladuje na osi.
- Generator: `osascript -l JavaScript bin/emoji-pack.js` z katalogu panelu,
  na macOS. Rysuje kazde emoji przez Cocoa (bez zaleznosci), pomija juz
  zrobione pliki, `--force` rysuje wszystko od nowa. Calosc ~10 s. **Powtorz
  po aktualizacji macOS** - nowy system ma nowa wersje czcionki. Wynik opisuje
  `assets/emoji/pack.js` (lista hexcode, data, wersja systemu); panel laduje
  go zwyklym `<script>`, bo w Premiere strona lezy na `file://` i `fetch` tam
  nie dziala. Bez paczki ekran mowi wprost, jak ja zrobic.
- Geometria: glif Apple zajmuje dokladnie kwadrat `rozmiar x rozmiar`,
  osadzony `rozmiar * 0.1875` nad punktem rysowania - sprawdzone na 20 emoji
  z roznych grup (ZWJ, flagi, keycapy). Stad zero przycinania po alfa.
- PNG na timeline: 1024x1024 z marginesem 32 px na efekty, powiekszane
  w panelu (canvas, ~20 ms). Plik `AstemityImports/Emoji/emoji-<hexcode>.png`
  obok projektu, istniejacy jest uzywany ponownie. Wstawianie jak przy
  Wklejaniu (`ptPasteImport` z dlugoscia z pola, domyslnie 2 s).
- W Premiere zrodlo do powiekszenia czytamy z dysku na base64 i podajemy jako
  `data:` URL - obrazek `file://` na canvasie potrafi go "zabrudzic" i wtedy
  `toDataURL` rzuca wyjatkiem. W atrapie (http) wystarczy zwykly adres.
- Lista: `js/emoji-data.js` z emojibase-data 17.0 (MIT), nazwy i tagi PL+EN,
  kategorie. Przebudowa: `node tools/build-emoji.js` (zrodla w `tools/cache/`,
  komendy w naglowku).
- **Bez odcieni skory.** Warianty potroilyby paczke (3564 pliki, ~90 MB)
  przy marginalnym zysku. Kolumna z odcieniami zostaje w `emoji-data.js`,
  panel jej nie czyta.
- Wyszukiwanie bez polskich znakow, kilka slow naraz, Enter wstawia pierwszy
  wynik, Esc czysci. Ostatnio uzyte (24) odswiezaja sie przy nastepnym widoku.
- localStorage: `prtoolkit.emojiLen`, `emojiTab`, `emojiRecent`.
- Prawa: Apple nie licencjonuje emoji poza swoimi urzadzeniami - uzycie
  w filmach to powszechna praktyka, formalnie szara strefa. Paczka PNG na
  Windowsie nie zmienia tej oceny, ale ja poszerza: bitmapy Apple trafiaja
  na sprzet nie-Apple.

## Grid

Ekran Grid rozstawia kilka elementow w kadrze naraz (np. 5 banerow: 3 u gory,
2 na dole). Zmienia Pozycje i Skale w efekcie Ruch, a z wlaczonym "Kadruj"
dodaje efekt Przyciecie. Bez animacji (dodaje sie osobno).

Elementy (maks. 12):
- "Z zaznaczenia" - zaznaczone klipy wideo; zostaja w swoim miejscu na osi.
- "Ze schowka" (pliki z Findera, Cmd+C), "Pliki" (okno wyboru) albo upuszczenie
  na panel. Pliki sa od razu importowane do binu `AstemityImports` (potrzebny
  rozmiar), a na os trafiaja dopiero przy "Rozstaw": od playheada, kazdy na
  nowym torze, obraz z dlugoscia z pola "Obrazy", wideo bez audio
  (`ptPlaceFile`, ta sama regula co Wklejanie).
- Kolejnosc: przeciagniecie wiersza na liscie albo strzalki przy wierszu.
  Pola ukladu zostaja, elementy zmieniaja pola (`Grid.move`); propozycja
  staje sie najpierw ukladem "Wlasny" ("Wroc do propozycji" dziala).
  Przeciaganie w samym Premiere NIESPRAWDZONE - strzalki sa zapasem.
- Rozmiar: metadane projektu `Column.Intrinsic.VideoInfo` ("1920 x 1080 (1.0)",
  w nawiasie proporcja piksela). Bez rozmiaru element jest pomijany.

### Uklady (`js/grid.js`, testy `node test/test-grid.js`)

Uklad to lista pol, jedno na element. Bez kadrowania element miesci sie w polu
w pelnych proporcjach, z kadrowaniem wypelnia pole, a nadmiar jest przyciety
(`Grid.place`: pozycja, skala i procenty Przyciecia).

Rzedy, kolumny, "Duzy + male" i mozaika to drzewa podzialu: wezel H stawia
dzieci obok siebie (rowna wysokosc), V jedno pod drugim (rowna szerokosc).
Szerokosc wezla jest liniowa wzgledem wysokosci (w = A*h + B, B = odstepy),
wiec kazde drzewo wypelnia swoj prostokat dokladnie, bez kadrowania.
Klucz ukladu to zapis drzewa: `t:V(H(...)H(..))` = rzedy 3 i 2.
- Do 7 elementow sprawdzane sa wszystkie drzewa (7 el. = 1806). Powyzej jest
  ich za duzo (12 el. = 5 mln), wtedy: rzedy i kolumny, "duzy + male" z rzedow
  lub kolumn oraz mozaika z dwoch blokow o rownych liniach.
- Typ: wszystkie dzieci korzenia to liscie albo rzedy lisci = Rzedy/Kolumny;
  dwoje dzieci, lisc na brzegu co najmniej 2x wiekszy od kazdego pola =
  Duzy + male (element 1 albo ostatni); reszta = Mozaika.
- Siatka: rowne komorki o sredniej proporcji, niepelny ostatni rzad wysrodkowany.
- W obrazie: element 1 na caly kadr (bez marginesu), reszta jako okna po 7%
  kadru przy brzegu albo w rogu (rog: najwyzej 3 okna). Z kadrowaniem okna
  maja proporcje kadru.
- Ocena: czesc kadru zajeta przez elementy x kara (rzedy/kolumny: najmniejszy
  rzad / najwiekszy, do kwadratu; mozaika i male pola: najmniejsze / najwieksze).
  Liczone raz (`Grid.analyze`, 12 el. = 8147 drzew; od 2026-09-25 ok. 2x szybciej niz
  wczesniejsze 80 ms - zmierzone w kontenerze 153 -> 73 ms), filtr tylko wybiera.
  Kandydaci i zapisy drzew trzymane w pamieci podrecznej, duplikaty geometrii
  najpierw po odcisku liczbowym (`quickSig`), pelny `sig` tylko przy zgodnosci.
- Filtr "Wszystkie": najlepszy z kazdego typu + reszta wg oceny, najwyzej 2
  z typu (W obrazie 1), bez permutacji tego samego podzialu (3+2 vs 2+3).
  Filtr jednego typu: do 12 roznych geometrii; powtorzona nazwa dostaje numer.
- Odstep i margines w px sekwencji (domyslnie 24 i 48). Wybrany uklad zostaje
  po zmianie kolejnosci i odstepow.
- Czerwona ramka w podgladzie = powiekszenie ponad 100% (nieostre).

### Edycja w podgladzie (`js/grid-edit.js`)

Klik zaznacza pole (albo wiersz na liscie elementow), pod podgladem pojawiaja
sie pola liczbowe: X, Y (srodek pola w px), Skala; z kadrowaniem Szer. i Wys.
pola. Strzalki przesuwaja o 1 px, z Shift o 10. Esc cofa gest, potem odznacza.
- Przesuwanie: drugi klik na zaznaczonym polu podnosi je, pole jedzie za
  kursorem bez trzymania przycisku, klik upuszcza. Zwykle przeciaganie tez
  dziala. Powod: Premiere oddaje ruch myszy przy wcisnietym przycisku
  z opoznieniem 0.5-1.6 s (patrz edytor krzywej).
- Narozniki skaluja: bez kadrowania w stalych proporcjach, z kadrowaniem
  dowolnie (Shift trzyma proporcje). Najmniejszy bok 16 px.
- Przyciaganie (6 px ekranu, Alt wylacza): brzegi, srodek i margines kadru,
  brzegi i srodki innych pol oraz linie w odleglosci odstepu od nich.
  Rozowa linia pokazuje, do czego pole sie przyciagnelo.
- Kadr: podwojny klik w pole albo "Przesun kadr" - ruch myszy przesuwa obraz
  w polu, klik konczy. Przerywana ramka = caly element. "Srodek kadru" zeruje.
- Siatka (wiersz "Siatka" nad podgladem: Wyl., 2x2, 3x3, 4x4, 6x4; domyslnie
  3x3, `prtoolkit.gridSnap`): kolumny i rzedy w kadrze bez marginesu,
  z odstepem miedzy komorkami (`Grid.cells`). Rozowe pasy w podgladzie,
  krawedzie komorek dochodza do linii przyciagania, zasieg 12 px ekranu
  zamiast 6. "Dopasuj" kladzie kazde pole na najblizsze komorki
  (`Grid.fitCells`, min. jedna komorka) - szybki start recznego ukladu.
- Pola dojezdzaja na miejsce animacja 140 ms (upuszczenie, Dopasuj,
  strzalki); w trakcie gestu ida 1:1 za kursorem (`.grEdit.dragging`).
- "Zamien z..." - nastepny klik w pole zamienia elementy. W propozycji uklad
  liczy sie od nowa dla nowej kolejnosci; we wlasnym i w presecie pola
  zostaja, zamieniaja sie elementy.
- Pierwsza zmiana robi z ukladu "Wlasny" (miniatura na poczatku listy).
  "Wroc do propozycji" porzuca zmiany. Wlasny uklad znika po zmianie liczby
  elementow; po zmianie sekwencji jest przeliczany proporcjonalnie.

### Presety

"Zapisz jako preset" zapisuje biezacy uklad do `grid-presets.json` w katalogu
uzytkownika (`CEP.configDir()`, obok `sets.json`), zeby reinstalacja kopia nie
kasowala presetow. Stary plik z folderu panelu jest czytany, dopoki nie powstanie
nowy. Preset = pola w ulamkach
kadru, kadrowanie i przesuniecia kadru, wiec pasuje do kazdego rozmiaru
sekwencji. Pokazuje sie tylko przy tej samej liczbie elementow (filtr
"Presety" i na poczatku "Wszystkich", z gwiazdka). Wybor presetu ustawia jego
kadrowanie. Ta sama nazwa i liczba elementow = nadpisanie. Usuwanie: × na
miniaturze, dwa klikniecia. Uszkodzony plik: komunikat, zapis zablokowany
(zeby nie nadpisac presetow); pojedyncze zle wpisy sa pomijane.
Zapis przez Node: plik tymczasowy + rename; bez Node `cep.fs.writeFile`.

"Zapisz uklad z osi jako preset" (`ptGridLayout` + `Grid.fromPose`): klipy
ulozone recznie w Premiere, zaznaczone na osi, zastepuja liste elementow,
a ich obecne pola staja sie ukladem "Wlasny"; pod podgladem otwiera sie pole
nazwy. Pole = widoczna czesc klipu: Pozycja, Skala (osobna szerokosc przy
nieproporcjonalnej), punkt zaczepienia i Przyciecie. Jednostki jak przy
zapisie (<= 2 = znormalizowane). Ktorykolwiek klip z Przycieciem = preset
z kadrowaniem, a strona ciecia to przesuniecie kadru. Kolejnosc elementow
= kolejnosc czytania (rzedami z gory, w rzedzie od lewej). Obrot i rozne
skale szer./wys. nie przechodza do presetu - uwaga w statusie. Parametr
z keyframe'ami: wartosc z playheada. NIEPRZETESTOWANE w Premiere
(atrapa: `MOCK.grid.poses`).

### Rozstaw (`ptGridApply`)

Najpierw szuka zaznaczonych klipow po `nodeId` (zanim wstawianie zmieni
zaznaczenie), potem wstawia pliki, ustawia Ruch i Przyciecie. Wstawione pliki
staja sie w panelu klipami - kolejne "Rozstaw" z innym ukladem przesuwa je,
nie dubluje. Klip spoza zaznaczenia jest szukany na wszystkich torach. Blad
jednego elementu nie zatrzymuje reszty. Rozmiar sekwencji jest sprawdzany -
inny niz w panelu = blad, wejscie na ekran przelicza uklady.

Ruch: indeksy 0 Pozycja, 1 Skala, 2 Szerokosc skali (ustawiana, gdy 3 jest
przelacznikiem), 5 Punkt zaczepienia - sprawdzane po typie wartosci.
Jednostka Pozycji rozpoznawana po biezacej wartosci (<= 2 = znormalizowana).
Klip z keyframe'ami Pozycji/Skali jest pomijany. Po zapisie host czyta
wartosci ponownie; rozbieznosci i przesuniety punkt zaczepienia trafiaja do
statusu. Pelny plan i wynik: Diagnostyka.

Przyciecie (`ptSetCrop`): efekt szukany na klipie po matchName (`crop`) albo
nazwie (Crop, Przyciecie, ...). Brak = dodanie przez QE:
`qe.project.getVideoEffectByName` + `addVideoEffect` na klipie QE znalezionym
po torze i poczatku (QE liczy tez puste miejsca). Wlasciwosci 0-3 = lewo,
gora, prawo, dol w % zrodla; efekty standardowe dzialaja przed Ruchem, wiec
procenty licza sie od zrodla. Z wylaczonym "Kadruj" niezerowe Przyciecie jest
zerowane (inaczej uklad sie nie zgadza) - komunikat w statusie, Cmd+Z cofa.

localStorage: `prtoolkit.gridGap`, `gridMargin`, `gridLen`, `gridCrop`, `gridFilter`, `gridSnap`.


### Odstep miedzy elementami (jednorazowo)

Dwa suwaki pod podgladem: Poziomo i Pionowo, w px sekwencji (od -1/10 do
+1/5 wymiaru kadru). Dzialaja na kazdy wybrany uklad - propozycje, preset
i wlasny - i nie trafiaja do presetu (`Grid.spread`):
- pole dostaje krok = najdluzszy lancuch sasiadow po lewej (w tym samym pasie
  w pionie), jedzie o odstep x krok - kazda szczelina rosnie o tyle samo,
- kazdy pas (rzad) wraca na swoj srodek, wiec krotszy ostatni rzad siatki
  zostaje wysrodkowany; duzy element obok kolumny malych stoi w miejscu,
- gdy calosc nie miesci sie w kadrze bez marginesu - zmniejszenie wokol
  srodka, a wystajace bokiem - dosuniecie.
Reczna zmiana pola albo zapis presetu wpisuje odstep w pola i zeruje
suwaki (bez podwojenia). Kolko myszy nad suwakiem: 4 px, z Shift 20 px -
w Premiere przeciaganie suwaka jest opoznione (patrz edytor krzywej),
kolko nie. Podwojny klik albo "Zeruj" wraca do 0.

## Podcast

Kto mowi, ten jest w kadrze. Kazda osoba = swoj tor audio (mikrofon)
i swoj tor wideo (kamera); przypisanie na gorze ekranu (2-4 osoby,
`prtoolkit.podPairs`). "Sprawdz" nic nie tnie, "Potnij" tnie.

1. Klipy audio przypisanych torow (`ptAutoCutSources(inOut, true)` - tez
   z torow wyciszonych). Kazdy tor czytany osobno z pliku, jak w Auto-cut
   (strumien albo kanal, `js/audio-src.js`).
2. ffmpeg: RMS co 0,1 s (`astats` w oknach 1600 probek przy 16 kHz,
   `ametadata` do pliku) - `Podcast.levelArgs`, `parseLevels`,
   `trackLevels` (przez punkt wejscia i predkosc klipu).
3. `Podcast.decide`: mowca = tor nad "Prog mowy" (-45 dB) i o "Przewaga"
   (6 dB) glosniejszy od kazdego innego - przeslych z drugiego mikrofonu
   sie nie liczy. Wypowiedz krotsza od "Ignoruj do" (0,4 s) nie przelacza.
   Cisza i mowienie naraz trzymaja ostatnia osobe. Ujecie krotsze od
   "Min. ujecie" (2 s) dokleja sie do dluzszego sasiada. Ciecie
   "Wyprzedzenie" (0,2 s) przed wypowiedzia, na klatce.
4. `ptPodcastApply`: razor na wszystkich torach wideo z par w kazdej
   granicy ujecia i na brzegach In/Out (maszyneria Auto-cut, sprawdzana po
   skutku), potem kazdy klip tych torow w zakresie: `disabled = true`, gdy
   srodek klipu lezy w ujeciu innej osoby, `false` w swoim. Zapis Enable
   sprawdzany odczytem. Dzwiek nietkniety. Ponowne uzycie liczy widocznosc
   od nowa na istniejacych cieciach.

Wynik: liczba ujec, czas i procent kazdej osoby, pasek kto kiedy w kadrze.
Testy: `node test/test-podcast.js` (logika, ptPodcastApply na atrapie
Premiere, prawdziwy ffmpeg na dwoch mikrofonach z przeslychem).

## Napisy

Mowa z sekwencji zamieniona na napisy Premiere: natywna sciezka napisow
(SRT) albo, od 2026-09-28, klipy szablonu `.mogrt` - po jednym na napis,
z animacja i wygladem z szablonu (napisy w stylu TikTok/Hormozi, "animated
captions" z darmowych paczek). Bez podgladu i bez edycji tekstu w panelu.

Przebieg (jeden przycisk "Zrob napisy"):

1. `ptSubsInfo()` - nazwa sekwencji, dlugosc, In/Out, folder projektu.
2. `ptSubsExportAudio(inOut)` - Premiere renderuje dzwiek presetem, ktory
   ma u siebie (`WAV_Mono_16bit_16kHz.epr`, sciezka liczona z `Folder.appPackage`,
   nie wpisana na sztywno). Panel czeka, az plik przestanie rosnac.
3. ffmpeg: WAV -> Opus mono 16 kHz 24 kbps. Whisper i tak schodzi do 16 kHz
   mono, a godzina nagrania wazy wtedy okolo 11 MB zamiast setek - przy limicie
   Groq 25 MB to roznica miedzy "dziala" a "nie wejdzie".
4. curl POST na `api.groq.com/openai/v1/audio/transcriptions`,
   `response_format=verbose_json` i `timestamp_granularities[]=word`.
   Nie `fetch`: panel siedzi na `file://` i Groq takiego zapytania nie wpusci.
   Klucz idzie plikiem konfiguracyjnym curla (`-K`), zeby nie wisial
   w argumentach widocznych dla calego systemu; plik znika po wywolaniu.
5. `js/subs.js` sklada napisy i tekst SRT, panel zapisuje plik obok `.prproj`.
6. `ptSubsImport(sciezka)` - import do binu `AstemityImports` i nowa sciezka
   napisow (`seq.createCaptionTrack`). Zawsze nowa - stare napisy zostaja.

Ustawienia na ekranie:

- zakres: cala sekwencja albo In/Out (przycisk gasnie, gdy znacznikow nie ma),
- jezyk: pl, en, de, es, fr, pt,
- model: `whisper-large-v3` (dokladniejszy dla polskiego, 0,111 USD/h)
  albo `whisper-large-v3-turbo` (0,04 USD/h). Oba daja czasy slow,
- podzial: po slowach (1-20) albo po znakach w linii (10-80) z liczba linii (1-2),
- przelaczniki obrobki, domyslnie wylaczone: usun wtracenia, bez
  interpunkcji, wielkie litery, narasta slowo po slowie, bez przerw miedzy
  napisami,
- styl (`Subs.STYLES`): gotowe ustawienia powyzszych, podswietlony, gdy
  ustawienia mu odpowiadaja (`Subs.styleOf`). 1 slowo (1, wielkie, bez
  interpunkcji, bez przerw), Krotkie (3 slowa, jw.), Narasta (do 6 slow,
  kazde slowo = nowy wpis), Klasyczne (42 znaki, 2 linie),
- wstaw: sciezka napisow albo szablon `.mogrt` (lista z folderu Motion
  Graphics Templates - `CEP.mogrtDir()` - i ostatnio wybranych; "Wybierz
  plik..."), pole tekstu szablonu (Auto = pierwsze pole tekstowe; lista pol
  znana po pierwszym wstawieniu, zapamietana per szablon).

"Wstaw ponownie": ostatnia transkrypcja lezy w `CEP.configDir()/subs-last.json`
(slowa z czasami, nazwa sekwencji, offset). Dla tej samej sekwencji przycisk
wstawia ja jeszcze raz w obecnym stylu i postaci - bez eksportu i bez Groq
(bez kosztu). Zmiana stylu = nowe wstawienie, nie przerobka starego.

### Szablon .mogrt (`ptSubsMogrt`, testy `node test/test-subs-mogrt.js`)

`Subs.clips` zamienia napisy na klipy: sekundy osi, granice na klatkach,
bez nakladania (szablon wstawiony na zajete miejsce nadpisalby poprzedni),
linie laczone `\r`. Panel wysyla porcje po 40; petla w ExtendScript:

1. Pierwsza porcja wybiera tor: najnizszy wolny w calym zakresie napisow
   i nad kazdym torem z materialem w tym zakresie. Brak = nowy tor na gorze
   (`ptAddTopTrack`). Kolejne porcje ida na ten sam tor.
2. `seq.importMGT(plik, ticki, tor, 0)`; gdy nic nie zwroci, klip szukany
   na torze po czasie poczatku.
3. Tekst: pola, ktorych `getValue()` jest napisem. Szablon z Premiere trzyma
   tekst w JSON-ie (`textEditValue`) - podmieniany jest tylko tekst, styl
   zostaje; szablon z After Effects - goly tekst. Sprawdzane odczytem.
4. Koniec klipu: `Time`, potem ticki, potem sekundy - pierwsza postac,
   ktora da odczyt zgodny do pol klatki, zostaje zapamietana.

Karaoke (podswietlanie aktualnego slowa w calym zdaniu) wymaga szablonu,
ktory to umie sam - panel tego nie rysuje. SRT nie niesie kolorow: Premiere
przy imporcie zdejmuje znaczniki, wiec podswietlenia w sciezce napisow nie ma.

### Podzial na napisy (`js/subs.js`, testy `node test/test-subs.js`)

Napis konczy sie, gdy zajdzie ktorykolwiek z warunkow: limit (slowa albo
znaki x linie), pauza w mowie >= 0,6 s, kropka / `?` / `!` (opcja `sentences`,
domyslnie wlaczona), dlugosc > 6 s. Napisy krotsze niz 0,7 s sa wydluzane,
ale nigdy nie nachodza na nastepny.

Gdy API nie poda czasow slow, `parse()` schodzi na segmenty i napisy sa
dlugie jak cale zdania - panel o tym mowi w komunikacie.

Wzorce wtracen sa waskie (`y{2,}`, `e{2,}`, `hm+`, `aha`, `mhm`...), zeby
polskie "a", "o", "e" i angielskie "a" przezyly.

### Klucz i limity

Klucz w `astemity/.env` jako `GROQ_API_KEY=` (wzor: `.env.example`).
Zakladany na console.groq.com, wpisuje go uzytkownik.

Limit Groq to 25 MB na plik, czyli okolo 2 godziny nagrania w Opusie. Dluzszy
material konczy sie jasnym komunikatem - dzielenia pliku na czesci swiadomie
nie ma, bo filmy na kanal maja 8-15 minut.

## Auto-cut

Wycina cisze z calej osi. Lokalnie - nic nie wychodzi do sieci.

Zakres In/Out: znaczniki czytane przy wejsciu na ekran, przy kazdym powrocie
myszy na panel (`ExtrasUI.onReturn`) i przy Sprawdz. Wybor "In / Out" jest
zapamietany; bez znacznikow idzie cala sekwencja, po ich postawieniu wraca
In/Out. Zmiana znacznikow po Sprawdz kasuje wynik. Po cieciu Out jedzie
w lewo o sume ciec (`ptSeqSetOut`) - zakres obejmuje ten sam material.

Przebieg: dzwiek -> ffmpeg `silencedetect` -> `js/autocut.js` liczy zakresy
-> `ptAutoCutApply` tnie os jednym wywolaniem.

**Skad dzwiek** (przelacznik "Dzwiek", `prtoolkit.cutSource`):
- **Z plikow (szybko)**, domyslnie od 2026-09-26. `ptAutoCutSources` daje
  klipy audio w zakresie (plik, miejsce na osi, punkt wejscia, predkosc;
  bez torow wyciszonych i klipow wylaczonych). ffmpeg czyta wprost z plikow:
  `-ss` przed `-i`, `-vn` (obraz nie jest dekodowany), jeden przebieg na plik,
  kawalki blizej niz 30 s scalone (`AutoCut.sourceJobs`). Cisze plikow
  przeliczone na os, mowa ze wszystkich torow zsumowana, puste miejsca osi
  to cisza (`AutoCut.sourceSilences`). Zmierzone: 10 min nagrania 720p
  w 0,8 s. Nie widzi glosnosci, efektow i mapowania kanalow z Premiere.
- **Mixdown Premiere**: eksport dzwieku sekwencji (`ptSubsExportAudio`, jak
  Napisy). Wolno - Premiere renderuje cala sekwencje, na Windowsie minuty.
  Z glosnoscia, efektami i zagniezdzonymi sekwencjami. Panel przechodzi tu
  sam, gdy ktoregos klipu nie da sie czytac z pliku (sekwencja, brak pliku,
  odwrocona predkosc) - powod w uwagach pod wynikiem.

**Sciezka w filtrze ffmpeg.** `ametadata=...:file=C:/...` na Windowsie
rozpadalo sie na dwukropku (ffmpeg konczyl bledem po calym eksporcie).
`AutoCut.filterPath` robi dwie warstwy ucieczek, jak ffmpeg je zdejmuje.

**Dwa przyciski, nie jeden.** "Sprawdz" konczy na liczbach: ile ciec, ile
czasu wylatuje, ile zostaje. Nic nie tnie. Dobranie progu na 30-minutowym
materiale musi byc tanie. "Potnij" wysyla gotowa liste do Premiere.

### Dlaczego silencedetect, a nie wlasny licznik RMS

30 minut dzwieku to okolo 79 MB probek, ktore musialyby przejsc przez
`execFile` do panelu. ffmpeg robi ten sam rachunek w C i oddaje same
granice ciszy. Ekran Beaty dekoduje PCM, bo tam potrzebny jest caly
przebieg - tutaj potrzebne sa dwie liczby na cisze.

### Wykrycia ida plikiem, nie przez stderr

`silencedetect` pisze na stderr, a `CEP.exec` przy sukcesie oddaje tylko
stdout. Dlatego do filtra dopiety jest `ametadata=mode=print:file=<plik>`.
Parser (`AutoCut.parse`) czyta oba formaty - i ten z pliku, i ten ze stderr:

    silence_start: 1.999938          (stderr)
    lavfi.silence_start=1.999938     (plik)

Cisza bez `silence_end` (nagranie konczy sie cisza) zamykana jest na
dlugosci materialu.

### Podzial na ciecia (`js/autocut.js`, testy `node test/test-autocut.js`)

Domyslnie ekran pokazuje tylko sekwencje i dwa przyciski. Ustawienia
siedza pod "Zaawansowane" - tam sie prawie nie zaglada.

Kazde ustawienie to **suwak** z wartoscia obok nazwy. Zakres, krok i wartosc
domyslna ida prosto z `AutoCut.LIMITS` i `AutoCut.DEF` - HTML nie powtarza
zadnej z tych liczb. Liczba biegnie z suwakiem (`oninput`), do localStorage
zapisuje sie dopiero po puszczeniu (`onchange`). Przycisk **Ustawienia
domyslne** cofa wszystkie cztery naraz.

| Ustawienie | Domyslnie | Zakres | Krok | Co robi |
|---|---|---|---|---|
| Prog | -30 dB | -60 do -10 | 1 | Ponizej tego poziomu dzwiek liczy sie jako cisza |
| Cisza od | 1,5 s | 0,2 do 5 | 0,1 | Krotsza cisza zostaje nietknieta |
| Oddech | 0,15 s | 0 do 1 | 0,05 | Tyle powietrza zostaje po obu stronach mowy |
| Min. ciecie | 0,3 s | 0,1 do 2 | 0,05 | Krotszego fragmentu nie oplaca sie wycinac |

**Kierunek progu.** Wartosc jest w dBFS, czyli zawsze ujemna. Im wyzsza
(blizej zera), tym wiecej dzwieku liczy sie jako cisza i tym wiecej wylatuje:
-20 tnie duzo, -45 tylko wyrazna cisze. Pilnuje tego test - drabina progow
od -50 do -20 na nagraniu z szumem tla nie moze isc w dol. Gorna granica
suwaka to -10 dB (prosba uzytkownika 2026-09-18) - na glosne tlo.

Ciecie zawsze trafia w klatke: poczatek zaokraglany w gore, koniec w dol.
Zaokraglamy do srodka ciszy, zeby nigdy nie zjesc mowy. Nachodzace na
siebie ciecia sa scalane - inaczej przesuniecia zsumowalyby sie podwojnie.

Przy zakresie In/Out analizujemy sam fragment, a wynik przesuwamy o `inSec`.

### Ciecie na osi (`ptAutoCutApply`)

Jedno wywolanie dostaje cala liste zakresow. Kazde wywolanie ExtendScript
blokuje Premiere, wiec petla siedzi po stronie host.jsx - 150 ciec wyslanych
po jednym to minuty zamrozenia zamiast sekund.

Ripple robimy sami, nie przez `remove(true, ...)`:

1. razor (tylko QE go ma) na obu granicach kazdego ciecia, na kazdym
   niezablokowanym torze, od konca do poczatku,
2. usuniecie klipow lezacych w calosci w zakresie ciecia - **bez** ripple,
3. przesuniecie kazdego pozostalego klipu w lewo o sume ciec przed nim.

Krok 3 rusza kazdy klip dokladnie raz i o te sama wartosc na wszystkich
torach. Ripple wbudowany przesuwa tylko swoj tor, wiec obraz rozjechalby
sie z dzwiekiem przy pierwszym cieciu.

`ptAutoCutProbe()` wypisuje, co w tej wersji Premiere istnieje (razor,
`remove`, `move`, ich liczba argumentow) i ile klipow lezy na kazdym torze.
Panel wola go raz przy wejsciu na ekran i wrzuca wynik do Diagnostyki.

#### Kazda proba sprawdzana po skutku

ExtendScript w Premiere nie rzuca wyjatku, gdy poda mu sie argument w zlej
postaci - po prostu nic nie robi. Pierwsza wersja auto-cuta wierzyla brakowi
bledu i raportowala `razors: 32` przy zerowej liczbie ciec na osi.

Dlatego kazda proba jest sprawdzana po skutku, nie po braku wyjatku:

| Krok | Udalo sie, gdy |
|---|---|
| razor | tor ma o jeden klip wiecej **i** w tym punkcie powstala granica klipu |
| remove | tor ma o jeden klip mniej |
| shift | `clip.start` wyladowal tam, gdzie mial, a dlugosc klipu sie nie zmienila |

Sam wzrost liczby klipow nie wystarcza. Postac czasu, ktorej Premiere nie
czyta po naszemu, moze pociac gdzie indziej i tez podniesie licznik - dlatego
po cieciu sprawdzamy, czy na torze faktycznie jest granica klipu w zadanym
punkcie (tolerancja 1.5 klatki). Gdy nie ma, `ptAutoCutApply` przerywa przed
usuwaniem i mowi, ile ciec trzeba cofnac.

Postaci czasu dla razora probujemy po kolei: **sekundy** (ta przeszla
w Premiere 2026 na macOS), ticki, timecode `HH:MM:SS:FF`, timecode
przesuniety o `zeroPoint` sekwencji. Pierwsza, ktora naprawde pociela,
zostaje zapamietana i przy nastepnych punktach idzie pierwsza.

Razora wolamy tylko tam, gdzie ma co ciac: tory puste sa pomijane, a punkt
musi lezec w srodku klipu (co najmniej pol klatki od jego granic). Bez tego
nie da sie odroznic "razor nie umie" od "tu nie ma klipu".

#### Kratka klatek i kwalifikacja do usuniecia

Razor klei ciecie do najblizszej klatki, wiec zadany czas i realna granica
klipu roznia sie nawet o cala klatke. Pierwsza wersja wymagala, zeby klip
**zawieral sie** w zakresie ciszy z zapasem pol klatki - w prawdziwym
Premiere nie zakwalifikowala ani jednego klipu i `removed` wyszlo 0 przy
`razors` 4. Dwie poprawki:

1. Zakresy ciszy zaokraglamy sami do najblizszej klatki, jeszcze przed
   razorem. Oddech 0.15 s z panelu jest dluzszy od klatki, wiec to nie zjada
   mowy, a przesuniecia na wszystkich torach wypadaja identycznie.
2. Do usuniecia kwalifikuje **srodek** klipu, nie jego brzegi: klip leci,
   gdy jego polowa dlugosci wypada w zakresie ciszy. Blad o klatke nic tu
   nie zmienia, a klipow krotszych niz dwie klatki po cieciu nie ma.

#### Najpierw usuwanie, potem przesuwanie

Usuwanie idzie po wszystkich torach, i tylko gdy **kazde** zaplanowane
usuniecie sie udalo, wolno przesuwac. Pierwsza wersja przesuwala niezaleznie
od usuwania i w prawdziwym Premiere zjechala trzema klipami na niewycieta
cisze, czyli nadpisala material. Teraz nieudane usuniecie konczy sie
`ok: false` z liczba `removed / removeWanted` i poleceniem Cmd+Z.

Gdy zadna postac czasu nie przeszla, `ptAutoCutApply` zwraca `ok: false`
z jasnym powodem - na osi nie ma wtedy ani jednego ciecia, wiec projekt
zostaje nietkniety. Gdy w zakresach nie bylo zadnego klipu, dostajesz
osobny komunikat, zeby nie szukac bledu w razorze.

W wyniku jest tez pole `tracks` - na kazdy tor jedna linia
`V1 klipy=3 rz=4 rm=1 sh=2` (klipow przed cieciem, ciec, usuniec,
przesuniec). To pierwsze miejsce, do ktorego warto zajrzec.

### Czego nie robi

- Nie wskazujesz toru do analizy - liczy sie mixdown calej sekwencji.
  **Przy gameplayu z komentarzem to nie zadziala**: dzwiek gry zamaskuje
  pauzy. Dolozenie wyboru toru (wyciszenie reszty na czas eksportu) nie
  wymaga przebudowy.
- Nie ma podgladu fali. Podglad to liczby.
- Nie wykrywa wypelniaczy ("yyy", "eee") - to nie jest cisza.
- Nie robi duplikatu sekwencji. Cofanie to Cmd+Z.

## YouTube

Link do filmu -> MP4 albo MP3 320 kbps w binie `YouTube`, plik w folderze
`YouTube` obok `.prproj`. Wymaga `yt-dlp` (macOS: `brew install yt-dlp`,
Windows: `winget install yt-dlp.yt-dlp`) i ffmpeg. `deno` zalecane - bez niego
yt-dlp moze nie widziec najwyzszych jakosci.

- Wklejenie linku: `yt-dlp -J --no-playlist`, podglad (miniatura, tytul,
  kanal, dlugosc) i dostepne jakosci. Link z `&list=` bierze sam film.
- **Szybko**: H.264 + AAC prosto z YouTube, bez przekodowania (zwykle do 1080p60).
- **Max**: najwyzsza rozdzielczosc i fps w SDR (4K = AV1/VP9), przekodowane do
  H.264: `h264_videotoolbox` na Macu, `h264_nvenc` albo `libx264 -crf 18` na
  Windowsie. Bitrate ok. 0,14 bita na piksel na klatke (4K60 = 70 Mb/s).
- **Fragment od-do**: bez pobierania calosci - adresy strumieni z `yt-dlp -J`,
  ffmpeg tnie co do klatki (`-ss/-to` przed `-i`).
- Kolejka: kazda pozycja z wlasnymi ustawieniami, po kolei, pasek postepu,
  Anuluj zabija yt-dlp/ffmpeg razem z procesami potomnymi (`CEP.spawn`).
- Pliki posrednie w folderze tymczasowym, sprzatane zawsze.

Logika w `js/youtube.js` (testy `node test/test-youtube.js`, na zywo
`YT_LIVE=1 node test/test-youtube.js`). Decyzje i pomiary: `CLAUDE.md`.

## Aktualizacje

Menu > Panel: wersja z manifestu i "Sprawdz aktualizacje". Bez tokenu -
wydania leza w publicznym repo `mateuszcopik7/astemity-releases`.
Przy starcie panel po cichu pyta `releases/latest`. Nowsza wersja = pasek
w menu > Panel: "Jest X.Y.Z - Aktualizuj". Klik: pobranie zipa,
rozpakowanie, kopia na folder panelu (kazdy etap z procentem w pasku),
sprawdzenie wersji w manifescie, przycisk "Przeladuj" (`CEP.reload()`).
Gdy manifest zmienil sie czyms poza wersja (`Update.manifestChanged`),
zamiast przycisku komunikat o restarcie Premiere.

- Bez autoryzacji: `Update.apiHeaders()` to Accept, wersja API i User-Agent.
  Limit GitHuba 60 zapytan na godzine na adres IP, panel pyta raz przy starcie.
- Paczka jednym `curl -L --fail` z `browser_download_url`. Wczesniejsze
  dwa kroki przez 302 istnialy tylko po to, zeby token nie wyciekl na S3.
- Rozpakowanie: `ditto -x -k` / `tar -xf` (Windows 10 1803+). Kopia: `ditto` /
  `robocopy /E /XF .env` (kod 0-7 = sukces). Nic nie jest usuwane.
- Folder panelu z `.git` (ten Mac, link do folderu roboczego): updater wylaczony,
  zero zapytan do GitHuba.
- Wydanie: `tools/release.sh X.Y.Z "notatki"` - testy, wersja w manifescie,
  commit, tag, push do repo prywatnego, zip z tagu (bez `test/`, `tools/`,
  `installer/`, `CLAUDE.md`), DMG, `gh release create --repo
  mateuszcopik7/astemity-releases`. Tylko swiadomie, na slowo.

## Konfiguracja (eksport i import)

Menu > Panel > Konfiguracja. "Eksportuj" zapisuje jeden plik
`astemity-konfiguracja-RRRR-MM-DD.json` (okno zapisu, bez okna: Pulpit):
zestawy efektow (`sets.json`), presety Grid (`grid-presets.json`) i ustawienia
ekranow (klucze `prtoolkit.*` z localStorage). Bez `prtoolkit.sfxDir`
(sciezka z innego dysku) i `prtoolkit.screen`. Klucz Groq z `.env` tylko
z zaznaczonym "Dolacz klucz Groq".

"Importuj": plik sprawdzany przed zapisem (`Config.parse`: znacznik
`astemity-config`, wersja, zle wpisy pomijane i liczone). Najpierw kopia
obecnego stanu do `CEP.configDir()/kopia-przed-importem.json` (cofniecie =
import tej kopii). Zestawy dopisywane, ten sam id albo nazwa = podmiana;
presety Grid tak samo po nazwie + liczbie elementow; ustawienia nadpisane;
klucz Groq wpisany w `.env` (reszta pliku zostaje). Ekrany trzymaja dane
w pamieci, wiec po imporcie przycisk "Przeladuj panel".
Logika: `js/config.js`, testy `node test/test-config.js`; ekran `js/config-ui.js`.

## Instalatory

Pierwsza instalacja idzie instalatorem, nie kopiowaniem plikow.

    installer/astemity.iss                  Inno Setup: kopia do %APPDATA%\Adobe\CEP\extensions,
                                            PlayerDebugMode w rejestrze, deinstalator
    installer/build-dmg.sh                  DMG: panel + dwa skrypty .command + instrukcja
    installer/mac/*.command                 instalacja i deinstalacja na macOS
    installer/.github/workflows/build-exe.yml  buduje .exe na runnerze windows-latest
    installer/README-publiczne.md           instrukcja dla odbiorcow (README repo publicznego)
    tools/sync-releases-repo.sh             wysyla te pliki do repo publicznego

`.exe` powstaje na GitHub Actions: Inno Setup kompiluje sie tylko na
Windowsie. Wydanie w repo publicznym uruchamia workflow, ktory pobiera zip
z tego wydania, buduje instalator i dokleja go do tego samego wydania.

Oba deinstalatory pytaja, czy usunac ustawienia (`CEP.configDir()`).
Domyslna odpowiedz je zostawia.

Instrukcja dla odbiorcow (SmartScreen, Gatekeeper, aktualizacje):
`installer/README-publiczne.md`, widoczna jako strona glowna repo
publicznego. Instalacja reczna z zipa: `PRZECZYTAJ-MNIE.txt` w paczce.

## Szkice (na wzor rozszerzen blinkl.io)

Menu > Szkice. Odczyt i analiza dzialaja, kroki czekajace na decyzje sa
wylaczone. Logika w `js/extras.js` (testy: `node test/test-extras.js`),
ekrany w `js/extras-ui.js`, Premiere w sekcji "NARZEDZIA DODATKOWE" host.jsx.

| Ekran | Blinkl | Dziala | Czeka na decyzje |
| --- | --- | --- | --- |
| Rozdzialy | Marker Chapter | markery -> "0:00 Tytul", reguly YouTube (0:00, min. 3, min. 10 s), kopiowanie | brak markera na 0:00 = dopisane "Intro" - zostawic? |
| Beaty | Beat Detector | ffmpeg -> analiza (Ellis DP), BPM, 1/2x, co 1/2/4, markery "Beat N" (stare zastepowane) | kolor markera (teraz 4), analiza tylko fragmentu z timeline'u |
| Eksport shortow | Smart Exports | bloki z klipow wideo, prog przerwy | preset AME, folder, nazwy plikow, czy liczyc tory audio |
| SFX | SFX | folder, skan, wyszukiwanie bez polskich znakow, odsluch | wstawianie: tor audio, dlugosc, bin w projekcie |

Beaty sprawdzone na 6 utworach demo Serato (tag BPM): 124/120/122/70/70/68
wykryte z bledem < 1%, rowne odstepy 96-100%. Analiza 60 s ~110 ms.
ffmpeg szukany w `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin` - Premiere
z Findera nie ma Homebrew w PATH.

Pominiete z blinkl.io: Voice Over, Diarization, Auto Edit Clip, Project
Translator (wymagaja platnych API AI i decyzji o dostawcy), Emoji Picker
(malo przydatny), Ring (Ctrl+prawy klik w calym Premiere - panel CEP nie
dostaje zdarzen spoza siebie), SnapActions (ExtendScript nie wystawia listy
komend Premiere), Marker Stills (strona 404, do zrobienia przez QE
`exportFramePNG`).

## Struktura

    js/easing.js   krzywe i wypalanie - czysta matematyka, zero zaleznosci
    js/spring.js   sprezyna (response + damping), przerywalna, bez zaleznosci
    js/chips.js    podswietlacz zaznaczonego presetu
    js/dropdown.js lista rozwijana z przelacznikami (wybor wielokrotny)
    js/curve-editor.js  edytor beziera na canvasie, nie wie nic o Premiere
    js/cep.js      most do Premiere (evalScript)
    js/main.js     UI
    jsx/host.jsx   ExtendScript - jedyna warstwa dotykajaca Premiere
    js/extras.js   logika szkicow: rozdzialy, bloki, beaty, wyszukiwanie SFX
    js/extras-ui.js  ekrany szkicow + wspolne say/copyText/esc/readClipboard
    js/emoji-data.js  lista emoji (generowana: node tools/build-emoji.js)
    js/emoji.js    logika pickera: wyszukiwanie, ostatnie, nazwy plikow
    js/emoji-ui.js ekran Emoji: paczka PNG, powiekszanie, wstawianie
    assets/emoji/  paczka PNG (generowana: osascript -l JavaScript bin/emoji-pack.js)
    bin/emoji-pack.js  generator paczki (JXA + Cocoa, tylko macOS)
    js/grid.js     logika gridu: uklady (drzewa podzialu, siatka, w obrazie),
                   rozmieszczenie z kadrowaniem, przyciaganie, presety
    js/grid-edit.js  edycja w podgladzie Grid: gesty i rysowanie
    js/grid-ui.js  ekran Grid: elementy, filtr, pola liczbowe, presety, rozstawienie
    js/subs.js     logika napisow: parsowanie odpowiedzi API, podzial na napisy,
                   lamanie linii, obrobka tekstu, SRT - bez DOM i bez Premiere
    js/subs-ui.js  ekran Napisy: eksport dzwieku, ffmpeg, Groq, zapis SRT, import
    js/autocut.js  logika auto-cuta: parsowanie silencedetect, oddech,
                   przyciecie do klatek, zakresy do wyciecia - bez DOM i Premiere
    js/autocut-ui.js  ekran Auto-cut: eksport, ffmpeg, podglad liczb, ciecie
    js/youtube.js  logika YouTube: link, argumenty yt-dlp i ffmpeg, postep, nazwy
    js/youtube-ui.js  ekran YouTube: podglad, kolejka, pobieranie, import
    js/update.js   logika aktualizacji: wersje, wydanie, argumenty curl/tar/ditto/robocopy
    js/update-ui.js  pasek aktualizacji i przycisk (menu > Panel)
    js/config.js   eksport/import konfiguracji: budowa pliku, walidacja, scalanie
    js/audio-src.js  dzwiek z plikow klipow: proba strumieni/kanalow, przebiegi ffmpeg (Auto-cut, Podcast)
    js/podcast.js  logika Podcastu: poziomy mikrofonow, mowca, ujecia, plan ciec
    js/podcast-ui.js  ekran Podcast: pary torow, Sprawdz, Potnij
    js/config-ui.js  przyciski Eksportuj / Importuj (menu > Panel)
    tools/release.sh  wydanie nowej wersji: repo prywatne + publiczne
    tools/sync-releases-repo.sh  instrukcja i instalator do repo publicznego
    installer/     instalator Windows (.iss), DMG i skrypty macOS, workflow .exe
    PRZECZYTAJ-MNIE.txt  instalacja reczna z zipa (w paczce)
    .env           klucz GROQ_API_KEY (wzor: .env.example, nie trafia do repo)
    tools/build-emoji.js  generator listy emoji z tools/cache/{pl,en}.json
    bin/clipboard.js  JXA - odczyt schowka macOS (pliki / obraz -> PNG)
    bin/clipboard.ps1 PowerShell - to samo na Windowsie, ten sam JSON
    install.sh     instalator macOS (symlink albo kopia)
    install.bat    instalator Windows (mklink albo robocopy + rejestr)
    LOGO.png       logo w menu
    test/          node test/test-easing.js   - krzywe i wypalanie
                   node test/test-spring.js   - sprezyna i prog zatrzymania
                   node test/test-extras.js   - rozdzialy, bloki, SFX, beaty
                                                (ffmpeg + utwory demo Serato)
                   node test/test-emoji.js    - wyszukiwanie, ostatnie, spojnosc paczki
                   node test/test-grid.js     - uklady, kadrowanie, przyciaganie,
                                                presety, wydajnosc
                   node test/test-subs.js     - podzial na napisy, lamanie linii,
                                                obrobka tekstu, SRT
                   node test/test-autocut.js  - wykrywanie ciszy i podzial na
                                                ciecia, na koncu caly lancuch
                                                przez prawdziwy ffmpeg
                   node test/test-platform.js - macOS i Windows: rozpoznanie
                                                systemu, szukanie programow,
                                                folder tymczasowy, sciezka panelu
                   node test/test-update.js   - wersje, wydanie, argumenty, na
                                                Macu prawdziwe ditto (zip, kopia,
                                                .env zostaje); na zywo:
                                                UPDATE_LIVE=1 GH_TOKEN=... node test/test-update.js
                   node test/make-mock.js     - przebuduj atrape po zmianie
                                                index.html
                   w przegladarce na mock.html:
                     await window.dragProbe()        - przeciaganie, Shift, Alt
                     await window.dragOutsideProbe() - ruch poza wykresem, szum
                                                       pointer, blur po kliknieciu
                     await window.pickerProbe()      - przelaczniki na liscie
                   Sondy odtwarzaja zdarzenia zarejestrowane w Premiere.

## Testowanie bez Premiere

Z katalogu nadrzednego: `node tools/serve.js`.

- http://localhost:8777 - sam panel. Pokaze blad "brak CEP", to poprawne.
- http://localhost:8777/test/mock.html - panel z atrapa Premiere: udaje
  zaznaczony klip z komponentami i keyframe'ami, wiec da sie przeklikac
  caly przeplyw. Atrapa udaje Node (`osascript`, `ffmpeg` z klikiem 120 BPM,
  `fs` z biblioteka SFX), `cep.process` i okno wyboru folderu.
  `MOCK.setClipboard({files:[...]})` zmienia schowek, `MOCK.timeline` pokazuje
  tory po wklejeniu, `MOCK.withoutNode()` sprawdza droge przez `cep.process`,
  `MOCK.markers` i `MOCK.execLog` pokazuja efekty, `MOCK.files` - zapisane PNG.
  Grid: `MOCK.grid.frame` (rozmiar sekwencji, `null` = brak), `MOCK.grid.selection`,
  `MOCK.grid.lastPlan` i `MOCK.grid.clips` (ustawiony Ruch i Przyciecie), `MOCK.setPickFiles([...])`,
  presety w `MOCK.files['/Users/test/Moje Wtyczki/prtoolkit/grid-presets.json']`.
  `MOCK.grid.poses` - Ruch i Przyciecie zaznaczonych klipow dla "Zapisz uklad z osi".
  Napisy: `MOCK.subs` - sekwencja, In/Out, `httpCode` (np. `'401'`), `captionTrack`
  (`false` = Premiere nie zrobil sciezki), `opusSize`, `projectDir` i `imported`.
  Atrapa udaje curl i ffmpeg, gotowy SRT laduje w `MOCK.files`.
  Auto-cut: `MOCK.cut` - `silences` (pary sekund, `null` jako koniec = cisza
  do konca nagrania), `fps`, `items`, `locked`, `fail` (komunikat zamiast
  odpowiedzi) i `applied` z lista zakresow, ktora poszla do ciecia.
  Atrapa wypisuje wykrycia w formacie `ametadata`, tak jak ffmpeg.
  Aktualizacje: `MOCK.update` - `code` (np. `'403'`), `latest`, `size`,
  `manifest` (true = nowa wersja zmienia manifest, wymaga restartu);
  `MOCK.setDev(true)` udaje folder z `.git` (przeladowuje).
  Sonda myszy blokuje prawdziwy kursor tylko na ekranie easingu - na Grid
  mozna klikac normalnie. Po zmianie index.html odswiez ja: `node test/make-mock.js`.

Atrapa udaje **caly system**, nie tylko Premiere - panel sam szuka programow
i folderu tymczasowego. `MOCK.setSystem('win')` przelacza ja na Windowsa
(przeladowuje panel, bo system odczytywany jest raz przy starcie), a
`MOCK.setSystem('mac')` wraca. Na Windowsie atrapa podstawia `ffmpeg.exe`,
`curl.exe`, `powershell.exe`, `C:/Users/test/AppData/...` i sciezki projektu
z backslashami. Przeplyw Napisow i schowek daja sie przeklikac na obu.

## Znane niewiadome do sprawdzenia w Premiere

Auto-cut - tu siedzi najwieksze ryzyko, bo reszta lancucha jest sprawdzona.
Dwa podejscia w prawdziwym Premiere 2026 (macOS) za nami:

1. Razor przyjal ticki bez bledu i nic nie pociol. Stad walidacja po skutku.
2. Razor pociol na `secs` (4 ciecia na torze A1), ale `removed` wyszlo 0 -
   test zawierania klipu w zakresie byl za ciasny wobec kratki klatek. Shift
   wykonal sie mimo tego i nadpisal material. Stad kwalifikacja po srodku
   klipu, zaokraglanie zakresow do klatek i etapowanie usuwanie-przed-shiftem.

Co nadal nieznane:
- jaka sygnature ma `remove` - probujemy `(false,false)`, `(0,0)` i bez
  argumentow, sprawdzajac liczbe klipow na torze; w drugim podejsciu ten krok
  nie zdazyl sie wykonac ani raz, wiec `how.remove` jest wciaz `null`,
- czy `move(Time)` przyjmuje ujemny czas jako przesuniecie w lewo; zapas
  to zapis do `clip.start` i `clip.end` razem (sam `start` by przyciol klip),
- klipy zlinkowane (obraz + dzwiek z kamery): czy usuniecie jednego zabiera
  drugi, czy trzeba obu osobno,
- czy tory zablokowane naprawde sa pomijane (`isLocked`),
- ile trwa 150 ciec w jednym wywolaniu.

Windows (nic z tego nie bylo jeszcze uruchomione na Windowsie - atrapa
sprawdza tylko logike panelu, nie prawdziwy system):
- `bin/clipboard.ps1`: czy `powershell.exe -STA` naprawde oddaje obraz
  ze schowka i czy `ConvertTo-Json` nie zwija jednoelementowej tablicy
  (`readClipboard` i tak przepuszcza wynik przez `[].concat`),
- `install.bat`: czy `mklink /D` przechodzi bez administratora (jak nie -
  leci `robocopy`), i czy Premiere 2026 czyta `PlayerDebugMode` z `CSXS.12`,
- `ptPresetDir()` na Windowsie: `Folder.appPackage` tam nie istnieje, wiec
  wszystko stoi na `app.path` i wariancie sciezki bez `/Contents`,
- `exportAsMediaDirect` ze sciezka natywna (`ptSep()` daje backslashe),
- czy `curl.exe` z System32 przyjmuje `-F file=@C:/...` z ukosnikami w przod.

Wklejanie (kod sprawdza kazdy krok po wykonaniu):
- sygnatura `overwriteClip` (Time / sekundy, na torze / na sekwencji),
- QE `addTracks` przy dodawaniu toru na gorze,
- `setInPoint` / `setOutPoint` dla stilli i zapis do `clip.end`,
- `TrackItem.remove` przy usuwaniu audio.
- czy `cep.process` (zapas bez Node) oddaje caly stdout przed `onquit`.

Grid:
- `Column.Intrinsic.VideoInfo` w `getProjectMetadata()` - dla obrazow,
  wideo i zagniezdzonych sekwencji,
- `seq.frameSizeHorizontal/Vertical`,
- jednostki Pozycji w `getValue/setValue` (znormalizowane czy px) i kolejnosc
  wlasciwosci Ruchu w 26.x,
- "Skaluj do rozmiaru klatki" na klipie: Premiere liczy wtedy 100% od rozmiaru
  sekwencji, API tego nie zdradza - skala wyjdzie za mala. "Ustaw na rozmiar
  klatki" (zmienia sama Skale) nie przeszkadza,
- czy CEP podaje sciezki przy upuszczeniu plikow z Findera (`File.path` albo
  `text/uri-list`); jesli nie - komunikat kieruje do "Ze schowka",
- `cep.fs.showOpenDialog` z wyborem wielu plikow,
- Przyciecie: `app.enableQE()`, `getVideoEffectByName` (nazwa zalezna od
  jezyka Premiere - lista w `PT_CROP_NAMES`), `it.start.ticks` w QE,
  kolejnosc wlasciwosci (lewo, gora, prawo, dol) i jednostka (% 0-100);
  host czyta wartosci po zapisie, nazwy wlasciwosci sa w Diagnostyce,
- czy `mousemove` bez wcisnietego przycisku przychodzi w CEP na biezaco
  (tryb "klik podnosi, klik upuszcza" na tym polega),
- zapis `grid-presets.json` w katalogu uzytkownika (`CEP.configDir()`).

Napisy:
- `seq.exportAsMediaDirect(plik, preset, workAreaType)` - czy istnieje w 26.x,
  czy blokuje panel i czy `workAreaType` 1 naprawde znaczy In/Out
  (zapas: `app.encoder.encodeSequence`, ale ten idzie przez Media Encoder),
- `Folder.appPackage` w Premiere - czy wskazuje paczke aplikacji
  (zapas: `app.path`, potem szukanie `Contents/Settings/EncoderPresets`),
- `seq.createCaptionTrack(projectItem, start)` - istnienie i liczba argumentow
  (host probuje trzech wariantow, wynik jest w Diagnostyce; bez tego SRT
  zostaje w binie do recznego przeciagniecia),
- `getInPointAsTime` / `getInPoint` i to, co Premiere zwraca, gdy In/Out
  nie sa ustawione,
- czy import SRT daje `getMediaPath()` (na tym opiera sie `ptFindInBin`).

Szkice:
- czy `marker.start` liczy sie od zera sekwencji, czy od `zeroPoint`
  (ptReadMarkers zwraca oba),
- `markers.createMarker(sekundy)`, `setColorByIndex`, `deleteMarker`,
- `TrackItem.getSpeed()` i `inPoint` dla klipu audio.

- Czy `getValueAtKey` przyjmuje obiekt Time czy sekundy (kod probuje obu).
- Czy `setTemporalEaseInfluence` / `setTemporalEaseVelocity` sa wystawione
  do ExtendScript. Sa w binarce 26.2 obok `setValueAtKey`. Jesli sa, da sie
  porzucic wypalanie i zostawic dwa keyframe'y z prawdziwymi uchwytami.
  Sprawdza to przycisk "Sprawdz API keyframe'ow" w Diagnostyce.
- Czy nowe keyframe'y wychodza liniowe (powinny). Jesli nie - krzywa bedzie
  lekko "miekka" na stykach i trzeba bedzie wymusic tryb Linear.


## Konto pxel.pl

Panel dziala tylko po zalogowaniu kontem z pxel.pl z nadanym dostepem.
Logowanie: email + haslo na ekranie startowym. Bez internetu panel dziala
7 dni od ostatniego sprawdzenia; w dniu konca dostepu blokuje sie takze
offline. Konto i komputery (max 2): pxel.pl/konto. Nadawanie dostepu:
pxel.pl/admin. Logika `js/auth.js` (testy `test/test-auth.js`), ekran
`js/auth-ui.js`. Ustalenia: CLAUDE.md, sekcja "Konto pxel.pl".
