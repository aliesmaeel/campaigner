#!/usr/bin/env node
/**
 * Rebuild favicon.ico / PNG icons from public/favicon-source.png
 * (3D paper plane). Wordmark / sidebar mark stay in generate-logo-assets.mjs.
 */
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { writeFile } from 'fs/promises';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, '..', 'public');
const sourcePng = join(publicDir, 'favicon-source.png');
const png48 = join(publicDir, 'favicon-48x48.png');
const png192 = join(publicDir, 'favicon-192x192.png');
const icoPath = join(publicDir, 'favicon.ico');

const { data, info } = await sharp(sourcePng)
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });

for (let i = 0; i < data.length; i += 4) {
  const r = data[i];
  const g = data[i + 1];
  const b = data[i + 2];
  const chroma = Math.max(r, g, b) - Math.min(r, g, b);
  if (chroma < 22) data[i + 3] = 0;
}

const keyed = await sharp(data, {
  raw: { width: info.width, height: info.height, channels: 4 },
})
  .trim()
  .png()
  .toBuffer();

const square = (size) =>
  sharp(keyed)
    .resize(size, size, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ compressionLevel: 9 })
    .toBuffer();

const [png16, png32, buf48, buf192] = await Promise.all([
  square(16),
  square(32),
  square(48),
  square(192),
]);

await writeFile(png48, buf48);
await writeFile(png192, buf192);
await writeFile(icoPath, await pngToIco([png16, png32, buf48]));

console.log(`Generated ${png48}, ${png192}, and ${icoPath} from ${sourcePng}`);
