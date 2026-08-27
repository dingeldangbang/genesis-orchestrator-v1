/**
 * Android-Branding — ersetzt die Capacitor-Standard-Assets durch das
 * eigene Logo (Netz-Knoten-Hexagon auf Marken-Blau).
 *
 *   node scripts/generate-launcher-icons.mjs
 *
 * Erzeugt in android/app/src/main/res/:
 *   mipmap-…/ic_launcher.png            (Legacy, abgerundet)
 *   mipmap-…/ic_launcher_round.png      (Kreis)
 *   mipmap-…/ic_launcher_foreground.png (Adaptive-Layer, transparent)
 *   drawable-…/splash.png               (Splash in allen Dichten)
 *   values/ic_launcher_background.xml   (Marken-Blau)
 *
 * Gleiche Geometrie wie scripts/generate-icons.mjs (PWA) — konsistentes Erscheinungsbild.
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const RES = path.resolve('android/app/src/main/res');
const BRAND_BLUE = '#1e40af';
const BRAND_DARK = '#0f172a';

/** Weißes Netz-Knoten-Motiv, zentriert, belegt `fill` Anteil der Fläche. */
function motif(size, fill, color = '#ffffff') {
  const c = size / 2;
  const r = (size * fill) / 2;
  const stroke = Math.max(1.5, r * 0.13);
  const nodeR = Math.max(1.5, r * 0.18);
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    return [c + r * Math.cos(a), c + r * Math.sin(a)];
  });
  const hex = pts.map((p) => p.join(',')).join(' ');
  const innerR = r * 0.45;
  const innerPts = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    return [c + innerR * Math.cos(a), c + innerR * Math.sin(a)];
  });
  const innerHex = innerPts.map((p) => p.join(',')).join(' ');
  const lines = pts.map((p) => `<line x1="${p[0]}" y1="${p[1]}" x2="${c}" y2="${c}" />`).join('');
  const nodes = pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="${nodeR}" />`).join('');
  return `
    <g stroke="${color}" stroke-width="${stroke}" fill="none" stroke-linecap="round">
      <polygon points="${hex}" />
      <polygon points="${innerHex}" stroke-opacity="0.55" />
      ${lines}
    </g>
    <g fill="${color}">
      <circle cx="${c}" cy="${c}" r="${nodeR * 1.35}" />
      ${nodes}
    </g>`;
}

function roundedSquare(size, radius) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${BRAND_BLUE}" />
      <stop offset="1" stop-color="${BRAND_DARK}" />
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${radius}" fill="url(#bg)" />
  ${motif(size, 0.62)}
</svg>`;
}

function circle(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${BRAND_BLUE}" />
      <stop offset="1" stop-color="${BRAND_DARK}" />
    </linearGradient>
  </defs>
  <circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="url(#bg)" />
  ${motif(size, 0.6)}
</svg>`;
}

/** Adaptive-Foreground: transparent, Motiv im Safe-Bereich (~60 % der Fläche). */
function foreground(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${motif(size, 0.58)}</svg>`;
}

/** Splash: Vollflächen-Markenblau + zentriertes Motiv. */
function splash(w, h) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${BRAND_BLUE}" />
      <stop offset="1" stop-color="${BRAND_DARK}" />
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)" />
  ${motif(Math.min(w, h), 0.5)}
</svg>`;
}

async function png(file, svg) {
  await writeFile(file, await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer());
  console.log(`✓ ${path.relative(process.cwd(), file)}`);
}

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

for (const [density, scale] of Object.entries(DENSITIES)) {
  const size = Math.round(48 * scale); // 48 … 192
  const dir = path.join(RES, `mipmap-${density}`);
  await png(path.join(dir, 'ic_launcher.png'), roundedSquare(size, Math.round(size * 0.18)));
  await png(path.join(dir, 'ic_launcher_round.png'), circle(size));
  await png(path.join(dir, 'ic_launcher_foreground.png'), foreground(Math.round(108 * scale)));
}

// Splash in allen Dichten (Portrait/Landscape + Fallback drawable/)
const SPLASHES = {
  'drawable': [480, 320],
  'drawable-port-mdpi': [320, 480],
  'drawable-port-hdpi': [480, 800],
  'drawable-port-xhdpi': [720, 1280],
  'drawable-port-xxhdpi': [960, 1600],
  'drawable-port-xxxhdpi': [1280, 1920],
  'drawable-land-mdpi': [480, 320],
  'drawable-land-hdpi': [800, 480],
  'drawable-land-xhdpi': [1280, 720],
  'drawable-land-xxhdpi': [1600, 960],
  'drawable-land-xxxhdpi': [1920, 1280],
};
for (const [dir, [w, h]] of Object.entries(SPLASHES)) {
  await png(path.join(RES, dir, 'splash.png'), splash(w, h));
}

// Adaptive-Icon-Hintergrundfarbe auf Marken-Blau setzen
const colorXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${BRAND_BLUE}</color>
</resources>
`;
await writeFile(path.join(RES, 'values/ic_launcher_background.xml'), colorXml);
console.log('✓ values/ic_launcher_background.xml');
console.log('Fertig — Launcher-Icons & Splash ersetzt.');
