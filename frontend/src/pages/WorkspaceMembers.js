import React, { useState, useEffect } from 'react';
import { API_BASE as API } from '../config';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { FaUserPlus, FaTrash, FaCheck } from 'react-icons/fa';
import Layout from '../components/Layout';
import { isDemoMode } from '../utils/authToken';

const PERMISSION_LABELS = {
  'contacts.read':    'View contacts',
  'contacts.write':   'Edit contacts',
  'contacts.delete':  'Delete contacts',
  'campaigns.read':   'View campaigns',
  'campaigns.write':  'Edit campaigns',
  'campaigns.send':   'Send/schedule campaigns',
  'templates.read':   'View templates',
  'templates.write':  'Edit templates',
  'tags.manage':      'Manage tags',
  'imports.run':      'Run imports',
  'members.manage':   'Manage members',
  'settings.manage':  'Workspace settings',
  'billing.manage':   'Billing',
};

const WorkspaceMembers = () => {
  const { workspaceId } = useParams();
  const demoMode = isDemoMode();
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // member object
  const [draftPerms, setDraftPerms] = useState([]);
  const [saving, setSaving] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('member');

  const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

  useEffect(() => {
    Promise.all([fetchMembers(), fetchInvitations(), fetchCatalog()]).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  const fetchMembers = async () => {
    try {
      const r = await axios.get(`${API}/workspaces/${workspaceId}/members`, auth());
      setMembers(r.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load members');
    }
  };

  const fetchInvitations = async () => {
    if (demoMode) {
      setInvitations([]);
      return;
    }
    try {
      const r = await axios.get(`${API}/workspaces/${workspaceId}/members/invitations`, auth());
      setInvitations(r.data);
    } catch (err) {
      if (err.response?.status !== 403) {
        setError(err.response?.data?.message || 'Failed to load invitations');
      }
    }
  };

  const fetchCatalog = async () => {
    try {
      const r = await axios.get(`${API}/permissions/catalog`, auth());
      setCatalog(r.data.permissions);
    } catch (err) {
      // non-fatal
    }
  };

  const startEdit = (member) => {
    setEditing(member);
    setDraftPerms([...member.permissions]);
  };

  const togglePerm = (key) => {
    setDraftPerms(prev => prev.includes(key) ? prev.filter(p => p !== key) : [...prev, key]);
  };

  const saveEdit = async () => {
    setSaving(true);
    setError('');
    try {
      await axios.put(
        `${API}/workspaces/${workspaceId}/members/${editing.id}/permissions`,
        { permissions: draftPerms },
        auth(),
      );
      await fetchMembers();
      setEditing(null);
    } catch (err) {
      setError(err.response?.data?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const resetToRole = async () => {
    setSaving(true);
    try {
      await axios.put(
        `${API}/workspaces/${workspaceId}/members/${editing.id}/permissions`,
        { permissions: null },
        auth(),
      );
      await fetchMembers();
      setEditing(null);
    } catch (err) {
      setError(err.response?.data?.message || 'Reset failed');
    } finally {
      setSaving(false);
    }
  };

  const changeRole = async (member, role) => {
    try {
      await axios.put(
        `${API}/workspaces/${workspaceId}/members/${member.id}`,
        { role },
        auth(),
      );
      fetchMembers();
    } catch (err) {
      setError(err.response?.data?.message || 'Role change failed');
    }
  };

  const removeMember = async (member) => {
    if (!window.confirm(`Remove ${member.user?.email} from this workspace?`)) return;
    try {
      await axios.delete(
        `${API}/workspaces/${workspaceId}/members/${member.id}`,
        auth(),
      );
      fetchMembers();
    } catch (err) {
      setError(err.response?.data?.message || 'Remove failed');
    }
  };

  const sendInvite = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await axios.post(
        `${API}/workspaces/${workspaceId}/members/invite`,
        { email: inviteEmail, role: inviteRole },
        auth(),
      );
      setInviteOpen(false);
      setInviteEmail('');
      setInviteRole('member');
      fetchInvitations();
    } catch (err) {
      setError(err.response?.data?.message || 'Invite failed');
    }
  };

  const revokeInvitation = async (invitation) => {
    if (!window.confirm(`Cancel the invitation for ${invitation.email}?`)) return;
    try {
      await axios.delete(
        `${API}/workspaces/${workspaceId}/members/invitations/${invitation.id}`,
        auth(),
      );
      fetchInvitations();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to cancel invitation');
    }
  };

  const formatExpires = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  };

  return (
    <Layout title="Team members">
      <div className="page-toolbar">
        <div className="page-toolbar__left">
          <span style={{ fontSize: 14, color: 'var(--text-muted)', fontWeight: 500 }}>
            {members.length} member{members.length !== 1 ? 's' : ''}
            {invitations.length > 0 && (
              <> · {invitations.length} pending invitation{invitations.length !== 1 ? 's' : ''}</>
            )}
          </span>
        </div>
        <div className="page-toolbar__actions">
          {!demoMode && (
            <button className="btn btn--primary btn--sm" onClick={() => setInviteOpen(true)}>
              <FaUserPlus /> Invite member
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="data-surface" style={{ padding: 14, marginBottom: 12, color: 'var(--danger)' }}>
          {error}
        </div>
      )}

      <div className="data-surface" style={{ overflowX: 'auto' }}>
        {loading ? (
          <div style={{ padding: 24 }}>Loading…</div>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Permissions</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {members.map(m => (
                <tr key={m.id}>
                  <td>{m.user?.name}</td>
                  <td>{m.user?.email}</td>
                  <td>
                    {m.role === 'owner' ? (
                      <span className="role-pill role-pill--owner">owner</span>
                    ) : demoMode ? (
                      <span className="role-pill">{m.role}</span>
                    ) : (
                      <select
                        className="luxury-modal-input"
                        style={{ padding: '6px 10px', fontSize: 13, width: 'auto' }}
                        value={m.role}
                        onChange={(e) => changeRole(m, e.target.value)}
                      >
                        <option value="admin">admin</option>
                        <option value="member">member</option>
                      </select>
                    )}
                  </td>
                  <td style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    {m.permissions.length} {m.permissions_overridden ? '(custom)' : '(role default)'}
                  </td>
                  <td style={{ textAlign: 'right', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    {!demoMode && m.role !== 'owner' && (
                      <>
                        <button className="btn btn--secondary btn--sm" onClick={() => startEdit(m)}>
                          Edit permissions
                        </button>
                        <button className="btn btn--danger btn--sm" onClick={() => removeMember(m)} aria-label={`Remove ${m.user?.email}`}>
                          <FaTrash />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {invitations.map(inv => (
                <tr key={`inv-${inv.id}`} className="admin-table__row--pending">
                  <td style={{ color: 'var(--text-muted)' }}>—</td>
                  <td>{inv.email}</td>
                  <td>
                    <span className="role-pill role-pill--pending">pending</span>
                    <span className="role-pill" style={{ marginLeft: 6 }}>{inv.role}</span>
                  </td>
                  <td style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                    Expires {formatExpires(inv.expires_at)}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {!demoMode && (
                      <button
                        className="btn btn--danger btn--sm"
                        onClick={() => revokeInvitation(inv)}
                        aria-label={`Cancel invitation for ${inv.email}`}
                      >
                        <FaTrash />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {editing && (
        <div className="luxury-modal-overlay" onClick={() => !saving && setEditing(null)}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 540 }}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Permissions for {editing.user?.email}</h3>
            </div>
            <div className="luxury-modal-form">
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                Tick the permissions this member should have. Leave as-is to keep custom overrides;
                use Reset to revert to the {editing.role} role's defaults.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {catalog.map(key => {
                  const checked = draftPerms.includes(key);
                  return (
                    <label key={key} className="perm-row">
                      <input type="checkbox" checked={checked} onChange={() => togglePerm(key)} />
                      <span>{PERMISSION_LABELS[key] || key}</span>
                    </label>
                  );
                })}
              </div>
              <div className="luxury-modal-actions" style={{ padding: 0, justifyContent: 'space-between' }}>
                <button type="button" className="luxury-modal-cancel" onClick={resetToRole} disabled={saving} style={{ flex: 'none' }}>
                  Reset to role defaults
                </button>
                <div style={{ display: 'flex', gap: 12 }}>
                  <button type="button" className="luxury-modal-cancel" onClick={() => setEditing(null)} disabled={saving} style={{ flex: 'none' }}>
                    Cancel
                  </button>
                  <button type="button" className="luxury-modal-submit" onClick={saveEdit} disabled={saving} style={{ flex: 'none' }}>
                    {saving ? 'Saving…' : <><FaCheck /> Save</>}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {inviteOpen && (
        <div className="luxury-modal-overlay" onClick={() => setInviteOpen(false)}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Invite member</h3>
            </div>
            <form onSubmit={sendInvite} className="luxury-modal-form">
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Email</label>
                <input
                  type="email"
                  className="luxury-modal-input"
                  value={inviteEmail}
                  onChange={e => setInviteEmail(e.target.value)}
                  required
                  autoComplete="off"
                />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Role</label>
                <select
                  className="luxury-modal-input"
                  value={inviteRole}
                  onChange={e => setInviteRole(e.target.value)}
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div className="luxury-modal-actions">
                <button type="button" className="luxury-modal-cancel" onClick={() => setInviteOpen(false)}>Cancel</button>
                <button type="submit" className="luxury-modal-submit">Send invite</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default WorkspaceMembers;
