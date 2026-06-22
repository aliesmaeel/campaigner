import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiMonitor, FiSmartphone, FiX } from 'react-icons/fi';
import { renderTemplatePreviewHtml } from '../email-editor/templatePreview';
import { loadProTemplateData } from '../email-editor/proTemplates';
import './DesignPreviewModal.css';

export default function DesignPreviewModal({ design, onClose }) {
  const [view, setView] = useState('desktop');
  const [html, setHtml] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  useEffect(() => {
    if (!design) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setHtml('');

    loadProTemplateData(design.id)
      .then(async (data) => {
        const rendered = await renderTemplatePreviewHtml(data);
        if (!cancelled) setHtml(rendered);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load this design preview.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [design]);

  if (!design) return null;

  return (
    <div className="design-preview-overlay" onClick={onClose} role="presentation">
      <div
        className="design-preview-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="design-preview-title"
      >
        <header className="design-preview-modal__header">
          <div className="design-preview-modal__title-wrap">
            <h2 id="design-preview-title" className="design-preview-modal__title">{design.name}</h2>
            <p className="design-preview-modal__subtitle">Preview only — sign up to customize and send</p>
          </div>
          <div className="design-preview-modal__view-toggle" role="tablist" aria-label="Preview device">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'desktop'}
              className={`design-preview-modal__view-btn${view === 'desktop' ? ' design-preview-modal__view-btn--active' : ''}`}
              onClick={() => setView('desktop')}
            >
              <FiMonitor aria-hidden /> Desktop
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'mobile'}
              className={`design-preview-modal__view-btn${view === 'mobile' ? ' design-preview-modal__view-btn--active' : ''}`}
              onClick={() => setView('mobile')}
            >
              <FiSmartphone aria-hidden /> Mobile
            </button>
          </div>
          <button type="button" className="design-preview-modal__close" onClick={onClose} aria-label="Close preview">
            <FiX />
          </button>
        </header>

        <div className="design-preview-modal__body">
          {loading && (
            <div className="design-preview-modal__state">Loading preview…</div>
          )}
          {error && (
            <div className="design-preview-modal__state design-preview-modal__state--error">{error}</div>
          )}
          {!loading && !error && html && (
            <div className={`design-preview-stage design-preview-stage--${view}`}>
              {view === 'mobile' && (
                <div className="design-preview-phone" aria-hidden>
                  <div className="design-preview-phone__notch" />
                </div>
              )}
              {view === 'desktop' && (
                <div className="design-preview-browser" aria-hidden>
                  <div className="design-preview-browser__bar">
                    <span /><span /><span />
                  </div>
                </div>
              )}
              <div className={`design-preview-frame design-preview-frame--${view}`}>
                <iframe
                  title={`${design.name} email preview`}
                  srcDoc={html}
                  sandbox=""
                  className="design-preview-frame__iframe"
                />
              </div>
            </div>
          )}
        </div>

        <footer className="design-preview-modal__footer">
          <p className="design-preview-modal__footer-text">
            Start from this design in the drag-and-drop editor after you create an account.
          </p>
          <Link to="/signup" className="design-preview-modal__cta" onClick={onClose}>
            Get started free
          </Link>
        </footer>
      </div>
    </div>
  );
}
