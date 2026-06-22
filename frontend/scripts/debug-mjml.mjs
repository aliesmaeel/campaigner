import { JSDOM } from 'jsdom';
import { MjmlToJson } from 'easy-email-extensions';

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
for (const k of ['window', 'document', 'DOMParser', 'Node', 'Element', 'HTMLElement', 'Image']) {
  global[k] = dom.window[k];
}

function sanitizeMjml(mjml) {
  return mjml.replace(/&(?!(#\d+|#x[\da-fA-F]+|[a-zA-Z]+;))/g, '&amp;');
}

const ids = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['template31', 'template39', 'template50'];

for (const id of ids) {
  const raw = await fetch(
    `https://raw.githubusercontent.com/Easy-Email-Pro/email-templates/main/${id}/index.mjml`,
  ).then((r) => r.text());
  const mjml = sanitizeMjml(raw);
  const parsed = dom.window.DOMParser().parseFromString(mjml, 'text/xml');
  const err = parsed.querySelector('parsererror');
  if (err) {
    console.log(`${id}: XML parse error`);
    continue;
  }
  try {
    MjmlToJson(mjml);
    console.log(`${id}: OK`);
  } catch (e) {
    console.log(`${id}: ${e.message}`);
  }
}
