import React, { useState } from 'react';
import { UI_ICONS } from './blockIcons';

function Section({ id, title, open, toggle, children }) {
  const isOpen = open[id] !== false;
  return (
    <>
      <button type="button" className={`lpb-section${isOpen ? '' : ' lpb-section--closed'}`} onClick={() => toggle(id)}>
        <span>{title}</span>{UI_ICONS.chevron}
      </button>
      {isOpen && <div className="lpb-section__body">{children}</div>}
    </>
  );
}

export default function PageSettings({ page, onPatch, pagesBaseUrl, readOnly }) {
  const [open, setOpen] = useState({});
  const toggle = (id) => setOpen((o) => ({ ...o, [id]: o[id] === false }));
  const styles = page.styles || {};
  const setStyle = (fields, key) => onPatch({ styles: { ...styles, ...fields } }, key ? `style:${key}` : null);
  const ty = page.thank_you || {};
  const setTy = (fields, key) => onPatch({ thank_you: { ...ty, ...fields } }, key ? `ty:${key}` : null);
  const seo = page.seo || {};
  const setSeo = (fields, key) => onPatch({ seo: { ...seo, ...fields } }, key ? `seo:${key}` : null);

  return (
    <>
      <Section id="general" title="Page" open={open} toggle={toggle}>
        <label className="lpb-field"><span>Name</span><input className="lpb-input" disabled={readOnly} value={page.name || ''} onChange={(e) => onPatch({ name: e.target.value }, 'name')} /></label>
        <label className="lpb-field">
          <span>Slug</span>
          <input className="lpb-input" disabled={readOnly} value={page.slug || ''} onChange={(e) => onPatch({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }, 'slug')} />
          {pagesBaseUrl ? <span className="lpb-help" style={{ wordBreak: 'break-all' }}>{pagesBaseUrl}/{page.slug || ''}</span> : null}
        </label>
      </Section>

      <Section id="styles" title="Styles" open={open} toggle={toggle}>
        {[['background', 'Background', '#f7f4ef'], ['text_color', 'Text colour', '#1a1a1a'], ['accent', 'Accent', '#0f6b5c']].map(([key, label, def]) => (
          <div key={key} className="lpb-field">
            <span>{label}</span>
            <div className="lpb-row">
              <input className="lpb-color" type="color" disabled={readOnly} value={styles[key] || def} onChange={(e) => setStyle({ [key]: e.target.value }, key)} />
              <input className="lpb-input" disabled={readOnly} value={styles[key] || def} onChange={(e) => setStyle({ [key]: e.target.value }, key)} />
            </div>
          </div>
        ))}
        <label className="lpb-field">
          <span>Font</span>
          <select className="lpb-input" disabled={readOnly} value={styles.font || 'Georgia, "Times New Roman", serif'} onChange={(e) => setStyle({ font: e.target.value })}>
            <option value='Georgia, "Times New Roman", serif'>Georgia (serif)</option>
            <option value="Inter, system-ui, -apple-system, 'Segoe UI', sans-serif">Inter / system sans</option>
            <option value="'Helvetica Neue', Helvetica, Arial, sans-serif">Helvetica / Arial</option>
            <option value="'Trebuchet MS', 'Lucida Grande', sans-serif">Trebuchet</option>
            <option value="'Courier New', Courier, monospace">Courier (mono)</option>
            <option value="Palatino, 'Book Antiqua', serif">Palatino</option>
            {styles.font && !['Georgia, "Times New Roman", serif', "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif", "'Helvetica Neue', Helvetica, Arial, sans-serif", "'Trebuchet MS', 'Lucida Grande', sans-serif", "'Courier New', Courier, monospace", "Palatino, 'Book Antiqua', serif"].includes(styles.font)
              ? <option value={styles.font}>{styles.font}</option> : null}
          </select>
        </label>
        <label className="lpb-field"><span>Content width (px)</span><input className="lpb-input" type="number" min={320} max={1440} disabled={readOnly} value={styles.max_width || 640} onChange={(e) => setStyle({ max_width: Math.min(1440, Number(e.target.value) || 640) }, 'width')} /><span className="lpb-help">Up to 1440px, the desktop canvas width. Full-width blocks like the header ignore this.</span></label>
      </Section>

      <Section id="thanks" title="After submit" open={open} toggle={toggle}>
        <div className="lpb-field">
          <span>Then</span>
          <div className="lpb-seg">
            <button type="button" className={(ty.mode || 'message') === 'message' ? 'is-on' : ''} disabled={readOnly} onClick={() => setTy({ mode: 'message' })}>Show message</button>
            <button type="button" className={ty.mode === 'redirect' ? 'is-on' : ''} disabled={readOnly} onClick={() => setTy({ mode: 'redirect' })}>Redirect</button>
          </div>
        </div>
        {ty.mode === 'redirect' ? (
          <label className="lpb-field"><span>Redirect URL</span><input className="lpb-input" disabled={readOnly} value={ty.redirect_url || ''} placeholder="https://…" onChange={(e) => setTy({ redirect_url: e.target.value || null }, 'url')} /></label>
        ) : (
          <label className="lpb-field"><span>Message</span><textarea className="lpb-input" rows={3} disabled={readOnly} value={ty.message || ''} onChange={(e) => setTy({ message: e.target.value }, 'msg')} /></label>
        )}
      </Section>

      <Section id="seo" title="SEO" open={open} toggle={toggle}>
        <label className="lpb-field"><span>Page title</span><input className="lpb-input" disabled={readOnly} value={seo.title || ''} onChange={(e) => setSeo({ title: e.target.value }, 'title')} /></label>
        <label className="lpb-field"><span>Meta description</span><textarea className="lpb-input" rows={3} disabled={readOnly} value={seo.description || ''} onChange={(e) => setSeo({ description: e.target.value }, 'desc')} /></label>
      </Section>
    </>
  );
}
