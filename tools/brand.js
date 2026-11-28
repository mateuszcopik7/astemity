// Generator grafik marki: znak, logo, banery README, LOGO.png panelu.
// Napisy zamieniane na krzywe (Poppins, OFL), wiec SVG nie zalezy od czcionek
// u ogladajacego. Wymaga opentype.js i @fontsource/poppins w osobnym folderze:
//   mkdir -p /tmp/brand && (cd /tmp/brand && npm i opentype.js@1.3.4 @fontsource/poppins@5.0.14)
//   BRAND_DEPS=/tmp/brand node tools/brand.js
// Wynik: .github/assets/*.svg. PNG (LOGO.png, social) robi tools/brand-png.sh.
'use strict';
const fs = require('fs');
const path = require('path');

const DEPS = process.env.BRAND_DEPS;
if (!DEPS) { console.error('BLAD: ustaw BRAND_DEPS (folder z node_modules)'); process.exit(1); }
const opentype = require(path.join(DEPS, 'node_modules/opentype.js'));
const FONTS = path.join(DEPS, 'node_modules/@fontsource/poppins/files');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, '.github/assets');

const YELLOW = '#fff700';
const INK = '#0b0b0d';

// Poppins z fontsource jest pociety na latin i latin-ext - polskie litery
// biore z drugiego pliku.
function font(weight) {
  const load = (sub) => opentype.loadSync(path.join(FONTS, `poppins-${sub}-${weight}-normal.woff`));
  return [load('latin'), load('latin-ext')];
}
function glyphOf(fonts, ch) {
  for (const f of fonts) {
    const g = f.charToGlyph(ch);
    if (g && g.index !== 0) return { f, g };
  }
  throw new Error('brak znaku: ' + ch);
}

// Napis -> { d, width } od (x, y) linii bazowej. tracking w em.
function text(fonts, str, x, y, size, tracking = 0) {
  let pen = x, d = '', prev = null;
  for (const ch of str) {
    const { f, g } = glyphOf(fonts, ch);
    const scale = size / f.unitsPerEm;
    if (prev && prev.f === f) pen += f.getKerningValue(prev.g, g) * scale;
    d += g.getPath(pen, y, size).toPathData(2);
    pen += g.advanceWidth * scale + tracking * size;
    prev = { f, g };
  }
  return { d, width: pen - x - tracking * size };
}

// Znak: litera A z dwoch krzywych ease-in-out (dzwon), poprzeczka to
// keyframe (romb) z uchwytami beziera. Uklad 128 x 128.
const BELL = 'M16 112 C 52 112, 50 16, 64 16 C 78 16, 76 112, 112 112';
function mark({ stroke = YELLOW, knob = '#fff', handle = '#fff', anim = false } = {}) {
  const a = anim ? ' class="draw"' : '';
  const k = anim ? ' class="pop"' : '';
  return `<path${a} d="${BELL}" fill="none" stroke="${stroke}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
  <g${k}><line x1="34" y1="80" x2="94" y2="80" stroke="${handle}" stroke-width="3" stroke-linecap="round" opacity=".6"/>
  <circle cx="34" cy="80" r="5" fill="${knob}"/><circle cx="94" cy="80" r="5" fill="${knob}"/>
  <rect x="56" y="72" width="16" height="16" rx="1.5" transform="rotate(45 64 80)" fill="${knob}"/></g>`;
}

function svg(w, h, body, extra = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" fill="none">${extra}
${body}
</svg>
`;
}

const bold = font(700);
const semi = font(600);
const med = font(500);

// --- znak sam -------------------------------------------------------------
const markDark = svg(128, 128, mark());
const markLight = svg(128, 128, mark({ stroke: '#e6c800', knob: INK, handle: INK }));

// --- ikona: zolty kafelek, czarny znak -----------------------------------
const icon = svg(512, 512, `<defs><linearGradient id="t" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#fffb4d"/><stop offset=".55" stop-color="${YELLOW}"/><stop offset="1" stop-color="#f2e600"/></linearGradient></defs>
  <rect width="512" height="512" rx="114" fill="url(#t)"/>
  <g transform="translate(76 70) scale(2.81)">${mark({ stroke: INK, knob: INK, handle: INK })}</g>`);

// --- logo poziome: znak + Astemity (+ podpis) ----------------------------
function logo(color, sub, subColor) {
  const word = text(bold, 'Astemity', 150, 104, 112, -0.02);
  let tag = '';
  let w = Math.ceil(150 + word.width + 8);
  if (sub) {
    const t = text(semi, sub, 156, 150, 30, 0.01);
    tag = `<path d="${t.d}" fill="${subColor}"/>`;
    w = Math.max(w, Math.ceil(156 + t.width + 8));
  }
  const h = sub ? 166 : 128;
  return svg(w, h, `<g transform="translate(0 ${sub ? 16 : 0})">${mark(color === '#fff' ? {} : { stroke: '#e6c800', knob: INK, handle: INK })}</g>
  <path d="${word.d}" fill="${color}"/>${tag}`);
}

// --- baner README: ciemna karta, zolta poswiata, animacja znaku ----------
function banner(tagline, chips, H = 420) {
  const W = 1280;
  const dy = (H - 420) / 2; // tresc zawsze w srodku karty
  const word = text(bold, 'Astemity', 0, 0, 120, -0.02);
  const markW = 150, gap = 26;
  const total = markW + gap + word.width;
  const x0 = (W - total) / 2;
  const wordD = text(bold, 'Astemity', x0 + markW + gap, 214, 120, -0.02).d;
  const tag = text(med, tagline, 0, 0, 30, 0);
  const tagD = text(med, tagline, (W - tag.width) / 2, 292, 30, 0).d;

  // Chipy z nazwami narzedzi pod haslem.
  const chipSize = 19, padX = 18, chipGap = 12, chipH = 40;
  const widths = chips.map((c) => text(semi, c, 0, 0, chipSize, 0.01).width + padX * 2);
  const rowW = widths.reduce((s, w) => s + w, 0) + chipGap * (chips.length - 1);
  let cx = (W - rowW) / 2;
  const chipY = 330;
  const chipEls = chips.map((c, i) => {
    const w = widths[i];
    const t = text(semi, c, cx + padX, chipY + 27, chipSize, 0.01);
    const el = `<g class="chip" style="animation-delay:${(1.25 + i * 0.07).toFixed(2)}s">
    <rect x="${cx.toFixed(1)}" y="${chipY}" width="${w.toFixed(1)}" height="${chipH}" rx="20" fill="#ffffff" fill-opacity=".06" stroke="#ffffff" stroke-opacity=".12"/>
    <path d="${t.d}" fill="#f5f5f7" fill-opacity=".86"/></g>`;
    cx += w + chipGap;
    return el;
  }).join('\n');

  const defs = `<defs>
  <radialGradient id="glowTop" cx="50%" cy="0%" r="70%"><stop offset="0" stop-color="${YELLOW}" stop-opacity=".28"/><stop offset="1" stop-color="${YELLOW}" stop-opacity="0"/></radialGradient>
  <radialGradient id="glowBot" cx="50%" cy="100%" r="60%"><stop offset="0" stop-color="${YELLOW}" stop-opacity=".10"/><stop offset="1" stop-color="${YELLOW}" stop-opacity="0"/></radialGradient>
  <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" stroke="#fff" stroke-opacity=".035"/></pattern>
  <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
  <clipPath id="card"><rect width="${W}" height="${H}" rx="28"/></clipPath>
  <style>
    .draw { stroke-dasharray: 300; stroke-dashoffset: 300; animation: draw 1.1s cubic-bezier(.65,0,.35,1) .15s forwards; }
    .pop { opacity: 0; transform-origin: 64px 80px; animation: pop .5s cubic-bezier(.34,1.56,.64,1) 1s forwards; }
    .fade { opacity: 0; animation: fade .7s ease-out .55s forwards; }
    .fade2 { opacity: 0; animation: fade .7s ease-out .9s forwards; }
    .chip { opacity: 0; animation: fade .5s ease-out forwards; }
    .pulse { animation: pulse 4s ease-in-out 1.6s infinite; }
    @keyframes draw { to { stroke-dashoffset: 0; } }
    @keyframes pop { from { opacity: 0; transform: scale(.4); } to { opacity: 1; transform: scale(1); } }
    @keyframes fade { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
    @keyframes pulse { 0%,100% { opacity: .55; } 50% { opacity: .9; } }
    @media (prefers-reduced-motion: reduce) { .draw,.pop,.fade,.fade2,.chip { animation: none; opacity: 1; stroke-dashoffset: 0; } }
  </style></defs>`;

  const body = `<g clip-path="url(#card)">
  <rect width="${W}" height="${H}" fill="${INK}"/>
  <rect width="${W}" height="${H}" fill="url(#grid)"/>
  <rect width="${W}" height="${H}" fill="url(#glowTop)"/>
  <rect width="${W}" height="${H}" fill="url(#glowBot)"/>
  </g>
  <rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="27.5" stroke="#fff" stroke-opacity=".08"/>
  <g transform="translate(0 ${dy})">
  <g transform="translate(${x0.toFixed(1)} 72) scale(1.17)">
    <path class="pulse" d="${BELL}" stroke="${YELLOW}" stroke-width="13" stroke-linecap="round" filter="url(#soft)" opacity=".55"/>
    ${mark({ anim: true })}
  </g>
  <path class="fade" d="${wordD}" fill="#fff"/>
  <path class="fade2" d="${tagD}" fill="#f5f5f7" fill-opacity=".62"/>
  ${chipEls}
  </g>`;
  return svg(W, H, body, defs);
}

const files = {
  'mark.svg': markDark,
  'mark-light.svg': markLight,
  'icon.svg': icon,
  'logo-dark.svg': logo('#fff'),
  'logo-light.svg': logo(INK),
  'logo-panel.svg': logo('#fff', 'all-in-one kit', YELLOW),
  'banner.svg': banner('Narzędzia do montażu w Premiere Pro. Jeden panel, zero klikania w kółko.',
    ['Easing', 'Napisy z mowy', 'Auto-cut', 'Podcast', 'Grid', 'Zestawy efektów', 'YouTube', 'Emoji']),
  'social.svg': banner('Editing tools for Premiere Pro. One panel, no more repetitive clicking.',
    ['Easing', 'Auto captions', 'Auto-cut', 'Podcast', 'Grid', 'Effect sets', 'YouTube', 'Emoji'], 640),
  'banner-en.svg': banner('Editing tools for Premiere Pro. One panel, no more repetitive clicking.',
    ['Easing', 'Auto captions', 'Auto-cut', 'Podcast', 'Grid', 'Effect sets', 'YouTube', 'Emoji']),
};

fs.mkdirSync(OUT, { recursive: true });
for (const [name, body] of Object.entries(files)) {
  fs.writeFileSync(path.join(OUT, name), body);
  console.log(name, (body.length / 1024).toFixed(1) + ' KB');
}
