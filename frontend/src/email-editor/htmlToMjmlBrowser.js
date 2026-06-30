/**
 * Browser-only HTML → MJML conversion (no Node/jsdom dependencies).
 */

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;');
}

function attrsToString(attrs) {
  return Object.entries(attrs)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([name, value]) => `${name}="${escapeAttr(value)}"`)
    .join(' ');
}

function isButtonLike(el) {
  const cls = (el.getAttribute('class') || '').toLowerCase();
  const style = (el.getAttribute('style') || '').toLowerCase();
  return cls.includes('button') || cls.includes('btn')
    || style.includes('background') || style.includes('padding');
}

function wrapSectionColumn(inner) {
  const trimmed = inner.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('<mj-section')) return trimmed;
  return `<mj-section><mj-column>${trimmed}</mj-column></mj-section>`;
}

function convertElement(el) {
  const tag = el.tagName.toLowerCase();

  if (tag === 'img') {
    const attrs = {
      src: el.getAttribute('src') || '',
      alt: el.getAttribute('alt') || '',
    };
    return `<mj-image ${attrsToString(attrs)} />`;
  }

  if (tag === 'hr') {
    return '<mj-divider />';
  }

  if (tag === 'br') {
    return '<br />';
  }

  if (tag === 'a') {
    const href = el.getAttribute('href') || '#';
    if (isButtonLike(el)) {
      return `<mj-button href="${escapeAttr(href)}">${el.textContent?.trim() || 'Button'}</mj-button>`;
    }
    return `<mj-text><a href="${escapeAttr(href)}">${el.innerHTML || el.textContent || 'Link'}</a></mj-text>`;
  }

  if (tag === 'table') {
    return `<mj-table>${el.innerHTML}</mj-table>`;
  }

  const headingSizes = { h1: '28px', h2: '24px', h3: '20px', h4: '18px', h5: '16px', h6: '14px' };
  if (headingSizes[tag]) {
    return `<mj-text font-size="${headingSizes[tag]}" font-weight="bold">${el.innerHTML}</mj-text>`;
  }

  if (tag === 'p' || tag === 'span' || tag === 'li' || tag === 'td' || tag === 'th' || tag === 'label') {
    return `<mj-text>${el.outerHTML}</mj-text>`;
  }

  if (tag === 'button') {
    return `<mj-button>${el.textContent?.trim() || 'Button'}</mj-button>`;
  }

  const blockTags = new Set([
    'div', 'section', 'article', 'header', 'footer', 'main', 'center',
    'ul', 'ol', 'blockquote', 'pre', 'figure',
  ]);

  if (blockTags.has(tag)) {
    const inner = convertChildren(el);
    return wrapSectionColumn(inner);
  }

  const inner = convertChildren(el);
  if (inner.trim()) {
    return `<mj-text>${el.outerHTML}</mj-text>`;
  }
  return '';
}

function convertChildren(parent) {
  let out = '';
  parent.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.trim();
      if (text) out += `<mj-text><p>${text}</p></mj-text>`;
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      out += convertElement(node);
    }
  });
  return out;
}

function convertRoot(doc) {
  const mjmlEl = doc.querySelector('mjml');
  if (mjmlEl) {
    return new XMLSerializer().serializeToString(mjmlEl);
  }

  const body = doc.body;
  if (!body) {
    throw new Error('Could not parse HTML content.');
  }

  const sections = [];
  body.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.trim();
      if (text) sections.push(wrapSectionColumn(`<mj-text><p>${text}</p></mj-text>`));
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const converted = convertElement(node);
      if (converted.trim()) sections.push(converted.includes('<mj-section') ? converted : wrapSectionColumn(converted));
    }
  });

  if (!sections.length) {
    throw new Error('No content found to import.');
  }

  return `<mjml><mj-body>${sections.join('\n')}</mj-body></mjml>`;
}

export function htmlToMjml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return convertRoot(doc);
}
