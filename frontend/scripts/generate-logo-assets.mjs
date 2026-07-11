#!/usr/bin/env node
/**
 * Rebuild logo assets from public/logo-new.png:
 *   - logo.png       transparent mark (OG / social)
 *   - logo-icon.png  icon-only square mark (favicons)
 *   - logo-icon.svg  icon-only wrapper (header / manifest)
 *
 * Run after replacing logo-new.png with an updated master export.
 */
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { writeFile, readFile } from 'fs/promises';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '..', 'public');
const sourcePath = join(publicDir, 'logo-new.png');
const logoPath = join(publicDir, 'logo.png');
const iconPngPath = join(publicDir, 'logo-icon.png');
const svgPath = join(publicDir, 'logo-icon.svg');

function colorDistance(r1, g1, b1, r2, g2, b2) {
  return Math.abs(r1 - r2) + Math.abs(g1 - g2) + Math.abs(b1 - b2);
}

function isBackgroundColor(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const spread = max - min;
  if (max >= 230 && spread <= 35) return true;
  if (max >= 210 && max <= 235 && spread <= 6) return true;
  return false;
}

function makeTransparent(data, width, height) {
  const visited = new Uint8Array(width * height);
  const queue = [];

  const seed = (x, y) => {
    const i = (y * width + x) * 4;
    if (visited[y * width + x]) return;
    if (!isBackgroundColor(data[i], data[i + 1], data[i + 2])) return;
    visited[y * width + x] = 1;
    queue.push([x, y]);
  };

  for (let x = 0; x < width; x += 1) {
    seed(x, 0);
    seed(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    seed(0, y);
    seed(width - 1, y);
  }

  while (queue.length > 0) {
    const [x, y] = queue.pop();
    const i = (y * width + x) * 4;
    data[i + 3] = 0;

    const neighbors = [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ];

    for (const [nx, ny] of neighbors) {
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const idx = ny * width + nx;
      if (visited[idx]) continue;
      const j = idx * 4;
      const dr = data[j];
      const dg = data[j + 1];
      const db = data[j + 2];
      if (
        !isBackgroundColor(dr, dg, db)
        && colorDistance(dr, dg, db, data[i], data[i + 1], data[i + 2]) > 24
      ) {
        continue;
      }
      visited[idx] = 1;
      queue.push([nx, ny]);
    }
  }
}

const source = await readFile(sourcePath);
const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
makeTransparent(data, info.width, info.height);

const transparentRaw = await sharp(data, {
  raw: { width: info.width, height: info.height, channels: 4 },
})
  .png()
  .toBuffer();

const trimmed = await sharp(transparentRaw).trim().png().toBuffer();

const iconSquare = await sharp(trimmed)
  .resize(512, 512, {
    fit: 'contain',
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png({ compressionLevel: 9 })
  .toBuffer();

await writeFile(logoPath, iconSquare);
await writeFile(iconPngPath, iconSquare);

const iconBase64 = iconSquare.toString('base64');
const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="SwiftCampaign">
  <image width="512" height="512" href="data:image/png;base64,${iconBase64}"/>
</svg>`;
await writeFile(svgPath, svg);

console.log(`Wrote ${logoPath}, ${iconPngPath}, and ${svgPath} from ${sourcePath}`);
