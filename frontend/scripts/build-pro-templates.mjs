/**
 * Fetches MJML templates from Easy-Email-Pro/email-templates, converts them
 * to easy-email JSON via MjmlToJson, and writes manifest + data files.
 *
 * Run: node scripts/build-pro-templates.mjs
 */
import { JSDOM } from 'jsdom';
import { mkdirSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, '../public/email-templates');
const DATA_DIR = join(OUT_DIR, 'data');
const REPO_BASE = 'https://raw.githubusercontent.com/Easy-Email-Pro/email-templates/main';

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
for (const k of ['window', 'document', 'DOMParser', 'Node', 'Element', 'HTMLElement', 'Image']) {
  global[k] = dom.window[k];
}

const { MjmlToJson } = await import('easy-email-extensions');

function extractTitle(mjml) {
  const match = mjml.match(/<mj-title>\s*([\s\S]*?)\s*<\/mj-title>/i);
  return match ? match[1].replace(/\s+/g, ' ').trim() : '';
}

/** Escape bare ampersands so DOMParser can read MJML as XML. */
function sanitizeMjml(mjml) {
  return mjml.replace(/&(?!(#\d+|#x[\da-fA-F]+|[a-zA-Z]+;))/g, '&amp;');
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

async function listTemplateIds() {
  const res = await fetch('https://api.github.com/repos/Easy-Email-Pro/email-templates/contents/');
  if (!res.ok) throw new Error('Failed to list templates from GitHub');
  const items = await res.json();
  return items
    .filter((x) => x.type === 'dir' && /^template\d+$/.test(x.name))
    .map((x) => x.name)
    .sort((a, b) => parseInt(a.replace('template', ''), 10) - parseInt(b.replace('template', ''), 10));
}

async function convertTemplate(id) {
  const mjmlUrl = `${REPO_BASE}/${id}/index.mjml`;
  const rawMjml = await fetchText(mjmlUrl);
  const mjml = sanitizeMjml(rawMjml);
  const title = extractTitle(rawMjml) || id;
  const content = MjmlToJson(mjml);
  const data = {
    subject: title,
    subTitle: 'Professional email template',
    content,
  };
  return {
    id,
    name: title,
    description: 'Professional email template',
    thumbnail: `${REPO_BASE}/${id}/thumbnail.png`,
    data,
  };
}

async function main() {
  mkdirSync(DATA_DIR, { recursive: true });

  const ids = await listTemplateIds();
  console.log(`Converting ${ids.length} templates…\n`);

  const manifest = [];
  let failed = 0;

  for (const id of ids) {
    try {
      const template = await convertTemplate(id);
      writeFileSync(join(DATA_DIR, `${id}.json`), JSON.stringify(template.data));
      manifest.push({
        id: template.id,
        name: template.name,
        description: template.description,
        thumbnail: template.thumbnail,
      });
      console.log(`✓ ${id}: ${template.name}`);
    } catch (err) {
      failed += 1;
      console.error(`✗ ${id}: ${err.message}`);
    }
  }

  writeFileSync(join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`\nDone — ${manifest.length} templates written${failed ? `, ${failed} failed` : ''}.`);
  console.log(`Output: ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
