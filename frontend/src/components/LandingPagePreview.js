import React from 'react';

const BLOCK_STYLES = {
  wrap: {
    fontFamily: 'Georgia, "Times New Roman", serif',
    color: '#1a1a1a',
    lineHeight: 1.55,
  },
  hero: { marginBottom: 24 },
  headline: {
    fontSize: 'clamp(1.5rem, 3vw, 2rem)',
    lineHeight: 1.15,
    margin: '0 0 10px',
    fontWeight: 700,
  },
  sub: { margin: 0, opacity: 0.85 },
  text: { whiteSpace: 'pre-wrap', margin: '0 0 20px', fontSize: '1.02rem' },
  image: { margin: '0 0 20px', textAlign: 'center' },
  form: {
    background: 'rgba(255,255,255,0.55)',
    border: '1px solid rgba(0,0,0,0.08)',
    borderRadius: 12,
    padding: 16,
    margin: '0 0 20px',
  },
  input: {
    width: '100%',
    padding: '10px 12px',
    borderRadius: 8,
    border: '1px solid rgba(0,0,0,0.18)',
    marginBottom: 12,
    fontSize: 14,
    boxSizing: 'border-box',
  },
  button: {
    display: 'inline-block',
    padding: '11px 20px',
    borderRadius: 8,
    border: 'none',
    color: '#fff',
    cursor: 'default',
    fontSize: 14,
    width: '100%',
  },
};

export default function LandingPagePreview({
  blocks = [],
  styles = {},
  formSettings = {},
  requireGdpr = false,
  workspaceGdprText = '',
  workspacePrivacyUrl = '',
  selectedBlockId = null,
  onSelectBlock,
}) {
  const bg = styles.background || '#f7f4ef';
  const text = styles.text_color || '#1a1a1a';
  const accent = styles.accent || '#0f6b5c';
  const formBtnColor = formSettings.button_color || accent;
  const font = styles.font || 'Georgia, "Times New Roman", serif';
  const maxWidth = styles.max_width || 640;
  const gdprText = (formSettings.gdpr_consent_text || '').trim()
    || (workspaceGdprText || '').trim()
    || 'I agree to receive emails and accept the privacy policy.';
  const privacyUrl = (formSettings.privacy_policy_url || '').trim()
    || (workspacePrivacyUrl || '').trim();
  const showGdpr = requireGdpr || !!(formSettings.gdpr_consent_text || '').trim();

  return (
    <div
      style={{
        ...BLOCK_STYLES.wrap,
        background: bg,
        color: text,
        fontFamily: font,
        minHeight: 420,
        borderRadius: 12,
        overflow: 'hidden',
        border: '1px solid var(--border, #e5e7eb)',
      }}
    >
      <div style={{ maxWidth, margin: '0 auto', padding: '36px 20px 48px' }}>
        {(blocks || []).map((block) => {
          const selected = selectedBlockId === block.id;
          const shell = {
            outline: selected ? `2px solid ${accent}` : '2px solid transparent',
            outlineOffset: 4,
            borderRadius: 8,
            cursor: onSelectBlock ? 'pointer' : 'default',
            marginBottom: 4,
          };

          return (
            <div
              key={block.id}
              style={shell}
              onClick={() => onSelectBlock?.(block.id)}
              role={onSelectBlock ? 'button' : undefined}
              tabIndex={onSelectBlock ? 0 : undefined}
              onKeyDown={(e) => {
                if (onSelectBlock && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onSelectBlock(block.id);
                }
              }}
            >
              {block.type === 'hero' && (
                <section
                  style={{
                    ...BLOCK_STYLES.hero,
                    textAlign: block.align === 'left' ? 'left' : 'center',
                  }}
                >
                  {block.background_image ? (
                    <div style={{ borderRadius: 10, overflow: 'hidden', marginBottom: 16 }}>
                      <img src={block.background_image} alt="" style={{ width: '100%', display: 'block' }} />
                    </div>
                  ) : null}
                  {block.headline ? <h1 style={BLOCK_STYLES.headline}>{block.headline}</h1> : null}
                  {block.subheadline ? <p style={BLOCK_STYLES.sub}>{block.subheadline}</p> : null}
                </section>
              )}

              {block.type === 'text' && (
                <div style={BLOCK_STYLES.text}>{block.body || ''}</div>
              )}

              {block.type === 'image' && block.url ? (
                <div style={BLOCK_STYLES.image}>
                  <img
                    src={block.url}
                    alt={block.alt || ''}
                    style={{
                      maxWidth: block.width ? Number(block.width) : '100%',
                      width: '100%',
                      height: 'auto',
                      borderRadius: 8,
                    }}
                  />
                </div>
              ) : null}

              {block.type === 'button' && (
                <div style={{ margin: '0 0 20px', textAlign: 'center' }}>
                  <span
                    style={{
                      ...BLOCK_STYLES.button,
                      width: 'auto',
                      background: block.style === 'secondary' ? 'transparent' : accent,
                      color: block.style === 'secondary' ? accent : '#fff',
                      border: block.style === 'secondary' ? `2px solid ${accent}` : 'none',
                    }}
                  >
                    {block.label || 'Button'}
                  </span>
                </div>
              )}

              {block.type === 'form' && (
                <div style={BLOCK_STYLES.form}>
                  {formSettings.collect_first_name ? (
                    <>
                      <div style={{ fontSize: 13, marginBottom: 6 }}>First name</div>
                      <input style={BLOCK_STYLES.input} disabled placeholder="First name" />
                    </>
                  ) : null}
                  {formSettings.collect_last_name ? (
                    <>
                      <div style={{ fontSize: 13, marginBottom: 6 }}>Last name</div>
                      <input style={BLOCK_STYLES.input} disabled placeholder="Last name" />
                    </>
                  ) : null}
                  <div style={{ fontSize: 13, marginBottom: 6 }}>Email</div>
                  <input style={BLOCK_STYLES.input} disabled placeholder="you@example.com" />
                  {formSettings.collect_phone ? (
                    <>
                      <div style={{ fontSize: 13, marginBottom: 6 }}>Phone</div>
                      <input style={BLOCK_STYLES.input} disabled placeholder="Phone" />
                    </>
                  ) : null}
                  {formSettings.collect_company ? (
                    <>
                      <div style={{ fontSize: 13, marginBottom: 6 }}>Company name</div>
                      <input style={BLOCK_STYLES.input} disabled placeholder="Company" />
                    </>
                  ) : null}
                  {formSettings.collect_business_type ? (
                    <>
                      <div style={{ fontSize: 13, marginBottom: 6 }}>Business type</div>
                      <input style={BLOCK_STYLES.input} disabled placeholder="Business type" />
                    </>
                  ) : null}
                  {formSettings.collect_notes ? (
                    <>
                      <div style={{ fontSize: 13, marginBottom: 6 }}>Note</div>
                      <textarea style={{ ...BLOCK_STYLES.input, minHeight: 64, resize: 'vertical' }} disabled placeholder="Note" />
                    </>
                  ) : null}
                  {showGdpr ? (
                    <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 12, fontSize: 12, lineHeight: 1.4 }}>
                      <input type="checkbox" disabled style={{ marginTop: 2, width: 14, height: 14, flexShrink: 0, padding: 0 }} />
                      <span style={{ opacity: 0.9 }}>
                        {gdprText}
                        {privacyUrl ? (
                          <>
                            {' '}
                            <a href={privacyUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
                              Privacy policy
                            </a>
                          </>
                        ) : null}
                      </span>
                    </label>
                  ) : null}
                  <button type="button" style={{ ...BLOCK_STYLES.button, background: formBtnColor }} disabled>
                    {formSettings.button_label || 'Subscribe'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function newBlock(type) {
  const id = `${type}-${Math.random().toString(36).slice(2, 9)}`;
  switch (type) {
    case 'hero':
      return {
        id,
        type: 'hero',
        headline: 'Your headline',
        subheadline: 'A short supporting sentence.',
        background_image: null,
        align: 'center',
      };
    case 'text':
      return { id, type: 'text', body: 'Add your copy here.' };
    case 'image':
      return { id, type: 'image', url: '', alt: '', width: null };
    case 'button':
      return { id, type: 'button', label: 'Learn more', url: 'https://', style: 'primary' };
    case 'form':
      return { id, type: 'form' };
    default:
      return { id, type: 'text', body: '' };
  }
}
