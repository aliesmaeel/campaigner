import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import {
  FaArrowDown, FaArrowUp, FaPlus, FaSave, FaTrash, FaEye, FaEyeSlash,
} from 'react-icons/fa';
import Layout from '../components/Layout';
import LandingPagePreview, { newBlock } from '../components/LandingPagePreview';
import WorkspaceSelect from '../components/WorkspaceSelect';
import { API_BASE } from '../config';
import { isDemoMode } from '../utils/authToken';

const TABS = [
  { id: 'blocks', label: 'Blocks' },
  { id: 'form', label: 'Form' },
  { id: 'styles', label: 'Styles' },
  { id: 'thank_you', label: 'Thank you' },
  { id: 'seo', label: 'SEO' },
];

const BLOCK_TYPES = [
  { type: 'hero', label: 'Hero' },
  { type: 'text', label: 'Text' },
  { type: 'image', label: 'Image' },
  { type: 'form', label: 'Form' },
  { type: 'button', label: 'Button' },
];

export default function LandingPageEditor() {
  const { workspaceId, pageId } = useParams();
  const navigate = useNavigate();
  const demoMode = isDemoMode();

  const [page, setPage] = useState(null);
  const [tags, setTags] = useState([]);
  const [pagesBaseUrl, setPagesBaseUrl] = useState('');
  const [requireGdpr, setRequireGdpr] = useState(false);
  const [workspaceGdprText, setWorkspaceGdprText] = useState('');
  const [workspacePrivacyUrl, setWorkspacePrivacyUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState('blocks');
  const [selectedBlockId, setSelectedBlockId] = useState(null);
  const [dirty, setDirty] = useState(false);

  const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });

  const selectedBlock = useMemo(
    () => (page?.blocks || []).find((b) => b.id === selectedBlockId) || null,
    [page, selectedBlockId],
  );

  const pagePublicUrl = useMemo(() => {
    if (page?.public_url) return page.public_url;
    if (pagesBaseUrl && page?.slug) return `${pagesBaseUrl}/${page.slug}`;
    return '';
  }, [page, pagesBaseUrl]);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [pageRes, tagsRes, gdprRes] = await Promise.all([
        axios.get(`${API_BASE}/workspaces/${workspaceId}/landing-pages/${pageId}`, { headers: headers() }),
        axios.get(`${API_BASE}/workspaces/${workspaceId}/tags`, { headers: headers() }).catch(() => ({ data: [] })),
        axios.get(`${API_BASE}/workspaces/${workspaceId}/gdpr/settings`, { headers: headers() }).catch(() => ({ data: null })),
      ]);
      setPage(pageRes.data);
      setPagesBaseUrl(pageRes.data.pages_base_url || '');
      setTags(Array.isArray(tagsRes.data) ? tagsRes.data : (tagsRes.data?.data || []));
      setRequireGdpr(!!gdprRes.data?.require_gdpr_consent);
      setWorkspaceGdprText(gdprRes.data?.gdpr_consent_text || '');
      setWorkspacePrivacyUrl(gdprRes.data?.privacy_policy_url || '');
      const first = (pageRes.data.blocks || [])[0];
      setSelectedBlockId(first?.id || null);
      setDirty(false);
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to load page.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [workspaceId, pageId]);

  const patchPage = (updater) => {
    setPage((prev) => {
      if (!prev) return prev;
      const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      return next;
    });
    setDirty(true);
  };

  const updateBlock = (id, fields) => {
    patchPage((prev) => ({
      ...prev,
      blocks: (prev.blocks || []).map((b) => (b.id === id ? { ...b, ...fields } : b)),
    }));
  };

  const moveBlock = (id, dir) => {
    patchPage((prev) => {
      const blocks = [...(prev.blocks || [])];
      const idx = blocks.findIndex((b) => b.id === id);
      if (idx < 0) return prev;
      const next = idx + dir;
      if (next < 0 || next >= blocks.length) return prev;
      const tmp = blocks[idx];
      blocks[idx] = blocks[next];
      blocks[next] = tmp;
      return { ...prev, blocks };
    });
  };

  const removeBlock = (id) => {
    patchPage((prev) => {
      const blocks = (prev.blocks || []).filter((b) => b.id !== id);
      return { ...prev, blocks };
    });
    if (selectedBlockId === id) setSelectedBlockId(null);
  };

  const addBlock = (type) => {
    if (type === 'form' && (page?.blocks || []).some((b) => b.type === 'form')) {
      setError('Only one form block is allowed per page.');
      return;
    }
    const block = newBlock(type);
    patchPage((prev) => ({ ...prev, blocks: [...(prev.blocks || []), block] }));
    setSelectedBlockId(block.id);
    setTab('blocks');
    setError('');
  };

  const save = async () => {
    if (!page || demoMode) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const r = await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/landing-pages/${pageId}`,
        {
          name: page.name,
          slug: page.slug,
          blocks: page.blocks,
          styles: page.styles,
          thank_you: page.thank_you,
          form_settings: page.form_settings,
          seo: page.seo,
        },
        { headers: headers() },
      );
      setPage(r.data);
      if (r.data.pages_base_url) setPagesBaseUrl(r.data.pages_base_url);
      setDirty(false);
      setMessage('Saved.');
    } catch (e) {
      setError(e.response?.data?.message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const togglePublish = async () => {
    if (!page || demoMode) return;
    if (dirty) {
      await save();
    }
    setSaving(true);
    setError('');
    try {
      const action = page.status === 'published' ? 'unpublish' : 'publish';
      const r = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/landing-pages/${pageId}/${action}`,
        {},
        { headers: headers() },
      );
      setPage(r.data);
      if (r.data.pages_base_url) setPagesBaseUrl(r.data.pages_base_url);
      setMessage(action === 'publish' ? 'Published.' : 'Unpublished.');
    } catch (e) {
      setError(e.response?.data?.message || 'Publish failed.');
    } finally {
      setSaving(false);
    }
  };

  const uploadImage = async (file, onUrl) => {
    if (!file || demoMode) return;
    const body = new FormData();
    body.append('file', file);
    try {
      const r = await axios.post(`${API_BASE}/workspaces/${workspaceId}/email-assets`, body, {
        headers: { ...headers(), 'Content-Type': 'multipart/form-data' },
      });
      const url = r.data?.data?.[0]?.src;
      if (url) onUrl(url);
      else setError('Upload returned no URL.');
    } catch (e) {
      setError(e.response?.data?.message || 'Image upload failed.');
    }
  };

  if (loading) {
    return (
      <Layout title="Edit page">
        <p style={{ color: 'var(--text-muted)' }}>Loading…</p>
      </Layout>
    );
  }

  if (!page) {
    return (
      <Layout title="Edit page">
        <p>{error || 'Page not found.'}</p>
        <Link to={`/workspaces/${workspaceId}/pages`}>Back to pages</Link>
      </Layout>
    );
  }

  return (
    <Layout title={page.name || 'Edit page'}>
      <div style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate(`/workspaces/${workspaceId}/pages`)}
          >
            ← Pages
          </button>
          <WorkspaceSelect
            workspaceId={workspaceId}
            onSelect={(ws) => {
              if (dirty && !window.confirm('You have unsaved changes. Switch workspace anyway?')) {
                return;
              }
              navigate(`/workspaces/${ws.id}/pages`);
            }}
          />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <input
              className="form-input"
              style={{ fontSize: 20, fontWeight: 600, marginBottom: 8 }}
              value={page.name || ''}
              disabled={demoMode}
              onChange={(e) => patchPage({ name: e.target.value })}
            />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>/</span>
              <input
                className="form-input"
                style={{ maxWidth: 200 }}
                value={page.slug || ''}
                disabled={demoMode}
                onChange={(e) => patchPage({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })}
              />
              <span style={{
                fontSize: 12,
                padding: '4px 8px',
                borderRadius: 999,
                background: page.status === 'published' ? 'rgba(21,128,61,0.12)' : 'var(--surface-2, #f3f4f6)',
                color: page.status === 'published' ? '#15803d' : 'var(--text-muted)',
              }}>
                {page.status}
              </span>
              {dirty ? <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Unsaved</span> : null}
            </div>
            {pagesBaseUrl ? (
              <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-muted)' }}>
                Base URL: <code>{pagesBaseUrl}</code>
                {page.slug ? (
                  <>
                    {' · '}
                    Page: <code>{pagePublicUrl || `${pagesBaseUrl}/${page.slug}`}</code>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" disabled={demoMode || saving} onClick={save}>
              <FaSave /> {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="btn btn-secondary" disabled={demoMode || saving} onClick={togglePublish}>
              {page.status === 'published' ? <><FaEyeSlash /> Unpublish</> : <><FaEye /> Publish</>}
            </button>
            {pagePublicUrl && page.status === 'published' ? (
              <a className="btn btn-secondary" href={pagePublicUrl} target="_blank" rel="noopener noreferrer">
                Open live
              </a>
            ) : null}
          </div>
        </div>
      </div>

      {error ? <div className="alert alert-error" style={{ marginBottom: 12 }}>{error}</div> : null}
      {message ? <div className="alert alert-success" style={{ marginBottom: 12 }}>{message}</div> : null}

      <div className="lp-editor-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.2fr) minmax(280px, 0.8fr)', gap: 20 }}>
        <div>
          <LandingPagePreview
            blocks={page.blocks}
            styles={page.styles}
            formSettings={page.form_settings}
            requireGdpr={requireGdpr}
            workspaceGdprText={workspaceGdprText}
            workspacePrivacyUrl={workspacePrivacyUrl}
            selectedBlockId={selectedBlockId}
            onSelectBlock={(id) => {
              setSelectedBlockId(id);
              setTab('blocks');
            }}
          />
        </div>

        <div
          style={{
            border: '1px solid var(--border)',
            borderRadius: 12,
            background: 'var(--surface)',
            padding: 14,
            alignSelf: 'start',
          }}
        >
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`btn ${tab === t.id ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '6px 10px', fontSize: 13 }}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'blocks' && (
            <div>
              <div style={{ fontWeight: 600, marginBottom: 8 }}>Block list</div>
              <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
                {(page.blocks || []).map((b, idx) => (
                  <div
                    key={b.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: 8,
                      borderRadius: 8,
                      border: selectedBlockId === b.id ? '1px solid var(--accent, #0f6b5c)' : '1px solid var(--border)',
                      cursor: 'pointer',
                    }}
                    onClick={() => setSelectedBlockId(b.id)}
                  >
                    <span style={{ flex: 1, fontSize: 13, textTransform: 'capitalize' }}>
                      {b.type}
                      {b.type === 'hero' && b.headline ? ` — ${b.headline.slice(0, 28)}` : ''}
                    </span>
                    <button type="button" className="btn btn-secondary" style={{ padding: 6 }} disabled={demoMode || idx === 0} onClick={(e) => { e.stopPropagation(); moveBlock(b.id, -1); }}>
                      <FaArrowUp />
                    </button>
                    <button type="button" className="btn btn-secondary" style={{ padding: 6 }} disabled={demoMode || idx === page.blocks.length - 1} onClick={(e) => { e.stopPropagation(); moveBlock(b.id, 1); }}>
                      <FaArrowDown />
                    </button>
                    <button type="button" className="btn btn-secondary" style={{ padding: 6 }} disabled={demoMode} onClick={(e) => { e.stopPropagation(); removeBlock(b.id); }}>
                      <FaTrash />
                    </button>
                  </div>
                ))}
              </div>

              <div style={{ fontWeight: 600, marginBottom: 8 }}>Add block</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
                {BLOCK_TYPES.map((bt) => (
                  <button
                    key={bt.type}
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '6px 10px', fontSize: 13 }}
                    disabled={demoMode}
                    onClick={() => addBlock(bt.type)}
                  >
                    <FaPlus /> {bt.label}
                  </button>
                ))}
              </div>

              {selectedBlock ? (
                <div>
                  <div style={{ fontWeight: 600, marginBottom: 10, textTransform: 'capitalize' }}>
                    Edit {selectedBlock.type}
                  </div>
                  {selectedBlock.type === 'hero' && (
                    <div style={{ display: 'grid', gap: 10 }}>
                      <label style={labelStyle}>
                        Headline
                        <input className="form-input" disabled={demoMode} value={selectedBlock.headline || ''} onChange={(e) => updateBlock(selectedBlock.id, { headline: e.target.value })} />
                      </label>
                      <label style={labelStyle}>
                        Subheadline
                        <textarea className="form-input" rows={3} disabled={demoMode} value={selectedBlock.subheadline || ''} onChange={(e) => updateBlock(selectedBlock.id, { subheadline: e.target.value })} />
                      </label>
                      <label style={labelStyle}>
                        Align
                        <select className="form-input" disabled={demoMode} value={selectedBlock.align || 'center'} onChange={(e) => updateBlock(selectedBlock.id, { align: e.target.value })}>
                          <option value="center">Center</option>
                          <option value="left">Left</option>
                        </select>
                      </label>
                      <label style={labelStyle}>
                        Background image URL
                        <input className="form-input" disabled={demoMode} value={selectedBlock.background_image || ''} onChange={(e) => updateBlock(selectedBlock.id, { background_image: e.target.value || null })} />
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={demoMode}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) uploadImage(file, (url) => updateBlock(selectedBlock.id, { background_image: url }));
                        }}
                      />
                    </div>
                  )}
                  {selectedBlock.type === 'text' && (
                    <label style={labelStyle}>
                      Body
                      <textarea className="form-input" rows={6} disabled={demoMode} value={selectedBlock.body || ''} onChange={(e) => updateBlock(selectedBlock.id, { body: e.target.value })} />
                    </label>
                  )}
                  {selectedBlock.type === 'image' && (
                    <div style={{ display: 'grid', gap: 10 }}>
                      <label style={labelStyle}>
                        Image URL
                        <input className="form-input" disabled={demoMode} value={selectedBlock.url || ''} onChange={(e) => updateBlock(selectedBlock.id, { url: e.target.value })} />
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={demoMode}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) uploadImage(file, (url) => updateBlock(selectedBlock.id, { url }));
                        }}
                      />
                      <label style={labelStyle}>
                        Alt text
                        <input className="form-input" disabled={demoMode} value={selectedBlock.alt || ''} onChange={(e) => updateBlock(selectedBlock.id, { alt: e.target.value })} />
                      </label>
                      <label style={labelStyle}>
                        Max width (px)
                        <input className="form-input" type="number" disabled={demoMode} value={selectedBlock.width || ''} onChange={(e) => updateBlock(selectedBlock.id, { width: e.target.value ? Number(e.target.value) : null })} />
                      </label>
                    </div>
                  )}
                  {selectedBlock.type === 'button' && (
                    <div style={{ display: 'grid', gap: 10 }}>
                      <label style={labelStyle}>
                        Label
                        <input className="form-input" disabled={demoMode} value={selectedBlock.label || ''} onChange={(e) => updateBlock(selectedBlock.id, { label: e.target.value })} />
                      </label>
                      <label style={labelStyle}>
                        URL
                        <input className="form-input" disabled={demoMode} value={selectedBlock.url || ''} onChange={(e) => updateBlock(selectedBlock.id, { url: e.target.value })} />
                      </label>
                      <label style={labelStyle}>
                        Style
                        <select className="form-input" disabled={demoMode} value={selectedBlock.style || 'primary'} onChange={(e) => updateBlock(selectedBlock.id, { style: e.target.value })}>
                          <option value="primary">Primary</option>
                          <option value="secondary">Secondary</option>
                        </select>
                      </label>
                    </div>
                  )}
                  {selectedBlock.type === 'form' && (
                    <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
                      Form fields and button label are configured in the Form tab.
                    </p>
                  )}
                </div>
              ) : (
                <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Select a block to edit it.</p>
              )}
            </div>
          )}

          {tab === 'form' && (
            <div style={{ display: 'grid', gap: 14 }}>
              <label style={labelStyle}>
                Button label
                <input
                  className="form-input"
                  disabled={demoMode}
                  value={page.form_settings?.button_label || ''}
                  onChange={(e) => patchPage({ form_settings: { ...page.form_settings, button_label: e.target.value } })}
                />
              </label>
              <label style={labelStyle}>
                Button color
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input
                    className="form-input"
                    type="color"
                    disabled={demoMode}
                    value={page.form_settings?.button_color || page.styles?.accent || '#0f6b5c'}
                    onChange={(e) => patchPage({ form_settings: { ...page.form_settings, button_color: e.target.value } })}
                    style={{ width: 48, height: 36, padding: 2, flexShrink: 0 }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '6px 10px', fontSize: 12 }}
                    disabled={demoMode || !page.form_settings?.button_color}
                    onClick={() => patchPage({ form_settings: { ...page.form_settings, button_color: null } })}
                  >
                    Use page accent
                  </button>
                </div>
              </label>

              <div style={{ display: 'grid', gap: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>Fields</div>
                {[
                  ['collect_first_name', 'Collect first name'],
                  ['collect_last_name', 'Collect last name'],
                  ['collect_phone', 'Collect phone'],
                  ['collect_company', 'Collect company name'],
                  ['collect_business_type', 'Collect business type'],
                  ['collect_notes', 'Collect note'],
                ].map(([key, label]) => (
                  <label key={key} className="modal-checkbox-label">
                    <input
                      type="checkbox"
                      disabled={demoMode}
                      checked={!!page.form_settings?.[key]}
                      onChange={(e) => patchPage({ form_settings: { ...page.form_settings, [key]: e.target.checked } })}
                    />
                    {label}
                  </label>
                ))}
              </div>

              <label style={labelStyle}>
                GDPR consent text override (optional)
                <textarea
                  className="form-input"
                  rows={3}
                  disabled={demoMode}
                  value={page.form_settings?.gdpr_consent_text || ''}
                  onChange={(e) => patchPage({ form_settings: { ...page.form_settings, gdpr_consent_text: e.target.value || null } })}
                  placeholder={workspaceGdprText || 'I agree to receive emails and accept the privacy policy.'}
                />
              </label>
              <label style={labelStyle}>
                Privacy policy URL
                <input
                  className="form-input"
                  type="url"
                  disabled={demoMode}
                  value={page.form_settings?.privacy_policy_url || ''}
                  onChange={(e) => patchPage({ form_settings: { ...page.form_settings, privacy_policy_url: e.target.value.trim() || null } })}
                  placeholder={workspacePrivacyUrl || 'https://example.com/privacy'}
                />
              </label>
              <p style={{ margin: '-6px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
                {requireGdpr
                  ? 'Consent is shown because this workspace requires GDPR. Leave URL blank to use the workspace privacy policy URL.'
                  : 'Consent appears in the design when you enter override text. Privacy policy link uses this URL (or the workspace URL).'}
              </p>

              <div>
                <div style={{ fontWeight: 600, marginBottom: 8, fontSize: 13 }}>Apply tags on submit</div>
                {tags.length === 0 ? (
                  <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>No tags yet.</span>
                ) : (
                  <div
                    className="lp-tag-list"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                      maxHeight: 200,
                      overflow: 'auto',
                      padding: 8,
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: 'var(--bg-page, transparent)',
                    }}
                  >
                    {tags.map((tag) => {
                      const checked = (page.form_settings?.tag_ids || []).includes(tag.id);
                      return (
                        <label
                          key={tag.id}
                          className="modal-checkbox-label"
                          style={{
                            padding: '8px 10px',
                            borderRadius: 8,
                            margin: 0,
                            background: checked ? 'rgba(15, 107, 92, 0.08)' : 'transparent',
                          }}
                        >
                          <input
                            type="checkbox"
                            disabled={demoMode}
                            checked={checked}
                            onChange={(e) => {
                              const ids = new Set(page.form_settings?.tag_ids || []);
                              if (e.target.checked) ids.add(tag.id);
                              else ids.delete(tag.id);
                              patchPage({ form_settings: { ...page.form_settings, tag_ids: [...ids] } });
                            }}
                          />
                          <span
                            aria-hidden
                            style={{
                              display: 'inline-block',
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              background: tag.color || '#6366f1',
                              flexShrink: 0,
                            }}
                          />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {tag.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8, marginBottom: 0 }}>
                  Tip: use Integrations automation with these tags for post-signup emails.
                </p>
              </div>
            </div>
          )}

          {tab === 'styles' && (
            <div style={{ display: 'grid', gap: 10 }}>
              <label style={labelStyle}>
                Background
                <input className="form-input" type="color" disabled={demoMode} value={page.styles?.background || '#f7f4ef'} onChange={(e) => patchPage({ styles: { ...page.styles, background: e.target.value } })} />
              </label>
              <label style={labelStyle}>
                Text color
                <input className="form-input" type="color" disabled={demoMode} value={page.styles?.text_color || '#1a1a1a'} onChange={(e) => patchPage({ styles: { ...page.styles, text_color: e.target.value } })} />
              </label>
              <label style={labelStyle}>
                Accent
                <input className="form-input" type="color" disabled={demoMode} value={page.styles?.accent || '#0f6b5c'} onChange={(e) => patchPage({ styles: { ...page.styles, accent: e.target.value } })} />
              </label>
              <label style={labelStyle}>
                Font stack
                <input className="form-input" disabled={demoMode} value={page.styles?.font || ''} onChange={(e) => patchPage({ styles: { ...page.styles, font: e.target.value } })} />
              </label>
              <label style={labelStyle}>
                Max width (px)
                <input className="form-input" type="number" disabled={demoMode} value={page.styles?.max_width || 640} onChange={(e) => patchPage({ styles: { ...page.styles, max_width: Number(e.target.value) || 640 } })} />
              </label>
            </div>
          )}

          {tab === 'thank_you' && (
            <div style={{ display: 'grid', gap: 10 }}>
              <label style={labelStyle}>
                Mode
                <select
                  className="form-input"
                  disabled={demoMode}
                  value={page.thank_you?.mode || 'message'}
                  onChange={(e) => patchPage({ thank_you: { ...page.thank_you, mode: e.target.value } })}
                >
                  <option value="message">Show message</option>
                  <option value="redirect">Redirect</option>
                </select>
              </label>
              <label style={labelStyle}>
                Message
                <textarea
                  className="form-input"
                  rows={3}
                  disabled={demoMode}
                  value={page.thank_you?.message || ''}
                  onChange={(e) => patchPage({ thank_you: { ...page.thank_you, message: e.target.value } })}
                />
              </label>
              <label style={labelStyle}>
                Redirect URL
                <input
                  className="form-input"
                  disabled={demoMode || page.thank_you?.mode !== 'redirect'}
                  value={page.thank_you?.redirect_url || ''}
                  onChange={(e) => patchPage({ thank_you: { ...page.thank_you, redirect_url: e.target.value || null } })}
                />
              </label>
            </div>
          )}

          {tab === 'seo' && (
            <div style={{ display: 'grid', gap: 10 }}>
              <label style={labelStyle}>
                Page title
                <input
                  className="form-input"
                  disabled={demoMode}
                  value={page.seo?.title || ''}
                  onChange={(e) => patchPage({ seo: { ...page.seo, title: e.target.value } })}
                />
              </label>
              <label style={labelStyle}>
                Meta description
                <textarea
                  className="form-input"
                  rows={3}
                  disabled={demoMode}
                  value={page.seo?.description || ''}
                  onChange={(e) => patchPage({ seo: { ...page.seo, description: e.target.value } })}
                />
              </label>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @media (max-width: 900px) {
          .lp-editor-grid { grid-template-columns: 1fr !important; }
        }
        .lp-tag-list .modal-checkbox-label input[type="checkbox"] {
          width: 14px !important;
          height: 14px !important;
          min-width: 14px;
          padding: 0 !important;
          margin: 0 !important;
          flex-shrink: 0;
          accent-color: var(--accent, #0f6b5c);
        }
      `}</style>
    </Layout>
  );
}

const labelStyle = {
  display: 'grid',
  gap: 6,
  fontSize: 13,
  fontWeight: 500,
};
