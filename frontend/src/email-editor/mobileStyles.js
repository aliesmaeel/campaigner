import { BasicType, AdvancedType } from 'easy-email-core';

export const MOBILE_STYLES_MARKER = '/* campaigner-mobile-styles */';
export const MOBILE_CLASS_PREFIX = 'campaigner-m-';

export const MOBILE_ALIGN_OPTIONS = [
  { label: 'Default', value: '' },
  { label: 'Left', value: 'left' },
  { label: 'Center', value: 'center' },
  { label: 'Right', value: 'right' },
];

const TEXT_TYPES = new Set([BasicType.TEXT, AdvancedType.TEXT]);
const IMAGE_TYPES = new Set([BasicType.IMAGE, AdvancedType.IMAGE]);
const BUTTON_TYPES = new Set([BasicType.BUTTON, AdvancedType.BUTTON]);
const PADDING_TYPES = new Set([
  BasicType.TEXT,
  AdvancedType.TEXT,
  BasicType.IMAGE,
  AdvancedType.IMAGE,
  BasicType.BUTTON,
  AdvancedType.BUTTON,
  BasicType.SECTION,
  AdvancedType.SECTION,
  BasicType.COLUMN,
  AdvancedType.COLUMN,
  BasicType.HERO,
  AdvancedType.HERO,
  BasicType.DIVIDER,
  AdvancedType.DIVIDER,
  BasicType.SPACER,
  AdvancedType.SPACER,
]);

export const MOBILE_SUPPORTED_TYPES = new Set([
  ...TEXT_TYPES,
  ...IMAGE_TYPES,
  ...BUTTON_TYPES,
  BasicType.SECTION,
  AdvancedType.SECTION,
  BasicType.COLUMN,
  AdvancedType.COLUMN,
  BasicType.HERO,
  AdvancedType.HERO,
  BasicType.DIVIDER,
  AdvancedType.DIVIDER,
  BasicType.SPACER,
  AdvancedType.SPACER,
]);

function walkBlocks(node, visit) {
  if (!node || typeof node !== 'object') return;
  visit(node);
  (node.children || []).forEach((child) => walkBlocks(child, visit));
}

function stripMobileClasses(cssClass = '') {
  return cssClass
    .split(/\s+/)
    .filter((token) => token && !token.startsWith(MOBILE_CLASS_PREFIX))
    .join(' ');
}

function isTruthy(value) {
  return value === true || value === 'true';
}

function hasMobileSettings(block) {
  const attrs = block.attributes || {};
  return Boolean(
    isTruthy(attrs['mobile-hide'])
    || attrs['mobile-font-size']
    || attrs['mobile-line-height']
    || attrs['mobile-padding']
    || attrs['mobile-width']
    || attrs['mobile-align']
    || attrs['mobile-inner-padding']
    || isTruthy(attrs['mobile-fluid']),
  );
}

function ensureMobileId(block) {
  if (!block.attributes) block.attributes = {};
  if (!block.attributes['mobile-id']) {
    block.attributes['mobile-id'] = Math.random().toString(36).slice(2, 10);
  }
  return block.attributes['mobile-id'];
}

function alignMarginRules(align) {
  if (align === 'left') return 'margin-left: 0 !important; margin-right: auto !important;';
  if (align === 'right') return 'margin-left: auto !important; margin-right: 0 !important;';
  if (align === 'center') return 'margin-left: auto !important; margin-right: auto !important;';
  return '';
}

function buildBlockMobileRules(block) {
  const attrs = block.attributes || {};
  const type = block.type;
  const mobileId = attrs['mobile-id'];
  if (!mobileId || !hasMobileSettings(block)) return [];

  const sel = `.${MOBILE_CLASS_PREFIX}${mobileId}`;
  const rules = [];

  if (isTruthy(attrs['mobile-hide'])) {
    rules.push(
      `${sel}, ${sel} table, ${sel} td { display: none !important; max-height: 0 !important; overflow: hidden !important; mso-hide: all !important; }`,
    );
    return rules;
  }

  if (attrs['mobile-padding'] && PADDING_TYPES.has(type)) {
    rules.push(`${sel} > table, ${sel} table:first-child { padding: ${attrs['mobile-padding']} !important; }`);
  }

  if (TEXT_TYPES.has(type)) {
    if (attrs['mobile-font-size']) {
      rules.push(`${sel} div, ${sel} p, ${sel} td, ${sel} span { font-size: ${attrs['mobile-font-size']} !important; }`);
    }
    if (attrs['mobile-line-height']) {
      rules.push(`${sel} div, ${sel} p, ${sel} td, ${sel} span { line-height: ${attrs['mobile-line-height']} !important; }`);
    }
    if (attrs['mobile-align']) {
      rules.push(`${sel} div, ${sel} p, ${sel} td { text-align: ${attrs['mobile-align']} !important; }`);
    }
  }

  if (IMAGE_TYPES.has(type)) {
    if (isTruthy(attrs['mobile-fluid'])) {
      rules.push(`${sel} img { width: 100% !important; max-width: 100% !important; height: auto !important; }`);
    }
    if (attrs['mobile-width']) {
      rules.push(`${sel} img { width: ${attrs['mobile-width']} !important; max-width: ${attrs['mobile-width']} !important; }`);
    }
    if (attrs['mobile-align']) {
      const margins = alignMarginRules(attrs['mobile-align']);
      if (margins) rules.push(`${sel} table { ${margins} }`);
    }
  }

  if (BUTTON_TYPES.has(type)) {
    if (attrs['mobile-font-size']) {
      rules.push(`${sel} a, ${sel} p, ${sel} td { font-size: ${attrs['mobile-font-size']} !important; }`);
    }
    if (attrs['mobile-width']) {
      rules.push(`${sel} table { width: ${attrs['mobile-width']} !important; }`);
    }
    if (attrs['mobile-inner-padding']) {
      rules.push(`${sel} a, ${sel} td { padding: ${attrs['mobile-inner-padding']} !important; }`);
    }
    if (attrs['mobile-align']) {
      const margins = alignMarginRules(attrs['mobile-align']);
      if (margins) rules.push(`${sel} table { ${margins} }`);
    }
  }

  return rules;
}

function getBreakpoint(page) {
  const raw = page?.data?.value?.breakpoint || '480px';
  return raw.includes('px') ? raw : `${raw}px`;
}

export const MOBILE_PREVIEW_CSS_MARKER = '/* campaigner-mobile-preview-css */';

function collectMobileRules(page) {
  const rules = [];
  walkBlocks(page, (block) => {
    if (!MOBILE_SUPPORTED_TYPES.has(block.type)) return;
    rules.push(...buildBlockMobileRules(block));
  });
  return rules;
}

function buildMobileCss(page) {
  const rules = collectMobileRules(page);
  if (!rules.length) return '';

  const breakpoint = getBreakpoint(page);
  return `${MOBILE_STYLES_MARKER}
@media only screen and (max-width: ${breakpoint}) {
  ${rules.join('\n  ')}
}`;
}

export function buildMobilePreviewCss(page) {
  const rules = collectMobileRules(page);
  if (!rules.length) return '';

  const prefixed = rules.map((rule) => (
    `html[data-campaigner-mobile-preview="true"] ${rule}`
  )).join('\n');

  return `${MOBILE_PREVIEW_CSS_MARKER}
${prefixed}`;
}

function applyMobileClass(block) {
  if (!MOBILE_SUPPORTED_TYPES.has(block.type)) return false;

  const attrs = block.attributes || {};
  const prevClass = attrs['css-class'] || '';
  let changed = false;

  if (hasMobileSettings(block)) {
    const mobileId = ensureMobileId(block);
    const mobileClass = `${MOBILE_CLASS_PREFIX}${mobileId}`;
    let cssClass = stripMobileClasses(prevClass);
    if (!cssClass.split(/\s+/).includes(mobileClass)) {
      cssClass = `${cssClass} ${mobileClass}`.trim();
    }
    if (cssClass !== prevClass) {
      block.attributes['css-class'] = cssClass;
      changed = true;
    }
    if (isTruthy(attrs['mobile-fluid']) && attrs['fluid-on-mobile'] !== 'true') {
      block.attributes['fluid-on-mobile'] = 'true';
      changed = true;
    }
  } else {
    const nextClass = stripMobileClasses(prevClass);
    if (nextClass !== prevClass) {
      if (nextClass) block.attributes['css-class'] = nextClass;
      else delete block.attributes['css-class'];
      changed = true;
    }
    if (attrs['mobile-id']) {
      delete block.attributes['mobile-id'];
      changed = true;
    }
  }

  return changed;
}

function syncPageMobileStyles(page) {
  const value = page?.data?.value;
  if (!value) return false;

  const css = buildMobileCss(page);
  const headStyles = Array.isArray(value.headStyles) ? [...value.headStyles] : [];
  const idx = headStyles.findIndex((style) => (
    typeof style?.content === 'string' && style.content.includes(MOBILE_STYLES_MARKER)
  ));

  if (!css) {
    if (idx === -1) return false;
    headStyles.splice(idx, 1);
    value.headStyles = headStyles;
    return true;
  }

  const entry = { content: css };
  if (idx === -1) {
    value.headStyles = [...headStyles, entry];
    return true;
  }

  if (headStyles[idx].content === css && !headStyles[idx].inline) {
    return false;
  }

  headStyles[idx] = entry;
  value.headStyles = headStyles;
  return true;
}

export function syncMobileStyles(content) {
  if (!content) return { content, changed: false };

  const next = JSON.parse(JSON.stringify(content));
  let changed = false;

  walkBlocks(next, (block) => {
    changed = applyMobileClass(block) || changed;
  });

  changed = syncPageMobileStyles(next) || changed;

  return { content: next, changed };
}
