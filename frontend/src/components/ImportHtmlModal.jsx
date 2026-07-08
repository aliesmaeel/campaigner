import React, { useState, useRef } from 'react';
import { FiX } from 'react-icons/fi';
import { importHtmlToEasyEmail } from '../email-editor/importHtml';

export default function ImportHtmlModal({
  open,
  onClose,
  onImport,
  subject = '',
  subTitle = '',
}) {
  const [html, setHtml] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);

  if (!open) return null;

  const handleClose = () => {
    if (loading) return;
    setError('');
    onClose();
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setHtml(String(reader.result || ''));
      setError('');
    };
    reader.onerror = () => setError('Failed to read the file.');
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleImport = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const template = importHtmlToEasyEmail(html, { subject, subTitle });
      setHtml('');
      onImport(template);
    } catch (err) {
      setError(err?.message || 'Import failed. Check your HTML and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="luxury-modal-overlay" style={{ zIndex: 1100 }} onClick={handleClose}>
      <div className="luxury-modal luxury-modal--wide" style={{ maxWidth: 720 }} onClick={(e) => e.stopPropagation()}>
        <div className="luxury-modal-header">
          <h3 className="luxury-modal-title">Import HTML</h3>
          <button type="button" className="luxury-modal-close" onClick={handleClose} disabled={loading}>
            <FiX />
          </button>
        </div>
        <form className="luxury-modal-form" onSubmit={handleImport}>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Paste email HTML or MJML below. Table-based emails are decomposed into editable
            sections, columns, and components in the visual editor. Complex Outlook-specific
            markup may not map perfectly.
          </p>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">HTML / MJML</label>
            <textarea
              className="luxury-modal-input"
              value={html}
              onChange={(e) => { setHtml(e.target.value); setError(''); }}
              placeholder={'<h1>Hello</h1>\n<p>Your email content…</p>'}
              rows={14}
              style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13, resize: 'vertical' }}
              autoFocus
              disabled={loading}
            />
          </div>
          <div style={{ marginBottom: 16 }}>
            <input
              ref={fileRef}
              type="file"
              accept=".html,.htm,.mjml,.txt,text/html,text/plain"
              onChange={handleFile}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => fileRef.current?.click()}
              disabled={loading}
            >
              Upload .html file
            </button>
          </div>
          {error && (
            <div className="import-error-msg" style={{ marginBottom: 12 }}>{error}</div>
          )}
          <div className="luxury-modal-actions">
            <button type="button" className="luxury-modal-cancel" onClick={handleClose} disabled={loading}>
              Cancel
            </button>
            <button type="submit" className="luxury-modal-submit" disabled={loading || !html.trim()}>
              {loading ? 'Converting…' : 'Import & open editor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
