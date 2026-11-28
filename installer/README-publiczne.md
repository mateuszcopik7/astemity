<div align="center">

<img src=".github/assets/banner.svg" alt="Astemity - narzędzia do montażu w Premiere Pro" width="100%">

<br>

**Polski** · [English](README.en.md)

<br>

<a href="../../releases/latest"><img src="https://img.shields.io/github/v/release/mateuszcopik7/astemity-releases?style=for-the-badge&label=Pobierz&labelColor=0b0b0d&color=fff700" alt="Pobierz najnowszą wersję"></a>

<img src="https://img.shields.io/badge/Premiere_Pro-22%2B-0b0b0d?style=flat-square&labelColor=0b0b0d&color=9999ff&logo=adobepremierepro&logoColor=9999ff" alt="Premiere Pro 22+">
<img src="https://img.shields.io/badge/macOS_%C2%B7_Windows-0b0b0d?style=flat-square&labelColor=0b0b0d&color=2b2b30" alt="macOS i Windows">
<img src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fmateuszcopik7%2Fastemity-releases%2Fbadges%2Fdownloads.json&style=flat-square&label=pobrania&labelColor=0b0b0d&color=2b2b30" alt="Pobrania">

<br><br>

**Darmowy, open source panel do Adobe Premiere Pro, który robi za Ciebie nudną część montażu.**<br>
Easing keyframe'ów, napisy z mowy, wycinanie ciszy, kamera na mówiącej osobie,<br>
emoji, siatki, zestawy efektów i pobieranie z YouTube.

<br>

<img src=".github/assets/showcase.png" alt="Ekrany panelu Astemity" width="100%">

</div>

<br>

## Co jest w panelu

<table>
<tr>
<td width="50%" valign="top">

**Easing** — dwa keyframe'y, jeden klik, płynna animacja. Presety i edytor krzywej.

**Napisy z mowy** — transkrypcja, style (1 słowo, Krótkie, Narasta, Klasyczne), szablony `.mogrt`.

**Auto-cut** — wycina ciszę z osi. Najpierw pokazuje, ile wyleci.

**Podcast** <sup>beta</sup> — kamera na osobie, która akurat mówi.

**YouTube** <sup>beta</sup> — link do filmu jako MP4 (do 4K) albo MP3 w projekcie.

</td>
<td width="50%" valign="top" align="center">
<img src=".github/assets/easing.gif" alt="Edytor krzywej easingu" width="320">
</td>
</tr>
</table>

**Emoji** Apple na timeline · **Wklejanie** pliku albo screenshota ze schowka · **Grid** <sup>beta</sup> kilku klipów na ekranie · **Zestawy efektów** <sup>beta</sup> jednym klikiem · **aktualizacje** bez restartu Premiere.

<sup>beta</sup> = zbudowane, czeka na pełny test w Premiere.

> [!NOTE]
> Astemity jest darmowy i open source (MIT). Bez konta i bez logowania. Kod źródłowy: **[mateuszcopik7/astemity](https://github.com/mateuszcopik7/astemity)**.

<br>

## Wybrane opinie

<table>
<tr>
<td width="33%"><img src=".github/assets/reviews/pl-1.svg" alt="5/5 – Dawid: „Świetne narzędzie. Jak ktoś ogarnia montaż, to jest w stanie zaoszczędzić wiele godzin pracy.”" width="100%"></td>
<td width="33%"><img src=".github/assets/reviews/pl-2.svg" alt="5/5 – Mateusz: „Goated. Auto-cut to jedno z najlepszych narzędzi, a easing zastępuje graph w Premiere Pro i jest 20x lepszy.”" width="100%"></td>
<td width="33%"><img src=".github/assets/reviews/pl-3.svg" alt="4/5 – Piotrek: „Świetne, czekam na update'y.”" width="100%"></td>
</tr>
</table>

## Pobieranie

Wejdź w **[Releases](../../releases/latest)** i weź plik dla swojego systemu:

| System | Plik |
|---|---|
| <img src="https://img.shields.io/badge/-Windows-0b0b0d?style=flat-square&logo=windows&logoColor=white" alt="Windows"> | `Astemity-X.Y.Z-instalator.exe` |
| <img src="https://img.shields.io/badge/-macOS-0b0b0d?style=flat-square&logo=apple&logoColor=white" alt="macOS"> | `Astemity-X.Y.Z.dmg` |

Wymagane: Premiere Pro 22 lub nowszy.

<details open>
<summary><b>Instalacja na Windows</b></summary>

<br>

1. Uruchom pobrany `.exe`.
2. **Windows pokaże niebieskie okno „System Windows ochronił Twój komputer".**
   To normalne: instalator nie ma płatnego podpisu cyfrowego.
   Kliknij **Więcej informacji**, potem **Uruchom mimo to**.
3. Przejdź kreator do końca.
4. Zamknij Premiere Pro całkowicie i odpal ponownie.
5. **Okno > Rozszerzenia > Astemity**

Instalator nie potrzebuje praw administratora. Wgrywa panel do
`%APPDATA%\Adobe\CEP\extensions` i włącza tryb debug CEP, bez którego
Premiere nie wczyta niepodpisanego rozszerzenia.

</details>

<details open>
<summary><b>Instalacja na macOS</b></summary>

<br>

1. Otwórz pobrany `.dmg`.
2. **Kliknij prawym przyciskiem** na `Zainstaluj Astemity.command` i wybierz
   **Otwórz**. Zwykłe dwukliknięcie system zablokuje — plik nie jest podpisany.
3. W oknie z ostrzeżeniem kliknij **Otwórz** jeszcze raz.
4. Poczekaj na napis „Zainstalowano w: ...".
5. Zamknij Premiere Pro całkowicie i odpal ponownie.
6. **Okno > Rozszerzenia > Astemity**

Gdyby macOS nie dał otworzyć pliku w ogóle: Ustawienia systemowe >
Prywatność i ochrona > przewiń na dół > przy komunikacie o zablokowanym
pliku kliknij **Otwórz mimo to**, potem spróbuj ponownie.

</details>

<details>
<summary><b>Programy zewnętrzne</b> (Napisy, Auto-cut, YouTube)</summary>

<br>

macOS:

```bash
brew install ffmpeg yt-dlp deno
```

Windows (PowerShell):

```bat
winget install Gyan.FFmpeg yt-dlp.yt-dlp DenoLand.Deno
```

Po instalacji zrestartuj Premiere.

</details>

<details>
<summary><b>Dlaczego system ostrzega</b></summary>

<br>

Podpis cyfrowy to opłata roczna u Microsoftu i Apple. Panelu nie podpisujemy.
Ostrzeżenie mówi tylko „nie wiem, kto to zrobił" — nie „znalazłem wirusa".

</details>

## Aktualizacje

Panel sam sprawdza nową wersję przy starcie. Gdy jest nowsza, w menu >
Panel pojawia się pasek **„Jest X.Y.Z - Aktualizuj"**: jeden klik pobiera
i podmienia pliki, drugi (**Przeładuj**) wczytuje nową wersję bez restartu
Premiere. Instalator jest potrzebny tylko za pierwszym razem.

## Deinstalacja

- **Windows**: Ustawienia > Aplikacje > Astemity > Odinstaluj.
- **macOS**: `Odinstaluj Astemity.command` z obrazu DMG (też prawym
  przyciskiem > Otwórz).

Oba zapytają, czy usunąć także Twoje ustawienia (zestawy efektów, presety
Grid). Domyślnie ustawienia **zostają** — przydadzą się przy ponownej
instalacji. Klucz Groq z pliku `.env` leży w folderze panelu i znika
razem z nim.

<br>

<div align="center">
<img src=".github/assets/mark.svg" alt="" width="40">
<br>
<sub>W tym repozytorium są gotowe wydania. Kod źródłowy: <a href="https://github.com/mateuszcopik7/astemity">mateuszcopik7/astemity</a> (MIT).</sub>
</div>
