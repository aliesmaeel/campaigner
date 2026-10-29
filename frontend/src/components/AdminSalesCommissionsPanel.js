import React, { useCallback, useEffect, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { FaCheck, FaUndo, FaBan, FaSync } from 'react-icons/fa';
import { formatDate } from '../utils/dates';

const money = (cents, currency = 'usd') => {
  const sym = ({ usd: '$', gbp: '£', eur: '€' }[String(currency).toLowerCase()]) || '$';
  return `${sym}${((cents || 0) / 100).toFixed(2)}`;
};

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

export default function AdminSalesCommissionsPanel() {
  const [people, setPeople] = useState([]);
  const [commissions, setCommissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [salesFilter, setSalesFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (statusFilter) params.status = statusFilter;
      if (salesFilter) params.sales_person_id = salesFilter;
      const [p, c] = await Promise.all([
        axios.get(`${API}/admin/sales-people`, auth()),
        axios.get(`${API}/admin/commissions`, { ...auth(), params }),
      ]);
      setPeople(p.data || []);
      setCommissions(c.data?.data || []);
      setSelected([]);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load commissions');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, salesFilter]);

  useEffect(() => { load(); }, [load]);

  const markPaid = async (id) => {
    setBusy(true);
    try {
      await axios.post(`${API}/admin/commissions/${id}/mark-paid`, {}, auth());
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to mark paid');
    } finally {
      setBusy(false);
    }
  };

  const markPending = async (id) => {
    setBusy(true);
    try {
      await axios.post(`${API}/admin/commissions/${id}/mark-pending`, {}, auth());
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to mark pending');
    } finally {
      setBusy(false);
    }
  };

  const voidOne = async (id) => {
    if (!window.confirm('Void this commission?')) return;
    setBusy(true);
    try {
      await axios.post(`${API}/admin/commissions/${id}/void`, {}, auth());
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to void');
    } finally {
      setBusy(false);
    }
  };

  const markPaidBulk = async () => {
    if (!selected.length) return;
    setBusy(true);
    try {
      await axios.post(`${API}/admin/commissions/mark-paid-bulk`, { ids: selected }, auth());
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to mark paid');
    } finally {
      setBusy(false);
    }
  };

  const markPendingBulk = async () => {
    if (!selected.length) return;
    setBusy(true);
    try {
      await axios.post(`${API}/admin/commissions/mark-pending-bulk`, { ids: selected }, auth());
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to mark pending');
    } finally {
      setBusy(false);
    }
  };

  const selectableIds = commissions
    .filter((row) => row.status === 'pending' || row.status === 'paid')
    .map((row) => row.id);

  const toggleSelect = (id) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectedPending = commissions.filter((r) => selected.includes(r.id) && r.status === 'pending');
  const selectedPaid = commissions.filter((r) => selected.includes(r.id) && r.status === 'paid');

  if (loading && !commissions.length && !people.length) {
    return <div style={{ color: 'var(--text-muted)' }}>Loading commissions…</div>;
  }

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {error && (
        <div className="camp-card" style={{ color: 'var(--danger, #c0392b)' }}>{error}</div>
      )}

      <div className="camp-card-full-width data-surface" style={{ padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0 }}>Commissions</h3>
            <p style={{ margin: '6px 0 0', color: 'var(--text-muted)', fontSize: 13 }}>
              Pay the sales person outside the app, then toggle rows between Pending and Paid here.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="luxury-modal-input"
              style={{ width: 'auto' }}
            >
              <option value="">All</option>
              <option value="pending">Pending</option>
              <option value="paid">Paid</option>
              <option value="void">Void</option>
            </select>
            <select
              value={salesFilter}
              onChange={(e) => setSalesFilter(e.target.value)}
              className="luxury-modal-input"
              style={{ width: 'auto', minWidth: 160 }}
            >
              <option value="">All sales people</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <button type="button" className="btn btn--sm btn--secondary" onClick={load} disabled={busy}>
              <FaSync /> Refresh
            </button>
            <button
              type="button"
              className="btn btn--sm btn--primary"
              onClick={markPaidBulk}
              disabled={!selectedPending.length || busy}
            >
              <FaCheck /> Mark paid ({selectedPending.length})
            </button>
            <button
              type="button"
              className="btn btn--sm btn--secondary"
              onClick={markPendingBulk}
              disabled={!selectedPaid.length || busy}
            >
              <FaUndo /> Mark pending ({selectedPaid.length})
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th />
                <th>Sales</th>
                <th>Customer</th>
                <th>Payment</th>
                <th>Commission</th>
                <th>Status</th>
                <th>Date</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {commissions.length === 0 ? (
                <tr><td colSpan={8} style={{ color: 'var(--text-muted)' }}>No commissions.</td></tr>
              ) : commissions.map((row) => (
                <tr key={row.id}>
                  <td>
                    {selectableIds.includes(row.id) && (
                      <input
                        type="checkbox"
                        checked={selected.includes(row.id)}
                        onChange={() => toggleSelect(row.id)}
                      />
                    )}
                  </td>
                  <td>{row.sales_person?.name || '—'}</td>
                  <td>{row.customer?.name || row.customer?.email || '—'}</td>
                  <td>{money(row.payment_amount_cents, row.currency)}</td>
                  <td>{money(row.amount_cents, row.currency)}</td>
                  <td style={{ textTransform: 'capitalize' }}>{row.status}</td>
                  <td>{row.created_at ? formatDate(row.created_at) : '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {row.status === 'pending' && (
                      <>
                        <button type="button" className="btn btn--sm btn--primary" onClick={() => markPaid(row.id)} disabled={busy}>
                          <FaCheck /> Mark paid
                        </button>{' '}
                        <button type="button" className="btn btn--sm btn--secondary" onClick={() => voidOne(row.id)} disabled={busy}>
                          <FaBan /> Void
                        </button>
                      </>
                    )}
                    {row.status === 'paid' && (
                      <button type="button" className="btn btn--sm btn--secondary" onClick={() => markPending(row.id)} disabled={busy}>
                        <FaUndo /> Mark pending
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
