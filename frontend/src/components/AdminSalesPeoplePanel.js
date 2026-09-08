import React, { useCallback, useEffect, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { FaSync, FaUserPlus, FaCopy, FaPen, FaTrash, FaTimes, FaUsers, FaUnlink } from 'react-icons/fa';
import { formatDate } from '../utils/dates';

const money = (cents, currency = 'usd') => {
  const sym = ({ usd: '$', gbp: '£', eur: '€' }[String(currency).toLowerCase()]) || '$';
  return `${sym}${((cents || 0) / 100).toFixed(2)}`;
};

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

const emptyCreate = {
  name: '',
  email: '',
  password: '',
  password_confirmation: '',
  referral_code: '',
};

export default function AdminSalesPeoplePanel() {
  const [people, setPeople] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState(emptyCreate);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', email: '', referral_code: '' });
  const [promoteUserId, setPromoteUserId] = useState('');
  const [promoteCode, setPromoteCode] = useState('');
  const [assignCustomerId, setAssignCustomerId] = useState('');
  const [assignSalesId, setAssignSalesId] = useState('');
  const [customersTarget, setCustomersTarget] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [customersLoading, setCustomersLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [p, u] = await Promise.all([
        axios.get(`${API}/admin/sales-people`, auth()),
        axios.get(`${API}/admin/users`, auth()),
      ]);
      setPeople(p.data || []);
      setUsers(u.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load sales people');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const nonSalesUsers = users.filter((u) => !u.is_sales);

  const fieldError = (err, key) =>
    err.response?.data?.errors?.[key]?.[0]
    || err.response?.data?.message
    || null;

  const createSales = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await axios.post(`${API}/admin/sales-people`, {
        ...createForm,
        referral_code: createForm.referral_code || undefined,
      }, auth());
      setShowCreate(false);
      setCreateForm(emptyCreate);
      await load();
    } catch (err) {
      setError(
        fieldError(err, 'email')
        || fieldError(err, 'password')
        || fieldError(err, 'referral_code')
        || 'Failed to create sales person'
      );
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (p) => {
    setEditTarget(p);
    setEditForm({
      name: p.name || '',
      email: p.email || '',
      referral_code: p.referral_code || '',
    });
    setPromoteUserId('');
    setPromoteCode('');
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    setError('');
    try {
      await axios.put(`${API}/admin/sales-people/${editTarget.id}`, editForm, auth());
      setEditTarget(null);
      await load();
    } catch (err) {
      setError(
        fieldError(err, 'email')
        || fieldError(err, 'referral_code')
        || 'Failed to update sales person'
      );
    } finally {
      setBusy(false);
    }
  };

  const promoteExisting = async (e) => {
    e.preventDefault();
    if (!promoteUserId) return;
    setBusy(true);
    setError('');
    try {
      await axios.post(`${API}/admin/sales-people/promote`, {
        user_id: Number(promoteUserId),
        referral_code: promoteCode || undefined,
      }, auth());
      setEditTarget(null);
      setPromoteUserId('');
      setPromoteCode('');
      await load();
    } catch (err) {
      setError(
        fieldError(err, 'user_id')
        || fieldError(err, 'referral_code')
        || 'Failed to promote user'
      );
    } finally {
      setBusy(false);
    }
  };

  const demote = async (userId) => {
    if (!window.confirm('Revoke sales access for this user? Their account will remain.')) return;
    setBusy(true);
    try {
      await axios.delete(`${API}/admin/sales-people/${userId}`, auth());
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to demote');
    } finally {
      setBusy(false);
    }
  };

  const assign = async () => {
    if (!assignCustomerId) return;
    setBusy(true);
    try {
      await axios.put(
        `${API}/admin/users/${assignCustomerId}/sales-person`,
        { sales_person_id: assignSalesId ? Number(assignSalesId) : null },
        auth()
      );
      setAssignCustomerId('');
      setAssignSalesId('');
      await load();
      if (customersTarget) {
        await openCustomers(customersTarget);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to assign');
    } finally {
      setBusy(false);
    }
  };

  const openCustomers = async (salesPerson) => {
    setCustomersTarget(salesPerson);
    setCustomersLoading(true);
    setError('');
    try {
      const res = await axios.get(`${API}/admin/sales-people/${salesPerson.id}/customers`, auth());
      setCustomers(res.data?.customers || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load customers');
      setCustomers([]);
    } finally {
      setCustomersLoading(false);
    }
  };

  const removeCustomer = async (customerId) => {
    if (!customersTarget) return;
    if (!window.confirm('Remove this customer from the sales person? Historical commissions stay; future invoices will not earn commission for them.')) {
      return;
    }
    setBusy(true);
    try {
      await axios.delete(
        `${API}/admin/sales-people/${customersTarget.id}/customers/${customerId}`,
        auth()
      );
      await openCustomers(customersTarget);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to remove customer');
    } finally {
      setBusy(false);
    }
  };

  const deleteCustomer = async (customer) => {
    if (!window.confirm(`Permanently delete user ${customer.email}? This removes their account and owned workspaces.`)) {
      return;
    }
    setBusy(true);
    try {
      await axios.delete(`${API}/admin/users/${customer.id}`, auth());
      if (customersTarget) {
        await openCustomers(customersTarget);
      }
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete user');
    } finally {
      setBusy(false);
    }
  };

  const copyUrl = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      /* ignore */
    }
  };

  if (loading && !people.length) {
    return <div style={{ color: 'var(--text-muted)' }}>Loading sales people…</div>;
  }

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {error && (
        <div className="camp-card" style={{ color: 'var(--danger, #c0392b)' }}>{error}</div>
      )}

      <div className="camp-card-full-width">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}>Sales people</h3>
          <div className="admin-toolbar-actions">
            <button type="button" className="btn btn--sm btn--secondary" onClick={load} disabled={busy}>
              <FaSync /> Refresh
            </button>
            <button
              type="button"
              className="btn btn--sm btn--primary"
              onClick={() => { setShowCreate(true); setError(''); }}
            >
              <FaUserPlus /> Create sales person
            </button>
            <button
              type="button"
              className="btn btn--sm btn--secondary"
              onClick={() => {
                setEditTarget({ id: null, promoteOnly: true });
                setPromoteUserId('');
                setPromoteCode('');
                setError('');
              }}
            >
              Promote existing
            </button>
          </div>
        </div>

        <div className="table-wrap data-surface">
          <table className="admin-table admin-table--stack">
            <thead>
              <tr>
                <th>Name</th>
                <th>Referral</th>
                <th>Customers</th>
                <th>Pending</th>
                <th>Paid</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {people.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ color: 'var(--text-muted)' }}>No sales people yet.</td>
                </tr>
              ) : people.map((p) => (
                <tr key={p.id}>
                  <td data-label="Name">
                    <div>{p.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{p.email}</div>
                  </td>
                  <td data-label="Referral">
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <code>{p.referral_code || '—'}</code>
                      {p.referral_url && (
                        <button type="button" className="btn btn--sm btn--secondary" onClick={() => copyUrl(p.referral_url)} title="Copy link">
                          <FaCopy />
                        </button>
                      )}
                    </div>
                  </td>
                  <td data-label="Customers">
                    <button
                      type="button"
                      className="btn btn--sm btn--secondary"
                      onClick={() => openCustomers(p)}
                      disabled={busy}
                      title="View customers"
                    >
                      <FaUsers /> {p.referred_customers_count}
                    </button>
                  </td>
                  <td data-label="Pending">{money(p.commission_pending_cents)}</td>
                  <td data-label="Paid">{money(p.commission_paid_cents)}</td>
                  <td data-label="Actions">
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn--sm btn--secondary" onClick={() => openEdit(p)} disabled={busy} title="Edit">
                        <FaPen />
                      </button>
                      <button type="button" className="btn btn--sm btn--secondary" onClick={() => demote(p.id)} disabled={busy} title="Demote">
                        <FaTrash />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="camp-card-full-width">
        <h3 style={{ margin: '0 0 12px' }}>Assign customer to sales person</h3>
        <div className="admin-assign-row">
          <select
            value={assignCustomerId}
            onChange={(e) => setAssignCustomerId(e.target.value)}
            className="luxury-modal-input"
          >
            <option value="">Select customer…</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email}){u.sales_person_id ? ` — assigned #${u.sales_person_id}` : ''}
              </option>
            ))}
          </select>
          <select
            value={assignSalesId}
            onChange={(e) => setAssignSalesId(e.target.value)}
            className="luxury-modal-input"
          >
            <option value="">Unassign</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <button type="button" className="btn btn--sm btn--primary" onClick={assign} disabled={!assignCustomerId || busy}>
            Save assignment
          </button>
        </div>
      </div>

      {showCreate && (
        <div className="luxury-modal-overlay" style={{ zIndex: 1100 }} onClick={() => !busy && setShowCreate(false)}>
          <div className="luxury-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Create sales person</h3>
              <button type="button" className="btn btn--sm btn--secondary" onClick={() => setShowCreate(false)} aria-label="Close">
                <FaTimes />
              </button>
            </div>
            <form className="luxury-modal-form" onSubmit={createSales}>
              <label className="luxury-modal-label">Name</label>
              <input
                className="luxury-modal-input"
                value={createForm.name}
                onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
              <label className="luxury-modal-label">Email</label>
              <input
                type="email"
                className="luxury-modal-input"
                value={createForm.email}
                onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                required
              />
              <label className="luxury-modal-label">Password</label>
              <input
                type="password"
                className="luxury-modal-input"
                value={createForm.password}
                onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                required
                minLength={8}
              />
              <label className="luxury-modal-label">Confirm password</label>
              <input
                type="password"
                className="luxury-modal-input"
                value={createForm.password_confirmation}
                onChange={(e) => setCreateForm((f) => ({ ...f, password_confirmation: e.target.value }))}
                required
                minLength={8}
              />
              <label className="luxury-modal-label">Referral code (optional)</label>
              <input
                className="luxury-modal-input"
                value={createForm.referral_code}
                onChange={(e) => setCreateForm((f) => ({ ...f, referral_code: e.target.value }))}
                placeholder="Auto-generated if empty"
              />
              <div className="luxury-modal-actions">
                <button type="button" className="luxury-modal-cancel" onClick={() => setShowCreate(false)} disabled={busy}>Cancel</button>
                <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Creating…' : 'Create'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editTarget && (
        <div className="luxury-modal-overlay" style={{ zIndex: 1100 }} onClick={() => !busy && setEditTarget(null)}>
          <div className="luxury-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">
                {editTarget.promoteOnly ? 'Promote existing user' : 'Edit sales person'}
              </h3>
              <button type="button" className="btn btn--sm btn--secondary" onClick={() => setEditTarget(null)} aria-label="Close">
                <FaTimes />
              </button>
            </div>

            {!editTarget.promoteOnly && (
              <form className="luxury-modal-form" onSubmit={saveEdit}>
                <label className="luxury-modal-label">Name</label>
                <input
                  className="luxury-modal-input"
                  value={editForm.name}
                  onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                  required
                />
                <label className="luxury-modal-label">Email</label>
                <input
                  type="email"
                  className="luxury-modal-input"
                  value={editForm.email}
                  onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                  required
                />
                <label className="luxury-modal-label">Referral code</label>
                <input
                  className="luxury-modal-input"
                  value={editForm.referral_code}
                  onChange={(e) => setEditForm((f) => ({ ...f, referral_code: e.target.value }))}
                  required
                />
                <div className="luxury-modal-actions">
                  <button type="button" className="luxury-modal-cancel" onClick={() => setEditTarget(null)} disabled={busy}>Cancel</button>
                  <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
                </div>
              </form>
            )}

            <form className="luxury-modal-form" onSubmit={promoteExisting} style={{ borderTop: editTarget.promoteOnly ? undefined : '1px solid var(--border)', marginTop: editTarget.promoteOnly ? 0 : 8, paddingTop: editTarget.promoteOnly ? undefined : 16 }}>
              {!editTarget.promoteOnly && (
                <h4 style={{ margin: '0 0 12px', fontSize: 14 }}>Or promote another existing user</h4>
              )}
              <label className="luxury-modal-label">Existing user</label>
              <select
                className="luxury-modal-input"
                value={promoteUserId}
                onChange={(e) => setPromoteUserId(e.target.value)}
                required={!!editTarget.promoteOnly}
              >
                <option value="">Select user…</option>
                {nonSalesUsers.map((u) => (
                  <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
                ))}
              </select>
              <label className="luxury-modal-label">Referral code (optional)</label>
              <input
                className="luxury-modal-input"
                value={promoteCode}
                onChange={(e) => setPromoteCode(e.target.value)}
                placeholder="Auto-generated if empty"
              />
              <div className="luxury-modal-actions">
                {editTarget.promoteOnly && (
                  <button type="button" className="luxury-modal-cancel" onClick={() => setEditTarget(null)} disabled={busy}>Cancel</button>
                )}
                <button type="submit" className="btn btn--primary" disabled={!promoteUserId || busy}>
                  {busy ? 'Promoting…' : 'Promote to sales'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {customersTarget && (
        <div
          className="luxury-modal-overlay"
          style={{ zIndex: 1100 }}
          onClick={() => !busy && setCustomersTarget(null)}
        >
          <div
            className="luxury-modal luxury-modal--wide"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            style={{ maxWidth: 820 }}
          >
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">
                Customers — {customersTarget.name}
              </h3>
              <button
                type="button"
                className="btn btn--sm btn--secondary"
                onClick={() => setCustomersTarget(null)}
                aria-label="Close"
              >
                <FaTimes />
              </button>
            </div>
            <div className="luxury-modal-form" style={{ paddingTop: 0 }}>
              {customersLoading ? (
                <p style={{ color: 'var(--text-muted)' }}>Loading…</p>
              ) : customers.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No customers attributed to this sales person.</p>
              ) : (
                <div className="table-wrap data-surface">
                  <table className="admin-table admin-table--stack">
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th>Plan</th>
                        <th>Status</th>
                        <th>Pending</th>
                        <th>Paid</th>
                        <th>Joined</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {customers.map((c) => (
                        <tr key={c.id}>
                          <td data-label="Customer">
                            <div>{c.name}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.email}</div>
                          </td>
                          <td data-label="Plan">{c.plan?.name || '—'}</td>
                          <td data-label="Status">{c.subscription_status || '—'}</td>
                          <td data-label="Pending">{money(c.commission_pending_cents)}</td>
                          <td data-label="Paid">{money(c.commission_paid_cents)}</td>
                          <td data-label="Joined">{c.created_at ? formatDate(c.created_at) : '—'}</td>
                          <td data-label="Actions">
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="btn btn--sm btn--secondary"
                                onClick={() => removeCustomer(c.id)}
                                disabled={busy}
                                title="Remove from this sales person"
                              >
                                <FaUnlink /> Remove
                              </button>
                              <button
                                type="button"
                                className="btn btn--sm btn--secondary"
                                onClick={() => deleteCustomer(c)}
                                disabled={busy}
                                title="Delete user account"
                              >
                                <FaTrash /> Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="luxury-modal-actions" style={{ marginTop: 16 }}>
                <button
                  type="button"
                  className="luxury-modal-cancel"
                  onClick={() => setCustomersTarget(null)}
                  disabled={busy}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
