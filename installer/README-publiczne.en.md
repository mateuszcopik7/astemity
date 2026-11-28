<div align="center">

<img src=".github/assets/banner-en.svg" alt="Astemity - editing tools for Premiere Pro" width="100%">

<br>

[Polski](README.md) · **English**

<br>

<a href="../../releases/latest"><img src="https://img.shields.io/github/v/release/mateuszcopik7/astemity-releases?style=for-the-badge&label=Download&labelColor=0b0b0d&color=fff700" alt="Download the latest version"></a>

<img src="https://img.shields.io/badge/Premiere_Pro-22%2B-0b0b0d?style=flat-square&labelColor=0b0b0d&color=9999ff&logo=adobepremierepro&logoColor=9999ff" alt="Premiere Pro 22+">
<img src="https://img.shields.io/badge/macOS_%C2%B7_Windows-0b0b0d?style=flat-square&labelColor=0b0b0d&color=2b2b30" alt="macOS and Windows">
<img src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2Fmateuszcopik7%2Fastemity-releases%2Fbadges%2Fdownloads.json&style=flat-square&label=downloads&labelColor=0b0b0d&color=2b2b30" alt="Downloads">

<br><br>

**A free, open source Adobe Premiere Pro panel that does the boring part of editing for you.**<br>
Keyframe easing, captions from speech, silence removal, camera on whoever is talking,<br>
emoji, grids, effect sets and YouTube downloads.

<br>

<img src=".github/assets/showcase.png" alt="Astemity panel screens" width="100%">

<sub>The panel interface is in Polish.</sub>

</div>

<br>

## What's inside

<table>
<tr>
<td width="50%" valign="top">

**Easing** — two keyframes, one click, smooth motion. Presets and a curve editor.

**Captions from speech** — transcription, styles (1 word, Short, Build-up, Classic), `.mogrt` templates.

**Auto-cut** — removes silence from the timeline. Shows what goes before cutting.

**Podcast** <sup>beta</sup> — camera on whoever is talking.

**YouTube** <sup>beta</sup> — a video link as MP4 (up to 4K) or MP3 in the project.

</td>
<td width="50%" valign="top" align="center">
<img src=".github/assets/easing.gif" alt="Easing curve editor" width="320">
</td>
</tr>
</table>

Apple **emoji** on the timeline · **paste** a file or clipboard screenshot · **grid** <sup>beta</sup> of several clips · **effect sets** <sup>beta</sup> in one click · **updates** without restarting Premiere.

<sup>beta</sup> = built, waiting for a full test in Premiere.

> [!NOTE]
> Astemity is free and open source (MIT). No account, no sign-in. Source code: **[mateuszcopik7/astemity](https://github.com/mateuszcopik7/astemity)**.

<br>

## Selected reviews

<table>
<tr>
<td width="33%"><img src=".github/assets/reviews/en-1.svg" alt="5/5 – Dawid: &quot;Great tool. If you know your way around editing, it can save you many hours of work.&quot;" width="100%"></td>
<td width="33%"><img src=".github/assets/reviews/en-2.svg" alt="5/5 – Mateusz: &quot;Goated. Auto-cut is one of the best tools, and the easing editor replaces the graph in Premiere Pro and is 20x better.&quot;" width="100%"></td>
<td width="33%"><img src=".github/assets/reviews/en-3.svg" alt="4/5 – Piotrek: &quot;Great, waiting for the updates.&quot;" width="100%"></td>
</tr>
</table>

<sub>Translated from Polish.</sub>

## Download

Open **[Releases](../../releases/latest)** and grab the file for your system:

| System | File |
|---|---|
| <img src="https://img.shields.io/badge/-Windows-0b0b0d?style=flat-square&logo=windows&logoColor=white" alt="Windows"> | `Astemity-X.Y.Z-instalator.exe` |
| <img src="https://img.shields.io/badge/-macOS-0b0b0d?style=flat-square&logo=apple&logoColor=white" alt="macOS"> | `Astemity-X.Y.Z.dmg` |

Requires Premiere Pro 22 or newer.

<details open>
<summary><b>Install on Windows</b></summary>

<br>

1. Run the downloaded `.exe`.
2. **Windows shows a blue "Windows protected your PC" window.**
   This is normal: the installer has no paid code signature.
   Click **More info**, then **Run anyway**.
3. Finish the wizard.
4. Quit Premiere Pro completely and start it again.
5. **Window > Extensions > Astemity**

The installer needs no admin rights. It copies the panel to
`%APPDATA%\Adobe\CEP\extensions` and turns on CEP debug mode, without which
Premiere will not load an unsigned extension.

</details>

<details open>
<summary><b>Install on macOS</b></summary>

<br>

1. Open the downloaded `.dmg`.
2. **Right-click** `Zainstaluj Astemity.command` and choose **Open**.
   A plain double-click gets blocked — the file is not signed.
3. In the warning window click **Open** again.
4. Wait for "Zainstalowano w: ..." (installed in).
5. Quit Premiere Pro completely and start it again.
6. **Window > Extensions > Astemity**

If macOS refuses to open the file at all: System Settings >
Privacy & Security > scroll down > next to the blocked file message
click **Open Anyway**, then try again.

</details>

<details>
<summary><b>External tools</b> (Captions, Auto-cut, YouTube)</summary>

<br>

macOS:

```bash
brew install ffmpeg yt-dlp deno
```

Windows (PowerShell):

```bat
winget install Gyan.FFmpeg yt-dlp.yt-dlp DenoLand.Deno
```

Restart Premiere afterwards.

</details>

<details>
<summary><b>Why the system warns you</b></summary>

<br>

A code signature is a yearly fee to Microsoft and Apple. The panel is not signed.
The warning only says "I don't know who made this" — not "I found a virus".

</details>

## Updates

The panel checks for a new version on start. When there is one, menu >
Panel shows a **"Jest X.Y.Z - Aktualizuj"** (update) bar: one click downloads
and replaces the files, a second one (**Przeladuj**, reload) loads the new
version without restarting Premiere. The installer is only needed once.

## Uninstall

- **Windows**: Settings > Apps > Astemity > Uninstall.
- **macOS**: `Odinstaluj Astemity.command` from the DMG (right-click > Open as well).

Both ask whether to remove your settings too (effect sets, Grid presets).
By default settings **stay** — handy if you reinstall. The Groq key in the
`.env` file lives in the panel folder and goes away with it.

<br>

<div align="center">
<img src=".github/assets/mark.svg" alt="" width="40">
<br>
<sub>This repository holds ready-made releases. Source code: <a href="https://github.com/mateuszcopik7/astemity">mateuszcopik7/astemity</a> (MIT).</sub>
</div>
