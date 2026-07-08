/** MjmlToJson rejects literal &nbsp; and unclosed <br> inside mj-text HTML. */
export function sanitizeTextHtml(html) {
  return String(html || '')
    .replace(/&nbsp;/g, '\u00A0')
    .replace(/<br>/gi, '<br/>');
}

export function ensureWrapperHierarchy(content, { direction = 'ltr', backgroundColor = '#ffffff' } = {}) {
  if (!content || content.type !== 'page') return content;
  const children = content.children || [];
  const hasWrapper = children.some((c) => c.type === 'wrapper');
  if (hasWrapper) return content;

  const wrapper = {
    type: 'wrapper',
    data: { value: {} },
    attributes: {
      padding: '0px 0px 0px 0px',
      border: 'none',
      direction,
      'text-align': direction === 'rtl' ? 'right' : 'center',
      'background-color': backgroundColor,
    },
    children,
  };
  return { ...content, children: [wrapper] };
}

export function applyPageMetadata(content, metadata = {}) {
  if (!content || content.type !== 'page') return content;

  const {
    styles = '',
    fonts = [],
    direction = 'ltr',
    bodyBg = '#ffffff',
    containerWidth = '600px',
    responsive = true,
  } = metadata;

  const width = String(containerWidth).endsWith('px') ? containerWidth : `${containerWidth}px`;

  const next = {
    ...content,
    data: {
      ...content.data,
      value: {
        ...(content.data?.value || {}),
        breakpoint: content.data?.value?.breakpoint || '480px',
        responsive,
        direction,
        headStyles: styles
          ? [{ content: styles }, ...(content.data?.value?.headStyles || [])]
          : (content.data?.value?.headStyles || []),
        fonts: fonts.length ? fonts : (content.data?.value?.fonts || []),
      },
    },
    attributes: {
      ...(content.attributes || {}),
      'background-color': bodyBg,
      width,
    },
  };

  return next;
}
