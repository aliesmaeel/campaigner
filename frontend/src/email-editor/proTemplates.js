import { API_BASE } from '../config';

const MANIFEST_URL = `${process.env.PUBLIC_URL || ''}/email-templates/manifest.json`;

let manifestCache = null;
let retiredCache = null;

export async function loadRetiredProTemplateIds() {
  if (retiredCache) return retiredCache;
  try {
    const res = await fetch(`${API_BASE}/pro-templates/retired`);
    if (!res.ok) {
      retiredCache = [];
      return retiredCache;
    }
    retiredCache = await res.json();
    return retiredCache;
  } catch {
    retiredCache = [];
    return retiredCache;
  }
}

export async function loadProTemplateManifest() {
  if (manifestCache) return manifestCache;
  const [res, retired] = await Promise.all([
    fetch(MANIFEST_URL),
    loadRetiredProTemplateIds(),
  ]);
  if (!res.ok) throw new Error('Failed to load template catalog');
  const items = await res.json();
  const skip = new Set(retired || []);
  manifestCache = items.filter((t) => !skip.has(t.id));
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
  retiredCache = null;
}
