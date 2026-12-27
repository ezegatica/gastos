import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', 'public');
mkdirSync(outDir, { recursive: true });

const sizes = [192, 256, 384, 512];

function buildSvg(size) {
  const rx = Math.round(size * 0.22);
  return `
<svg width="${size}" height="${size}" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" rx="${Math.round((rx / size) * 512)}" fill="#4B5842"/>
  <rect x="96" y="132" width="144" height="248" rx="36" fill="#B7CE63"/>
  <rect x="272" y="132" width="144" height="110" rx="36" fill="#DADDD8"/>
  <rect x="272" y="270" width="144" height="110" rx="36" fill="#8FB339"/>
  <circle cx="168" cy="256" r="22" fill="#4B5842"/>
  <circle cx="344" cy="187" r="18" fill="#4B5842"/>
  <circle cx="344" cy="325" r="18" fill="#4B5842"/>
</svg>`.trim();
}

for (const size of sizes) {
  const svg = Buffer.from(buildSvg(size));
  const outPath = join(outDir, `icon-${size}x${size}.png`);
  await sharp(svg).png({ compressionLevel: 9 }).toFile(outPath);
  console.log(`generated ${outPath}`);
}
