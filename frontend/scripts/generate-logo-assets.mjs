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

function isBackground(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max >= 248 && max - min <= 8) return true;
  if (max >= 210 && max <= 235 && max - min <= 6) return true;
  return false;
}

function rowDensity(data, width, height, y) {
  let count = 0;
  const row = y * width * 4;
  for (let x = 0; x < width; x += 1) {
    const i = row + x * 4;
    const a = data[i + 3];
    if (a < 10) continue;
    if (!isBackground(data[i], data[i + 1], data[i + 2])) count += 1;
  }
  return count;
}

function makeTransparent(data) {
  for (let i = 0; i < data.length; i += 4) {
    if (isBackground(data[i], data[i + 1], data[i + 2])) data[i + 3] = 0;
  }
}

function findIconRows(data, width, height) {
  const density = Array.from({ length: height }, (_, y) => rowDensity(data, width, height, y));
  const start = density.findIndex((d) => d > 50);

  let iconEnd = start;
  let inIcon = false;
  for (let y = start; y < height; y += 1) {
    if (density[y] > 80) {
      inIcon = true;
      iconEnd = y;
      continue;
    }
    if (!inIcon) continue;

    let empty = 0;
    for (let k = y; k < height && density[k] < 10; k += 1) empty += 1;
    if (empty >= 8) {
      iconEnd = y - 1;
      break;
    }
  }

  return { start, end: iconEnd };
}

function bboxForRows(data, width, top, bottom) {
  let xmin = width;
  let xmax = 0;
  for (let y = top; y <= bottom; y += 1) {
    const row = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const i = row + x * 4;
      if (data[i + 3] < 10) continue;
      if (isBackground(data[i], data[i + 1], data[i + 2])) continue;
      xmin = Math.min(xmin, x);
      xmax = Math.max(xmax, x);
    }
  }
  return { xmin, xmax };
}

function isSquareIcon(width, height, data) {
  const ratio = width / height;
  if (ratio < 0.85 || ratio > 1.15) return false;

  const { start, end } = findIconRows(data, width, height);
  const density = Array.from({ length: height }, (_, y) => rowDensity(data, width, height, y));
  const tail = density.slice(end + 1).filter((d) => d > 80);
  return tail.length < height * 0.05;
}

const source = await readFile(sourcePath);
const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
makeTransparent(data);

const transparentRaw = await sharp(data, {
  raw: { width: info.width, height: info.height, channels: 4 },
})
  .png()
  .toBuffer();

const trimmed = await sharp(transparentRaw).trim().png().toBuffer();
const trimmedMeta = await sharp(trimmed).metadata();

let iconRaw = trimmed;
if (!isSquareIcon(trimmedMeta.width, trimmedMeta.height, data)) {
  const { start, end } = findIconRows(data, info.width, info.height);
  const { xmin, xmax } = bboxForRows(data, info.width, start, end);
  const pad = 12;
  iconRaw = await sharp(data, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .extract({
      left: Math.max(0, xmin - pad),
      top: Math.max(0, start - pad),
      width: Math.min(info.width, xmax + pad + 1) - Math.max(0, xmin - pad),
      height: Math.min(info.height, end + pad + 1) - Math.max(0, start - pad),
    })
    .png()
    .toBuffer();
}

const iconSquare = await sharp(iconRaw)
  .resize(512, 512, {
    fit: 'contain',
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png({ compressionLevel: 9, palette: true })
  .toBuffer();

const fullLogo = await sharp(trimmed)
  .resize(512, 512, {
    fit: 'contain',
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png({ compressionLevel: 9, palette: true })
  .toBuffer();

await writeFile(logoPath, fullLogo);
await writeFile(iconPngPath, iconSquare);

const iconBase64 = iconSquare.toString('base64');
const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="SwiftCampaign">
  <image width="512" height="512" href="data:image/png;base64,${iconBase64}"/>
</svg>`;
await writeFile(svgPath, svg);

console.log(`Wrote ${logoPath}, ${iconPngPath}, and ${svgPath} from ${sourcePath}`);
