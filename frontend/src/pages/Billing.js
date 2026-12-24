import React, { useEffect, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { useSearchParams } from 'react-router-dom';
import { FaCheckCircle, FaCheck, FaCreditCard } from 'react-icons/fa';
import Layout from '../components/Layout';
import { formatDate } from '../utils/dates';



export default function Billing() {
  const [params] = useSearchParams();
  const [plans, setPlans] = useState([]);
  const [billing, setBilling] = useState(null);
  const [selectedPlanSlug, setSelectedPlanSlug] = useState(
    params.get('plan') || localStorage.getItem('pending_plan') || ''
  );
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [billingInterval, setBillingInterval] = useState(
    () => localStorage.getItem('pending_billing_interval') || 'month',
  );
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

  useEffect(() => {
    axios.get(`${API}/plans`).then(r => setPlans(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    fetchBilling();
  }, []);

  useEffect(() => {
    if (params.get('checkout') === 'success') {
      localStorage.removeItem('pending_plan');
      localStorage.removeItem('pending_billing_interval');
      const sessionId = params.get('session_id');
      if (sessionId) {
        axios.post(`${API}/billing/confirm`, { session_id: sessionId }, auth())
          .then(() => { setSuccess('Subscription activated.'); fetchBilling(); })
          .catch(err => {
            setError(err?.response?.data?.message || 'Could not verify subscription.');
            fetchBilling();
          });
      } else {
        setSuccess('Subscription activated.');
        fetchBilling();
      }
    } else if (params.get('checkout') === 'cancel') {
      setError('Checkout was canceled.');
    }
  }, [params]);

  const fetchBilling = async () => {
    try {
      const r = await axios.get(`${API}/billing/status`, auth());
      setBilling(r.data);
      if (r.data?.billing_interval) {
        setBillingInterval(r.data.billing_interval);
      }
    } catch { setBilling(null); }
  };

  const isActive = billing?.subscription_status === 'active';
  const currentPlan = billing?.plan;
  const selectedPlan = plans.find(p => p.slug === selectedPlanSlug);
  const currentInterval = billing?.billing_interval || 'month';

  const monthlyEquivalent = (plan, interval) => {
    if (!plan) return 0;
    if (interval === 'year' && plan.annual_price_cents) {
      return Math.round(plan.annual_price_cents / 12);
    }
    return plan.price_cents;
  };

  const displayPriceCents = (plan, interval) => {
    if (!plan) return 0;
    if (interval === 'year' && plan.annual_price_cents) return plan.annual_price_cents;
    return plan.price_cents;
  };

  const stripePriceAvailable = (plan, interval) => {
    if (!plan) return false;
    if (interval === 'year') return Boolean(plan.stripe_annual_price_id);
    return Boolean(plan.stripe_price_id);
  };

  const isUpgrade = currentPlan && selectedPlan
    && monthlyEquivalent(selectedPlan, billingInterval) > monthlyEquivalent(currentPlan, currentInterval);
  const isDowngrade = currentPlan && selectedPlan
    && monthlyEquivalent(selectedPlan, billingInterval) < monthlyEquivalent(currentPlan, currentInterval);
  const isSelectedCurrent = isActive && selectedPlan && currentPlan?.id === selectedPlan.id;

  const annualSavings = (plan) => {
    if (!plan?.annual_price_cents || !plan.price_cents) return null;
    return Math.round(100 * (1 - plan.annual_price_cents / (plan.price_cents * 12)));
  };

  const startCheckout = async () => {
    if (!selectedPlan) { setError('Pick a plan first.'); return; }
    if (!stripePriceAvailable(selectedPlan, billingInterval)) {
      setError('This plan is not yet available for the selected billing period.'); return;
    }
    setCheckoutLoading(true);
    setError(''); setSuccess('');
    try {
      const r = await axios.post(
        `${API}/billing/checkout`,
        { plan_id: selectedPlan.id, billing_interval: billingInterval },
        auth(),
      );
      localStorage.removeItem('pending_plan');
      localStorage.removeItem('pending_billing_interval');

      if (r.data.switched) {
        const c = r.data.charge;
        let msg = r.data.message;
        if (c?.hosted_invoice_url) {
          msg = (
            <span>
              {msg}{' '}
              <a href={c.hosted_invoice_url} target="_blank" rel="noopener noreferrer"
                style={{ color: '#059669', fontWeight: 700, textDecoration: 'underline' }}>
                View receipt →
              </a>
            </span>
          );
        }
        setSuccess(msg);
        setCheckoutLoading(false);
        fetchBilling();
      } else if (r.data.scheduled) {
        setSuccess(r.data.message);
        setCheckoutLoading(false);
        fetchBilling();
      } else if (r.data.url) {
        window.location.href = r.data.url;
      } else {
        setError('Unexpected response from billing service.');
        setCheckoutLoading(false);
      }
    } catch (err) {
      const data = err?.response?.data;
      setError(data?.message || 'Could not start checkout.');
      setCheckoutLoading(false);
    }
  };

  return (
    <Layout title="Billing & Plans">
      <div style={S.page}>

        {success && <Banner type="success" text={success} />}
        {error && <Banner type="error" text={error} />}

        {/* Plan picker */}
        <div className="camp-card camp-card--full">
          <h3 className="camp-card__title">
            {isActive ? 'Change your plan' : 'Choose a plan'}
          </h3>

          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            {['month', 'year'].map((iv) => (
              <button
                key={iv}
                type="button"
                onClick={() => setBillingInterval(iv)}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  border: billingInterval === iv ? '2px solid var(--sc-blue, #2563EB)' : '1px solid var(--border)',
                  background: billingInterval === iv ? 'rgba(37,99,235,0.08)' : 'transparent',
                  fontWeight: billingInterval === iv ? 700 : 500,
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                {iv === 'month' ? 'Monthly' : 'Annual'}
                {iv === 'year' && plans.some(p => annualSavings(p)) && (
                  <span style={{ marginLeft: 6, color: '#059669', fontSize: 11 }}>
                    Save up to {Math.max(...plans.map(p => annualSavings(p) || 0))}%
                  </span>
                )}
              </button>
            ))}
          </div>

          {plans.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: 8 }}>
              No plans are available right now. Please check back soon.
            </div>
          ) : (
            <div className="billing-plan-grid">
              {plans.map(p => {
                const active = p.slug === selectedPlanSlug;
                const isCurrent = isActive && currentPlan?.id === p.id;
                const clickable = !isCurrent;
                const featured = p.is_featured && !isCurrent;

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => { if (clickable) setSelectedPlanSlug(p.slug); }}
                    disabled={!clickable}
                    style={{
                      ...S.planCard,
                      ...(featured && !active ? S.planCardFeatured : {}),
                      ...(active ? S.planCardActive : {}),
                      ...(isCurrent ? S.planCardCurrent : {}),
                      cursor: clickable ? 'pointer' : 'default',
                    }}
                  >
                    {featured && <div style={S.featuredTag}>Most popular</div>}
                    <div style={S.planName}>
                      {p.name}
                      {isCurrent && (
                        <div style={S.currentTag}><FaCheckCircle style={{ fontSize: 10 }} /> Current plan</div>
                      )}
                    </div>

                    <div style={S.priceRow}>
                      <span style={S.priceAmount}>
                        {currencySymbol(p.currency)}{(displayPriceCents(p, billingInterval) / 100).toFixed(2)}
                      </span>
                      <span style={S.pricePeriod}>/{billingInterval === 'year' ? 'year' : 'month'}</span>
                    </div>
                    {billingInterval === 'year' && annualSavings(p) != null && (
                      <div style={{ fontSize: 12, color: '#059669', marginBottom: 8 }}>
                        Save {annualSavings(p)}% vs monthly
                      </div>
                    )}

                    {p.description && (
                      <div style={S.planDesc}>{p.description}</div>
                    )}

                    <ul style={S.featureList}>
                      <li style={S.featureItem}><FaCheck style={S.checkIcon} />{p.contacts_limit ? `${Number(p.contacts_limit).toLocaleString()} contacts` : 'Unlimited contacts'}</li>
                      <li style={S.featureItem}><FaCheck style={S.checkIcon} />{p.emails_per_month_limit ? `${Number(p.emails_per_month_limit).toLocaleString()} emails / month` : 'Unlimited emails'}</li>
                      <li style={S.featureItem}><FaCheck style={S.checkIcon} />{p.workspaces_limit ? `${Number(p.workspaces_limit).toLocaleString()} workspace${p.workspaces_limit > 1 ? 's' : ''}` : 'Unlimited workspaces'}</li>
                      {(p.features || []).map((f, i) => <li key={i} style={S.featureItem}><FaCheck style={S.checkIcon} />{f}</li>)}
                    </ul>

                    {active && !isCurrent && (
                      <div style={S.selectedTag}><FaCheckCircle /> Selected</div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Confirm & action */}
        <div className="camp-card camp-card--full">
          <h3 className="camp-card__title">
            {!isActive ? 'Confirm & subscribe' : isUpgrade ? 'Upgrade now' : isDowngrade ? 'Schedule downgrade' : 'Change plan'}
          </h3>

          <div style={S.summaryCard}>
            <div style={S.eyebrow}>Plan</div>
            <div style={S.summaryValue}>
              {selectedPlan
                ? `${selectedPlan.name} — ${currencySymbol(selectedPlan.currency)}${(displayPriceCents(selectedPlan, billingInterval) / 100).toFixed(2)}/${billingInterval === 'year' ? 'year' : 'month'}`
                : 'Pick a plan above'}
            </div>
          </div>

          <button
            className="btn btn--primary"
            style={{ marginTop: 16, minWidth: 220, display: 'inline-flex', alignItems: 'center', gap: 8 }}
            disabled={
              checkoutLoading ||
              !selectedPlan ||
              !stripePriceAvailable(selectedPlan, billingInterval) ||
              isSelectedCurrent
            }
            onClick={startCheckout}>
            <FaCreditCard />
            {checkoutLoading
              ? 'Working…'
              : isSelectedCurrent
                ? 'You are on this plan'
                : !isActive
                  ? 'Continue to Stripe Checkout'
                  : isUpgrade
                    ? 'Upgrade now (charged today)'
                    : 'Schedule downgrade for renewal'}
          </button>

          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 12, lineHeight: 1.6 }}>
            {!isActive && 'You\'ll be redirected to Stripe\'s secure checkout page.'}
            {isActive && isUpgrade && 'Your card will be charged the prorated difference today, and you get the new plan immediately.'}
            {isActive && isDowngrade && `Your plan switches on your next renewal date${billing.current_period_end ? ` (${fmtDate(billing.current_period_end)})` : ''}. No charge today. You keep your current plan's features until then. Plan changes are limited to once every 30 days.`}
          </p>
        </div>

      </div>
    </Layout>
  );
}

/* ---------- helpers + subcomponents ---------- */

const fmtDate = (iso) => iso ? formatDate(iso, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

const currencySymbol = (c) => ({ usd: '$', gbp: '£', eur: '€' }[(c || 'usd').toLowerCase()] || '$');

const Banner = ({ type, text }) => (
  <div style={{
    padding: 12, borderRadius: 10, fontSize: 14,
    background: type === 'success' ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
    color: type === 'success' ? '#059669' : '#dc2626',
    border: `1px solid ${type === 'success' ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.25)'}`,
  }}>{text}</div>
);

/* ---------- styles ---------- */

const S = {
  page: { width: '100%', display: 'flex', flexDirection: 'column', gap: 16 },
  eyebrow: { fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 },

  bannerInfo: {
    display: 'flex', alignItems: 'center', gap: 12,
    padding: 14, borderRadius: 12, flexWrap: 'wrap',
    background: 'rgba(37,99,235,0.06)', border: '1px solid rgba(37,99,235,0.25)',
  },
  bannerWarn: {
    display: 'flex', alignItems: 'center', gap: 12,
    padding: 14, borderRadius: 12, flexWrap: 'wrap',
    background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)',
  },

  activeBadge: {
    width: 44, height: 44, borderRadius: 12, display: 'grid', placeItems: 'center',
    background: 'rgba(16,185,129,0.15)', color: '#059669', fontSize: 22,
  },

  creditCard: {
    minWidth: 160, padding: '10px 14px', borderRadius: 10,
    background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)',
  },
  creditValue: { fontSize: 22, fontWeight: 700, color: '#059669', marginTop: 2, fontVariantNumeric: 'tabular-nums' },

  planCard: {
    display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start',
    textAlign: 'left',
    padding: 20, borderRadius: 14, position: 'relative',
    border: '1px solid var(--border)',
    background: 'var(--bg-surface)', color: 'var(--text-primary)', font: 'inherit',
    transition: 'transform 120ms, box-shadow 120ms, border-color 120ms',
    width: 'auto',
  },
  planCardActive: {
    border: '2px solid var(--sc-blue, #2563EB)',
    boxShadow: '0 12px 30px rgba(37,99,235,0.18)',
    transform: 'translateY(-2px)',
  },
  planCardFeatured: {
    border: '2px solid var(--sc-blue, #2563EB)',
    boxShadow: '0 12px 30px rgba(37,99,235,0.18)',
  },
  featuredTag: {
    position: 'absolute', top: -12, left: '50%', transform: 'translateX(-50%)',
    background: 'var(--sc-blue, #2563EB)', color: '#fff',
    padding: '4px 12px', borderRadius: 999, fontSize: 11, fontWeight: 700, letterSpacing: 0.4,
    whiteSpace: 'nowrap',
  },
  planCardCurrent: {
    border: '2px solid rgba(16,185,129,0.6)',
    background: 'rgba(16,185,129,0.06)',
    opacity: 0.95,
  },
  currentTag: {
    background: 'rgba(16,185,129,0.15)', color: '#059669',
    fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 999,
    border: '1px solid rgba(16,185,129,0.3)',
  },

  planName: { fontSize: 16, fontWeight: 700, marginBottom: 8 ,display:'flex', gap: 8},
  priceRow: { display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 10 },
  priceAmount: { fontSize: 30, fontWeight: 700, letterSpacing: -0.5 },
  pricePeriod: { fontSize: 13, color: 'var(--text-muted)', fontWeight: 500 },
  planDesc: { fontSize: 13, color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.5 },
  featureList: { listStyle: 'none', padding: 0, margin: '0 0 8px 0', display: 'flex', flexDirection: 'column', gap: 6 },
  featureItem: { fontSize: 13, display: 'flex', alignItems: 'center', gap: 8, lineHeight: 1.3 },
  checkIcon: { color: 'var(--sc-blue, #2563EB)', fontSize: 11, flexShrink: 0 },
  selectedTag: {
    marginTop: 12, alignSelf: 'flex-start', fontSize: 12, fontWeight: 600, color: 'var(--sc-blue, #2563EB)',
    display: 'inline-flex', alignItems: 'center', gap: 6,
  },

  summaryCard: {
    background: 'var(--bg-surface)', border: '1px solid var(--border)',
    borderRadius: 10, padding: 14,
  },
  summaryValue: { fontSize: 14, fontWeight: 600, marginTop: 4 },
};
