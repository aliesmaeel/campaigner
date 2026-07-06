#!/usr/bin/env node
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { writeFile } from 'fs/promises';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const publicDir = join(root, 'public');

const sourceSvg = join(publicDir, 'logo-icon.svg');
const png48 = join(publicDir, 'favicon-48x48.png');
const png192 = join(publicDir, 'favicon-192x192.png');
const icoPath = join(publicDir, 'favicon.ico');

await sharp(sourceSvg)
  .resize(48, 48)
  .png()
  .toFile(png48);

await sharp(sourceSvg)
  .resize(192, 192)
  .png()
  .toFile(png192);

const icoBuffer = await pngToIco([png48]);
await writeFile(icoPath, icoBuffer);

console.log(`Generated ${png48}, ${png192}, and ${icoPath}`);
