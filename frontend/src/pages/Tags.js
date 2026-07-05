import React, { useState, useEffect } from 'react';
import { API_BASE } from '../config';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { FaPlus, FaEdit, FaTrash, FaTag } from 'react-icons/fa';
import { FiX } from 'react-icons/fi';
import Layout from '../components/Layout';
import { isDemoMode } from '../utils/authToken';

const DEFAULT_COLOR = '#6366f1';

const emptyForm = () => ({
  name: '',
  color: DEFAULT_COLOR,
  description: '',
});

export default function Tags() {
  const { workspaceId } = useParams();
  const demoMode = isDemoMode();
  const [tags, setTags] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });

  useEffect(() => {
    loadTags();
  }, [workspaceId]);

  const loadTags = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/tags`,
        { headers: headers() }
      );
      setTags(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load tags');
    } finally {
      setLoading(false);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (tag) => {
    setEditing(tag);
    setForm({
      name: tag.name,
      color: tag.color || DEFAULT_COLOR,
      description: tag.description || '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalOpen(false);
    setEditing(null);
    setForm(emptyForm());
    setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return;

    setSaving(true);
    setFormError('');
    try {
      const payload = {
        name,
        color: form.color || DEFAULT_COLOR,
        description: form.description.trim() || null,
      };

      if (editing) {
        await axios.put(
          `${API_BASE}/workspaces/${workspaceId}/tags/${editing.id}`,
          payload,
          { headers: headers() }
        );
      } else {
        await axios.post(
          `${API_BASE}/workspaces/${workspaceId}/tags`,
          payload,
          { headers: headers() }
        );
      }

      closeModal();
      loadTags();
    } catch (err) {
      const errors = err.response?.data?.errors;
      setFormError(
        errors?.name?.[0]
        || err.response?.data?.message
        || 'Failed to save tag'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (tag) => {
    const count = tag.contacts_count ?? 0;
    if (count > 0) {
      setError(`Cannot delete "${tag.name}" — it is assigned to ${count} contact${count !== 1 ? 's' : ''}. Remove the tag from those contacts first.`);
      return;
    }

    if (!window.confirm(`Delete tag "${tag.name}"? This cannot be undone.`)) return;

    setError('');
    try {
      await axios.delete(
        `${API_BASE}/workspaces/${workspaceId}/tags/${tag.id}`,
        { headers: headers() }
      );
      loadTags();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete tag');
    }
  };

  const filtered = search.trim()
    ? tags.filter(t => {
        const q = search.trim().toLowerCase();
        return t.name.toLowerCase().includes(q)
          || (t.description || '').toLowerCase().includes(q);
      })
    : tags;

  return (
    <Layout title="Tags">
      <div className="page-toolbar">
        <div className="page-toolbar__left">
          <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500 }}>
            {tags.length} tag{tags.length !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="page-toolbar__actions">
          {!demoMode && (
            <button type="button" className="btn btn--primary btn--sm" onClick={openCreate}>
              <FaPlus /> New tag
            </button>
          )}
        </div>
      </div>

      <div className="filter-bar" style={{ marginBottom: 12 }}>
        <div className="search-wrap" style={{ maxWidth: 320 }}>
          <input
            type="text"
            className="search-wrap__input"
            placeholder="Search tags…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
      </div>

      {error && (
        <div className="data-surface" style={{ padding: 14, marginBottom: 12, color: 'var(--danger)' }}>
          {error}
          <button
            type="button"
            onClick={() => setError('')}
            style={{ marginLeft: 12, background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', textDecoration: 'underline', fontSize: 13 }}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="data-surface" style={{ overflowX: 'auto' }}>
        {loading ? (
          <div style={{ padding: 24 }}>Loading…</div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
            <FaTag style={{ fontSize: 28, opacity: 0.35, marginBottom: 12 }} />
            <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
              {tags.length === 0 ? 'No tags yet' : 'No tags match your search'}
            </p>
            <p style={{ margin: '8px 0 0', fontSize: 13 }}>
              {tags.length === 0
                ? 'Create tags to organize contacts and target campaigns.'
                : 'Try a different search term.'}
            </p>
            {tags.length === 0 && !demoMode && (
              <button type="button" className="btn btn--primary btn--sm" style={{ marginTop: 16 }} onClick={openCreate}>
                <FaPlus /> Create your first tag
              </button>
            )}
          </div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Tag</th>
                <th>Description</th>
                <th>Contacts</th>
                <th style={{ width: 120 }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(tag => (
                <tr key={tag.id}>
                  <td>
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      fontWeight: 600,
                    }}>
                      <span style={{
                        width: 12,
                        height: 12,
                        borderRadius: '50%',
                        background: tag.color || DEFAULT_COLOR,
                        flexShrink: 0,
                      }} />
                      {tag.name}
                    </span>
                  </td>
                  <td style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 360 }}>
                    {tag.description || '—'}
                  </td>
                  <td style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
                    {(tag.contacts_count ?? 0).toLocaleString()}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {!demoMode && (
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => openEdit(tag)}
                        aria-label={`Edit ${tag.name}`}
                      >
                        <FaEdit />
                      </button>
                      <button
                        type="button"
                        className="btn btn--danger btn--sm"
                        onClick={() => handleDelete(tag)}
                        aria-label={`Delete ${tag.name}`}
                        title={(tag.contacts_count ?? 0) > 0 ? 'Remove from all contacts before deleting' : 'Delete tag'}
                      >
                        <FaTrash />
                      </button>
                    </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {modalOpen && (
        <div className="luxury-modal-overlay" onClick={closeModal}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">{editing ? 'Edit tag' : 'New tag'}</h3>
              <button type="button" className="luxury-modal-close" onClick={closeModal} aria-label="Close">
                <FiX />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="luxury-modal-form">
              <div className="luxury-modal-field">
                <label className="luxury-modal-label" htmlFor="tag-name">Name</label>
                <input
                  id="tag-name"
                  type="text"
                  className="luxury-modal-input"
                  value={form.name}
                  onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setFormError(''); }}
                  placeholder="e.g. VIP, Newsletter, Relo"
                  required
                  autoFocus
                  maxLength={255}
                />
              </div>

              <div className="luxury-modal-field">
                <label className="luxury-modal-label" htmlFor="tag-color">Color</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input
                    id="tag-color"
                    type="color"
                    value={form.color}
                    onChange={e => setForm(f => ({ ...f, color: e.target.value }))}
                    title="Tag color"
                    style={{ width: 44, height: 36, padding: 2, border: '1px solid var(--border)', borderRadius: 8, cursor: 'pointer', background: 'transparent' }}
                  />
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 12px',
                    borderRadius: 999,
                    fontSize: 13,
                    fontWeight: 600,
                    background: `${form.color}22`,
                    color: form.color,
                    border: `1px solid ${form.color}44`,
                  }}>
                    <FaTag style={{ fontSize: 10 }} />
                    {form.name.trim() || 'Preview'}
                  </span>
                </div>
              </div>

              <div className="luxury-modal-field">
                <label className="luxury-modal-label" htmlFor="tag-description">Description (optional)</label>
                <textarea
                  id="tag-description"
                  className="luxury-modal-textarea"
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  placeholder="What is this tag for?"
                  rows={3}
                  maxLength={500}
                />
              </div>

              {formError && (
                <p style={{ margin: 0, fontSize: 13, color: '#dc2626' }}>{formError}</p>
              )}

              <div className="luxury-modal-actions">
                <button type="button" className="luxury-modal-cancel" onClick={closeModal} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="luxury-modal-submit" disabled={saving || !form.name.trim()}>
                  {saving ? 'Saving…' : editing ? 'Save changes' : 'Create tag'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
