import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiEye } from 'react-icons/fi';
import { loadProTemplateManifest } from '../email-editor/proTemplates';
import { FEATURED_DESIGN_IDS } from '../email-editor/templatePreview';
import DesignPreviewModal from './DesignPreviewModal';
import './DesignShowcase.css';

export default function DesignShowcase({ limit, columns } = {}) {
  const [designs, setDesigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    let cancelled = false;
    loadProTemplateManifest()
      .then((items) => {
        if (cancelled) return;
        const featured = FEATURED_DESIGN_IDS
          .map((id) => items.find((t) => t.id === id))
          .filter(Boolean);
        const pool = featured.length > 0 ? featured : items.slice(0, 8);
        setDesigns(typeof limit === 'number' ? pool.slice(0, limit) : pool);
      })
      .catch(() => {
        if (!cancelled) setDesigns([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [limit]);

  const countLabel = useMemo(() => {
    if (!designs.length) return '';
    return `${designs.length} professional layout${designs.length === 1 ? '' : 's'}`;
  }, [designs.length]);

  return (
    <section id="designs" className="design-showcase">
      <div className="design-showcase__inner">
        <span className="design-showcase__eyebrow">Template gallery</span>
        <h2 className="design-showcase__title">Beautiful designs, ready to send</h2>
        <p className="design-showcase__lead">
          Browse professional email layouts built for real campaigns. Preview exactly how they look
          on desktop and mobile — no account needed.
        </p>

        {loading ? (
          <p className="design-showcase__loading">Loading designs…</p>
        ) : designs.length === 0 ? (
          <p className="design-showcase__loading">Design gallery coming soon.</p>
        ) : (
          <>
            <p className="design-showcase__count">{countLabel}</p>
            <div className={`design-showcase__grid${columns === 3 ? ' design-showcase__grid--cols-3' : ''}`}>
              {designs.map((design) => (
                <article key={design.id} className="design-showcase__card">
                  <button
                    type="button"
                    className="design-showcase__thumb-btn"
                    onClick={() => setPreview(design)}
                    aria-label={`Preview ${design.name}`}
                  >
                    <img
                      src={design.thumbnail}
                      alt=""
                      className="design-showcase__thumb"
                      loading="lazy"
                    />
                    <span className="design-showcase__overlay">
                      <FiEye aria-hidden />
                      Preview design
                    </span>
                  </button>
                  <div className="design-showcase__meta">
                    <h3 className="design-showcase__name">{design.name}</h3>
                    <button
                      type="button"
                      className="design-showcase__link"
                      onClick={() => setPreview(design)}
                    >
                      View desktop & mobile →
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        <div className="design-showcase__cta-row">
          <Link to="/signup" className="design-showcase__cta-primary">
            Customize a template free
          </Link>
          <Link to="/demo" className="design-showcase__cta-ghost">
            Explore the app demo
          </Link>
        </div>
      </div>

      {preview && (
        <DesignPreviewModal design={preview} onClose={() => setPreview(null)} />
      )}
    </section>
  );
}
