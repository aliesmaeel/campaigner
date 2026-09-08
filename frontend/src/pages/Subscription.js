import React, { useEffect, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Link } from 'react-router-dom';
import {
  FaCheckCircle, FaTimes, FaUndo, FaExclamationTriangle, FaInfoCircle, FaCreditCard,
} from 'react-icons/fa';
import Layout from '../components/Layout';
import { currencySymbol as currencySym, isPaidSubscription } from '../utils/billingUsage';
import { formatDate } from '../utils/dates';

export default function Subscription() {
  const [billing, setBilling] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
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
    } finally { setLoading(false); }
  };

  const cancel = async () => {
    setActionLoading(true);
    setError(''); setSuccess('');
    try {
      const r = await axios.post(`${API}/billing/cancel-at-period-end`, {}, auth());
      setSuccess(r.data.message);
      setConfirmCancel(false);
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

  const cancelScheduledChange = async () => {
    if (!window.confirm('Cancel the scheduled plan change? You’ll stay on your current plan.')) return;
    setActionLoading(true);
    setError(''); setSuccess('');
    try {
      const r = await axios.post(`${API}/billing/cancel-scheduled-change`, {}, auth());
      setSuccess(r.data.message);
      fetchBilling();
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not cancel scheduled change.');
    } finally { setActionLoading(false); }
  };

  if (loading) {
    return (
      <Layout title="Manage subscription">
        <div className="camp-card"><p style={{ color: 'var(--text-muted)' }}>Loading…</p></div>
      </Layout>
    );
  }

  const isActive = isPaidSubscription(billing?.subscription_status);
  const hasCanceled = !!billing?.canceled_at;
  const hasScheduledDowngrade = !!billing?.next_plan?.id;
  const credit = creditCents(billing);
  const sym = currencySym(billing?.plan?.currency || billing?.payg?.overage_currency);

  return (
    <Layout title="Manage subscription">
      <div style={S.page}>
        {success && <Banner type="success">{success}</Banner>}
        {error && <Banner type="error">{error}</Banner>}

        {!isActive ? (
          <div className="camp-card">
            <h3 className="camp-card__title">No active subscription</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: 14, margin: '0 0 14px' }}>
              You're on the free tier right now. Visit Plan & usage or pick a paid plan to subscribe.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Link to="/usage" className="btn btn--secondary btn--sm">Plan & usage</Link>
              <Link to="/billing/plans" className="btn btn--primary btn--sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <FaCreditCard /> View plans
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="camp-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                <div style={S.activeBadge}><FaCheckCircle /></div>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={S.eyebrow}>Current subscription</div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {billing.plan.name} — {sym}{(billing.plan.price_cents / 100).toFixed(2)}/{billing.plan.interval}
                  </div>
                  {billing.current_period_end && (
                    <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                      {hasCanceled
                        ? <>Access ends <strong>{fmtDate(billing.current_period_end)}</strong></>
                        : <>Renews <strong>{fmtDate(billing.current_period_end)}</strong></>}
                    </div>
                  )}
                </div>
                {credit > 0 && (
                  <div style={S.creditCard}>
                    <div style={S.eyebrow}>Account credit</div>
                    <div style={S.creditValue}>
                      {sym}{(credit / 100).toFixed(2)}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      Applied automatically to your next invoice
                    </div>
                  </div>
                )}
              </div>
              <p style={{ ...S.body, marginTop: 14 }}>
                Usage meters, email remaining, and Pay-As-You-Go live on{' '}
                <Link to="/usage" style={S.link}>Plan & usage</Link>.
              </p>
            </div>

            {/* Scheduled downgrade banner */}
            {hasScheduledDowngrade && !hasCanceled && (
              <div style={S.bannerInfo}>
                <FaInfoCircle style={{ fontSize: 20, color: '#2563EB', flexShrink: 0 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    Switching to {billing.next_plan.name} on {fmtDate(billing.next_change_at)}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                    You'll keep your current {billing.plan?.name} features until then.
                  </div>
                </div>
                <button onClick={cancelScheduledChange} disabled={actionLoading} className="btn btn--secondary btn--sm">
                  <FaUndo /> Cancel change
                </button>
              </div>
            )}

            {/* Cancellation pending banner */}
            {hasCanceled ? (
              <div className="camp-card">
                <div style={S.iconRow}>
                  <div style={{ ...S.iconBadge, background: 'rgba(239,68,68,0.15)', color: '#dc2626' }}>
                    <FaTimes />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={S.eyebrow}>Subscription canceled</div>
                    <h3 style={S.heading}>Your access ends on {fmtDate(billing.current_period_end)}</h3>
                    <p style={S.body}>
                      You'll keep <strong>{billing.plan?.name}</strong> features until then. You can reactivate anytime before that date — no new charge.
                    </p>
                  </div>
                </div>
                <button onClick={reactivate} disabled={actionLoading} className="btn btn--primary"
                  style={{ marginTop: 16, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <FaUndo /> Reactivate subscription
                </button>
              </div>
            ) : (
              /* Cancel section */
              <div className="camp-card">
                <div style={S.iconRow}>
                  <div style={{ ...S.iconBadge, background: 'rgba(245,158,11,0.15)', color: '#b45309' }}>
                    <FaExclamationTriangle />
                  </div>
                  <div style={{ flex: 1 }}>
                    <h3 style={S.heading}>Cancel your subscription</h3>
                    <p style={S.body}>
                      Cancellation takes effect at the end of your current billing period. You'll keep full access until{' '}
                      <strong>{fmtDate(billing.current_period_end)}</strong>, and no further charges will be made after that.
                    </p>
                  </div>
                </div>

                <div style={S.bulletBox}>
                  <div style={{ ...S.eyebrow, marginBottom: 8 }}>What happens when you cancel</div>
                  <ul style={S.bullets}>
                    <li><FaCheckCircle style={S.bulletIcon} /> Access continues until {fmtDate(billing.current_period_end)}</li>
                    <li><FaCheckCircle style={S.bulletIcon} /> Your card won't be charged again at renewal</li>
                    <li><FaCheckCircle style={S.bulletIcon} /> Workspaces, contacts, and campaigns stay intact</li>
                    <li><FaCheckCircle style={S.bulletIcon} /> After the end date, your account drops to the free tier</li>
                    <li><FaCheckCircle style={S.bulletIcon} /> Reactivate anytime before that date with one click</li>
                  </ul>
                </div>

                <div style={S.refundHint}>
                  <strong>Looking for a refund?</strong> Charges are non-refundable after the 24-hour trial window. See the{' '}
                  <Link to="/refund-policy" style={S.link}>refund policy</Link> for details.
                </div>

                <div style={{ marginTop: 18 }}>
                  {!confirmCancel ? (
                    <button onClick={() => setConfirmCancel(true)} className="btn btn--danger"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <FaTimes /> I want to cancel
                    </button>
                  ) : (
                    <div style={S.confirmRow}>
                      <span style={{ fontSize: 14, fontWeight: 600, color: '#dc2626' }}>
                        Are you sure? This stops renewal on {fmtDate(billing.current_period_end)}.
                      </span>
                      <button onClick={() => setConfirmCancel(false)} className="btn btn--secondary" disabled={actionLoading}>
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
          </>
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

const creditCents = (b) =>
  b?.available_credit > 0 ? b.available_credit
  : (b?.customer_balance < 0 ? Math.abs(b.customer_balance) : 0);

const fmtDate = (iso) => iso ? formatDate(iso, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

const S = {
  page: { maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 },
  eyebrow: { fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 },
  heading: { fontSize: 18, fontWeight: 700, color: 'var(--text-primary)', margin: '4px 0 6px' },
  body: { fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.6, margin: 0 },
  activeBadge: {
    width: 44, height: 44, borderRadius: 12, display: 'grid', placeItems: 'center',
    background: 'rgba(16,185,129,0.15)', color: '#059669', fontSize: 22,
  },
  creditCard: {
    minWidth: 160, padding: '10px 14px', borderRadius: 10,
    background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)',
  },
  creditValue: { fontSize: 22, fontWeight: 700, color: '#059669', marginTop: 2, fontVariantNumeric: 'tabular-nums' },
  bannerInfo: {
    display: 'flex', alignItems: 'center', gap: 12,
    padding: 14, borderRadius: 12, flexWrap: 'wrap',
    background: 'rgba(37,99,235,0.06)', border: '1px solid rgba(37,99,235,0.25)',
  },
  iconRow: { display: 'flex', alignItems: 'flex-start', gap: 14 },
  iconBadge: { width: 44, height: 44, borderRadius: 12, display: 'grid', placeItems: 'center', fontSize: 20, flexShrink: 0 },
  bulletBox: { marginTop: 18, padding: 14, borderRadius: 12, background: 'var(--bg-surface)', border: '1px solid var(--glass-border)' },
  bullets: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  bulletIcon: { color: '#059669', fontSize: 12, flexShrink: 0, marginRight: 8 },
  refundHint: { marginTop: 14, padding: 10, borderRadius: 8, background: 'rgba(37,99,235,0.06)', border: '1px solid rgba(37,99,235,0.2)', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 },
  confirmRow: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  link: { color: 'var(--accent, #2563EB)', fontWeight: 600 },
};
