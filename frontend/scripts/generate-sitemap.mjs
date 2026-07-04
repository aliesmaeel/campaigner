#!/usr/bin/env node
/**
 * Generates public/sitemap.xml from src/constants/sitemap.json.
 * Run automatically before production builds (see package.json prebuild).
 */
import { readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const configPath = join(root, 'src/constants/sitemap.json');
const outputPath = join(root, 'public/sitemap.xml');

const SITE_URL = (process.env.REACT_APP_SITE_URL || 'https://swiftcampaign.net').replace(/\/$/, '');
const buildDate = new Date().toISOString().slice(0, 10);

const { entries } = JSON.parse(readFileSync(configPath, 'utf8'));

function locForPath(path) {
  if (path === '/') return `${SITE_URL}/`;
  return `${SITE_URL}${path}`;
}

function resolveLastmod(value) {
  if (value === 'build') return buildDate;
  return value;
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const urlBlocks = entries.map((entry) => {
  const lines = [
    '  <url>',
    `    <loc>${escapeXml(locForPath(entry.path))}</loc>`,
    `    <lastmod>${escapeXml(resolveLastmod(entry.lastmod))}</lastmod>`,
    `    <changefreq>${escapeXml(entry.changefreq)}</changefreq>`,
    `    <priority>${Number(entry.priority).toFixed(1)}</priority>`,
    '  </url>',
  ];
  return lines.join('\n');
});

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlBlocks.join('\n')}
</urlset>
`;

writeFileSync(outputPath, xml, 'utf8');
console.log(`Wrote ${outputPath} (${entries.length} URLs, site: ${SITE_URL})`);
