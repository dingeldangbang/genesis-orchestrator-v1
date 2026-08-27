/**
 * App-Icon-Generator — erzeugt die PWA-Icons aus einer SVG-Vorlage.
 *
 *   node scripts/generate-icons.mjs
 *
 * Ausgabe in public/icons/:
 *   icon-192.png · icon-512.png · icon-maskable-512.png · apple-touch-icon.png
 *
 * Motiv: Netz-Knoten (Hexagon) auf Marken-Blau (#1e40af) — passend zur
 * NEXUS-BUILDER/Netzwerk-Thematik. Maskable-Variante mit größerem Safe-Bereich.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const OUT_DIR = path.resolve('public/icons');
const BRAND_BLUE = '#1e40af';
const BRAND_DARK = '#0f172a';

/** Innere Grafik (Netz-Knoten), skaliert auf die Zielgröße. */
function artwork(size, padding) {
  const s = size - padding * 2;
  const c = size / 2;
  const stroke = Math.max(2, s * 0.055);
  const r = s * 0.42;
  const nodeR = Math.max(2, s * 0.075);
  // Hexagon-Ecken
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
  const lines = pts
    .map((p) => `<line x1="${p[0]}" y1="${p[1]}" x2="${c}" y2="${c}" />`)
    .join('');
  const nodes = pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="${nodeR}" />`).join('');
  return `
    <g stroke="#ffffff" stroke-width="${stroke}" fill="none" stroke-linecap="round">
      <polygon points="${hex}" />
      <polygon points="${innerHex}" stroke-opacity="0.55" />
      ${lines}
    </g>
    <g fill="#ffffff">
      <circle cx="${c}" cy="${c}" r="${nodeR * 1.35}" />
      ${nodes}
    </g>`;
}

function svg(size, padding, radius) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${BRAND_BLUE}" />
      <stop offset="1" stop-color="${BRAND_DARK}" />
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${radius}" fill="url(#bg)" />
  ${artwork(size, padding)}
</svg>`;
}

async function render(name, size, padding, radius = 0) {
  const buf = await sharp(Buffer.from(svg(size, padding, radius)))
    .png({ compressionLevel: 9 })
    .toBuffer();
  await writeFile(path.join(OUT_DIR, name), buf);
  console.log(`✓ ${name} (${size}×${size})`);
}

await mkdir(OUT_DIR, { recursive: true });
// Standard (Icon darf bis zum Rand reichen, leichte Ecken)
await render('icon-192.png', 192, 8);
await render('icon-512.png', 512, 20);
// Maskable: 20 % Safe-Bereich rundum (kein Radius — OS beschneidet selbst)
await render('icon-maskable-512.png', 512, 110);
// Apple Touch: 180 px, leicht abgerundete Optik
await render('apple-touch-icon.png', 180, 10);
console.log('Fertig → public/icons/');
