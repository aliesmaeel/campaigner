/**
 * Download Latin woff2 files for the email editor font menu.
 * Families are SIL Open Font License, served by Fontsource.
 * Keep the list in sync with src/email-editor/emailFonts.js.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '../public/fonts');

const FONTS = [
  { id: 'inter', version: '5.2.6', family: 'Inter' },
  { id: 'roboto', version: '5.2.5', family: 'Roboto' },
  { id: 'open-sans', version: '5.2.5', family: 'Open Sans' },
  { id: 'lato', version: '5.2.5', family: 'Lato' },
  { id: 'montserrat', version: '5.2.5', family: 'Montserrat' },
  { id: 'poppins', version: '5.2.5', family: 'Poppins' },
  { id: 'nunito', version: '5.2.5', family: 'Nunito' },
  { id: 'merriweather', version: '5.2.5', family: 'Merriweather' },
  { id: 'playfair-display', version: '5.2.6', family: 'Playfair Display' },
  { id: 'source-sans-3', version: '5.2.5', family: 'Source Sans 3' },
];

const WEIGHTS = [400, 700];
const UNICODE_RANGE = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';

function faceCss(family, id, urlFor) {
  return WEIGHTS.map((weight) => `@font-face {
  font-family: '${family}';
  font-style: normal;
  font-weight: ${weight};
  font-display: swap;
  src: url('${urlFor(id, weight)}') format('woff2');
  unicode-range: ${UNICODE_RANGE};
}`).join('\n\n');
}

async function download(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${response.status} ${url}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.subarray(0, 4).toString() !== 'wOF2') {
    throw new Error(`Not a woff2 file: ${url}`);
  }
  return buffer;
}

await mkdir(outDir, { recursive: true });

const allFaces = [];
for (const font of FONTS) {
  for (const weight of WEIGHTS) {
    const url = `https://cdn.jsdelivr.net/fontsource/fonts/${font.id}@${font.version}/latin-${weight}-normal.woff2`;
    const file = `${font.id}-latin-${weight}.woff2`;
    process.stdout.write(`download ${file}\n`);
    const buffer = await download(url);
    await writeFile(path.join(outDir, file), buffer);
  }
  const familyCss = faceCss(font.family, font.id, (id, weight) => `./${id}-latin-${weight}.woff2`);
  const css = `/* ${font.family} — SIL Open Font License 1.1 */\n${familyCss}\n`;
  await writeFile(path.join(outDir, `${font.id}.css`), css);
  allFaces.push(faceCss(font.family, font.id, (id, weight) => `/fonts/${id}-latin-${weight}.woff2`));
}

await writeFile(
  path.join(outDir, 'email-fonts.css'),
  `/* Email editor fonts. Each family is licensed under the SIL Open Font License 1.1. See OFL.txt. */\n${allFaces.join('\n\n')}\n`,
);

const license = await fetch('https://cdn.jsdelivr.net/npm/@fontsource/inter@5.2.6/LICENSE');
if (!license.ok) {
  throw new Error(`Could not download OFL text (${license.status})`);
}
await writeFile(path.join(outDir, 'OFL.txt'), await license.text());

process.stdout.write(`Wrote ${FONTS.length} families to ${outDir}\n`);
