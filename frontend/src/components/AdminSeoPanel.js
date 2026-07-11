import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { FaEdit, FaImage, FaSync, FaTrash } from 'react-icons/fa';
import { API_BASE as API } from '../config';
import { useSeo } from '../context/SeoContext';
import KeywordTagsInput from './KeywordTagsInput';

const thStyle = { textAlign: 'left', padding: '10px 14px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700, color: 'var(--text-muted)' };
const tdStyle = { padding: '12px 14px', fontSize: 14, color: 'var(--text-primary)' };

const PAGE_LABELS = {
  '/': 'Homepage',
  '/email-campaigns': 'Email campaigns',
  '/demo': 'Demo',
  '/about': 'About',
  '/signup': 'Sign up',
  '/privacy-policy': 'Privacy policy',
  '/refund-policy': 'Refund policy',
  '/login': 'Login',
};

function OgImageField({ label, imageUrl, uploading, onUpload, onRemove, disabled }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 8 }}>{label}</div>
      {imageUrl && (
        <div style={{ marginBottom: 10 }}>
          <img
            src={imageUrl}
            alt=""
            style={{ maxWidth: 280, maxHeight: 160, borderRadius: 8, border: '1px solid var(--border)' }}
          />
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label className="btn btn--secondary btn--sm" style={{ cursor: disabled ? 'not-allowed' : 'pointer' }}>
          <FaImage /> {uploading ? 'Uploading…' : 'Upload image'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp"
            style={{ display: 'none' }}
            disabled={disabled || uploading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onUpload(file);
              e.target.value = '';
            }}
          />
        </label>
        {imageUrl && (
          <button type="button" className="btn btn--secondary btn--sm" onClick={onRemove} disabled={disabled || uploading}>
            <FaTrash /> Remove
          </button>
        )}
      </div>
    </div>
  );
}

function PageEditModal({ page, onClose, onSave, saving, onUpload, onRemoveImage, uploadingImage }) {
  const [form, setForm] = useState({
    title: page?.title || '',
    description: page?.description || '',
    keywords: page?.keywords || '',
    noindex: page?.noindex ?? false,
  });

  useEffect(() => {
    setForm({
      title: page?.title || '',
      description: page?.description || '',
      keywords: page?.keywords || '',
      noindex: page?.noindex ?? false,
    });
  }, [page]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  if (!page) return null;

  return (
    <div className="luxury-modal-overlay" style={{ zIndex: 1100 }} onClick={onClose}>
      <div
        className="luxury-modal luxury-modal--wide"
        style={{ maxWidth: 720 }}
        role="dialog"
        aria-labelledby="seo-page-title"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="luxury-modal-header">
          <div>
            <h3 id="seo-page-title" className="luxury-modal-title">
              {PAGE_LABELS[page.path] || page.path}
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>{page.path}</p>
          </div>
        </div>

        <div className="luxury-modal-form" style={{ paddingTop: 0 }}>
          <label className="luxury-modal-label">Title</label>
          <input
            className="luxury-modal-input"
            value={form.title}
            onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
            placeholder="Page title"
          />

          <label className="luxury-modal-label">Description</label>
          <textarea
            className="luxury-modal-input"
            rows={4}
            value={form.description}
            onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
            placeholder="Meta description"
          />

          <label className="luxury-modal-label">Keywords</label>
          <KeywordTagsInput
            value={form.keywords}
            onChange={(keywords) => setForm((prev) => ({ ...prev, keywords }))}
            placeholder="Add keyword and press Enter"
            disabled={saving}
          />

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.noindex}
              onChange={(e) => setForm((prev) => ({ ...prev, noindex: e.target.checked }))}
            />
            <span>Noindex (hide from search engines)</span>
          </label>

          <OgImageField
            label="Open Graph image (optional page override)"
            imageUrl={page.og_image_url}
            uploading={uploadingImage}
            disabled={saving}
            onUpload={(file) => onUpload(page.path, file)}
            onRemove={() => onRemoveImage(page.path)}
          />

          <div className="luxury-modal-actions">
            <button type="button" className="luxury-modal-cancel" onClick={onClose}>Cancel</button>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => onSave(page.path, form)} disabled={saving}>
              {saving ? 'Saving…' : 'Save page SEO'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminSeoPanel() {
  const { refresh: refreshPublicSeo } = useSeo();
  const [loading, setLoading] = useState(true);
  const [savingGlobal, setSavingGlobal] = useState(false);
  const [savingPage, setSavingPage] = useState(false);
  const [uploadingScope, setUploadingScope] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [globalForm, setGlobalForm] = useState({
    default_description: '',
    default_keywords: '',
    default_robots: 'index, follow',
    default_og_image_url: '',
  });
  const [pages, setPages] = useState([]);
  const [editPage, setEditPage] = useState(null);

  const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

  const fetchSeo = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await axios.get(`${API}/admin/seo`, auth());
      const global = response.data.global || {};
      setGlobalForm({
        default_description: global.default_description || '',
        default_keywords: global.default_keywords || '',
        default_robots: global.default_robots || 'index, follow',
        default_og_image_url: global.default_og_image_url || '',
      });
      setPages(response.data.pages || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load SEO settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSeo();
  }, [fetchSeo]);

  const saveGlobal = async () => {
    setSavingGlobal(true);
    setError('');
    setSuccess('');
    try {
      const response = await axios.put(`${API}/admin/seo/global`, {
        default_description: globalForm.default_description,
        default_keywords: globalForm.default_keywords,
        default_robots: globalForm.default_robots,
      }, auth());
      const global = response.data.global || {};
      setGlobalForm((prev) => ({
        ...prev,
        default_description: global.default_description || '',
        default_keywords: global.default_keywords || '',
        default_robots: global.default_robots || 'index, follow',
        default_og_image_url: global.default_og_image_url || prev.default_og_image_url,
      }));
      await refreshPublicSeo();
      setSuccess('Global SEO settings saved.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save global SEO settings');
    } finally {
      setSavingGlobal(false);
    }
  };

  const savePage = async (path, form) => {
    setSavingPage(true);
    setError('');
    setSuccess('');
    try {
      const response = await axios.put(`${API}/admin/seo/pages`, { path, ...form }, auth());
      const saved = response.data.page;
      setPages((prev) => prev.map((page) => (page.path === path ? { ...page, ...saved } : page)));
      setEditPage((prev) => (prev?.path === path ? { ...prev, ...saved } : prev));
      await refreshPublicSeo();
      setSuccess(`SEO saved for ${PAGE_LABELS[path] || path}.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save page SEO');
    } finally {
      setSavingPage(false);
    }
  };

  const uploadOgImage = async (scope, file, path = null) => {
    setUploadingScope(path || scope);
    setError('');
    setSuccess('');
    const formData = new FormData();
    formData.append('scope', scope);
    formData.append('file', file);
    if (path) formData.append('path', path);

    try {
      const response = await axios.post(`${API}/admin/seo/og-image`, formData, auth());

      if (scope === 'global') {
        setGlobalForm((prev) => ({
          ...prev,
          default_og_image_url: response.data.og_image_url,
        }));
      } else {
        setPages((prev) => prev.map((page) => (
          page.path === path
            ? { ...page, og_image_url: response.data.og_image_url, og_image_path: response.data.og_image_path }
            : page
        )));
        setEditPage((prev) => (
          prev?.path === path
            ? { ...prev, og_image_url: response.data.og_image_url, og_image_path: response.data.og_image_path }
            : prev
        ));
      }

      await refreshPublicSeo();
      setSuccess('OG image uploaded.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to upload OG image');
    } finally {
      setUploadingScope(null);
    }
  };

  const removeOgImage = async (scope, path = null) => {
    setUploadingScope(path || scope);
    setError('');
    setSuccess('');
    try {
      await axios.delete(`${API}/admin/seo/og-image`, {
        ...auth(),
        data: { scope, path },
      });

      if (scope === 'global') {
        await fetchSeo();
      } else {
        setPages((prev) => prev.map((page) => (
          page.path === path ? { ...page, og_image_url: null, og_image_path: null } : page
        )));
        setEditPage((prev) => (
          prev?.path === path ? { ...prev, og_image_url: null, og_image_path: null } : prev
        ));
      }

      await refreshPublicSeo();
      setSuccess('OG image removed.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to remove OG image');
    } finally {
      setUploadingScope(null);
    }
  };

  if (loading) {
    return <div className="data-surface" style={{ padding: 24 }}>Loading SEO settings…</div>;
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn--secondary btn--sm" onClick={fetchSeo} disabled={loading}>
          <FaSync /> Refresh
        </button>
      </div>

      {error && <div className="data-surface" style={{ padding: 16, color: 'var(--danger)' }}>{error}</div>}
      {success && <div className="data-surface" style={{ padding: 16, color: 'var(--success, #059669)' }}>{success}</div>}

      <div className="data-surface" style={{ padding: 20 }}>
        <h3 style={{ margin: '0 0 16px', fontSize: 18 }}>Global defaults</h3>
        <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--text-muted)' }}>
          Used when a page does not set its own value. Per-page SEO overrides these defaults — edit the Homepage row below to change keywords on <code>/</code>.
          Saving updates the static HTML served to crawlers and View Page Source (when a production build exists).
        </p>

        <label className="luxury-modal-label">Default description</label>
        <textarea
          className="luxury-modal-input"
          rows={4}
          value={globalForm.default_description}
          onChange={(e) => setGlobalForm((prev) => ({ ...prev, default_description: e.target.value }))}
        />

        <label className="luxury-modal-label">Default keywords</label>
        <KeywordTagsInput
          value={globalForm.default_keywords}
          onChange={(default_keywords) => setGlobalForm((prev) => ({ ...prev, default_keywords }))}
          placeholder="Add keyword and press Enter"
          disabled={savingGlobal}
        />

        <label className="luxury-modal-label">Default robots</label>
        <select
          className="luxury-modal-input"
          value={globalForm.default_robots}
          onChange={(e) => setGlobalForm((prev) => ({ ...prev, default_robots: e.target.value }))}
        >
          <option value="index, follow">index, follow</option>
          <option value="noindex, nofollow">noindex, nofollow</option>
        </select>

        <OgImageField
          label="Default Open Graph image"
          imageUrl={globalForm.default_og_image_url}
          uploading={uploadingScope === 'global'}
          disabled={savingGlobal}
          onUpload={(file) => uploadOgImage('global', file)}
          onRemove={() => removeOgImage('global')}
        />

        <button type="button" className="btn btn--primary btn--sm" onClick={saveGlobal} disabled={savingGlobal}>
          {savingGlobal ? 'Saving…' : 'Save global defaults'}
        </button>
      </div>

      <div className="data-surface" style={{ overflowX: 'auto' }}>
        <h3 style={{ margin: '0 0 16px', padding: '20px 20px 0', fontSize: 18 }}>Per-page SEO</h3>
        <table className="admin-table">
          <thead>
            <tr>
              <th style={thStyle}>Page</th>
              <th style={thStyle}>Title</th>
              <th style={thStyle}>Robots</th>
              <th style={thStyle}>OG image</th>
              <th style={thStyle}></th>
            </tr>
          </thead>
          <tbody>
            {pages.map((page) => (
              <tr key={page.path}>
                <td style={tdStyle}>
                  <div style={{ fontWeight: 600 }}>{PAGE_LABELS[page.path] || page.path}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{page.path}</div>
                </td>
                <td style={tdStyle}>{page.title || '—'}</td>
                <td style={tdStyle}>{page.noindex ? 'noindex' : 'index'}</td>
                <td style={tdStyle}>{page.og_image_url ? 'Custom' : 'Default'}</td>
                <td style={tdStyle}>
                  <button type="button" className="btn btn--secondary btn--sm" onClick={() => setEditPage(page)}>
                    <FaEdit /> Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editPage && (
        <PageEditModal
          page={editPage}
          onClose={() => setEditPage(null)}
          onSave={savePage}
          saving={savingPage}
          uploadingImage={uploadingScope === editPage.path}
          onUpload={(path, file) => uploadOgImage('page', file, path)}
          onRemoveImage={(path) => removeOgImage('page', path)}
        />
      )}
    </div>
  );
}
