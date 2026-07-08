/**
 * Browser-only table-based email HTML → MJML conversion.
 * Decomposes presentation tables into mj-section / mj-column / components.
 */

import { sanitizeTextHtml } from './importPostProcess';

function escapeAttr(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;');
}

function escapeXml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function attrsToString(attrs) {
  return Object.entries(attrs)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([name, value]) => `${name}="${escapeAttr(value)}"`)
    .join(' ');
}

function parseInlineStyle(style) {
  const out = {};
  if (!style) return out;
  style.split(';').forEach((part) => {
    const idx = part.indexOf(':');
    if (idx === -1) return;
    const key = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if (key && val) out[key] = val;
  });
  return out;
}

function getStyleValue(el, prop) {
  const style = parseInlineStyle(el?.getAttribute?.('style'));
  return style[prop] || '';
}

function getBackgroundColor(el) {
  if (!el) return '';
  const bg = getStyleValue(el, 'background-color') || getStyleValue(el, 'background');
  if (bg && bg !== 'transparent') return bg.split(' ')[0];
  const bgcolor = el.getAttribute('bgcolor');
  return bgcolor || '';
}

function getPadding(el) {
  return getStyleValue(el, 'padding');
}

function getTextAlign(el) {
  return el?.getAttribute('align') || getStyleValue(el, 'text-align') || '';
}

function getTableWidth(table) {
  const widthAttr = table.getAttribute('width');
  if (widthAttr) {
    const n = parseInt(widthAttr, 10);
    if (!Number.isNaN(n)) return n;
  }
  const style = parseInlineStyle(table.getAttribute('style'));
  for (const key of ['width', 'max-width']) {
    const match = (style[key] || '').match(/(\d+)\s*px/);
    if (match) return parseInt(match[1], 10);
  }
  return 0;
}

function getTableDepth(table) {
  let depth = 0;
  let el = table.parentElement;
  while (el) {
    if (el.tagName === 'TABLE') depth += 1;
    el = el.parentElement;
  }
  return depth;
}

function findFirstElementChild(parent, startNode = null) {
  let node = startNode || parent.firstChild;
  while (node) {
    if (node.nodeType === Node.ELEMENT_NODE) return node;
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) return null;
    node = node.nextSibling;
  }
  return null;
}

function isHiddenPreheader(el) {
  if (!el || el.tagName !== 'DIV') return false;
  const style = (el.getAttribute('style') || '').toLowerCase();
  return style.includes('display:none') || style.includes('display: none')
    || style.includes('max-height:0') || style.includes('opacity:0');
}

function isEmailContainerTable(table) {
  const width = getTableWidth(table);
  const cls = (table.getAttribute('class') || '').toLowerCase();
  if (cls.includes('container') || cls.includes('email-container')) return true;
  if (width >= 480 && width <= 700) return true;
  return false;
}

function scoreContainerTable(table) {
  let score = 0;
  const width = getTableWidth(table);
  const cls = (table.getAttribute('class') || '').toLowerCase();

  if (cls.includes('container') || cls.includes('email-container')) score += 50;
  if (width >= 480 && width <= 700) score += 40;
  if (table.getAttribute('role') === 'presentation') score += 10;

  const rowCount = getDirectRows(table).length;
  if (rowCount >= 2) score += Math.min(rowCount, 20);

  score += getTableDepth(table) * 5;
  return score;
}

export function parseEmailDocument(html) {
  const trimmed = (html || '').trim();
  if (!trimmed) {
    return new DOMParser().parseFromString('<!DOCTYPE html><html><body></body></html>', 'text/html');
  }
  if (!/<\s*html[\s>]/i.test(trimmed)) {
    return new DOMParser().parseFromString(
      `<!DOCTYPE html><html><body>${trimmed}</body></html>`,
      'text/html',
    );
  }
  return new DOMParser().parseFromString(trimmed, 'text/html');
}

export function isTableBasedEmail(doc) {
  const body = doc?.body;
  if (!body) return false;

  let firstEl = findFirstElementChild(body);
  if (firstEl && isHiddenPreheader(firstEl)) {
    firstEl = findFirstElementChild(body, firstEl.nextSibling);
  }
  if (firstEl?.tagName === 'TABLE') return true;

  const tables = body.querySelectorAll('table');
  for (const table of tables) {
    if (isEmailContainerTable(table)) return true;
  }

  if (tables.length > 0) {
    const tableText = [...tables].reduce((sum, table) => sum + (table.textContent?.length || 0), 0);
    const bodyText = body.textContent?.length || 1;
    if (tableText / bodyText > 0.7) return true;
  }

  return false;
}

function findContentContainerTable(doc) {
  const tables = [...doc.querySelectorAll('table')];
  let best = null;
  let bestScore = 0;

  for (const table of tables) {
    const score = scoreContainerTable(table);
    if (score > bestScore) {
      bestScore = score;
      best = table;
    }
  }

  if (best && bestScore >= 40) return best;

  const firstTable = doc.body?.querySelector('table');
  if (firstTable) {
    const nested = firstTable.querySelector('table');
    return nested || firstTable;
  }

  return best;
}

function getDirectRows(table) {
  const rows = [];
  for (const child of table.children) {
    if (child.tagName === 'TR') rows.push(child);
    if (child.tagName === 'TBODY' || child.tagName === 'THEAD') {
      for (const tr of child.children) {
        if (tr.tagName === 'TR') rows.push(tr);
      }
    }
  }
  return rows;
}

function getRowCells(tr) {
  return [...tr.children].filter((cell) => cell.tagName === 'TD' || cell.tagName === 'TH');
}

function isButtonLike(el) {
  const cls = (el.getAttribute('class') || '').toLowerCase();
  const style = (el.getAttribute('style') || '').toLowerCase();
  return cls.includes('button') || cls.includes('btn')
    || (style.includes('background') && style.includes('padding'))
    || style.includes('display:inline-block');
}

function mjText(html, attrs = {}) {
  const attrStr = attrsToString(attrs);
  return `<mj-text${attrStr ? ` ${attrStr}` : ''}>${sanitizeTextHtml(html)}</mj-text>`;
}

function convertImage(el) {
  const style = parseInlineStyle(el.getAttribute('style'));
  const attrs = {
    src: el.getAttribute('src') || '',
    alt: el.getAttribute('alt') || '',
    'fluid-on-mobile': 'true',
  };
  const width = el.getAttribute('width') || (style.width || '').replace(/px$/, '');
  if (width && width !== 'auto') {
    attrs.width = String(width).endsWith('px') ? width : `${width}px`;
  }
  const align = el.getAttribute('align') || getStyleValue(el, 'text-align');
  if (align) attrs.align = align;
  return `<mj-image ${attrsToString(attrs)} />`;
}

function convertButton(el) {
  const style = parseInlineStyle(el.getAttribute('style'));
  const attrs = {
    href: el.getAttribute('href') || '#',
  };
  if (style['background-color'] || style.background) {
    attrs['background-color'] = style['background-color'] || style.background.split(' ')[0];
  }
  if (style.color) attrs.color = style.color;
  if (style['font-size']) attrs['font-size'] = style['font-size'];
  if (style['font-weight']) attrs['font-weight'] = style['font-weight'];
  if (style.padding) attrs.padding = style.padding;
  if (style['border-radius']) attrs['border-radius'] = style['border-radius'];
  const label = el.textContent?.trim() || 'Button';
  return `<mj-button ${attrsToString(attrs)}>${escapeXml(label)}</mj-button>`;
}

function buildSectionAttrs(tr, cell) {
  const attrs = {};
  const bg = getBackgroundColor(cell) || getBackgroundColor(tr);
  const padding = getPadding(cell) || getPadding(tr);
  const align = getTextAlign(cell) || getTextAlign(tr);
  if (bg) attrs['background-color'] = bg;
  if (padding) attrs.padding = padding;
  if (align) attrs['text-align'] = align;
  const attrStr = attrsToString(attrs);
  return attrStr ? ` ${attrStr}` : '';
}

function buildColumnAttrs(cell, width) {
  const attrs = {};
  if (width) attrs.width = width;
  const padding = getPadding(cell);
  const valign = cell.getAttribute('valign') || getStyleValue(cell, 'vertical-align');
  if (padding) attrs.padding = padding;
  if (valign) attrs['vertical-align'] = valign;
  const attrStr = attrsToString(attrs);
  return attrStr ? ` ${attrStr}` : '';
}

function convertChildren(parent) {
  let out = '';
  parent.childNodes.forEach((node) => {
    out += convertNode(node);
  });
  return out;
}

function getSingleLayoutTable(el) {
  const elements = [...el.children].filter((child) => child.nodeType === Node.ELEMENT_NODE);
  if (elements.length === 1 && elements[0].tagName === 'TABLE') {
    return elements[0];
  }
  return null;
}

function convertLayoutTable(table) {
  const rows = getDirectRows(table);
  if (rows.length === 1) {
    const cells = getRowCells(rows[0]);
    if (cells.length > 1) {
      return convertMultiColumnRow(cells, rows[0]);
    }
    if (cells.length === 1) {
      const link = cells[0].querySelector('a');
      if (link && isButtonLike(link)) {
        return convertButton(link);
      }
      return convertCellChildren(cells[0]);
    }
  }
  if (rows.length > 1) {
    return rows.map((row) => convertTableRow(row)).join('\n');
  }
  return '';
}

function convertNode(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent?.trim();
    return text ? mjText(`<p>${escapeXml(text)}</p>`) : '';
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node;
  const tag = el.tagName.toLowerCase();

  if (tag === 'img') return convertImage(el);
  if (tag === 'hr') return '<mj-divider />';
  if (tag === 'br') return '<br />';

  if (tag === 'a') {
    if (isButtonLike(el)) return convertButton(el);
    return mjText(el.outerHTML);
  }

  if (tag === 'button') return convertButton(el);

  if (tag === 'table') return convertLayoutTable(el);

  const headingSizes = { h1: '28px', h2: '24px', h3: '20px', h4: '18px', h5: '16px', h6: '14px' };
  if (headingSizes[tag]) {
    return mjText(el.outerHTML, { 'font-size': headingSizes[tag], 'font-weight': 'bold' });
  }

  if (['p', 'div', 'span', 'li', 'label', 'td', 'th'].includes(tag)) {
    return mjText(el.outerHTML);
  }

  const inner = convertChildren(el);
  return inner || mjText(el.outerHTML);
}

function convertCellChildren(cell) {
  const layoutTable = getSingleLayoutTable(cell);
  if (layoutTable) {
    const rows = getDirectRows(layoutTable);
    if (rows.length === 1) {
      const cells = getRowCells(rows[0]);
      if (cells.length > 1) {
        return convertMultiColumnRow(cells, rows[0]);
      }
      if (cells.length === 1) {
        const link = cells[0].querySelector('a');
        if (link && isButtonLike(link) && cells[0].querySelectorAll('a').length === 1) {
          return convertButton(link);
        }
        return convertCellChildren(cells[0]);
      }
    }
    return convertLayoutTable(layoutTable);
  }

  return convertChildren(cell);
}

function convertMultiColumnRow(cells, tr) {
  const sectionAttrs = buildSectionAttrs(tr, cells[0]);
  const colWidth = `${(100 / cells.length).toFixed(2)}%`;
  const columns = cells.map((cell) => {
    const content = convertCellChildren(cell);
    const colAttrs = buildColumnAttrs(cell, colWidth);
    return `<mj-column${colAttrs}>${content}</mj-column>`;
  }).join('');
  return `<mj-section${sectionAttrs}>${columns}</mj-section>`;
}

function convertTableRow(tr) {
  const cells = getRowCells(tr);
  if (!cells.length) return '';

  if (cells.length > 1) {
    return convertMultiColumnRow(cells, tr);
  }

  const cell = cells[0];
  const layoutTable = getSingleLayoutTable(cell);
  if (layoutTable) {
    const rows = getDirectRows(layoutTable);
    if (rows.length === 1) {
      const innerCells = getRowCells(rows[0]);
      if (innerCells.length > 1) {
        return convertMultiColumnRow(innerCells, rows[0]);
      }
    }
  }

  const columnContent = convertCellChildren(cell);
  if (!columnContent.trim()) return '';

  const sectionAttrs = buildSectionAttrs(tr, cell);
  const colAttrs = buildColumnAttrs(cell);
  return `<mj-section${sectionAttrs}><mj-column${colAttrs}>${columnContent}</mj-column></mj-section>`;
}

function convertContainerTable(table) {
  const sections = [];

  function walkChildren(parent) {
    parent.childNodes.forEach((node) => {
      if (node.nodeType === Node.COMMENT_NODE) {
        const comment = node.textContent?.trim();
        if (comment) {
          sections.push(`<mj-raw><!-- ${escapeXml(comment)} --></mj-raw>`);
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      const tag = node.tagName;
      if (tag === 'TR') {
        const section = convertTableRow(node);
        if (section) sections.push(section);
      } else if (tag === 'TBODY' || tag === 'THEAD') {
        walkChildren(node);
      }
    });
  }

  walkChildren(table);
  return sections;
}

export function extractEmailMetadata(doc) {
  const htmlEl = doc.documentElement;
  const direction = htmlEl?.getAttribute('dir')
    || doc.body?.getAttribute('dir')
    || 'ltr';

  const title = doc.querySelector('title')?.textContent?.replace(/\s+/g, ' ').trim() || '';

  let preheader = '';
  const hiddenDivs = doc.body?.querySelectorAll('div') || [];
  for (const div of hiddenDivs) {
    if (isHiddenPreheader(div)) {
      preheader = div.textContent?.replace(/\s+/g, ' ').trim() || '';
      break;
    }
  }

  let styles = '';
  const styleEl = doc.querySelector('style');
  if (styleEl) styles = styleEl.textContent?.trim() || '';

  const fonts = [];
  doc.querySelectorAll('link[rel="stylesheet"][href]').forEach((link) => {
    const href = link.getAttribute('href') || '';
    if (!/fonts\.googleapis\.com|fonts\.google/i.test(href)) return;
    const nameMatch = href.match(/family=([^:&]+)/);
    if (nameMatch) {
      fonts.push({
        name: decodeURIComponent(nameMatch[1].replace(/\+/g, ' ')),
        href,
      });
    }
  });

  const bodyBg = getBackgroundColor(doc.body) || '#ffffff';

  return { title, preheader, styles, direction, bodyBg, fonts };
}

/**
 * Convert table-based email HTML into MJML with section/column structure.
 * @returns {{ mjml: string, metadata: object }}
 */
export function htmlTableEmailToMjml(html) {
  const doc = parseEmailDocument(html);
  const metadata = extractEmailMetadata(doc);
  const container = findContentContainerTable(doc);

  if (!container) {
    throw new Error('Could not find email content table.');
  }

  const containerWidth = getTableWidth(container) || 600;
  const wrapperBg = getBackgroundColor(container) || '#ffffff';
  const sections = convertContainerTable(container);

  if (!sections.length) {
    throw new Error('No content found to import.');
  }

  const dirAttr = metadata.direction === 'rtl' ? ' direction="rtl"' : '';

  const mjml = `<mjml>
  <mj-head>
    ${metadata.title ? `<mj-title>${escapeXml(metadata.title)}</mj-title>` : ''}
    ${metadata.preheader ? `<mj-preview>${escapeXml(metadata.preheader)}</mj-preview>` : ''}
    <mj-attributes>
      <mj-all font-family="Arial, sans-serif" />
      <mj-body background-color="${escapeAttr(metadata.bodyBg)}" width="${containerWidth}px" />
      <mj-wrapper background-color="${escapeAttr(wrapperBg)}" padding="0"${dirAttr} />
    </mj-attributes>
    ${metadata.styles ? `<mj-style>${metadata.styles}</mj-style>` : ''}
  </mj-head>
  <mj-body background-color="${escapeAttr(metadata.bodyBg)}" width="${containerWidth}px">
    ${sections.join('\n')}
  </mj-body>
</mjml>`;

  return {
    mjml,
    metadata: {
      ...metadata,
      containerWidth: `${containerWidth}px`,
      wrapperBg,
    },
  };
}
