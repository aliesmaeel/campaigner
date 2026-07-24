import React, { useEffect, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Navigate } from 'react-router-dom';
import { FaCopy, FaCheck, FaUsers, FaDollarSign, FaClock, FaCheckCircle } from 'react-icons/fa';
import Layout from '../components/Layout';

const money = (cents, currency = 'usd') => {
  const sym = ({ usd: '$', gbp: '£', eur: '€' }[String(currency).toLowerCase()]) || '$';
  return `${sym}${((cents || 0) / 100).toFixed(2)}`;
};

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

export default function SalesDashboard() {
  const [me, setMe] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [commissions, setCommissions] = useState([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const meRes = await axios.get(`${API}/auth/me`, auth());
        const profile = meRes.data?.user ?? meRes.data;
        if (cancelled) return;
        setMe(profile);
        if (!profile?.is_sales) {
          setLoading(false);
          return;
        }
        const [dash, list] = await Promise.all([
          axios.get(`${API}/sales/dashboard`, auth()),
          axios.get(`${API}/sales/commissions`, auth()),
        ]);
        if (cancelled) return;
        setData(dash.data);
        setCommissions(list.data?.data || list.data || []);
      } catch (err) {
        if (!cancelled) setError(err.response?.data?.message || 'Failed to load sales dashboard');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!me?.is_sales) return;
    const params = statusFilter ? { status: statusFilter } : {};
    axios.get(`${API}/sales/commissions`, { ...auth(), params })
      .then((r) => setCommissions(r.data?.data || r.data || []))
      .catch(() => {});
  }, [statusFilter, me?.is_sales]);

  const copyLink = async () => {
    const url = data?.referral_url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  if (loading) {
    return (
      <Layout title="Sales">
        <div style={{ padding: 24, color: 'var(--text-muted)' }}>Loading…</div>
      </Layout>
    );
  }

  if (me && !me.is_sales) {
    return <Navigate to="/workspaces" replace />;
  }

  if (error) {
    return (
      <Layout title="Sales">
        <div className="camp-card"><p style={{ color: 'var(--danger, #c0392b)' }}>{error}</p></div>
      </Layout>
    );
  }

  return (
    <Layout title="Sales">
      <div style={{ display: 'grid', gap: 20 }}>
        <div className="camp-card">
          <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>Your referral link</h2>
          <p style={{ margin: '0 0 12px', color: 'var(--text-muted)', fontSize: 14 }}>
            Share this link. New signups are attributed to you. On each paid invoice you earn{' '}
            {data?.commission_percentage ?? 15}% of{' '}
            {Math.round((data?.commission_base_rate ?? 0.7) * 100)}% of the payment
            {' '}($500 → ${((500 * (data?.commission_base_rate ?? 0.7) * (data?.commission_percentage ?? 15)) / 100).toFixed(0)}).
          </p>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <code style={{
              flex: 1,
              minWidth: 200,
              padding: '10px 12px',
              background: 'var(--bg-muted, var(--bg-elevated))',
              borderRadius: 8,
              fontSize: 13,
              wordBreak: 'break-all',
            }}>
              {data?.referral_url || '—'}
            </code>
            <button type="button" className="btn btn--sm btn--primary" onClick={copyLink} disabled={!data?.referral_url}>
              {copied ? <><FaCheck /> Copied</> : <><FaCopy /> Copy</>}
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
          <Stat icon={<FaUsers />} label="Customers" value={String(data?.customers_count ?? 0)} />
          <Stat icon={<FaUsers />} label="Active subscribed" value={String(data?.active_customers_count ?? 0)} />
          <Stat icon={<FaDollarSign />} label="Monthly revenue" value={money(data?.monthly_revenue_cents)} />
          <Stat icon={<FaClock />} label="Pending commission" value={money(data?.commission_pending_cents)} />
          <Stat icon={<FaCheckCircle />} label="Paid commission" value={money(data?.commission_paid_cents)} />
        </div>

        <div className="camp-card data-surface">
          <h2 style={{ margin: '0 0 12px', fontSize: 18 }}>Referred customers</h2>
          {(data?.customers || []).length === 0 ? (
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>No customers yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Plan</th>
                    <th>Status</th>
                    <th>Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {data.customers.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      <td>{c.email}</td>
                      <td>{c.plan?.name || '—'}</td>
                      <td>{c.subscription_status || '—'}</td>
                      <td>{c.created_at ? new Date(c.created_at).toLocaleDateString() : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="camp-card data-surface">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>Commissions</h2>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="luxury-input"
              style={{ width: 'auto', minWidth: 140 }}
            >
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="paid">Paid</option>
              <option value="void">Void</option>
            </select>
          </div>
          {commissions.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>No commissions yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Payment</th>
                    <th>Commission</th>
                    <th>%</th>
                    <th>Status</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {commissions.map((row) => (
                    <tr key={row.id}>
                      <td>{row.customer?.name || row.customer?.email || `#${row.customer_id}`}</td>
                      <td>{money(row.payment_amount_cents, row.currency)}</td>
                      <td>{money(row.amount_cents, row.currency)}</td>
                      <td>{row.percentage}%</td>
                      <td style={{ textTransform: 'capitalize' }}>{row.status}</td>
                      <td>{row.created_at ? new Date(row.created_at).toLocaleDateString() : '—'}</td>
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

function Stat({ icon, label, value }) {
  return (
    <div className="camp-card" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <div style={{ fontSize: 22, color: 'var(--accent, var(--primary))', opacity: 0.9 }}>{icon}</div>
      <div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{label}</div>
        <div style={{ fontSize: 20, fontWeight: 600 }}>{value}</div>
      </div>
    </div>
  );
}
