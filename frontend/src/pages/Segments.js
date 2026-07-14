import React, { useEffect, useState } from 'react';
import { API_BASE } from '../config';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { FaPlus, FaEdit, FaTrash, FaFilter } from 'react-icons/fa';
import { FiX } from 'react-icons/fi';
import Layout from '../components/Layout';
import SegmentRuleBuilder, { defaultRules } from '../components/SegmentRuleBuilder';
import { isDemoMode } from '../utils/authToken';

const emptyForm = () => ({
  name: '',
  description: '',
  rules: defaultRules(),
});

function formatRulesBrief(rules) {
  if (!rules?.conditions?.length) return 'No rules';
  const n = rules.conditions.length;
  const match = rules.match === 'any' ? 'any' : 'all';
  return `${n} condition${n !== 1 ? 's' : ''} (${match})`;
}

export default function Segments() {
  const { workspaceId } = useParams();
  const demoMode = isDemoMode();
  const [segments, setSegments] = useState([]);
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
    loadSegments();
  }, [workspaceId]);

  const loadSegments = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/segments`,
        { headers: headers() }
      );
      setSegments(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load segments');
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

  const openEdit = (segment) => {
    setEditing(segment);
    setForm({
      name: segment.name,
      description: segment.description || '',
      rules: segment.rules || defaultRules(),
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
        description: form.description.trim() || null,
        rules: form.rules,
      };

      if (editing) {
        await axios.put(
          `${API_BASE}/workspaces/${workspaceId}/segments/${editing.id}`,
          payload,
          { headers: headers() }
        );
      } else {
        await axios.post(
          `${API_BASE}/workspaces/${workspaceId}/segments`,
          payload,
          { headers: headers() }
        );
      }

      closeModal();
      loadSegments();
    } catch (err) {
      const errors = err.response?.data?.errors;
      const first = errors && Object.values(errors).flat()[0];
      setFormError(first || err.response?.data?.message || 'Failed to save segment');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (segment) => {
    if (!window.confirm(`Delete segment "${segment.name}"? Campaigns using it will need a new audience.`)) return;

    setError('');
    try {
      await axios.delete(
        `${API_BASE}/workspaces/${workspaceId}/segments/${segment.id}`,
        { headers: headers() }
      );
      loadSegments();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete segment');
    }
  };

  const filtered = search.trim()
    ? segments.filter(s => {
        const q = search.trim().toLowerCase();
        return s.name.toLowerCase().includes(q)
          || (s.description || '').toLowerCase().includes(q);
      })
    : segments;

  return (
    <Layout title="Segments">
      <div className="page-toolbar">
        <div className="page-toolbar__left">
          <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500 }}>
            {segments.length} segment{segments.length !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="page-toolbar__actions">
          {!demoMode && (
            <button type="button" className="btn btn--primary btn--sm" onClick={openCreate}>
              <FaPlus /> New segment
            </button>
          )}
        </div>
      </div>

      <div className="filter-bar" style={{ marginBottom: 12 }}>
        <div className="search-wrap" style={{ maxWidth: 320 }}>
          <input
            type="text"
            className="search-wrap__input"
            placeholder="Search segments…"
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
            <FaFilter style={{ fontSize: 28, opacity: 0.35, marginBottom: 12 }} />
            <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
              {segments.length === 0 ? 'No segments yet' : 'No segments match your search'}
            </p>
            <p style={{ margin: '8px 0 0', fontSize: 13 }}>
              {segments.length === 0
                ? 'Create behavioral segments like “opened but didn’t click” or “subscribed last 7 days”.'
                : 'Try a different search term.'}
            </p>
            {segments.length === 0 && !demoMode && (
              <button type="button" className="btn btn--primary btn--sm" style={{ marginTop: 16 }} onClick={openCreate}>
                <FaPlus /> Create your first segment
              </button>
            )}
          </div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Segment</th>
                <th>Description</th>
                <th>Rules</th>
                <th style={{ width: 120 }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(segment => (
                <tr key={segment.id}>
                  <td style={{ fontWeight: 600 }}>{segment.name}</td>
                  <td style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 360 }}>
                    {segment.description || '—'}
                  </td>
                  <td style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    {formatRulesBrief(segment.rules)}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {!demoMode && (
                      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={() => openEdit(segment)}
                          aria-label={`Edit ${segment.name}`}
                        >
                          <FaEdit />
                        </button>
                        <button
                          type="button"
                          className="btn btn--danger btn--sm"
                          onClick={() => handleDelete(segment)}
                          aria-label={`Delete ${segment.name}`}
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
          <div
            className="luxury-modal"
            onClick={e => e.stopPropagation()}
            style={{ maxWidth: 560, maxHeight: '90vh', overflowY: 'auto' }}
          >
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">{editing ? 'Edit segment' : 'New segment'}</h3>
              <button type="button" className="luxury-modal-close" onClick={closeModal} aria-label="Close">
                <FiX />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="luxury-modal-form">
              <div className="luxury-modal-field">
                <label className="luxury-modal-label" htmlFor="segment-name">Name</label>
                <input
                  id="segment-name"
                  type="text"
                  className="luxury-modal-input"
                  value={form.name}
                  onChange={e => { setForm(f => ({ ...f, name: e.target.value })); setFormError(''); }}
                  placeholder="e.g. Engaged last 30 days"
                  required
                  autoFocus
                  maxLength={255}
                />
              </div>

              <div className="luxury-modal-field">
                <label className="luxury-modal-label" htmlFor="segment-description">Description (optional)</label>
                <textarea
                  id="segment-description"
                  className="luxury-modal-textarea"
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  placeholder="What is this segment for?"
                  rows={2}
                  maxLength={500}
                />
              </div>

              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Rules</label>
                <SegmentRuleBuilder
                  workspaceId={workspaceId}
                  rules={form.rules}
                  onChange={rules => setForm(f => ({ ...f, rules }))}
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
                  {saving ? 'Saving…' : editing ? 'Save changes' : 'Create segment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
