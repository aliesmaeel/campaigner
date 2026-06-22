import { BasicType, AdvancedType } from 'easy-email-core';

export const IMAGE_FIT_MARKER = '/* campaigner-image-fit */';

export const IMAGE_FIT_OPTIONS = [
  { label: 'Default', value: '' },
  { label: 'Cover', value: 'cover' },
  { label: 'Contain', value: 'contain' },
  { label: 'Fill (stretch)', value: 'fill' },
  { label: 'None', value: 'none' },
  { label: 'Scale down', value: 'scale-down' },
  { label: 'Full width', value: 'full-width' },
];

const FIT_CLASS_PREFIX = 'email-img-fit-';

export const IMAGE_FIT_CSS = `${IMAGE_FIT_MARKER}
.email-img-fit-cover img { object-fit: cover !important; }
.email-img-fit-contain img { object-fit: contain !important; }
.email-img-fit-fill img { object-fit: fill !important; }
.email-img-fit-none img { object-fit: none !important; }
.email-img-fit-scale-down img { object-fit: scale-down !important; }
.email-img-fit-full-width img { width: 100% !important; max-width: 100% !important; height: auto !important; }
`;

const IMAGE_TYPES = new Set([BasicType.IMAGE, AdvancedType.IMAGE]);

function isImageBlock(block) {
  return block && IMAGE_TYPES.has(block.type);
}

function stripFitClasses(cssClass = '') {
  return cssClass
    .split(/\s+/)
    .filter((token) => token && !token.startsWith(FIT_CLASS_PREFIX))
    .join(' ');
}

function applyFitClass(block) {
  const fit = block.attributes?.['object-fit'] || '';
  const prevClass = block.attributes?.['css-class'] || '';
  const prevWidth = block.attributes?.width;

  let cssClass = stripFitClasses(prevClass);
  if (fit && fit !== 'full-width') {
    cssClass = `${cssClass} ${FIT_CLASS_PREFIX}${fit}`.trim();
  }

  const nextClass = cssClass || undefined;
  let changed = false;

  if ((nextClass || '') !== (prevClass || '')) {
    if (nextClass) block.attributes['css-class'] = nextClass;
    else delete block.attributes['css-class'];
    changed = true;
  }

  if (fit === 'full-width' && prevWidth !== '100%') {
    block.attributes.width = '100%';
    changed = true;
  }

  return changed;
}

function walkBlocks(node, visit) {
  if (!node || typeof node !== 'object') return;
  visit(node);
  (node.children || []).forEach((child) => walkBlocks(child, visit));
}

function syncPageHeadStyles(page) {
  const value = page?.data?.value;
  if (!value) return false;

  const headStyles = Array.isArray(value.headStyles) ? [...value.headStyles] : [];
  const idx = headStyles.findIndex((style) => (
    typeof style?.content === 'string' && style.content.includes(IMAGE_FIT_MARKER)
  ));

  let hasFitImages = false;
  walkBlocks(page, (block) => {
    if (isImageBlock(block) && block.attributes?.['object-fit']) {
      hasFitImages = true;
    }
  });

  if (!hasFitImages) {
    if (idx === -1) return false;
    headStyles.splice(idx, 1);
    value.headStyles = headStyles;
    return true;
  }

  const entry = { content: IMAGE_FIT_CSS };
  if (idx === -1) {
    value.headStyles = [...headStyles, entry];
    return true;
  }

  if (headStyles[idx].content === IMAGE_FIT_CSS && !headStyles[idx].inline) {
    return false;
  }

  headStyles[idx] = entry;
  value.headStyles = headStyles;
  return true;
}

export function syncImageFitStyles(content) {
  if (!content) return { content, changed: false };

  const next = JSON.parse(JSON.stringify(content));
  let changed = false;

  walkBlocks(next, (block) => {
    if (isImageBlock(block)) {
      changed = applyFitClass(block) || changed;
    }
  });

  changed = syncPageHeadStyles(next) || changed;

  return { content: next, changed };
}
