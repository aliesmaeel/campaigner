const MANIFEST_URL = `${process.env.PUBLIC_URL || ''}/email-templates/manifest.json`;

let manifestCache = null;

export async function loadProTemplateManifest() {
  if (manifestCache) return manifestCache;
  const res = await fetch(MANIFEST_URL);
  if (!res.ok) throw new Error('Failed to load template catalog');
  manifestCache = await res.json();
  return manifestCache;
}

export async function loadProTemplateData(id) {
  const url = `${process.env.PUBLIC_URL || ''}/email-templates/data/${id}.json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load template "${id}"`);
  return res.json();
}

export function clearProTemplateCache() {
  manifestCache = null;
}
