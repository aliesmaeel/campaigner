import React, { useState, useEffect } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams } from 'react-router-dom';
import { FaPlus, FaEdit, FaTrash, FaCode, FaChevronDown, FaExchangeAlt } from 'react-icons/fa';
import { FiX } from 'react-icons/fi';
import Layout, { useDashboardChrome } from '../components/Layout';
import { isDemoMode } from '../utils/authToken';
import EasyEmailEditor from '../components/EasyEmailEditor';
import ImportHtmlModal from '../components/ImportHtmlModal';
import SavedTemplatePreview from '../components/SavedTemplatePreview';
import { TEMPLATES } from '../email-editor/emailStarters';
import { loadProTemplateManifest, loadProTemplateData, clearProTemplateCache } from '../email-editor/proTemplates';
import { exportEmailFromValues } from '../email-editor/emailExport';

const DEFAULT_SECTIONS_OPEN = {
  quickStart: true,
  professional: true,
  saved: true,
};

const SECTIONS_STORAGE_KEY = 'emailTemplates.sectionsOpen';

function loadSectionsOpen() {
  try {
    const raw = localStorage.getItem(SECTIONS_STORAGE_KEY);
    if (!raw) return DEFAULT_SECTIONS_OPEN;
    const parsed = JSON.parse(raw);
    return {
      quickStart: typeof parsed.quickStart === 'boolean' ? parsed.quickStart : DEFAULT_SECTIONS_OPEN.quickStart,
      professional: typeof parsed.professional === 'boolean' ? parsed.professional : DEFAULT_SECTIONS_OPEN.professional,
      saved: typeof parsed.saved === 'boolean' ? parsed.saved : DEFAULT_SECTIONS_OPEN.saved,
    };
  } catch {
    return DEFAULT_SECTIONS_OPEN;
  }
}

function CollapsibleTemplateSection({ title, subtitle, open, onToggle, headerExtra, children }) {
  return (
    <section className="template-section">
      <div className="template-section__header">
        <button
          type="button"
          className="template-section__toggle"
          onClick={onToggle}
          aria-expanded={open}
        >
          <FaChevronDown
            className={`template-section__chevron${open ? '' : ' template-section__chevron--closed'}`}
            aria-hidden
          />
          <span className="template-section__title">{title}</span>
        </button>
        {open && headerExtra}
      </div>
      {open && subtitle && <p className="template-section__subtitle">{subtitle}</p>}
      {open && <div className="template-section__body">{children}</div>}
    </section>
  );
}

export default function EmailTemplates() {
  const { workspaceId } = useParams();
  const demoMode = isDemoMode();
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedStarter, setSelectedStarter] = useState(null);
  const [selectedProId, setSelectedProId] = useState(null);

  const [editing, setEditing] = useState(null);
  const [editorHtml, setEditorHtml] = useState('');
  const [editorJson, setEditorJson] = useState('');
  const [saving, setSaving] = useState(false);

  const [showMetaModal, setShowMetaModal] = useState(false);
  const [pendingSave, setPendingSave] = useState(null);
  const [metaName, setMetaName] = useState('');
  const [metaDesc, setMetaDesc] = useState('');
  const [editorKey, setEditorKey] = useState(0);

  const [proTemplates, setProTemplates] = useState([]);
  const [proLoading, setProLoading] = useState(true);
  const [openingProId, setOpeningProId] = useState(null);
  const [proSearch, setProSearch] = useState('');
  const [importHtmlOpen, setImportHtmlOpen] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState(loadSectionsOpen);

  const [user, setUser] = useState(null);
  const [moveTemplate, setMoveTemplate] = useState(null);
  const [moveSource, setMoveSource] = useState(null); // 'saved' | 'pro'
  const [tenantWorkspaces, setTenantWorkspaces] = useState([]);
  const [tenantLoading, setTenantLoading] = useState(false);
  const [targetWorkspaceId, setTargetWorkspaceId] = useState('');
  const [moving, setMoving] = useState(false);
  useDashboardChrome(!!editing); // keep dashboard modal styling in full-screen editor mode

  const isSuperAdmin = Boolean(user?.is_super_admin) && !demoMode;

  useEffect(() => {
    localStorage.setItem(SECTIONS_STORAGE_KEY, JSON.stringify(sectionsOpen));
  }, [sectionsOpen]);

  const toggleSection = (key) => {
    setSectionsOpen((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  useEffect(() => { loadTemplates(); }, [workspaceId]);

  useEffect(() => {
    axios.get(`${API_BASE}/auth/me`, { headers: headers() })
      .then(r => setUser(r.data.user ?? r.data))
      .catch(() => setUser(null));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setProLoading(true);
    loadProTemplateManifest()
      .then((items) => { if (!cancelled) setProTemplates(items); })
      .catch(() => { if (!cancelled) setProTemplates([]); })
      .finally(() => { if (!cancelled) setProLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const filteredProTemplates = proSearch.trim()
    ? proTemplates.filter((t) => {
        const q = proSearch.trim().toLowerCase();
        return t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q);
      })
    : proTemplates;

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
    setSelectedProId(null);
    setPickerOpen(true);
  };

  const openEditorNew = async () => {
    if (selectedProId) {
      const meta = proTemplates.find((t) => t.id === selectedProId);
      if (!meta) return;
      setPickerOpen(false);
      await openProTemplate(meta);
      return;
    }
    if (!selectedStarter) return;
    const starter = TEMPLATES.find(t => t.id === selectedStarter);
    openEditorFromStarter(starter);
    setPickerOpen(false);
  };

  const openEditorFromStarter = (starter) => {
    setEditorKey(k => k + 1);
    setEditing({ id: null, name: '', description: '' });
    setEditorHtml('');
    setEditorJson(starter?.data ? JSON.stringify(starter.data) : '');
    setError(null);
  };

  const handleHtmlImport = (template) => {
    setImportHtmlOpen(false);
    setPickerOpen(false);
    openEditorFromStarter({ data: template });
  };

  const handleEditorHtmlImport = (template) => {
    setEditorKey(k => k + 1);
    setEditorHtml('');
    setEditorJson(JSON.stringify(template));
  };

  const openProTemplate = async (meta) => {
    setOpeningProId(meta.id);
    setError(null);
    try {
      const data = await loadProTemplateData(meta.id);
      openEditorFromStarter({
        data: {
          ...data,
          subject: data.subject || meta.name,
          subTitle: data.subTitle || meta.description || '',
        },
      });
    } catch {
      setError('Failed to load template design');
    } finally {
      setOpeningProId(null);
    }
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
      <div className="luxury-modal" onClick={e => e.stopPropagation()}>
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

  const openMoveModal = async (template, source = 'saved') => {
    setMoveTemplate(template);
    setMoveSource(source);
    setTargetWorkspaceId('');
    setError(null);
    setTenantLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/admin/workspaces`, { headers: headers() });
      setTenantWorkspaces(res.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load workspaces');
      setMoveTemplate(null);
      setMoveSource(null);
    } finally {
      setTenantLoading(false);
    }
  };

  const closeMoveModal = () => {
    if (moving) return;
    setMoveTemplate(null);
    setMoveSource(null);
    setTargetWorkspaceId('');
  };

  const confirmMoveTemplate = async () => {
    if (!moveTemplate || !targetWorkspaceId || !moveSource) return;
    const target = tenantWorkspaces.find(w => String(w.id) === String(targetWorkspaceId));
    const leaveNote = moveSource === 'pro'
      ? 'It will be removed from Professional templates for everyone.'
      : 'It will be removed from this workspace.';
    if (!window.confirm(
      `Move "${moveTemplate.name}" to "${target?.name || 'selected workspace'}"?\n\n${leaveNote}`
    )) return;

    setMoving(true);
    setError(null);
    try {
      if (moveSource === 'pro') {
        const data = await loadProTemplateData(moveTemplate.id);
        const values = {
          subject: data.subject || moveTemplate.name,
          subTitle: data.subTitle || moveTemplate.description || '',
          content: data.content,
        };
        const exported = exportEmailFromValues(values);
        await axios.post(
          `${API_BASE}/admin/pro-templates/move`,
          {
            pro_template_id: moveTemplate.id,
            target_workspace_id: Number(targetWorkspaceId),
            name: moveTemplate.name,
            description: moveTemplate.description || null,
            content_html: exported.html,
            content_json: JSON.parse(exported.json),
          },
          { headers: headers() }
        );
        clearProTemplateCache();
        setProTemplates(prev => prev.filter(t => t.id !== moveTemplate.id));
      } else {
        await axios.post(
          `${API_BASE}/workspaces/${workspaceId}/email-templates/${moveTemplate.id}/move`,
          { target_workspace_id: Number(targetWorkspaceId) },
          { headers: headers() }
        );
        setTemplates(prev => prev.filter(t => t.id !== moveTemplate.id));
      }
      setMoveTemplate(null);
      setMoveSource(null);
      setTargetWorkspaceId('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to move template');
    } finally {
      setMoving(false);
    }
  };

  if (editing) {
    return (
      <>
        <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#1a1a2e', display: 'flex', flexDirection: 'column' }}>
          {error && (
            <div className="import-error-msg" style={{ margin: '8px 16px 0' }}>{error}</div>
          )}
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <EasyEmailEditor
              key={editorKey}
              initialHtml={editorHtml}
              initialJson={editorJson}
              subject={editing?.name || ''}
              onSave={demoMode ? undefined : requestSave}
              saveLabel="Save template"
              workspaceId={workspaceId}
              onBack={() => setEditing(null)}
              backLabel="← Back to templates"
              toolbarTitle={editing.id ? (demoMode ? `Viewing: ${editing.name}` : `Editing: ${editing.name}`) : 'New template'}
              backDisabled={saving}
              onImportDesign={demoMode ? undefined : handleEditorHtmlImport}
              readOnly={demoMode}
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
        <div style={{ display: 'flex', gap: 8 }}>
          {!demoMode && (
            <>
              <button type="button" className="btn btn--secondary" onClick={() => setImportHtmlOpen(true)}>
                <FaCode style={{ marginRight: 6 }} /> Import HTML
              </button>
              <button type="button" className="btn btn--primary" data-tour="templates-new" onClick={openNewPicker}>
                <FaPlus style={{ marginRight: 6 }} /> New template
              </button>
            </>
          )}
        </div>
      </div>

      {error && <div className="import-error-msg" style={{ marginBottom: 16 }}>{error}</div>}

      <CollapsibleTemplateSection
        title="Quick start"
        open={sectionsOpen.quickStart}
        onToggle={() => toggleSection('quickStart')}
      >
        <div className="template-gallery">
          {TEMPLATES.map(t => (
            <div
              key={t.id}
              className="template-card"
              onClick={demoMode ? undefined : () => openEditorFromStarter(t)}
              role={demoMode ? undefined : 'button'}
              tabIndex={demoMode ? undefined : 0}
              onKeyDown={demoMode ? undefined : (e => e.key === 'Enter' && openEditorFromStarter(t))}
              style={demoMode ? { cursor: 'default', opacity: 0.85 } : undefined}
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
      </CollapsibleTemplateSection>

      <CollapsibleTemplateSection
        title={`Professional templates${proTemplates.length > 0 ? ` (${proTemplates.length})` : ''}`}
        subtitle={(
          <>
            Ready-made designs from{' '}
            <a href="https://github.com/Easy-Email-Pro/email-templates" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>
              Easy Email Pro
            </a>
          </>
        )}
        open={sectionsOpen.professional}
        onToggle={() => toggleSection('professional')}
        headerExtra={proTemplates.length > 6 ? (
          <input
            type="search"
            className="luxury-modal-input template-section__search"
            placeholder="Search templates…"
            value={proSearch}
            onChange={(e) => setProSearch(e.target.value)}
            onClick={(e) => e.stopPropagation()}
          />
        ) : null}
      >
        {proLoading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading professional templates…</p>
        ) : proTemplates.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            Professional templates unavailable. Run <code style={{ fontSize: 12 }}>npm run build:templates</code> in the frontend folder.
          </p>
        ) : filteredProTemplates.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No templates match your search.</p>
        ) : (
          <div className="template-gallery template-gallery--pro">
            {filteredProTemplates.map((t) => (
              <div
                key={t.id}
                className={`template-card${openingProId === t.id ? ' template-card--loading' : ''}`}
                onClick={demoMode ? undefined : () => !openingProId && openProTemplate(t)}
                role={demoMode ? undefined : 'button'}
                tabIndex={demoMode ? undefined : 0}
                onKeyDown={demoMode ? undefined : ((e) => e.key === 'Enter' && !openingProId && openProTemplate(t))}
                style={demoMode ? { cursor: 'default', opacity: 0.85 } : undefined}
              >
                <div className="template-card__preview template-card__preview--image">
                  <img src={t.thumbnail} alt="" loading="lazy" />
                </div>
                <div className="template-card__info">
                  <div className="template-card__name">{t.name}</div>
                  <div className="template-card__desc">{t.description}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, padding: '0 12px 12px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', flex: 1 }}>
                    {openingProId === t.id ? 'Opening…' : 'Click to customize & save'}
                  </span>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      title="Move to tenant"
                      onClick={(e) => { e.stopPropagation(); openMoveModal(t, 'pro'); }}
                    >
                      <FaExchangeAlt /> Move
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CollapsibleTemplateSection>

      <CollapsibleTemplateSection
        title={`My saved templates${templates.length > 0 ? ` (${templates.length})` : ''}`}
        open={sectionsOpen.saved}
        onToggle={() => toggleSection('saved')}
      >
        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading templates…</p>
        ) : templates.length === 0 ? (
          <div className="empty-state" style={{ padding: '32px 16px' }}>
            <p className="empty-state__text" style={{ margin: 0 }}>
              No saved templates yet. Pick a quick-start or professional template above, then save from the editor.
            </p>
          </div>
        ) : (
          <div className="template-gallery">
            {templates.map(t => (
              <div key={t.id} className="template-card" style={{ cursor: 'default' }}>
                <div
                  onClick={() => openEditorExisting(t)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => e.key === 'Enter' && openEditorExisting(t)}
                  style={{ cursor: 'pointer' }}
                >
                  <SavedTemplatePreview html={t.content_html} />
                </div>
                <div className="template-card__info" onClick={() => openEditorExisting(t)} style={{ cursor: 'pointer' }}>
                  <div className="template-card__name">{t.name}</div>
                  <div className="template-card__desc">{t.description || 'Custom template'}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, padding: '0 12px 12px', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn--secondary btn--sm" style={{ flex: 1 }} onClick={() => openEditorExisting(t)}>
                    <FaEdit /> {demoMode ? 'View design' : 'Edit design'}
                  </button>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      title="Move to tenant"
                      onClick={() => openMoveModal(t, 'saved')}
                    >
                      <FaExchangeAlt /> Move
                    </button>
                  )}
                  {!demoMode && (
                    <button type="button" className="row-action row-action--delete" title="Delete" onClick={() => deleteTemplate(t.id)}>
                      <FaTrash />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CollapsibleTemplateSection>

      {moveTemplate && (
        <div className="luxury-modal-overlay" style={{ zIndex: 1100 }} onClick={closeMoveModal}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Move to tenant</h3>
              <button type="button" className="luxury-modal-close" onClick={closeMoveModal} disabled={moving}>
                <FiX />
              </button>
            </div>
            <div className="luxury-modal-form">
              <p style={{ margin: '0 0 16px', color: 'var(--text-muted)', fontSize: 14, lineHeight: 1.5 }}>
                Move <strong>{moveTemplate.name}</strong> to another workspace.
                {moveSource === 'pro'
                  ? ' It will leave Professional templates for everyone.'
                  : ' It will leave this workspace.'}
              </p>
              {error && <div className="import-error-msg" style={{ marginBottom: 16 }}>{error}</div>}
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Target workspace (tenant)</label>
                <select
                  className="luxury-modal-input"
                  value={targetWorkspaceId}
                  onChange={e => setTargetWorkspaceId(e.target.value)}
                  disabled={tenantLoading || moving}
                  autoFocus
                >
                  <option value="">{tenantLoading ? 'Loading workspaces…' : 'Select tenant…'}</option>
                  {tenantWorkspaces
                    .filter(w => moveSource === 'pro' || String(w.id) !== String(workspaceId))
                    .map(w => (
                      <option key={w.id} value={String(w.id)}>
                        {w.name} — {w.owner?.email || 'no owner'}
                      </option>
                    ))}
                </select>
              </div>
              <div className="luxury-modal-actions">
                <button type="button" className="luxury-modal-cancel" onClick={closeMoveModal} disabled={moving}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="luxury-modal-submit"
                  disabled={moving || !targetWorkspaceId || tenantLoading}
                  onClick={confirmMoveTemplate}
                >
                  {moving ? 'Moving…' : 'Move template'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {pickerOpen && (
        <div className="luxury-modal-overlay" onClick={() => setPickerOpen(false)}>
          <div className="luxury-modal luxury-modal--wide" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Choose a starting design</h3>
              <button type="button" className="luxury-modal-close" onClick={() => setPickerOpen(false)}><FiX /></button>
            </div>
            <div className="template-picker-section">
              <p className="template-picker-section__label">Import</p>
              <button
                type="button"
                className="btn btn--secondary"
                style={{ margin: '0 4px 8px' }}
                onClick={() => { setPickerOpen(false); setImportHtmlOpen(true); }}
              >
                <FaCode style={{ marginRight: 6 }} /> Import HTML / MJML
              </button>
            </div>
            <div className="template-picker-section">
              <p className="template-picker-section__label">Quick start</p>
              <div className="template-gallery" style={{ padding: '0 4px 8px' }}>
                {TEMPLATES.map(t => (
                  <div
                    key={t.id}
                    className={`template-card${selectedStarter === t.id ? ' template-card--selected' : ''}`}
                    onClick={() => { setSelectedStarter(t.id); setSelectedProId(null); }}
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
            </div>
            {proTemplates.length > 0 && (
              <div className="template-picker-section">
                <p className="template-picker-section__label">Professional templates</p>
                <div className="template-gallery template-gallery--pro template-gallery--picker">
                  {proTemplates.map(t => (
                    <div
                      key={t.id}
                      className={`template-card${selectedProId === t.id ? ' template-card--selected' : ''}`}
                      onClick={() => { setSelectedProId(t.id); setSelectedStarter(null); }}
                    >
                      <div className="template-card__preview template-card__preview--image">
                        <img src={t.thumbnail} alt="" loading="lazy" />
                      </div>
                      <div className="template-card__info">
                        <div className="template-card__name">{t.name}</div>
                      </div>
                      {selectedProId === t.id && <div className="template-card__check">✓</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="luxury-modal-actions">
              <button type="button" className="luxury-modal-cancel" onClick={() => setPickerOpen(false)}>Cancel</button>
              <button
                type="button"
                className="luxury-modal-submit"
                disabled={!selectedStarter && !selectedProId}
                onClick={openEditorNew}
              >
                Open editor →
              </button>
            </div>
          </div>
        </div>
      )}

      {metaModal}

      <ImportHtmlModal
        open={importHtmlOpen}
        onClose={() => setImportHtmlOpen(false)}
        onImport={handleHtmlImport}
      />
    </Layout>
  );
}
