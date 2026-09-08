import React, { useEffect, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { FaArrowLeft, FaFileInvoiceDollar, FaDownload, FaExternalLinkAlt } from 'react-icons/fa';
import Layout from '../components/Layout';
import { formatDate } from '../utils/dates';

export default function BillingHistory() {
  const [invoices, setInvoices] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('token');
    axios.get(`${API}/billing/invoices`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => setInvoices(r.data.data || []))
      .catch(err => {
        setError(err?.response?.data?.message || 'Could not load invoices.');
        setInvoices([]);
      });
  }, []);

  return (
    <Layout title="Billing history">
      <div style={S.page}>
        <Link to="/billing/plans" style={S.back}>
          <FaArrowLeft style={{ fontSize: 11 }} /> Back to billing
        </Link>

        {error && (
          <div style={S.errorBanner}>{error}</div>
        )}

        <div className="camp-card">
          <h3 className="camp-card__title">Past invoices</h3>

          {invoices === null ? (
            <div style={S.empty}>Loading…</div>
          ) : invoices.length === 0 ? (
            <div style={S.empty}>
              <FaFileInvoiceDollar style={{ fontSize: 32, color: 'var(--text-muted)', marginBottom: 8 }} />
              <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>
                No invoices yet. Once Stripe bills you, they'll appear here.
              </div>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="admin-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Number</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map(inv => (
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
                            <a href={inv.hosted_invoice_url} target="_blank" rel="noopener noreferrer"
                              className="btn btn--secondary btn--sm" title="View on Stripe">
                              <FaExternalLinkAlt />
                            </a>
                          )}
                          {inv.invoice_pdf && (
                            <a href={inv.invoice_pdf} target="_blank" rel="noopener noreferrer"
                              className="btn btn--secondary btn--sm" title="Download PDF">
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
    </Layout>
  );
}

const StatusBadge = ({ status }) => {
  const style = {
    paid:           { background: 'rgba(16,185,129,0.15)', color: '#059669' },
    open:           { background: 'rgba(245,158,11,0.15)', color: '#b45309' },
    void:           { background: 'rgba(100,116,139,0.15)', color: '#64748b' },
    uncollectible:  { background: 'rgba(239,68,68,0.15)',  color: '#dc2626' },
    draft:          { background: 'rgba(100,116,139,0.15)', color: '#64748b' },
  }[status] || { background: 'rgba(100,116,139,0.15)', color: '#64748b' };
  return (
    <span style={{ ...style, padding: '3px 10px', borderRadius: 999, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4 }}>
      {status}
    </span>
  );
};

const fmtDate = (ts) => ts ? formatDate(ts * 1000, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const currencySymbol = (c) => ({ usd: '$', gbp: '£', eur: '€' }[(c || 'usd').toLowerCase()] || '$');

const S = {
  page: { maxWidth: 960, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 },
  back: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--text-muted)', fontWeight: 600, textDecoration: 'none' },
  empty: { padding: 32, textAlign: 'center' },
  errorBanner: {
    padding: 12, borderRadius: 10, fontSize: 14,
    background: 'rgba(239,68,68,0.12)', color: '#dc2626',
    border: '1px solid rgba(239,68,68,0.25)',
  },
};
