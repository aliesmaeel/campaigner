import React, { useState, useEffect } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { FaPlus, FaBuilding, FaArrowRight, FaTrash, FaCreditCard } from 'react-icons/fa';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';

function slugifyName(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const Workspaces = () => {
  const navigate = useNavigate();
  const [workspaces, setWorkspaces] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [createError, setCreateError] = useState('');
  const [pendingPlan] = useState(() => localStorage.getItem('pending_plan') || '');

  useEffect(() => {
    fetchWorkspaces();
    fetchCurrentUser();
  }, []);

  useEffect(() => {
    if (showCreate) {
      setName('');
      setSlug('');
      setSlugTouched(false);
      setCreateError('');
    }
  }, [showCreate]);

  const fetchCurrentUser = async () => {
    const token = localStorage.getItem('token');
    try {
      const response = await axios.get(`${API_BASE}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setCurrentUser(response.data.user ?? response.data);
    } catch (err) {
      console.error('Failed to fetch current user');
    }
  };

  const fetchWorkspaces = async () => {
    const token = localStorage.getItem('token');
    try {
      const response = await axios.get(`${API_BASE}/workspaces`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setWorkspaces(response.data);
    } catch (err) {
      console.error('Failed to fetch workspaces');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreateError('');
    const token = localStorage.getItem('token');
    try {
      await axios.post(`${API_BASE}/workspaces`, { name, slug }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setShowCreate(false);
      fetchWorkspaces();
    } catch (err) {
      if (err?.response?.status === 402) {
        setCreateError(err.response.data?.message || 'Your plan does not allow more workspaces.');
      } else {
        setCreateError(err?.response?.data?.message || 'Failed to create workspace.');
      }
    }
  };

  const selectWorkspace = (workspace) => {
    localStorage.setItem('currentWorkspace', JSON.stringify(workspace));
    navigate(`/workspaces/${workspace.id}/contacts`);
  };

  const openDelete = (e, workspace) => {
    e.stopPropagation();
    setDeleteTarget(workspace);
    setDeleteConfirmText('');
    setDeleteError('');
  };

  const closeDelete = () => {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteConfirmText('');
    setDeleteError('');
  };

  const handleDelete = async (e) => {
    e.preventDefault();
    if (!deleteTarget || deleteConfirmText !== deleteTarget.name) return;
    const token = localStorage.getItem('token');
    setDeleting(true);
    setDeleteError('');
    try {
      await axios.delete(`${API_BASE}/workspaces/${deleteTarget.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const stored = JSON.parse(localStorage.getItem('currentWorkspace') || 'null');
      if (stored && stored.id === deleteTarget.id) {
        localStorage.removeItem('currentWorkspace');
      }
      setDeleteTarget(null);
      setDeleteConfirmText('');
      fetchWorkspaces();
    } catch (err) {
      setDeleteError(err.response?.data?.message || 'Failed to delete workspace');
    } finally {
      setDeleting(false);
    }
  };

  const isOwner = (workspace) =>
    currentUser && String(workspace.owner_id) === String(currentUser.id);

  return (
    <Layout title="Workspaces">
      {pendingPlan && (
        <div style={{
          padding: '12px 16px', borderRadius: 12, marginBottom: 16,
          background: 'linear-gradient(135deg, rgba(37,99,235,0.08), rgba(220,38,38,0.06))',
          border: '1px solid rgba(37,99,235,0.2)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap'
        }}>
          <div style={{ fontSize: 14, color: 'var(--text-primary)' }}>
            <strong style={{ color: '#2563EB' }}>Finish your subscription</strong> — you picked the <code>{pendingPlan}</code> plan but haven't subscribed yet. You can keep using the free tier in the meantime.
          </div>
          <Link to="/billing/plans" className="btn btn--primary btn--sm">
            <FaCreditCard /> Go to billing
          </Link>
        </div>
      )}

      <div className="page-toolbar">
        <div className="page-toolbar__left">
          <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500 }}>
            {workspaces.length} workspace{workspaces.length !== 1 ? 's' : ''}
          </span>
        </div>
        <div className="page-toolbar__actions">
          {!(currentUser?.is_sales && !currentUser?.is_super_admin) && (
            <button type="button" className="btn btn--primary btn--sm" data-tour="workspace-new" onClick={() => setShowCreate(true)}>
              <FaPlus /> New Workspace
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="data-surface">
          <div style={{ padding: '0' }}>
            {[...Array(4)].map((_, i) => (
              <div key={i} className="skeleton-row">
                <div className="skeleton-cell skeleton-cell--xs" />
                <div className="skeleton-cell skeleton-cell--lg" />
                <div className="skeleton-cell skeleton-cell--md" />
                <div className="skeleton-cell skeleton-cell--sm" />
              </div>
            ))}
          </div>
        </div>
      ) : workspaces.length === 0 ? (
        <div className="data-surface">
          <div className="empty-state">
            <FaBuilding className="empty-state__icon" />
            <h3 className="empty-state__title">No workspaces yet</h3>
            <p className="empty-state__text">
              Create your first workspace to start managing contacts and campaigns.
            </p>
            <button type="button" className="btn btn--primary" data-tour="workspace-new" onClick={() => setShowCreate(true)}>
              <FaPlus /> Create Workspace
            </button>
          </div>
        </div>
      ) : (
        <div className="ws-grid">
          {workspaces.map(workspace => (
            <div key={workspace.id} className="ws-card" data-tour={workspaces.indexOf(workspace) === 0 ? 'workspace-card' : undefined} onClick={() => selectWorkspace(workspace)}>
              <div className="ws-card__header">
                <div className="ws-card__icon">
                  <FaBuilding />
                </div>
                <h3 className="ws-card__name">{workspace.name}</h3>
                {isOwner(workspace) && (
                  <button
                    type="button"
                    className="ws-card__delete"
                    title="Delete workspace"
                    aria-label={`Delete ${workspace.name}`}
                    onClick={(e) => openDelete(e, workspace)}
                  >
                    <FaTrash />
                  </button>
                )}
              </div>
              <div className="ws-card__slug">{workspace.slug}</div>
              <div className="ws-card__footer">
                <span>Owner: {workspace.owner?.name}</span>
                <FaArrowRight className="ws-card__arrow" />
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="luxury-modal-overlay">
          <div className="luxury-modal">
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Create Workspace</h3>
            </div>
            <form onSubmit={handleCreate} className="luxury-modal-form">
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={e => {
                    const nextName = e.target.value;
                    setName(nextName);
                    if (!slugTouched) {
                      setSlug(slugifyName(nextName));
                    }
                  }}
                  className="luxury-modal-input"
                  placeholder="My Company"
                  required
                />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Slug</label>
                <input
                  type="text"
                  value={slug}
                  onChange={e => {
                    setSlugTouched(true);
                    setSlug(e.target.value);
                  }}
                  className="luxury-modal-input"
                  placeholder="my-company"
                  required
                />
                <p className="luxury-modal-help">Unique identifier, lowercase with hyphens</p>
              </div>
              {createError && (
                <div style={{
                  padding: 10, borderRadius: 8, fontSize: 13, marginTop: 4,
                  background: 'rgba(239,68,68,0.08)', color: '#dc2626',
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10
                }}>
                  <span>{createError}</span>
                  <Link to="/billing/plans" style={{ color: '#2563EB', fontWeight: 600, whiteSpace: 'nowrap' }}>Upgrade →</Link>
                </div>
              )}
              <div className="luxury-modal-actions">
                <button type="button" onClick={() => { setShowCreate(false); setCreateError(''); }} className="luxury-modal-cancel">Cancel</button>
                <button type="submit" className="luxury-modal-submit">Create</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="luxury-modal-overlay" onClick={closeDelete}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Delete Workspace</h3>
            </div>
            <form onSubmit={handleDelete} className="luxury-modal-form">
              <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                This will permanently delete <strong>{deleteTarget.name}</strong> and all of its
                campaigns, contacts, tags, imports, and email templates. This action cannot be undone.
              </p>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">
                  Type <strong>{deleteTarget.name}</strong> to confirm
                </label>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={e => setDeleteConfirmText(e.target.value)}
                  className="luxury-modal-input"
                  autoFocus
                  disabled={deleting}
                />
              </div>
              {deleteError && (
                <p style={{ margin: 0, fontSize: 13, color: '#dc2626' }}>{deleteError}</p>
              )}
              <div className="luxury-modal-actions">
                <button
                  type="button"
                  onClick={closeDelete}
                  className="luxury-modal-cancel"
                  disabled={deleting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="luxury-modal-delete"
                  disabled={deleting || deleteConfirmText !== deleteTarget.name}
                  style={(deleting || deleteConfirmText !== deleteTarget.name) ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                >
                  {deleting ? 'Deleting…' : 'Delete Workspace'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default Workspaces;
