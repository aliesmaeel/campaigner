import React, { useEffect, useMemo, useRef, useState } from 'react';
import { compileMjml, htmlToBlocks, looksLikeMjml, MAX_BLOCKS } from './htmlImport';

/**
 * Paste or upload a page and turn it into builder blocks. MJML is compiled to
 * HTML first. The conversion is previewed before anything is applied, so the
 * author can see what the page will be made of — and what it could not keep.
 */
export default function ImportPageHtmlModal({ open, currentCount = 0, onClose, onImport }) {
  const [source, setSource] = useState('');
  const [mode, setMode] = useState('replace');
  const [error, setError] = useState('');
  // MJML compiles asynchronously, so the markup blocks are built from lags behind the textarea.
  const [compiled, setCompiled] = useState({ html: '', warnings: [], pending: false });
  const fileRef = useRef(null);

  const mjml = looksLikeMjml(source);

  useEffect(() => {
    if (!mjml) { setCompiled({ html: source, warnings: [], pending: false }); return undefined; }
    let live = true;
    setCompiled((c) => ({ ...c, pending: true }));
    compileMjml(source)
      .then((out) => { if (live) setCompiled({ ...out, pending: false }); })
      .catch((e) => {
        if (live) {
          setCompiled({ html: '', warnings: [], pending: false });
          setError(e?.message || 'That MJML could not be compiled.');
        }
      });
    return () => { live = false; };
  }, [source, mjml]);

  const html = compiled.html;

  const result = useMemo(() => {
    if (!html.trim()) return null;
    try {
      return htmlToBlocks(html);
    } catch {
      return { blocks: [], counts: {}, notes: [], failed: true };
    }
  }, [html]);

  if (!open) return null;

  const produced = result?.blocks?.length || 0;
  const total = produced + (mode === 'append' ? currentCount : 0);
  const tooMany = total > MAX_BLOCKS;

  const close = () => { setSource(''); setError(''); onClose(); };

  const readFile = (file) => {
    const reader = new FileReader();
    reader.onload = () => { setSource(String(reader.result || '')); setError(''); };
    reader.onerror = () => setError('Could not read that file.');
    reader.readAsText(file);
  };

  const submit = (e) => {
    e.preventDefault();
    if (!produced || tooMany) return;
    onImport(result.blocks, mode);
    setSource('');
    setError('');
  };

  return (
    <div className="luxury-modal-overlay" style={{ zIndex: 1100 }} onClick={close}>
      <div className="luxury-modal luxury-modal--wide" onClick={(e) => e.stopPropagation()}>
        <div className="luxury-modal-header">
          <h3 className="luxury-modal-title">Import HTML</h3>
          <button type="button" className="luxury-modal-close" onClick={close}>×</button>
        </div>
        <form className="luxury-modal-form" onSubmit={submit}>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Paste a page, or upload an .html or .mjml file — MJML is compiled to HTML first.
            Sections that map cleanly become editable blocks; anything else is kept as an HTML
            block with its original markup and styles. Scripts are never kept — pages cannot run them.
          </p>

          <div className="luxury-modal-field">
            <label className="luxury-modal-label" htmlFor="lpb-import-html">
              HTML or MJML{mjml ? ' · MJML detected' : ''}
            </label>
            <textarea
              id="lpb-import-html"
              className="luxury-modal-input"
              value={source}
              onChange={(e) => { setSource(e.target.value); setError(''); }}
              placeholder={'<section>\n  <h1>Your headline</h1>\n  <p>Supporting copy…</p>\n</section>'}
              rows={12}
              style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13, resize: 'vertical' }}
              spellCheck={false}
              autoFocus
            />
          </div>

          <div style={{ marginBottom: 16 }}>
            <input
              ref={fileRef}
              type="file"
              accept=".html,.htm,.mjml,text/html"
              style={{ display: 'none' }}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) readFile(f); }}
            />
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => fileRef.current?.click()}>Upload .html or .mjml file</button>
          </div>

          <div className="luxury-modal-field">
            <span className="luxury-modal-label">Where it goes</span>
            <label className="lpb-check">
              <input type="radio" name="lpb-import-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
              Replace the page — the {currentCount} block{currentCount === 1 ? '' : 's'} on it now are removed
            </label>
            <label className="lpb-check">
              <input type="radio" name="lpb-import-mode" checked={mode === 'append'} onChange={() => setMode('append')} />
              Add to the end of the page
            </label>
          </div>

          {compiled.pending && <div className="lpb-import__report">Compiling MJML…</div>}

          {result && !result.failed && produced > 0 && (
            <div className="lpb-import__report">
              <strong>{produced} block{produced === 1 ? '' : 's'}</strong>
              {mjml ? <span className="lpb-import__chip" style={{ marginLeft: 8 }}>compiled from MJML</span> : null}
              <div className="lpb-import__counts">
                {Object.entries(result.counts).sort((a, b) => b[1] - a[1]).map(([type, n]) => (
                  <span key={type} className="lpb-import__chip">{n} × {type}</span>
                ))}
              </div>
              {compiled.warnings.slice(0, 3).map((w) => <p key={w} className="lpb-import__note">MJML: {w}</p>)}
              {result.notes.map((note) => <p key={note} className="lpb-import__note">{note}</p>)}
            </div>
          )}

          {result && !result.failed && produced === 0 && !compiled.pending && html.trim() && (
            <div className="import-error-msg" style={{ marginBottom: 12 }}>Nothing to import — that markup has no visible content.</div>
          )}
          {result?.failed && <div className="import-error-msg" style={{ marginBottom: 12 }}>That markup could not be parsed.</div>}
          {tooMany && (
            <div className="import-error-msg" style={{ marginBottom: 12 }}>
              That would put {total} blocks on the page; the limit is {MAX_BLOCKS}. Replace the page instead of adding to it, or import less at a time.
            </div>
          )}
          {error && <div className="import-error-msg" style={{ marginBottom: 12 }}>{error}</div>}

          <div className="luxury-modal-actions">
            <button type="button" className="luxury-modal-cancel" onClick={close}>Cancel</button>
            <button type="submit" className="luxury-modal-submit" disabled={!produced || tooMany || compiled.pending}>
              {compiled.pending ? 'Compiling…' : (mode === 'replace' ? 'Replace page' : 'Add blocks')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
