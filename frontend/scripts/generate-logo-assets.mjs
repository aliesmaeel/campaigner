#!/usr/bin/env node
/**
 * Rebuild logo assets from public/logoo.png:
 *   - logo.png       trimmed wordmark (homepage + dashboard)
 *   - logo-icon.png  square paper-plane crop (collapsed sidebar)
 *
 * Run after replacing logoo.png with an updated master export.
 */
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { writeFile } from 'fs/promises';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '..', 'public');
const sourcePath = join(publicDir, 'logoo.png');
const logoPath = join(publicDir, 'logo.png');
const iconPngPath = join(publicDir, 'logo-icon.png');

const trimmed = await sharp(sourcePath).trim().png().toBuffer();
const { width: tw, height: th } = await sharp(trimmed).metadata();
// Drop the "SEND FASTER. GROW SMARTER." tagline under the wordmark.
const withoutTagline = await sharp(trimmed)
  .extract({ left: 0, top: 0, width: tw, height: Math.round(th * 0.82) })
  .trim()
  .png({ compressionLevel: 9 })
  .toBuffer();

await writeFile(logoPath, withoutTagline);

const planeBuf = await sharp(sourcePath)
  .extract({ left: 1035, top: 268, width: 113, height: 135 })
  .png()
  .toBuffer();

const iconSquare = await sharp(planeBuf)
  .resize(512, 512, {
    fit: 'contain',
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png({ compressionLevel: 9 })
  .toBuffer();

await writeFile(iconPngPath, iconSquare);

console.log(`Wrote ${logoPath} and ${iconPngPath} from ${sourcePath}`);
