import React, { useCallback, useEffect, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { FaDownload, FaExternalLinkAlt, FaPlus } from 'react-icons/fa';
import { FiX } from 'react-icons/fi';

const fmtDate = (ts) => (ts
  ? new Date(ts * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
  : '—');

const currencySymbol = (c) => ({ usd: '$', gbp: '£', eur: '€' }[(c || 'usd').toLowerCase()] || '$');

function StatusBadge({ status }) {
  const style = {
    paid: { background: 'rgba(16,185,129,0.15)', color: '#059669' },
    open: { background: 'rgba(245,158,11,0.15)', color: '#b45309' },
    void: { background: 'rgba(100,116,139,0.15)', color: '#64748b' },
    uncollectible: { background: 'rgba(239,68,68,0.15)', color: '#dc2626' },
    draft: { background: 'rgba(100,116,139,0.15)', color: '#64748b' },
  }[status] || { background: 'rgba(100,116,139,0.15)', color: '#64748b' };

  return (
    <span style={{
      ...style,
      padding: '3px 10px',
      borderRadius: 999,
      fontSize: 11,
      fontWeight: 700,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    }}
    >
      {status}
    </span>
  );
}

export default function AdminUserInvoicesModal({ user, auth, onClose }) {
  const [invoices, setInvoices] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    description: '',
    amount: '',
    currency: (user?.plan?.currency || 'usd').toLowerCase(),
    collection_method: 'send_invoice',
    days_until_due: 30,
  });

  const loadInvoices = useCallback(() => {
    if (!user?.id) return;
    setLoading(true);
    setError('');
    axios.get(`${API}/admin/users/${user.id}/invoices`, auth())
      .then((r) => setInvoices(r.data.data || []))
      .catch((err) => {
        setError(err?.response?.data?.message || 'Could not load invoices.');
        setInvoices([]);
      })
      .finally(() => setLoading(false));
  }, [user?.id, auth]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  useEffect(() => {
    if (!user) return;
    setForm({
      description: '',
      amount: user.plan?.price_cents ? (user.plan.price_cents / 100).toFixed(2) : '',
      currency: (user.plan?.currency || 'usd').toLowerCase(),
      collection_method: 'send_invoice',
      days_until_due: 30,
    });
    setShowForm(false);
    setSuccess('');
    setError('');
  }, [user]);

  if (!user) return null;

  const handleCreate = async (e) => {
    e.preventDefault();
    const amountCents = Math.round(parseFloat(form.amount) * 100);
    if (!form.description.trim() || !amountCents || amountCents < 1) {
      setError('Enter a description and a valid amount.');
      return;
    }
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const r = await axios.post(`${API}/admin/users/${user.id}/invoices`, {
        description: form.description.trim(),
        amount_cents: amountCents,
        currency: form.currency,
        collection_method: form.collection_method,
        days_until_due: form.collection_method === 'send_invoice' ? Number(form.days_until_due) : undefined,
      }, auth());
      setSuccess(r.data.message || 'Invoice created.');
      setShowForm(false);
      setForm((f) => ({ ...f, description: '' }));
      loadInvoices();
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not create invoice.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="luxury-modal-overlay" style={{ zIndex: 1100 }} onClick={onClose}>
      <div className="luxury-modal luxury-modal--wide" style={{ maxWidth: 820 }} onClick={(e) => e.stopPropagation()}>
        <div className="luxury-modal-header">
          <div>
            <h3 className="luxury-modal-title">Customer invoices</h3>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              {user.name} · {user.email}
            </p>
          </div>
          <button type="button" className="luxury-modal-close" onClick={onClose}><FiX /></button>
        </div>

        <div className="luxury-modal-form" style={{ paddingTop: 0 }}>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Invoices created here are real Stripe invoices. The customer sees them on{' '}
            <strong>Billing → Billing history</strong>, with the same view and PDF download links.
          </p>

          {error && <div className="import-error-msg" style={{ marginBottom: 12 }}>{error}</div>}
          {success && (
            <div style={{
              marginBottom: 12, padding: 12, borderRadius: 10, fontSize: 14,
              background: 'rgba(16,185,129,0.12)', color: '#059669',
              border: '1px solid rgba(16,185,129,0.25)',
            }}
            >
              {success}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setShowForm((v) => !v)}
            >
              <FaPlus style={{ marginRight: 6 }} />
              {showForm ? 'Cancel' : 'Generate invoice'}
            </button>
          </div>

          {showForm && (
            <form onSubmit={handleCreate} className="camp-card" style={{ marginBottom: 16, padding: 16 }}>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Description *</label>
                <input
                  className="luxury-modal-input"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="e.g. Additional services — March 2026"
                  required
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 12 }}>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Amount *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    className="luxury-modal-input"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    required
                  />
                </div>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Currency</label>
                  <select
                    className="luxury-modal-input"
                    value={form.currency}
                    onChange={(e) => setForm({ ...form, currency: e.target.value })}
                    disabled={!!user.plan?.currency}
                  >
                    <option value="usd">USD</option>
                    <option value="gbp">GBP</option>
                    <option value="eur">EUR</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 12 }}>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Collection</label>
                  <select
                    className="luxury-modal-input"
                    value={form.collection_method}
                    onChange={(e) => setForm({ ...form, collection_method: e.target.value })}
                  >
                    <option value="send_invoice">Email invoice (customer pays)</option>
                    <option value="charge_automatically">Charge card on file</option>
                  </select>
                </div>
                {form.collection_method === 'send_invoice' && (
                  <div className="luxury-modal-field">
                    <label className="luxury-modal-label">Due in (days)</label>
                    <input
                      type="number"
                      min="1"
                      max="90"
                      className="luxury-modal-input"
                      value={form.days_until_due}
                      onChange={(e) => setForm({ ...form, days_until_due: e.target.value })}
                    />
                  </div>
                )}
              </div>
              <div className="luxury-modal-actions" style={{ marginTop: 8 }}>
                <button type="submit" className="luxury-modal-submit" disabled={saving}>
                  {saving ? 'Creating…' : 'Create invoice'}
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <p style={{ color: 'var(--text-muted)' }}>Loading invoices…</p>
          ) : !invoices?.length ? (
            <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>No invoices for this customer yet.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="admin-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Number</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td>{fmtDate(inv.created)}</td>
                      <td style={{ fontFamily: 'monospace', fontSize: 12 }}>{inv.number || inv.id}</td>
                      <td><StatusBadge status={inv.status} /></td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                        {currencySymbol(inv.currency)}{(inv.total / 100).toFixed(2)}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          {inv.hosted_invoice_url && (
                            <a
                              href={inv.hosted_invoice_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn--secondary btn--sm"
                              title="View on Stripe"
                            >
                              <FaExternalLinkAlt />
                            </a>
                          )}
                          {inv.invoice_pdf && (
                            <a
                              href={inv.invoice_pdf}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn--secondary btn--sm"
                              title="Download PDF"
                            >
                              <FaDownload />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
