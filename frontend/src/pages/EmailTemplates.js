import React, { useState, useEffect } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams } from 'react-router-dom';
import { FaPlus, FaEdit, FaTrash, FaPaintBrush } from 'react-icons/fa';
import { FiX } from 'react-icons/fi';
import Layout from '../components/Layout';
import { TEMPLATES, EmailEditor } from './CampaignEditor';

export default function EmailTemplates() {
  const { workspaceId } = useParams();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedStarter, setSelectedStarter] = useState(null);

  const [editing, setEditing] = useState(null);
  const [editorHtml, setEditorHtml] = useState('');
  const [editorJson, setEditorJson] = useState('');
  const [saving, setSaving] = useState(false);

  const [showMetaModal, setShowMetaModal] = useState(false);
  const [pendingSave, setPendingSave] = useState(null);
  const [metaName, setMetaName] = useState('');
  const [metaDesc, setMetaDesc] = useState('');
  const [editorKey, setEditorKey] = useState(0);

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  useEffect(() => { loadTemplates(); }, [workspaceId]);

  const loadTemplates = async () => {
    setLoading(true);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/email-templates`,
        { headers: headers() }
      );
      setTemplates(res.data);
    } catch {
      setError('Failed to load templates');
    } finally {
      setLoading(false);
    }
  };

  const openNewPicker = () => {
    setSelectedStarter(null);
    setPickerOpen(true);
  };

  const openEditorNew = () => {
    if (!selectedStarter) return;
    const starter = TEMPLATES.find(t => t.id === selectedStarter);
    openEditorFromStarter(starter);
    setPickerOpen(false);
  };

  const openEditorFromStarter = (starter) => {
    setEditorKey(k => k + 1);
    setEditing({ id: null, name: '', description: '' });
    setEditorHtml(starter?.html || '');
    setEditorJson('');
    setError(null);
  };

  const openEditorExisting = async (t) => {
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/email-templates/${t.id}`,
        { headers: headers() }
      );
      const full = res.data;
      setEditorKey(k => k + 1);
      setEditing({ id: full.id, name: full.name, description: full.description || '' });
      setEditorHtml(full.content_html || '');
      setEditorJson(full.content_json ? JSON.stringify(full.content_json) : '');
    } catch {
      setError('Failed to load template');
    }
  };

  const requestSave = (data) => {
    if (editing?.id) {
      persistTemplate(data, editing.name, editing.description, { exitAfter: false });
      return;
    }
    setPendingSave(data);
    setMetaName('');
    setMetaDesc('');
    setShowMetaModal(true);
  };

  const persistTemplate = async (data, name, description, { exitAfter = false } = {}) => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name,
        description: description || null,
        content_html: data.html,
        content_json: JSON.parse(data.json),
      };
      let saved;
      if (editing?.id) {
        const res = await axios.put(
          `${API_BASE}/workspaces/${workspaceId}/email-templates/${editing.id}`,
          payload,
          { headers: headers() }
        );
        saved = res.data;
      } else {
        const res = await axios.post(
          `${API_BASE}/workspaces/${workspaceId}/email-templates`,
          payload,
          { headers: headers() }
        );
        saved = res.data;
      }
      setShowMetaModal(false);
      setPendingSave(null);
      loadTemplates();
      if (exitAfter) {
        setEditing(null);
      } else {
        setEditing({
          id: saved.id,
          name: saved.name,
          description: saved.description || '',
        });
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save template');
    } finally {
      setSaving(false);
    }
  };

  const confirmCreateMeta = (exitAfter) => {
    if (!pendingSave || !metaName.trim()) return;
    persistTemplate(pendingSave, metaName.trim(), metaDesc.trim(), { exitAfter });
  };

  const metaModal = showMetaModal && (
    <div className="luxury-modal-overlay" style={{ zIndex: 1100 }} onClick={() => !saving && setShowMetaModal(false)}>
      <div className="luxury-modal" style={{ maxWidth: 600 }} onClick={e => e.stopPropagation()}>
        <div className="luxury-modal-header">
          <h3 className="luxury-modal-title">Save template</h3>
          <button type="button" className="luxury-modal-close" onClick={() => !saving && setShowMetaModal(false)}><FiX /></button>
        </div>
        <form
          className="luxury-modal-form"
          onSubmit={e => { e.preventDefault(); confirmCreateMeta(false); }}
        >
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Template name *</label>
            <input className="luxury-modal-input" value={metaName} onChange={e => setMetaName(e.target.value)} required autoFocus />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Description</label>
            <input className="luxury-modal-input" value={metaDesc} onChange={e => setMetaDesc(e.target.value)} />
          </div>
          <div className="luxury-modal-actions" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="luxury-modal-cancel" onClick={() => setShowMetaModal(false)} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="luxury-modal-submit" disabled={saving || !metaName.trim()}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              className="luxury-modal-submit"
              disabled={saving || !metaName.trim()}
              onClick={() => confirmCreateMeta(true)}
            >
              {saving ? 'Saving…' : 'Save and Back'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  const deleteTemplate = async (id) => {
    if (!window.confirm('Delete this template?')) return;
    try {
      await axios.delete(
        `${API_BASE}/workspaces/${workspaceId}/email-templates/${id}`,
        { headers: headers() }
      );
      loadTemplates();
    } catch {
      setError('Failed to delete template');
    }
  };

  if (editing) {
    return (
      <>
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#1a1a2e', display: 'flex', flexDirection: 'column' }}>
          <div className="gjs-topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => setEditing(null)} disabled={saving}>
                ← Back to templates
              </button>
              <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>
                {editing.id ? `Editing: ${editing.name}` : 'New template'}
              </span>
            </div>
          </div>
          {error && (
            <div className="import-error-msg" style={{ margin: '8px 16px 0' }}>{error}</div>
          )}
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <EmailEditor
              key={editorKey}
              initialHtml={editorHtml}
              initialJson={editorJson}
              onSave={requestSave}
              saveLabel="Save template"
              workspaceId={workspaceId}
            />
          </div>
        </div>
        {metaModal}
      </>
    );
  }

  return (
    <Layout title="Email templates">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 14 }}>
            Design reusable email layouts for your campaigns.
          </p>
        </div>
        <button type="button" className="btn btn--primary" data-tour="templates-new" onClick={openNewPicker}>
          <FaPlus style={{ marginRight: 6 }} /> New template
        </button>
      </div>

      {error && <div className="import-error-msg" style={{ marginBottom: 16 }}>{error}</div>}

      <section style={{ marginBottom: 32 }}>
        <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
          Default templates
        </p>
        <div className="template-gallery">
          {TEMPLATES.map(t => (
            <div
              key={t.id}
              className="template-card"
              onClick={() => openEditorFromStarter(t)}
              role="button"
              tabIndex={0}
              onKeyDown={e => e.key === 'Enter' && openEditorFromStarter(t)}
            >
              <div className="template-card__preview" style={{ background: t.color + '22', borderBottom: `3px solid ${t.color}` }}>
                <div style={{ width: 40, height: 40, borderRadius: 8, background: t.color, margin: '0 auto 8px' }} />
                <div style={{ height: 6, background: t.color + '88', borderRadius: 3, marginBottom: 6 }} />
                <div style={{ height: 4, background: t.color + '44', borderRadius: 3, width: '70%', margin: '0 auto' }} />
              </div>
              <div className="template-card__info">
                <div className="template-card__name">{t.name}</div>
                <div className="template-card__desc">{t.description}</div>
              </div>
              <div style={{ padding: '0 12px 12px' }}>
                <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                  Built-in · click to customize & save
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
          My saved templates{templates.length > 0 ? ` (${templates.length})` : ''}
        </p>
        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading templates…</p>
        ) : templates.length === 0 ? (
          <div className="empty-state" style={{ padding: '32px 16px' }}>
            <p className="empty-state__text" style={{ margin: 0 }}>
              No saved templates yet. Pick a default template above or use New template, then save from the editor.
            </p>
          </div>
        ) : (
          <div className="template-gallery">
            {templates.map(t => (
              <div key={t.id} className="template-card" style={{ cursor: 'default' }}>
                <div
                  className="template-card__preview"
                  style={{ background: 'rgba(37,99,235,0.08)', borderBottom: '3px solid var(--accent)', minHeight: 80, cursor: 'pointer' }}
                  onClick={() => openEditorExisting(t)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => e.key === 'Enter' && openEditorExisting(t)}
                >
                  <FaPaintBrush style={{ fontSize: 28, color: 'var(--accent)', opacity: 0.7 }} />
                </div>
                <div className="template-card__info" onClick={() => openEditorExisting(t)} style={{ cursor: 'pointer' }}>
                  <div className="template-card__name">{t.name}</div>
                  <div className="template-card__desc">{t.description || 'Custom template'}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, padding: '0 12px 12px' }}>
                  <button type="button" className="btn btn--secondary btn--sm" style={{ flex: 1 }} onClick={() => openEditorExisting(t)}>
                    <FaEdit /> Edit design
                  </button>
                  <button type="button" className="row-action row-action--delete" title="Delete" onClick={() => deleteTemplate(t.id)}>
                    <FaTrash />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {pickerOpen && (
        <div className="luxury-modal-overlay" onClick={() => setPickerOpen(false)}>
          <div className="luxury-modal" style={{ maxWidth: 720 }} onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Choose a starting design</h3>
              <button type="button" className="luxury-modal-close" onClick={() => setPickerOpen(false)}><FiX /></button>
            </div>
            <div className="template-gallery" style={{ padding: '0 4px 16px' }}>
              {TEMPLATES.map(t => (
                <div
                  key={t.id}
                  className={`template-card${selectedStarter === t.id ? ' template-card--selected' : ''}`}
                  onClick={() => setSelectedStarter(t.id)}
                >
                  <div className="template-card__preview" style={{ background: t.color + '22', borderBottom: `3px solid ${t.color}` }}>
                    <div style={{ width: 40, height: 40, borderRadius: 8, background: t.color, margin: '0 auto 8px' }} />
                  </div>
                  <div className="template-card__info">
                    <div className="template-card__name">{t.name}</div>
                    <div className="template-card__desc">{t.description}</div>
                  </div>
                  {selectedStarter === t.id && <div className="template-card__check">✓</div>}
                </div>
              ))}
            </div>
            <div className="luxury-modal-actions">
              <button type="button" className="luxury-modal-cancel" onClick={() => setPickerOpen(false)}>Cancel</button>
              <button type="button" className="luxury-modal-submit" disabled={!selectedStarter} onClick={openEditorNew}>
                Open editor →
              </button>
            </div>
          </div>
        </div>
      )}

      {metaModal}
    </Layout>
  );
}
