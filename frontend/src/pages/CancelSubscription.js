import React, { useEffect, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { FaArrowLeft, FaTimes, FaUndo, FaExclamationTriangle, FaCheckCircle } from 'react-icons/fa';
import Layout from '../components/Layout';
import { formatDate } from '../utils/dates';



export default function CancelSubscription() {
  const [billing, setBilling] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

  useEffect(() => { fetchBilling(); }, []);

  const fetchBilling = async () => {
    setLoading(true);
    try {
      const r = await axios.get(`${API}/billing/status`, auth());
      setBilling(r.data);
    } catch {
      setBilling(null);
    } finally {
      setLoading(false);
    }
  };

  const cancel = async () => {
    setActionLoading(true);
    setError(''); setSuccess('');
    try {
      const r = await axios.post(`${API}/billing/cancel-at-period-end`, {}, auth());
      setSuccess(r.data.message);
      setConfirmed(false);
      fetchBilling();
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not cancel your subscription.');
    } finally { setActionLoading(false); }
  };

  const reactivate = async () => {
    setActionLoading(true);
    setError(''); setSuccess('');
    try {
      const r = await axios.post(`${API}/billing/reactivate`, {}, auth());
      setSuccess(r.data.message);
      fetchBilling();
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not reactivate your subscription.');
    } finally { setActionLoading(false); }
  };

  const isActive = billing?.subscription_status === 'active';
  const hasCanceled = !!billing?.canceled_at;

  return (
    <Layout title="Cancel subscription">
      <div style={S.page}>
        <Link to="/billing/plans" style={S.back}>
          <FaArrowLeft style={{ fontSize: 11 }} /> Back to billing
        </Link>

        {success && <Banner type="success">{success}</Banner>}
        {error && <Banner type="error">{error}</Banner>}

        {loading ? (
          <div className="camp-card"><p style={{ color: 'var(--text-muted)' }}>Loading…</p></div>
        ) : !isActive ? (
          <div className="camp-card">
            <h3 className="camp-card__title">Nothing to cancel</h3>
            <p style={{ color: 'var(--text-muted)' }}>
              You don't have an active subscription right now. Visit the <Link to="/billing/plans" style={S.link}>billing page</Link> to subscribe.
            </p>
          </div>
        ) : hasCanceled ? (
          /* Already canceled — show reactivation option */
          <div className="camp-card">
            <div style={S.iconRow}>
              <div style={{ ...S.iconBadge, background: 'rgba(239,68,68,0.15)', color: '#dc2626' }}>
                <FaTimes />
              </div>
              <div style={{ flex: 1 }}>
                <div style={S.eyebrow}>Subscription canceled</div>
                <h3 style={S.heading}>Your access ends on {fmtDate(billing.current_period_end)}</h3>
                <p style={S.body}>
                  You can keep using <strong>{billing.plan?.name}</strong> until then. If you change your mind, you can reactivate anytime before that date — no new charge required.
                </p>
              </div>
            </div>

            <button onClick={reactivate} disabled={actionLoading} className="btn btn--primary"
              style={{ marginTop: 16, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <FaUndo /> Reactivate subscription
            </button>
          </div>
        ) : (
          /* Active — show cancel confirmation flow */
          <div className="camp-card">
            <div style={S.iconRow}>
              <div style={{ ...S.iconBadge, background: 'rgba(245,158,11,0.15)', color: '#b45309' }}>
                <FaExclamationTriangle />
              </div>
              <div style={{ flex: 1 }}>
                <div style={S.eyebrow}>You're on {billing.plan?.name}</div>
                <h3 style={S.heading}>Cancel your subscription</h3>
                <p style={S.body}>
                  Cancellation takes effect at the end of your current billing period — you'll keep full access until{' '}
                  <strong>{fmtDate(billing.current_period_end)}</strong>. No further charges will be made after that.
                </p>
              </div>
            </div>

            <div style={S.bulletBox}>
              <div style={{ ...S.eyebrow, marginBottom: 8 }}>What happens when you cancel</div>
              <ul style={S.bullets}>
                <li><FaCheckCircle style={S.bulletIcon} /> You keep access to {billing.plan?.name} until {fmtDate(billing.current_period_end)}</li>
                <li><FaCheckCircle style={S.bulletIcon} /> Your card won't be charged again at the next renewal</li>
                <li><FaCheckCircle style={S.bulletIcon} /> Your data (workspaces, contacts, campaigns) stays put — nothing is deleted</li>
                <li><FaCheckCircle style={S.bulletIcon} /> After the end date, your account drops to the free tier (1 workspace, 100 contacts, 500 emails/month)</li>
                <li><FaCheckCircle style={S.bulletIcon} /> You can reactivate anytime before that date with one click — no new charge</li>
              </ul>
            </div>

            <div style={S.refundHint}>
              <strong>Looking for a refund?</strong> Charges are non-refundable after the 24-hour trial window. See the{' '}
              <Link to="/refund-policy" style={S.link}>refund policy</Link> for details, or email{' '}
              <a href="mailto:info@SwiftCampaign.net" style={S.link}>info@SwiftCampaign.net</a> for exceptions.
            </div>

            <div style={{ marginTop: 20 }}>
              {!confirmed ? (
                <button onClick={() => setConfirmed(true)} className="btn btn--danger"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <FaTimes /> I want to cancel
                </button>
              ) : (
                <div style={S.confirmRow}>
                  <span style={{ fontSize: 14, fontWeight: 600, color: '#dc2626' }}>
                    Are you sure? This will stop your renewal on {fmtDate(billing.current_period_end)}.
                  </span>
                  <button onClick={() => setConfirmed(false)} className="btn btn--secondary" disabled={actionLoading}>
                    Keep my subscription
                  </button>
                  <button onClick={cancel} className="btn btn--danger" disabled={actionLoading}>
                    {actionLoading ? 'Canceling…' : 'Yes, cancel'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}

const Banner = ({ type, children }) => (
  <div style={{
    padding: 12, borderRadius: 10, fontSize: 14,
    background: type === 'success' ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
    color: type === 'success' ? '#059669' : '#dc2626',
    border: `1px solid ${type === 'success' ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.25)'}`,
  }}>{children}</div>
);

const fmtDate = (iso) => iso ? formatDate(iso, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

const S = {
  page: { maxWidth: 720, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 },
  back: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--text-muted)', fontWeight: 600, textDecoration: 'none' },
  eyebrow: { fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 },
  heading: { fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', margin: '4px 0 6px' },
  body: { fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.6, margin: 0 },
  iconRow: { display: 'flex', alignItems: 'flex-start', gap: 14 },
  iconBadge: { width: 44, height: 44, borderRadius: 12, display: 'grid', placeItems: 'center', fontSize: 20, flexShrink: 0 },
  bulletBox: { marginTop: 18, padding: 14, borderRadius: 12, background: 'var(--bg-surface)', border: '1px solid var(--glass-border)' },
  bullets: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  bulletIcon: { color: '#059669', fontSize: 12, flexShrink: 0, marginRight: 8 },
  refundHint: { marginTop: 14, padding: 10, borderRadius: 8, background: 'rgba(37,99,235,0.06)', border: '1px solid rgba(37,99,235,0.2)', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 },
  confirmRow: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  link: { color: 'var(--accent, #2563EB)', fontWeight: 600 },
};
