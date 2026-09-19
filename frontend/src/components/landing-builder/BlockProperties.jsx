import React, { useMemo, useRef, useState } from 'react';
import { UI_ICONS } from './blockIcons';
import { htmlBlockFragment, inspectHtml } from '../htmlBlock';
import { compileMjml, looksLikeMjml } from './htmlImport';
import { testimonialItems } from '../LandingPagePreview';
import LinkField from './LinkField';
import RichTextEditor from './RichTextEditor';

function Field({ label, children, help }) {
  return (
    <label className="lpb-field">
      <span>{label}</span>
      {children}
      {help ? <span className="lpb-help">{help}</span> : null}
    </label>
  );
}

function ImageField({ label, value, onChange, onUpload, onPickImage, readOnly }) {
  const fileRef = useRef(null);
  return (
    <div className="lpb-field">
      <span>{label}</span>
      <input className="lpb-input" disabled={readOnly} value={value || ''} placeholder="https://…" onChange={(e) => onChange(e.target.value)} />
      <div className="lpb-row">
        <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => fileRef.current?.click()}>Upload</button>
        <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => onPickImage(onChange)}>Gallery</button>
        {value ? <button type="button" className="lpb-btn-sm lpb-btn-sm--danger" disabled={readOnly} onClick={() => onChange('')}>Clear</button> : null}
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onUpload(f, onChange); }} />
      </div>
    </div>
  );
}

/** Label + URL rows used by the header and side menu blocks. */
function LinksEditor({ links, onChange, readOnly, max = 12, site }) {
  const list = links || [];
  const update = (i, fields) => onChange(list.map((l, j) => (j === i ? { ...l, ...fields } : l)));
  return (
    <div className="lpb-field">
      <span>Links</span>
      {list.map((l, i) => (
        <div key={i} className="lpb-row" style={{ alignItems: 'stretch' }}>
          <input className="lpb-input" style={{ flex: '0 0 34%' }} placeholder="Label" disabled={readOnly} value={l.label || ''} onChange={(e) => update(i, { label: e.target.value })} />
          <LinkField value={l.url} onChange={(url) => update(i, { url })} readOnly={readOnly} {...site} />
          <button type="button" className="lpb-btn-sm lpb-btn-sm--danger" disabled={readOnly} title="Remove" onClick={() => onChange(list.filter((_, j) => j !== i))}>{UI_ICONS.trash}</button>
        </div>
      ))}
      <button type="button" className="lpb-add" disabled={readOnly || list.length >= max} onClick={() => onChange([...list, { label: '', url: '' }])}>+ Add link</button>
    </div>
  );
}

/** Header row for one item in a repeatable list, with move and remove. */
function ItemHead({ title, i, list, onChange, readOnly, extra }) {
  const swap = (j) => { const n = [...list]; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  return (
    <div className="lpb-item__head">
      <span>{title}</span>
      <div className="lpb-row">
        {extra}
        <button type="button" className="lpb-btn-sm" disabled={readOnly || i === 0} title="Move up" onClick={() => swap(i - 1)}>{UI_ICONS.up}</button>
        <button type="button" className="lpb-btn-sm" disabled={readOnly || i === list.length - 1} title="Move down" onClick={() => swap(i + 1)}>{UI_ICONS.down}</button>
        <button type="button" className="lpb-btn-sm lpb-btn-sm--danger" disabled={readOnly} title="Remove" onClick={() => onChange(list.filter((_, j) => j !== i))}>{UI_ICONS.trash}</button>
      </div>
    </div>
  );
}

/** Segmented number picker, e.g. columns. */
function CountField({ label, value, options, onChange, readOnly, help }) {
  return (
    <div className="lpb-field">
      <span>{label}</span>
      <div className="lpb-seg">
        {options.map((n) => (
          <button key={n} type="button" className={Number(value) === n ? 'is-on' : ''} disabled={readOnly} onClick={() => onChange(n)}>{n}</button>
        ))}
      </div>
      {help ? <span className="lpb-help">{help}</span> : null}
    </div>
  );
}

const CSS_SIDES = [['padding_top', 'Top'], ['padding_right', 'Right'], ['padding_bottom', 'Bottom'], ['padding_left', 'Left']];

/**
 * Per-block CSS controls. Desktop values live in block.css, mobile overrides in
 * block.css_mobile (screens up to 720px). Which set is edited follows the canvas device.
 */
function BlockStyleEditor({ block, onChange, readOnly, device, setDevice }) {
  const [open, setOpen] = useState(false);
  const mobile = device === 'mobile';
  const cssKey = mobile ? 'css_mobile' : 'css';
  const c = block[cssKey] || {};
  const set = (fields, key) => onChange(cssKey, { ...c, ...fields }, key);
  const num = (key, min, max, label, step = 1) => (
    <label className="lpb-field" key={key}>
      <span>{label}</span>
      <input className="lpb-input" type="number" min={min} max={max} step={step} disabled={readOnly} value={c[key] ?? ''} placeholder="auto" onChange={(e) => set({ [key]: e.target.value === '' ? null : Number(e.target.value) }, key)} />
    </label>
  );
  const colorRow = (key, label) => (
    <div className="lpb-field" key={key}>
      <span>{label}</span>
      <div className="lpb-row">
        <input className="lpb-color" type="color" disabled={readOnly} value={/^#[0-9a-f]{6}$/i.test(c[key] || '') ? c[key] : '#ffffff'} onChange={(e) => set({ [key]: e.target.value }, key)} />
        <input className="lpb-input" disabled={readOnly} value={c[key] || ''} placeholder="inherit" onChange={(e) => set({ [key]: e.target.value }, key)} />
        {c[key] ? <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => set({ [key]: null })}>Clear</button> : null}
      </div>
    </div>
  );
  const hover = c.hover || {};
  const setHover = (fields, key) => set({ hover: { ...hover, ...fields } }, key ? `hover-${key}` : null);
  const hoverCount = Object.values(hover).filter((v) => v !== null && v !== '' && v !== undefined && v !== false).length;
  const dirtyCount = Object.entries(c).filter(([k, v]) => k !== 'hover' && v !== null && v !== '' && v !== undefined && v !== false).length + (hoverCount ? 1 : 0);

  return (
    <>
      <button type="button" className={`lpb-section${open ? '' : ' lpb-section--closed'}`} onClick={() => setOpen((v) => !v)}>
        <span>Design · {mobile ? 'Mobile' : 'Desktop'}{dirtyCount ? ` · ${dirtyCount} set` : ''}</span>{UI_ICONS.chevron}
      </button>
      {open && (
        <div className="lpb-section__body">
          <div className="lpb-field">
            <div className="lpb-seg">
              <button type="button" className={!mobile ? 'is-on' : ''} onClick={() => setDevice('desktop')}>Desktop</button>
              <button type="button" className={mobile ? 'is-on' : ''} onClick={() => setDevice('mobile')}>Mobile</button>
            </div>
          </div>
          <p className="lpb-device-note">
            {mobile
              ? 'Mobile values override the desktop ones on screens up to 720px wide. Leave a field empty to inherit.'
              : 'Desktop values apply everywhere unless a mobile override is set.'}
          </p>
          <label className="lpb-check" style={{ marginBottom: 10 }}>
            <input type="checkbox" disabled={readOnly} checked={!!c.hidden} onChange={(e) => set({ hidden: e.target.checked })} />
            Hide this block on {mobile ? 'mobile' : 'desktop'}
          </label>
          {colorRow('background', 'Background')}
          {colorRow('color', 'Text colour')}
          <div className="lpb-field">
            <span>Text align</span>
            <div className="lpb-seg">
              {[['', 'Auto'], ['left', 'Left'], ['center', 'Center'], ['right', 'Right']].map(([v, l]) => (
                <button key={v || 'auto'} type="button" className={(c.text_align || '') === v ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ text_align: v || null })}>{l}</button>
              ))}
            </div>
          </div>
          {num('font_size', 10, 96, 'Font size (px)')}
          <div className="lpb-field"><span>Padding (px)</span>
            <div className="lpb-css-grid">
              {CSS_SIDES.map(([key, label]) => (
                <label key={key} className="lpb-css-cell"><small>{label}</small><input className="lpb-input" type="number" min={0} max={200} disabled={readOnly} value={c[key] ?? ''} placeholder="–" onChange={(e) => set({ [key]: e.target.value === '' ? null : Number(e.target.value) }, key)} /></label>
              ))}
            </div>
          </div>
          <div className="lpb-field"><span>Margin (px)</span>
            <div className="lpb-css-grid lpb-css-grid--2">
              {[['margin_top', 'Top'], ['margin_bottom', 'Bottom']].map(([key, label]) => (
                <label key={key} className="lpb-css-cell"><small>{label}</small><input className="lpb-input" type="number" min={-100} max={200} disabled={readOnly} value={c[key] ?? ''} placeholder="–" onChange={(e) => set({ [key]: e.target.value === '' ? null : Number(e.target.value) }, key)} /></label>
              ))}
            </div>
          </div>
          <div className="lpb-css-grid lpb-css-grid--2">
            {num('border_radius', 0, 100, 'Corner radius')}
            {num('border_width', 0, 20, 'Border width')}
          </div>
          {c.border_width > 0 ? colorRow('border_color', 'Border colour') : null}
          {num('max_width', 100, 1400, 'Max width (px)')}
          <label className="lpb-field">
            <span>Custom CSS</span>
            <textarea className="lpb-input" rows={3} disabled={readOnly} value={c.custom || ''} placeholder="letter-spacing: 0.02em; box-shadow: 0 4px 16px rgba(0,0,0,.1);" onChange={(e) => set({ custom: e.target.value }, 'custom')} />
            <span className="lpb-help">Plain declarations applied to this block. Selectors, braces and scripts are stripped.</span>
          </label>
          {!mobile ? (
            <>
              <div className="lpb-hover">
                <div className="lpb-hover__head">
                  <span>Hover effect</span>
                  {hoverCount ? <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => set({ hover: null })}>Clear</button> : null}
                </div>
                <div className="lpb-help" style={{ marginTop: 0, marginBottom: 8 }}>Applied when a visitor points at this block. Touch devices skip it.</div>
                {[['background', 'Background'], ['color', 'Text colour'], ['border_color', 'Border colour']].map(([key, label]) => (
                  <div key={key} className="lpb-field">
                    <span>{label}</span>
                    <div className="lpb-row">
                      <input className="lpb-color" type="color" disabled={readOnly} value={/^#[0-9a-f]{6}$/i.test(hover[key] || '') ? hover[key] : '#ffffff'} onChange={(e) => setHover({ [key]: e.target.value }, key)} />
                      <input className="lpb-input" disabled={readOnly} value={hover[key] || ''} placeholder="none" onChange={(e) => setHover({ [key]: e.target.value }, key)} />
                      {hover[key] ? <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => setHover({ [key]: null })}>Clear</button> : null}
                    </div>
                  </div>
                ))}
                <label className="lpb-field">
                  <span>Lift: {hover.lift ?? 0}px</span>
                  <input type="range" min={0} max={40} step={2} disabled={readOnly} value={hover.lift ?? 0} onChange={(e) => setHover({ lift: Number(e.target.value) }, 'lift')} />
                </label>
                <label className="lpb-field">
                  <span>Zoom: {hover.scale ?? 100}%</span>
                  <input type="range" min={80} max={130} step={1} disabled={readOnly} value={hover.scale ?? 100} onChange={(e) => setHover({ scale: Number(e.target.value) }, 'scale')} />
                </label>
                <label className="lpb-field">
                  <span>Fade: {hover.opacity ?? 100}%</span>
                  <input type="range" min={10} max={100} step={5} disabled={readOnly} value={hover.opacity ?? 100} onChange={(e) => setHover({ opacity: Number(e.target.value) }, 'opacity')} />
                </label>
                <div className="lpb-field">
                  <span>Shadow</span>
                  <div className="lpb-seg">
                    {[['', 'Off'], ['sm', 'S'], ['md', 'M'], ['lg', 'L']].map(([v, l]) => (
                      <button key={l} type="button" className={(hover.shadow || '') === v ? 'is-on' : ''} disabled={readOnly} onClick={() => setHover({ shadow: v || null })}>{l}</button>
                    ))}
                  </div>
                </div>
                <label className="lpb-field">
                  <span>Speed: {hover.speed ?? 200}ms</span>
                  <input type="range" min={0} max={1000} step={50} disabled={readOnly} value={hover.speed ?? 200} onChange={(e) => setHover({ speed: Number(e.target.value) }, 'speed')} />
                </label>
              </div>
            </>
          ) : null}
          {dirtyCount ? <button type="button" className="lpb-btn-sm lpb-btn-sm--danger" disabled={readOnly} onClick={() => onChange(cssKey, {})}>Reset {mobile ? 'mobile' : 'desktop'} design</button> : null}
        </div>
      )}
    </>
  );
}

const FORM_FIELDS = [
  ['collect_first_name', 'First name'],
  ['collect_last_name', 'Last name'],
  ['collect_phone', 'Phone'],
  ['collect_company', 'Company name'],
  ['collect_business_type', 'Business type'],
  ['collect_notes', 'Note'],
];

/** Longest markup one HTML block may hold; mirrors the backend rule. */
const HTML_MAX = 120000;

/**
 * Editor for a raw HTML block. Whatever is pasted is kept as typed; what the
 * publisher will strip out is called out here rather than discovered later.
 */
function HtmlEditor({ block, set, readOnly }) {
  const fileRef = useRef(null);
  const [fileError, setFileError] = useState('');
  const [compiling, setCompiling] = useState(false);
  const html = block.html || '';
  const mjml = looksLikeMjml(html);
  const report = useMemo(() => (mjml ? { scripts: 0, stylesheets: [], embeds: 0, handlers: 0 } : inspectHtml(html)), [html, mjml]);

  // A block stores HTML, so MJML is compiled into the field rather than kept as source.
  const toHtml = () => {
    setCompiling(true);
    setFileError('');
    compileMjml(html)
      .then(({ html: out }) => set({ html: htmlBlockFragment(out) }, 'html'))
      .catch((e) => setFileError(e?.message || 'That MJML could not be compiled.'))
      .finally(() => setCompiling(false));
  };
  const stripped = [
    report.scripts && `${report.scripts} <script> tag${report.scripts > 1 ? 's' : ''}`,
    report.handlers && `${report.handlers} inline event handler${report.handlers > 1 ? 's' : ''}`,
    report.embeds && `${report.embeds} <object>/<embed> tag${report.embeds > 1 ? 's' : ''}`,
  ].filter(Boolean);

  const load = (file) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      // A whole document is reduced to its <style> tags and body, which is what a block can hold.
      // MJML is left as it came so the compile button can pick it up.
      set({ html: looksLikeMjml(text) ? text : htmlBlockFragment(text) }, 'html');
      setFileError('');
    };
    reader.onerror = () => setFileError('Could not read that file.');
    reader.readAsText(file);
  };

  return (
    <>
      <div className="lpb-field">
        <span>HTML</span>
        <textarea
          className="lpb-input lpb-code"
          rows={16}
          disabled={readOnly}
          spellCheck={false}
          value={html}
          placeholder={'<section class="promo">\n  <h2>Your section</h2>\n</section>\n\n<style>\n  .promo { padding: 40px; }\n</style>'}
          onChange={(e) => set({ html: e.target.value }, 'html')}
        />
        <span className="lpb-help">
          {html.length.toLocaleString()} / {HTML_MAX.toLocaleString()} characters.
          {' '}Tags, classes and inline styles are kept. A <code>&lt;style&gt;</code> tag works and is scoped to this block, so its rules cannot touch the rest of the page.
        </span>
      </div>

      <div className="lpb-row">
        <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => fileRef.current?.click()}>Upload file</button>
        {mjml ? <button type="button" className="lpb-btn-sm" disabled={readOnly || compiling} onClick={toHtml}>{compiling ? 'Compiling…' : 'Compile MJML → HTML'}</button> : null}
        {html ? <button type="button" className="lpb-btn-sm lpb-btn-sm--danger" disabled={readOnly} onClick={() => set({ html: '' }, 'html')}>Clear</button> : null}
        <input ref={fileRef} type="file" accept=".html,.htm,.mjml,text/html" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) load(f); }} />
      </div>

      {mjml ? <p className="lpb-help" style={{ color: '#b45309' }}>This is MJML. A block renders HTML, so compile it before publishing.</p> : null}
      {fileError ? <p className="lpb-help" style={{ color: '#ef4444' }}>{fileError}</p> : null}
      {html.length > HTML_MAX ? (
        <p className="lpb-help" style={{ color: '#ef4444' }}>Too long to save — trim it to {HTML_MAX.toLocaleString()} characters or split it across two blocks.</p>
      ) : null}
      {stripped.length ? (
        <p className="lpb-help" style={{ color: '#b45309' }}>Removed when the page renders: {stripped.join(', ')}. Pages cannot run scripts.</p>
      ) : null}
      {report.stylesheets.length ? (
        <p className="lpb-help" style={{ color: '#b45309' }}>
          {report.stylesheets.length} linked stylesheet{report.stylesheets.length > 1 ? 's are' : ' is'} ignored ({report.stylesheets.slice(0, 2).join(', ')}
          {report.stylesheets.length > 2 ? ', …' : ''}). Paste the CSS into a <code>&lt;style&gt;</code> tag instead.
        </p>
      ) : null}

      <label className="lpb-check" style={{ marginTop: 10 }}>
        <input type="checkbox" disabled={readOnly} checked={!!block.full_width} onChange={(e) => set({ full_width: e.target.checked })} />
        Full width — ignore the page&rsquo;s content width
      </label>
    </>
  );
}

export default function BlockProperties({
  block, onChange, page, onPagePatch, tags, requireGdpr, workspaceGdprText, workspacePrivacyUrl,
  onUpload, onPickImage, readOnly, device, setDevice, sitePages = [], currentPageId,
}) {
  if (!block) {
    return <div className="lpb-props__empty">Select a block on the page to edit it, or open the Page tab for colours, fonts and SEO.</div>;
  }

  const set = (fields, key) => onChange(block.id, fields, key ? `${block.id}:${key}` : null);
  const site = { sitePages, currentPageId };
  const cssKey = device === 'mobile' ? 'css_mobile' : 'css';
  const setCss = (fields, key) => set({ [cssKey]: { ...(block[cssKey] || {}), ...fields } }, key ? `${cssKey}:${key}` : null);
  const cssVal = (k) => block[cssKey]?.[k] ?? '';
  const fs = page.form_settings || {};
  const patchForm = (fields, key) => onPagePatch({ form_settings: { ...fs, ...fields } }, key ? `form:${key}` : null);

  return (
    <>
      <div className="lpb-props__head">
        <span className="lpb-layer__type">{block.type}</span>
        <span>{block.type === 'form' ? 'Signup form' : 'Block settings'}</span>
      </div>
      <div className="lpb-section__body">
        {block.type === 'hero' && (
          <>
            <Field label="Headline"><input className="lpb-input" disabled={readOnly} value={block.headline || ''} onChange={(e) => set({ headline: e.target.value }, 'headline')} /></Field>
            <Field label="Subheadline"><textarea className="lpb-input" rows={3} disabled={readOnly} value={block.subheadline || ''} onChange={(e) => set({ subheadline: e.target.value }, 'sub')} /></Field>
            <div className="lpb-field">
              <span>Align</span>
              <div className="lpb-seg">
                {['center', 'left'].map((a) => (
                  <button key={a} type="button" className={(block.align || 'center') === a ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ align: a })}>{a === 'center' ? 'Center' : 'Left'}</button>
                ))}
              </div>
            </div>
            <ImageField label="Image" value={block.background_image} onChange={(v) => set({ background_image: v || null }, 'bg')} onUpload={onUpload} onPickImage={onPickImage} readOnly={readOnly} />
            <div className="lpb-field">
              <span>Width (px){device === 'mobile' ? ' · mobile' : ''}</span>
              <div className="lpb-row">
                <input className="lpb-input" type="number" min={100} max={1400} disabled={readOnly} value={cssVal('max_width')} placeholder="Full width" onChange={(e) => setCss({ max_width: e.target.value === '' ? null : Number(e.target.value) }, 'w')} />
                {cssVal('max_width') ? <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => setCss({ max_width: null })}>Full</button> : null}
              </div>
              <span className="lpb-help">Narrower heroes are centred on the page.</span>
            </div>
          </>
        )}

        {block.type === 'text' && (
          <>
            <div className="lpb-field">
              <span>Format</span>
              <div className="lpb-seg">
                <button type="button" className={(block.format || 'plain') === 'plain' ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ format: 'plain' })}>Plain</button>
                <button type="button" className={block.format === 'rich' ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ format: 'rich' })}>Rich</button>
              </div>
              <span className="lpb-help">{block.format === 'rich' ? 'Bold, italic, links, headings and lists. Anything else is stripped when published.' : 'Line breaks are kept, tags are shown as text.'}</span>
            </div>
            {block.format === 'rich' ? (
              <div className="lpb-field">
                <span>Body</span>
                <RichTextEditor
                  key={block.id}
                  value={block.body || ''}
                  readOnly={readOnly}
                  accent={page.styles?.accent || '#1890ff'}
                  onChange={(body) => set({ body }, 'body')}
                />
              </div>
            ) : (
              <Field label="Body"><textarea className="lpb-input" rows={8} disabled={readOnly} value={block.body || ''} onChange={(e) => set({ body: e.target.value }, 'body')} /></Field>
            )}
            <div className="lpb-css-grid lpb-css-grid--2">
              <label className="lpb-field">
                <span>Font size (px){device === 'mobile' ? ' · mobile' : ''}</span>
                <input className="lpb-input" type="number" min={10} max={96} disabled={readOnly} value={cssVal('font_size')} placeholder="inherit" onChange={(e) => setCss({ font_size: e.target.value === '' ? null : Number(e.target.value) }, 'fs')} />
              </label>
              <div className="lpb-field">
                <span>Font colour{device === 'mobile' ? ' · mobile' : ''}</span>
                <div className="lpb-row">
                  <input className="lpb-color" type="color" disabled={readOnly} value={/^#[0-9a-f]{6}$/i.test(cssVal('color')) ? cssVal('color') : '#000000'} onChange={(e) => setCss({ color: e.target.value }, 'color')} />
                  {cssVal('color') ? <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => setCss({ color: null })}>Clear</button> : null}
                </div>
              </div>
            </div>
            <div className="lpb-field">
              <span>Align{device === 'mobile' ? ' · mobile' : ''}</span>
              <div className="lpb-seg">
                {[['', 'Auto'], ['left', 'Left'], ['center', 'Center'], ['right', 'Right']].map(([v, l]) => (
                  <button key={v || 'auto'} type="button" className={(cssVal('text_align') || '') === v ? 'is-on' : ''} disabled={readOnly} onClick={() => setCss({ text_align: v || null })}>{l}</button>
                ))}
              </div>
            </div>
          </>
        )}

        {block.type === 'image' && (
          <>
            <ImageField label="Image" value={block.url} onChange={(v) => set({ url: v }, 'url')} onUpload={onUpload} onPickImage={onPickImage} readOnly={readOnly} />
            <Field label="Alt text"><input className="lpb-input" disabled={readOnly} value={block.alt || ''} onChange={(e) => set({ alt: e.target.value }, 'alt')} /></Field>
            <Field label="Max width (px)"><input className="lpb-input" type="number" min={1} max={4000} disabled={readOnly} value={block.width || ''} placeholder="Full width" onChange={(e) => set({ width: e.target.value ? Number(e.target.value) : null }, 'width')} /></Field>
          </>
        )}

        {block.type === 'button' && (
          <>
            <Field label="Label"><input className="lpb-input" disabled={readOnly} value={block.label || ''} onChange={(e) => set({ label: e.target.value }, 'label')} /></Field>
            <div className="lpb-field">
              <span>Link URL</span>
              <div className="lpb-row"><LinkField value={block.url} onChange={(url) => set({ url }, 'url')} readOnly={readOnly} {...site} /></div>
            </div>
            <div className="lpb-field">
              <span>Style</span>
              <div className="lpb-seg">
                {['primary', 'secondary'].map((s) => (
                  <button key={s} type="button" className={(block.style || 'primary') === s ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ style: s })}>{s === 'primary' ? 'Filled' : 'Outline'}</button>
                ))}
              </div>
            </div>
          </>
        )}

        {block.type === 'video' && (
          <>
            <Field label="Video URL" help="YouTube or Vimeo links only."><input className="lpb-input" disabled={readOnly} value={block.url || ''} placeholder="https://www.youtube.com/watch?v=…" onChange={(e) => set({ url: e.target.value }, 'url')} /></Field>
            <Field label="Caption"><input className="lpb-input" disabled={readOnly} value={block.caption || ''} onChange={(e) => set({ caption: e.target.value }, 'caption')} /></Field>
          </>
        )}

        {block.type === 'features' && (
          <>
            <Field label="Heading"><input className="lpb-input" disabled={readOnly} value={block.heading || ''} onChange={(e) => set({ heading: e.target.value }, 'heading')} /></Field>
            <div className="lpb-css-grid lpb-css-grid--2">
              <div className="lpb-field">
                <span>Columns · web</span>
                <div className="lpb-seg">
                  {[1, 2, 3, 4].map((c) => (
                    <button key={c} type="button" className={(Number(block.columns) || 2) === c ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ columns: c })}>{c}</button>
                  ))}
                </div>
              </div>
              <div className="lpb-field">
                <span>Columns · mobile</span>
                <div className="lpb-seg">
                  {[1, 2].map((c) => (
                    <button key={c} type="button" className={(Number(block.columns_mobile) || 1) === c ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ columns_mobile: c })}>{c}</button>
                  ))}
                </div>
              </div>
            </div>
            <div className="lpb-field"><span>Items</span></div>
            {(block.items || []).map((item, i) => (
              <div key={i} className="lpb-item">
                <div className="lpb-item__head">
                  <span>Item {i + 1}</span>
                  <button type="button" className="lpb-btn-sm lpb-btn-sm--danger" disabled={readOnly} onClick={() => set({ items: block.items.filter((_, j) => j !== i) })}>{UI_ICONS.trash}</button>
                </div>
                <input className="lpb-input" style={{ marginBottom: 6 }} placeholder="Title" disabled={readOnly} value={item.title || ''} onChange={(e) => set({ items: block.items.map((it, j) => (j === i ? { ...it, title: e.target.value } : it)) }, `item${i}t`)} />
                <textarea className="lpb-input" rows={2} placeholder="Short description" disabled={readOnly} value={item.text || ''} onChange={(e) => set({ items: block.items.map((it, j) => (j === i ? { ...it, text: e.target.value } : it)) }, `item${i}x`)} />
              </div>
            ))}
            <button type="button" className="lpb-add" disabled={readOnly || (block.items || []).length >= 6} onClick={() => set({ items: [...(block.items || []), { title: '', text: '' }] })}>+ Add item</button>
          </>
        )}

        {block.type === 'testimonial' && (() => {
          const items = block.testimonials?.length ? block.testimonials : testimonialItems(block);
          const setItems = (next, key) => set({ testimonials: next, quote: undefined, author: undefined, role: undefined, avatar: undefined }, key);
          const upd = (i, fields, key) => setItems(items.map((t, j) => (j === i ? { ...t, ...fields } : t)), key ? `t${i}${key}` : null);
          return (
            <>
              <div className="lpb-field">
                <span>Layout</span>
                <div className="lpb-seg">
                  <button type="button" className={(block.layout || 'cards') === 'cards' ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ layout: 'cards' })}>Cards</button>
                  <button type="button" className={block.layout === 'swiper' ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ layout: 'swiper' })}>Swiper</button>
                </div>
              </div>
              {(block.layout || 'cards') === 'cards' ? (
                <>
                  <div className="lpb-field">
                    <span>Cards per row · web</span>
                    <div className="lpb-seg">
                      {[[null, 'Auto'], [1, '1'], [2, '2'], [3, '3'], [4, '4']].map(([v, l]) => (
                        <button key={l} type="button" className={(block.per_row || null) === v ? 'is-on' : ''} disabled={readOnly || !!block.card_width} onClick={() => set({ per_row: v })}>{l}</button>
                      ))}
                    </div>
                    <span className="lpb-help">{block.card_width ? 'Clear the card width to choose a count instead.' : 'Auto shows two per row.'}</span>
                  </div>
                  <div className="lpb-field">
                    <span>Cards per row · mobile</span>
                    <div className="lpb-seg">
                      {[1, 2].map((c) => (
                        <button key={c} type="button" className={(Number(block.per_row_mobile) || 1) === c ? 'is-on' : ''} disabled={readOnly || !!block.card_width} onClick={() => set({ per_row_mobile: c })}>{c}</button>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}
              {(block.layout || 'cards') === 'cards' ? (
                <div className="lpb-field">
                  <span>Card width (px)</span>
                  <div className="lpb-row">
                    <input className="lpb-input" type="number" min={200} max={800} disabled={readOnly} value={block.card_width || ''} placeholder="Auto (2 per row)" onChange={(e) => set({ card_width: e.target.value === '' ? null : Number(e.target.value) }, 'cardw')} />
                    {block.card_width ? <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => set({ card_width: null })}>Auto</button> : null}
                  </div>
                  <span className="lpb-help">Cards wrap and centre at this width. On phones they fill the column.</span>
                </div>
              ) : null}
              <div className="lpb-field">
                <span>Card padding (px)</span>
                <div className="lpb-row">
                  <input className="lpb-input" type="number" min={0} max={80} disabled={readOnly} value={block.card_padding ?? ''} placeholder="22" onChange={(e) => set({ card_padding: e.target.value === '' ? null : Number(e.target.value) }, 'cardp')} />
                  {block.card_padding !== null && block.card_padding !== undefined ? <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => set({ card_padding: null })}>Default</button> : null}
                </div>
              </div>
              <div className="lpb-field">
                <span>Card style</span>
                <div className="lpb-seg">
                  <button type="button" className={(block.card_style || 'classic') === 'classic' ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ card_style: 'classic' })}>Classic</button>
                  <button type="button" className={block.card_style === 'wave' ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ card_style: 'wave' })}>Wave</button>
                </div>
              </div>
              <div className="lpb-field"><span>Colours</span><span className="lpb-help" style={{ marginTop: 0 }}>Empty fields use the page accent and defaults.</span></div>
              {[['card_bg', 'Card background'], ['card_text', 'Quote text'], ...(block.card_style === 'wave' ? [['quote_color', 'Quote mark'], ['wave_color', 'Wave (default)'], ['wave_text', 'Name text']] : [])].map(([key, label]) => (
                <div key={key} className="lpb-field">
                  <span>{label}</span>
                  <div className="lpb-row">
                    <input className="lpb-color" type="color" disabled={readOnly} value={/^#[0-9a-f]{6}$/i.test(block[key] || '') ? block[key] : '#ffffff'} onChange={(e) => set({ [key]: e.target.value }, key)} />
                    <input className="lpb-input" disabled={readOnly} value={block[key] || ''} placeholder="default" onChange={(e) => set({ [key]: e.target.value }, key)} />
                    {block[key] ? <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => set({ [key]: null })}>Clear</button> : null}
                  </div>
                </div>
              ))}
              {block.layout === 'swiper' ? (
                <>
                  <label className="lpb-check"><input type="checkbox" disabled={readOnly} checked={!!block.autoplay} onChange={(e) => set({ autoplay: e.target.checked })} />Auto-play</label>
                  {block.autoplay ? (
                    <Field label={`Every ${block.interval || 6} seconds`}>
                      <input type="range" min={2} max={15} disabled={readOnly} value={block.interval || 6} onChange={(e) => set({ interval: Number(e.target.value) }, 'interval')} />
                    </Field>
                  ) : null}
                </>
              ) : null}
              <div className="lpb-field"><span>People</span></div>
              {items.map((t, i) => (
                <div key={i} className="lpb-item">
                  <div className="lpb-item__head">
                    <span>{t.author || `Person ${i + 1}`}</span>
                    <div className="lpb-row">
                      <button type="button" className="lpb-btn-sm" disabled={readOnly || i === 0} title="Move up" onClick={() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setItems(n); }}>{UI_ICONS.up}</button>
                      <button type="button" className="lpb-btn-sm" disabled={readOnly || i === items.length - 1} title="Move down" onClick={() => { const n = [...items]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; setItems(n); }}>{UI_ICONS.down}</button>
                      <button type="button" className="lpb-btn-sm lpb-btn-sm--danger" disabled={readOnly} title="Remove" onClick={() => setItems(items.filter((_, j) => j !== i))}>{UI_ICONS.trash}</button>
                    </div>
                  </div>
                  <textarea className="lpb-input" rows={3} style={{ marginBottom: 6 }} placeholder="Quote" disabled={readOnly} value={t.quote || ''} onChange={(e) => upd(i, { quote: e.target.value }, 'q')} />
                  <input className="lpb-input" style={{ marginBottom: 6 }} placeholder="Name" disabled={readOnly} value={t.author || ''} onChange={(e) => upd(i, { author: e.target.value }, 'a')} />
                  <input className="lpb-input" style={{ marginBottom: 6 }} placeholder="Role or company" disabled={readOnly} value={t.role || ''} onChange={(e) => upd(i, { role: e.target.value }, 'r')} />
                  <ImageField label="Photo" value={t.avatar} onChange={(v) => upd(i, { avatar: v }, 'p')} onUpload={onUpload} onPickImage={onPickImage} readOnly={readOnly} />
                  {block.card_style === 'wave' ? (
                    <div className="lpb-field">
                      <span>Wave colour for this card</span>
                      <div className="lpb-row">
                        <input className="lpb-color" type="color" disabled={readOnly} value={/^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color : '#ffffff'} onChange={(e) => upd(i, { color: e.target.value }, 'c')} />
                        <input className="lpb-input" disabled={readOnly} value={t.color || ''} placeholder="block default" onChange={(e) => upd(i, { color: e.target.value }, 'c')} />
                        {t.color ? <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => upd(i, { color: '' })}>Clear</button> : null}
                      </div>
                    </div>
                  ) : null}
                  {block.card_style === 'wave' ? (
                    <>
                      <div className="lpb-field"><span>Social links</span><span className="lpb-help" style={{ marginTop: 0 }}>Label picks the icon: Facebook, Twitter/X, LinkedIn, Instagram, YouTube.</span></div>
                      <LinksEditor links={t.links} readOnly={readOnly} max={5} onChange={(links) => upd(i, { links })} />
                    </>
                  ) : null}
                </div>
              ))}
              <button type="button" className="lpb-add" disabled={readOnly || items.length >= 10} onClick={() => setItems([...items, { quote: '', author: '', role: '', avatar: '', color: '', links: [] }])}>+ Add person</button>
            </>
          );
        })()}

        {block.type === 'header' && (
          <>
            <Field label="Brand name"><input className="lpb-input" disabled={readOnly} value={block.logo_text || ''} onChange={(e) => set({ logo_text: e.target.value }, 'logo')} /></Field>
            <ImageField label="Logo image" value={block.logo_image} onChange={(v) => set({ logo_image: v }, 'logoimg')} onUpload={onUpload} onPickImage={onPickImage} readOnly={readOnly} />
            <LinksEditor links={block.links} readOnly={readOnly} site={site} onChange={(links) => set({ links }, 'links')} />
            <Field label="Button label"><input className="lpb-input" disabled={readOnly} value={block.cta_label || ''} placeholder="Leave blank for no button" onChange={(e) => set({ cta_label: e.target.value }, 'cta')} /></Field>
            <div className="lpb-field">
              <span>Button URL</span>
              <div className="lpb-row"><LinkField value={block.cta_url} onChange={(cta_url) => set({ cta_url }, 'ctaurl')} readOnly={readOnly} placeholder="#signup" {...site} /></div>
            </div>
            <label className="lpb-check"><input type="checkbox" disabled={readOnly} checked={!!block.sticky} onChange={(e) => set({ sticky: e.target.checked })} />Stick to the top while scrolling</label>
            <p className="lpb-help">On phones the links collapse into a menu button that opens a side drawer.</p>
          </>
        )}

        {block.type === 'swiper' && (
          <>
            <Field label={`Slide height: ${block.slide_height || 220}px`}>
              <input type="range" min={120} max={900} step={10} disabled={readOnly} value={block.slide_height || 220} onChange={(e) => set({ slide_height: Number(e.target.value) }, 'sh')} />
            </Field>
            <label className="lpb-check"><input type="checkbox" disabled={readOnly} checked={!!block.autoplay} onChange={(e) => set({ autoplay: e.target.checked })} />Auto-play</label>
            {block.autoplay ? (
              <Field label={`Every ${block.interval || 5} seconds`}>
                <input type="range" min={2} max={15} disabled={readOnly} value={block.interval || 5} onChange={(e) => set({ interval: Number(e.target.value) }, 'interval')} />
              </Field>
            ) : null}
            <div className="lpb-field"><span>Slides</span></div>
            {(block.slides || []).map((sl, i) => {
              const upd = (fields, key) => set({ slides: block.slides.map((x, j) => (j === i ? { ...x, ...fields } : x)) }, key ? `slide${i}${key}` : null);
              return (
                <div key={i} className="lpb-item">
                  <div className="lpb-item__head">
                    <span>Slide {i + 1}</span>
                    <div className="lpb-row">
                      <button type="button" className="lpb-btn-sm" disabled={readOnly || i === 0} title="Move up" onClick={() => { const sl2 = [...block.slides]; [sl2[i - 1], sl2[i]] = [sl2[i], sl2[i - 1]]; set({ slides: sl2 }); }}>{UI_ICONS.up}</button>
                      <button type="button" className="lpb-btn-sm" disabled={readOnly || i === block.slides.length - 1} title="Move down" onClick={() => { const sl2 = [...block.slides]; [sl2[i + 1], sl2[i]] = [sl2[i], sl2[i + 1]]; set({ slides: sl2 }); }}>{UI_ICONS.down}</button>
                      <button type="button" className="lpb-btn-sm lpb-btn-sm--danger" disabled={readOnly} title="Remove" onClick={() => set({ slides: block.slides.filter((_, j) => j !== i) })}>{UI_ICONS.trash}</button>
                    </div>
                  </div>
                  <ImageField label="Image" value={sl.image} onChange={(v) => upd({ image: v }, 'img')} onUpload={onUpload} onPickImage={onPickImage} readOnly={readOnly} />
                  <input className="lpb-input" style={{ marginBottom: 6 }} placeholder="Title" disabled={readOnly} value={sl.title || ''} onChange={(e) => upd({ title: e.target.value }, 't')} />
                  <input className="lpb-input" style={{ marginBottom: 6 }} placeholder="Caption" disabled={readOnly} value={sl.text || ''} onChange={(e) => upd({ text: e.target.value }, 'x')} />
                  <div className="lpb-row"><LinkField value={sl.url} onChange={(url) => upd({ url }, 'u')} readOnly={readOnly} placeholder="Link URL (optional)" {...site} /></div>
                </div>
              );
            })}
            <button type="button" className="lpb-add" disabled={readOnly || (block.slides || []).length >= 10} onClick={() => set({ slides: [...(block.slides || []), { image: '', title: '', text: '', url: '' }] })}>+ Add slide</button>
          </>
        )}

        {block.type === 'list' && (
          <>
            <Field label="Heading"><input className="lpb-input" disabled={readOnly} value={block.heading || ''} onChange={(e) => set({ heading: e.target.value }, 'heading')} /></Field>
            <div className="lpb-field">
              <span>Style</span>
              <div className="lpb-seg">
                {[['bullet', 'Bullets'], ['number', 'Numbers'], ['check', 'Checks']].map(([v, l]) => (
                  <button key={v} type="button" className={(block.list_style || 'bullet') === v ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ list_style: v })}>{l}</button>
                ))}
              </div>
            </div>
            <Field label="Items" help="One item per line, up to 20.">
              <textarea className="lpb-input" rows={8} disabled={readOnly} value={(block.entries || []).join('\n')} onChange={(e) => set({ entries: e.target.value.split('\n').slice(0, 20) }, 'entries')} />
            </Field>
          </>
        )}

        {block.type === 'footer' && (
          <>
            <Field label="Brand name"><input className="lpb-input" disabled={readOnly} value={block.logo_text || ''} onChange={(e) => set({ logo_text: e.target.value }, 'logo')} /></Field>
            <ImageField label="Logo image" value={block.logo_image} onChange={(v) => set({ logo_image: v }, 'logoimg')} onUpload={onUpload} onPickImage={onPickImage} readOnly={readOnly} />
            <Field label="Description"><textarea className="lpb-input" rows={3} disabled={readOnly} value={block.description || ''} onChange={(e) => set({ description: e.target.value }, 'desc')} /></Field>
            <div className="lpb-field">
              <span>Theme</span>
              <div className="lpb-seg">
                {[['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => (
                  <button key={v} type="button" className={(block.theme || 'light') === v ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ theme: v })}>{l}</button>
                ))}
              </div>
            </div>
            <div className="lpb-field"><span>Link columns</span></div>
            {(block.footer_columns || []).map((c, i) => {
              const upd = (fields, key) => set({ footer_columns: block.footer_columns.map((x, j) => (j === i ? { ...x, ...fields } : x)) }, key ? `fc${i}${key}` : null);
              return (
                <div key={i} className="lpb-item">
                  <div className="lpb-item__head">
                    <span>Column {i + 1}</span>
                    <button type="button" className="lpb-btn-sm lpb-btn-sm--danger" disabled={readOnly} title="Remove column" onClick={() => set({ footer_columns: block.footer_columns.filter((_, j) => j !== i) })}>{UI_ICONS.trash}</button>
                  </div>
                  <input className="lpb-input" style={{ marginBottom: 8 }} placeholder="Heading" disabled={readOnly} value={c.heading || ''} onChange={(e) => upd({ heading: e.target.value }, 'h')} />
                  <LinksEditor links={c.links} readOnly={readOnly} max={10} site={site} onChange={(links) => upd({ links })} />
                </div>
              );
            })}
            <button type="button" className="lpb-add" disabled={readOnly || (block.footer_columns || []).length >= 4} onClick={() => set({ footer_columns: [...(block.footer_columns || []), { heading: '', links: [{ label: '', url: '' }] }] })}>+ Add column</button>
            <div style={{ height: 12 }} />
            <div className="lpb-field"><span>Social links</span><span className="lpb-help" style={{ marginTop: 0 }}>Shown as pills under the description. Label is the network name.</span></div>
            <LinksEditor links={block.social} readOnly={readOnly} max={8} onChange={(social) => set({ social }, 'social')} />
          </>
        )}

        {block.type === 'copyright' && (
          <Field label="Text" help="{year} is replaced with the current year.">
            <input className="lpb-input" disabled={readOnly} value={block.text || ''} placeholder="© {year} Your brand. All rights reserved." onChange={(e) => set({ text: e.target.value }, 'text')} />
          </Field>
        )}

        {block.type === 'popup' && (
          <>
            <div className="lpb-field">
              <span>Opens</span>
              <div className="lpb-seg">
                {[['button', 'Button'], ['load', 'On load'], ['exit', 'On exit'], ['scroll', 'On scroll']].map(([v, l]) => (
                  <button key={v} type="button" className={(block.trigger || 'button') === v ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ trigger: v })}>{l}</button>
                ))}
              </div>
              <span className="lpb-help">
                {{ button: 'A button on the page opens it.', load: 'Opens by itself after the delay below.', exit: 'Opens when the pointer leaves towards the tab bar. Desktop only.', scroll: 'Opens once the visitor is halfway down the page.' }[block.trigger || 'button']}
              </span>
            </div>
            {(block.trigger || 'button') === 'button' ? (
              <Field label="Button label"><input className="lpb-input" disabled={readOnly} value={block.trigger_label || ''} onChange={(e) => set({ trigger_label: e.target.value }, 'trig')} /></Field>
            ) : null}
            {block.trigger === 'load' ? (
              <Field label={`Delay: ${block.delay ?? 3}s`}>
                <input type="range" min={0} max={60} disabled={readOnly} value={block.delay ?? 3} onChange={(e) => set({ delay: Number(e.target.value) }, 'delay')} />
              </Field>
            ) : null}
            <Field label="Title"><input className="lpb-input" disabled={readOnly} value={block.title || ''} placeholder="Leave blank to hide" onChange={(e) => set({ title: e.target.value }, 'title')} /></Field>
            <Field label="Width (px)">
              <input className="lpb-input" type="number" min={320} max={1400} disabled={readOnly} value={block.container_width || ''} placeholder="520" onChange={(e) => set({ container_width: e.target.value === '' ? null : Number(e.target.value) }, 'cw')} />
            </Field>
            {block.trigger !== 'button' ? (
              <label className="lpb-check"><input type="checkbox" disabled={readOnly} checked={!!block.once} onChange={(e) => set({ once: e.target.checked })} />Show only once per visitor</label>
            ) : null}
            <p className="lpb-help">{(block.children || []).length} block{(block.children || []).length === 1 ? '' : 's'} inside. Drag blocks from the palette into the popup, or click a palette card while it is selected.</p>
          </>
        )}

        {block.type === 'container' && (
          <>
            <div className="lpb-field">
              <span>Content width (px)</span>
              <div className="lpb-row">
                <input className="lpb-input" type="number" min={320} max={1400} disabled={readOnly} value={block.container_width || ''} placeholder="Page width" onChange={(e) => set({ container_width: e.target.value === '' ? null : Number(e.target.value) }, 'cw')} />
                {block.container_width ? <button type="button" className="lpb-btn-sm" disabled={readOnly} onClick={() => set({ container_width: null })}>Full</button> : null}
              </div>
              <span className="lpb-help">The inner column for the blocks inside. Background, padding, border and radius are in the Design section below.</span>
            </div>
            <CountField
              label="Columns"
              value={block.columns || 1}
              options={[1, 2, 3, 4]}
              readOnly={readOnly}
              onChange={(columns) => set({ columns })}
              help="Blocks inside flow across this many columns. Phones always show one."
            />
            {Number(block.columns) > 1 ? (
              <Field label={`Gap: ${block.gap ?? 20}px`}>
                <input type="range" min={0} max={80} step={4} disabled={readOnly} value={block.gap ?? 20} onChange={(e) => set({ gap: Number(e.target.value) }, 'gap')} />
              </Field>
            ) : null}
            <p className="lpb-help">{(block.children || []).length} block{(block.children || []).length === 1 ? '' : 's'} inside. Drag blocks from the palette into the container, or click a palette card while the container is selected.</p>
          </>
        )}

        {block.type === 'accordion' && (
          <>
            <Field label="Heading"><input className="lpb-input" disabled={readOnly} value={block.heading || ''} onChange={(e) => set({ heading: e.target.value }, 'heading')} /></Field>
            <label className="lpb-check"><input type="checkbox" disabled={readOnly} checked={!!block.open_first} onChange={(e) => set({ open_first: e.target.checked })} />Open the first question</label>
            <div className="lpb-field"><span>Questions</span></div>
            {(block.faqs || []).map((f, i) => {
              const list = block.faqs || [];
              const upd = (fields, key) => set({ faqs: list.map((x, j) => (j === i ? { ...x, ...fields } : x)) }, key ? `faq${i}${key}` : null);
              return (
                <div key={i} className="lpb-item">
                  <ItemHead title={`Q${i + 1}`} i={i} list={list} readOnly={readOnly} onChange={(faqs) => set({ faqs })} />
                  <input className="lpb-input" style={{ marginBottom: 6 }} placeholder="Question" disabled={readOnly} value={f.q || ''} onChange={(e) => upd({ q: e.target.value }, 'q')} />
                  <textarea className="lpb-input" rows={3} placeholder="Answer" disabled={readOnly} value={f.a || ''} onChange={(e) => upd({ a: e.target.value }, 'a')} />
                </div>
              );
            })}
            <button type="button" className="lpb-add" disabled={readOnly || (block.faqs || []).length >= 20} onClick={() => set({ faqs: [...(block.faqs || []), { q: '', a: '' }] })}>+ Add question</button>
          </>
        )}

        {block.type === 'stats' && (
          <>
            <CountField label="Columns" value={block.columns || 3} options={[2, 3, 4]} readOnly={readOnly} onChange={(columns) => set({ columns })} help="Phones show one per row." />
            <div className="lpb-field"><span>Numbers</span></div>
            {(block.stats || []).map((x, i) => {
              const list = block.stats || [];
              const upd = (fields, key) => set({ stats: list.map((y, j) => (j === i ? { ...y, ...fields } : y)) }, key ? `st${i}${key}` : null);
              return (
                <div key={i} className="lpb-item">
                  <ItemHead title={x.value || `Stat ${i + 1}`} i={i} list={list} readOnly={readOnly} onChange={(stats) => set({ stats })} />
                  <input className="lpb-input" style={{ marginBottom: 6 }} placeholder="10k+" disabled={readOnly} value={x.value || ''} onChange={(e) => upd({ value: e.target.value }, 'v')} />
                  <input className="lpb-input" placeholder="Subscribers" disabled={readOnly} value={x.label || ''} onChange={(e) => upd({ label: e.target.value }, 'l')} />
                </div>
              );
            })}
            <button type="button" className="lpb-add" disabled={readOnly || (block.stats || []).length >= 8} onClick={() => set({ stats: [...(block.stats || []), { value: '', label: '' }] })}>+ Add number</button>
          </>
        )}

        {block.type === 'logos' && (
          <>
            <Field label="Heading"><input className="lpb-input" disabled={readOnly} value={block.heading || ''} placeholder="Trusted by" onChange={(e) => set({ heading: e.target.value }, 'heading')} /></Field>
            <Field label={`Logo height: ${block.logo_height ?? 40}px`} help="Each logo scales to this height, keeping its own width.">
              <input type="range" min={16} max={160} step={2} disabled={readOnly} value={block.logo_height ?? 40} onChange={(e) => set({ logo_height: Number(e.target.value) }, 'lh')} />
            </Field>
            <Field label={`Space between: ${block.gap ?? 32}px`}>
              <input type="range" min={0} max={80} step={2} disabled={readOnly} value={block.gap ?? 32} onChange={(e) => set({ gap: Number(e.target.value) }, 'lgap')} />
            </Field>
            <label className="lpb-check"><input type="checkbox" disabled={readOnly} checked={!!block.grayscale} onChange={(e) => set({ grayscale: e.target.checked })} />Fade to grey until hovered</label>
            <div className="lpb-field"><span>Logos</span></div>
            {(block.logos || []).map((x, i) => {
              const list = block.logos || [];
              const upd = (fields, key) => set({ logos: list.map((y, j) => (j === i ? { ...y, ...fields } : y)) }, key ? `lg${i}${key}` : null);
              return (
                <div key={i} className="lpb-item">
                  <ItemHead title={x.alt || `Logo ${i + 1}`} i={i} list={list} readOnly={readOnly} onChange={(logos) => set({ logos })} />
                  <ImageField label="Image" value={x.image} onChange={(v) => upd({ image: v }, 'i')} onUpload={onUpload} onPickImage={onPickImage} readOnly={readOnly} />
                  <input className="lpb-input" style={{ marginBottom: 6 }} placeholder="Company name (alt text)" disabled={readOnly} value={x.alt || ''} onChange={(e) => upd({ alt: e.target.value }, 'a')} />
                  <div className="lpb-row"><LinkField value={x.url} onChange={(url) => upd({ url }, 'u')} readOnly={readOnly} placeholder="Link (optional)" {...site} /></div>
                </div>
              );
            })}
            <button type="button" className="lpb-add" disabled={readOnly || (block.logos || []).length >= 12} onClick={() => set({ logos: [...(block.logos || []), { image: '', alt: '', url: '' }] })}>+ Add logo</button>
          </>
        )}

        {block.type === 'pricing' && (
          <>
            <Field label="Heading"><input className="lpb-input" disabled={readOnly} value={block.heading || ''} onChange={(e) => set({ heading: e.target.value }, 'heading')} /></Field>
            <CountField label="Columns" value={block.columns || 3} options={[2, 3, 4]} readOnly={readOnly} onChange={(columns) => set({ columns })} />
            <div className="lpb-field"><span>Plans</span></div>
            {(block.plans || []).map((p, i) => {
              const list = block.plans || [];
              const upd = (fields, key) => set({ plans: list.map((y, j) => (j === i ? { ...y, ...fields } : y)) }, key ? `pl${i}${key}` : null);
              return (
                <div key={i} className="lpb-item">
                  <ItemHead title={p.name || `Plan ${i + 1}`} i={i} list={list} readOnly={readOnly} onChange={(plans) => set({ plans })} />
                  <input className="lpb-input" style={{ marginBottom: 6 }} placeholder="Plan name" disabled={readOnly} value={p.name || ''} onChange={(e) => upd({ name: e.target.value }, 'n')} />
                  <div className="lpb-row" style={{ marginBottom: 6 }}>
                    <input className="lpb-input" placeholder="$19" disabled={readOnly} value={p.price || ''} onChange={(e) => upd({ price: e.target.value }, 'p')} />
                    <input className="lpb-input" placeholder="/mo" disabled={readOnly} value={p.period || ''} onChange={(e) => upd({ period: e.target.value }, 'e')} />
                  </div>
                  <input className="lpb-input" style={{ marginBottom: 6 }} placeholder="Short description" disabled={readOnly} value={p.description || ''} onChange={(e) => upd({ description: e.target.value }, 'd')} />
                  <textarea className="lpb-input" rows={4} style={{ marginBottom: 6 }} placeholder="One feature per line" disabled={readOnly} value={(p.features || []).join('\n')} onChange={(e) => upd({ features: e.target.value.split('\n').slice(0, 12) }, 'f')} />
                  <input className="lpb-input" style={{ marginBottom: 6 }} placeholder="Button label" disabled={readOnly} value={p.cta_label || ''} onChange={(e) => upd({ cta_label: e.target.value }, 'c')} />
                  <div className="lpb-row" style={{ marginBottom: 6 }}><LinkField value={p.cta_url} onChange={(cta_url) => upd({ cta_url }, 'cu')} readOnly={readOnly} {...site} /></div>
                  <label className="lpb-check"><input type="checkbox" disabled={readOnly} checked={!!p.featured} onChange={(e) => upd({ featured: e.target.checked })} />Highlight as most popular</label>
                </div>
              );
            })}
            <button type="button" className="lpb-add" disabled={readOnly || (block.plans || []).length >= 4} onClick={() => set({ plans: [...(block.plans || []), { name: '', price: '', period: '', description: '', features: [], cta_label: '', cta_url: '', featured: false }] })}>+ Add plan</button>
          </>
        )}

        {block.type === 'cta' && (
          <>
            <Field label="Heading"><input className="lpb-input" disabled={readOnly} value={block.heading || ''} onChange={(e) => set({ heading: e.target.value }, 'heading')} /></Field>
            <Field label="Supporting line"><textarea className="lpb-input" rows={2} disabled={readOnly} value={block.subheadline || ''} onChange={(e) => set({ subheadline: e.target.value }, 'sub')} /></Field>
            <Field label="Button label"><input className="lpb-input" disabled={readOnly} value={block.cta_label || ''} onChange={(e) => set({ cta_label: e.target.value }, 'cta')} /></Field>
            <div className="lpb-field"><span>Button URL</span><div className="lpb-row"><LinkField value={block.cta_url} onChange={(cta_url) => set({ cta_url }, 'ctaurl')} readOnly={readOnly} {...site} /></div></div>
            <Field label="Second button (optional)"><input className="lpb-input" disabled={readOnly} value={block.secondary_label || ''} placeholder="Leave blank to hide" onChange={(e) => set({ secondary_label: e.target.value }, 'sec')} /></Field>
            {block.secondary_label ? (
              <div className="lpb-field"><span>Second button URL</span><div className="lpb-row"><LinkField value={block.secondary_url} onChange={(secondary_url) => set({ secondary_url }, 'securl')} readOnly={readOnly} {...site} /></div></div>
            ) : null}
            <div className="lpb-field">
              <span>Align</span>
              <div className="lpb-seg">
                {['center', 'left'].map((a) => (
                  <button key={a} type="button" className={(block.align || 'center') === a ? 'is-on' : ''} disabled={readOnly} onClick={() => set({ align: a })}>{a === 'center' ? 'Center' : 'Left'}</button>
                ))}
              </div>
            </div>
            <p className="lpb-help">The band uses the page accent colour. Override it in the Design section below.</p>
          </>
        )}

        {block.type === 'gallery' && (
          <>
            <CountField label="Columns" value={block.columns || 3} options={[2, 3, 4, 5]} readOnly={readOnly} onChange={(columns) => set({ columns })} help="Phones show two per row." />
            <Field label={`Gap: ${block.gap ?? 12}px`}>
              <input type="range" min={0} max={40} step={2} disabled={readOnly} value={block.gap ?? 12} onChange={(e) => set({ gap: Number(e.target.value) }, 'gap')} />
            </Field>
            <div className="lpb-field"><span>Images</span></div>
            {(block.images || []).map((x, i) => {
              const list = block.images || [];
              const upd = (fields, key) => set({ images: list.map((y, j) => (j === i ? { ...y, ...fields } : y)) }, key ? `gi${i}${key}` : null);
              return (
                <div key={i} className="lpb-item">
                  <ItemHead title={`Image ${i + 1}`} i={i} list={list} readOnly={readOnly} onChange={(images) => set({ images })} />
                  <ImageField label="" value={x.image} onChange={(v) => upd({ image: v }, 'i')} onUpload={onUpload} onPickImage={onPickImage} readOnly={readOnly} />
                  <input className="lpb-input" placeholder="Alt text" disabled={readOnly} value={x.alt || ''} onChange={(e) => upd({ alt: e.target.value }, 'a')} />
                </div>
              );
            })}
            <button type="button" className="lpb-add" disabled={readOnly || (block.images || []).length >= 24} onClick={() => set({ images: [...(block.images || []), { image: '', alt: '' }] })}>+ Add image</button>
          </>
        )}

        {block.type === 'html' && <HtmlEditor block={block} set={set} readOnly={readOnly} />}

        {block.type === 'divider' && <p className="lpb-help" style={{ margin: 0 }}>A thin line that uses the page text colour. Nothing to configure.</p>}

        {block.type === 'spacer' && (
          <Field label={`Height: ${block.height || 40}px`}>
            <input type="range" min={8} max={240} step={4} disabled={readOnly} value={block.height || 40} onChange={(e) => set({ height: Number(e.target.value) }, 'height')} />
          </Field>
        )}

        {block.type === 'form' && (
          <>
            <div className="lpb-field"><span>Fields</span>
              <div className="lpb-help" style={{ marginTop: 0 }}>Email is always collected.</div>
            </div>
            {FORM_FIELDS.map(([key, label]) => (
              <label key={key} className="lpb-check">
                <input type="checkbox" disabled={readOnly} checked={!!fs[key]} onChange={(e) => patchForm({ [key]: e.target.checked })} />
                {label}
              </label>
            ))}
            <div style={{ height: 12 }} />
            <Field label="Button label"><input className="lpb-input" disabled={readOnly} value={fs.button_label || ''} placeholder="Subscribe" onChange={(e) => patchForm({ button_label: e.target.value }, 'label')} /></Field>
            <div className="lpb-field">
              <span>Button colour</span>
              <div className="lpb-row">
                <input className="lpb-color" type="color" disabled={readOnly} value={fs.button_color || page.styles?.accent || '#0f6b5c'} onChange={(e) => patchForm({ button_color: e.target.value }, 'color')} />
                <button type="button" className="lpb-btn-sm" disabled={readOnly || !fs.button_color} onClick={() => patchForm({ button_color: null })}>Use page accent</button>
              </div>
            </div>
            <Field
              label="GDPR consent text"
              help={requireGdpr
                ? 'Shown because this workspace requires GDPR consent. Leave blank to use the workspace text.'
                : 'Optional. Entering text adds a consent checkbox to the form.'}
            >
              <textarea className="lpb-input" rows={3} disabled={readOnly} value={fs.gdpr_consent_text || ''} placeholder={workspaceGdprText || 'I agree to receive emails and accept the privacy policy.'} onChange={(e) => patchForm({ gdpr_consent_text: e.target.value || null }, 'gdpr')} />
            </Field>
            <Field label="Privacy policy URL"><input className="lpb-input" type="url" disabled={readOnly} value={fs.privacy_policy_url || ''} placeholder={workspacePrivacyUrl || 'https://example.com/privacy'} onChange={(e) => patchForm({ privacy_policy_url: e.target.value.trim() || null }, 'privacy')} /></Field>
            <div className="lpb-field">
              <span>Apply tags on submit</span>
              {tags.length === 0 ? <span className="lpb-help">No tags yet.</span> : (
                <div className="lpb-tag-list">
                  {tags.map((tag) => {
                    const checked = (fs.tag_ids || []).includes(tag.id);
                    return (
                      <label key={tag.id} className="lpb-check" style={{ padding: '4px 6px', borderRadius: 4, background: checked ? '#f0f7ff' : 'transparent' }}>
                        <input type="checkbox" disabled={readOnly} checked={checked} onChange={(e) => { const ids = new Set(fs.tag_ids || []); if (e.target.checked) ids.add(tag.id); else ids.delete(tag.id); patchForm({ tag_ids: [...ids] }); }} />
                        <span className="lpb-tag-dot" style={{ background: tag.color || '#6366f1' }} />
                        <span className="lpb-layer__label" style={{ color: '#1d2129' }}>{tag.name}</span>
                      </label>
                    );
                  })}
                </div>
              )}
              <span className="lpb-help">Use Automations with these tags for post-signup emails.</span>
            </div>
          </>
        )}
      </div>
      <BlockStyleEditor block={block} readOnly={readOnly} device={device} setDevice={setDevice} onChange={(key, css, field) => set({ [key]: css }, field ? `${key}-${field}` : null)} />
    </>
  );
}
