<div align="center">

<img src=".github/assets/banner-en.svg" alt="Astemity - editing tools for Premiere Pro" width="100%">

<br>

[Polski](README.md) · **English**

<br>

<img src="https://img.shields.io/github/v/release/mateuszcopik7/astemity-releases?style=flat-square&label=version&labelColor=0b0b0d&color=fff700" alt="Version">
<img src="https://img.shields.io/badge/Premiere_Pro-22%2B-0b0b0d?style=flat-square&labelColor=0b0b0d&color=9999ff&logo=adobepremierepro&logoColor=9999ff" alt="Premiere Pro 22+">
<img src="https://img.shields.io/badge/macOS_%C2%B7_Windows-0b0b0d?style=flat-square&labelColor=0b0b0d&color=2b2b30" alt="macOS and Windows">
<img src="https://img.shields.io/badge/panel-CEP-0b0b0d?style=flat-square&labelColor=0b0b0d&color=2b2b30" alt="CEP panel">
<img src="https://img.shields.io/badge/license-MIT-0b0b0d?style=flat-square&labelColor=0b0b0d&color=30d158" alt="MIT license">

<br><br>

**Astemity is a free, open source Adobe Premiere Pro panel that does the boring part of editing for you.**<br>
Keyframe easing, captions from speech, silence removal, camera on whoever is talking,<br>
emoji, grids, effect sets and YouTube downloads. One window instead of ten clicks.

<br>

<img src=".github/assets/showcase.png" alt="Astemity panel screens" width="100%">

<sub>The panel interface is in Polish.</sub>

</div>

<br>

## What you get

<table>
<tr>
<td width="50%" valign="top">

### Keyframe easing
Two keyframes, one click, smooth motion. Presets (Smooth, Snappy, Overshoot, Bounce) and a curve editor to tweak the handles your way. Paste a curve straight from cubic-bezier.com.

Premiere does not let scripts set bezier handles, so the panel bakes the curve into keyframes, one per frame. On screen the result is identical.

</td>
<td width="50%" valign="top" align="center">
<img src=".github/assets/easing.gif" alt="Easing curve editor" width="340">
</td>
</tr>
</table>

<table>
<tr>
<td width="33%" valign="top">

#### Captions from speech
Transcription split into words, with styles: 1 word, Short, Build-up, Classic. Inserted as a caption track or as an animated `.mogrt` template. "Insert again" swaps the style without transcribing twice.

</td>
<td width="33%" valign="top">

#### Auto-cut
Removes silence from the whole sequence or the In/Out range. "Check" shows how many cuts and how much time goes, before anything changes. Audio is read straight from the files: 10 minutes in a second.

</td>
<td width="33%" valign="top">

#### Podcast <sup>beta</sup>
Each person on their own audio track. The panel cuts the cameras at the same points and disables the shot of whoever is not talking. No flicker on coughs or short interjections.

</td>
</tr>
<tr>
<td valign="top"><img src=".github/assets/screens/subs.png" alt="Captions" width="100%"></td>
<td valign="top"><img src=".github/assets/screens/cut.png" alt="Auto-cut" width="100%"></td>
<td valign="top"><img src=".github/assets/screens/podcast.png" alt="Podcast" width="100%"></td>
</tr>
<tr>
<td valign="top">

#### YouTube <sup>beta</sup>
Paste a link, get an MP4 (up to 4K, transcoded to H.264) or a 320 kbps MP3 right in the project bin. Queue, from-to clip range, Cancel button.

</td>
<td valign="top">

#### Emoji
The full Apple emoji set as images on the timeline. Search by name, same look on Mac and Windows.

</td>
<td valign="top">

#### Paste
A file from Finder or a screenshot from the clipboard lands on the timeline at the playhead, on a free track. No manual import.

</td>
</tr>
<tr>
<td valign="top"><img src=".github/assets/screens/yt.png" alt="YouTube" width="100%"></td>
<td valign="top"><img src=".github/assets/screens/emoji.png" alt="Emoji" width="100%"></td>
<td valign="top"><img src=".github/assets/screens/paste.png" alt="Paste" width="100%"></td>
</tr>
</table>

**And also:**

- **Grid** <sup>beta</sup> — several clips on screen at once: ready layouts, your own presets saved from the timeline, gaps and margins.
- **Effect sets** <sup>beta</sup> — your presets and effects bundled into one set, applied with one click to every selected clip. Folders, "Grab from clip", clear effects.
- **One-click updates** — the panel checks for a new version, replaces its files and reloads without restarting Premiere.
- **Settings export and import** — move sets, presets and settings to another computer in one file.

<sup>beta</sup> = built and tested outside Premiere, waiting for a full test in the app.

## Selected reviews

<table>
<tr>
<td width="33%"><img src=".github/assets/reviews/en-1.svg" alt="5/5 – Dawid: &quot;Great tool. If you know your way around editing, it can save you many hours of work.&quot;" width="100%"></td>
<td width="33%"><img src=".github/assets/reviews/en-2.svg" alt="5/5 – Mateusz: &quot;Goated. Auto-cut is one of the best tools, and the easing editor replaces the graph in Premiere Pro and is 20x better.&quot;" width="100%"></td>
<td width="33%"><img src=".github/assets/reviews/en-3.svg" alt="4/5 – Piotrek: &quot;Great, waiting for the updates.&quot;" width="100%"></td>
</tr>
</table>

<sub>Translated from Polish.</sub>

## Coming soon

| | |
|---|---|
| **Local transcription** | Captions offline, no API key: whisper.cpp (large-v3-turbo) on the GPU. About 15 s per 3 minutes of audio on an M2 Pro. |
| **Exploder** | A text clip split into separate word or letter layers, pixel-perfect in the same place. Ready to animate. |
| **Drafts** | Chapters, beats to music, shorts export, SFX library. |

## Installation

Installers live in the public **[astemity-releases](https://github.com/mateuszcopik7/astemity-releases/releases/latest)** repo:

| System | File |
|---|---|
| Windows | `Astemity-X.Y.Z-instalator.exe` |
| macOS | `Astemity-X.Y.Z.dmg` |

After installing: quit Premiere, start it again, **Window > Extensions > Astemity**. Step-by-step guide (with the SmartScreen and Gatekeeper warnings) in the [releases repo README](https://github.com/mateuszcopik7/astemity-releases/blob/main/README.en.md).

Free, no account, no sign-in.

**External tools** (Captions, Auto-cut, YouTube):

```bash
brew install ffmpeg yt-dlp deno
```

```bat
winget install Gyan.FFmpeg yt-dlp.yt-dlp DenoLand.Deno
```

## Contributing

Bug reports and ideas: [Issues](https://github.com/mateuszcopik7/astemity/issues). Pull requests welcome: one change per PR, `node` tests passing, code rules in [CLAUDE.md](CLAUDE.md) (Polish).

```
index.html, css/        panel UI (Chromium 99 in CEP)
js/                     pure logic (*.js) and screens (*-ui.js)
jsx/host.jsx            ExtendScript: everything that touches Premiere
test/                   node tests and a Premiere mock (test/mock.html)
installer/              .exe and .dmg installers, public repo README
tools/                  release.sh, sync-releases-repo.sh, brand assets
```

```bash
for f in test/test-*.js; do node "$f"; done    # logic tests, no Premiere
node test/make-mock.js                         # rebuild mock after index.html changes
bash install.sh                                # link the panel into Premiere (macOS)
tools/release.sh X.Y.Z "notes"                 # release
```

Full technical documentation of every screen and design decisions (Polish): **[docs/TECHNICZNE.md](docs/TECHNICZNE.md)**.<br>
Brand assets (logo, banner, icon) come from `tools/brand.js`, PNGs from `tools/brand-png.sh`.

## License

Code: [MIT](LICENSE). Exceptions: emoji images in `assets/emoji/` belong to Apple and are not MIT-licensed, the Poppins font is OFL. Details in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Open source inside

[ffmpeg](https://ffmpeg.org) · [yt-dlp](https://github.com/yt-dlp/yt-dlp) · [whisper.cpp](https://github.com/ggml-org/whisper.cpp) (MIT) · Whisper model (MIT) · logo font [Poppins](https://fonts.google.com/specimen/Poppins) (OFL)

<br>

<div align="center">
<img src=".github/assets/mark.svg" alt="" width="40">
<br>
<sub>Astemity · made by an editor, for editors</sub>
</div>
