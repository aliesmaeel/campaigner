import React, { useEffect, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Link, useLocation } from 'react-router-dom';
import {
  FaBuilding, FaAddressBook, FaEnvelope, FaArrowRight, FaCheckCircle, FaExclamationTriangle,
} from 'react-icons/fa';
import Layout from '../components/Layout';
import { isDemoMode } from '../utils/authToken';
import { InfoBox, Callout, Card } from '../components/adminlte';
import {
  currencySymbol,
  emailCapacitySentence,
  isPaidSubscription,
  resolveEmailQuota,
} from '../utils/billingUsage';
import { formatDate } from '../utils/dates';

export default function Usage() {
  const demoMode = isDemoMode();
  const location = useLocation();
  const [billing, setBilling] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [confirmPayg, setConfirmPayg] = useState(null);
  const [spendCapInput, setSpendCapInput] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

  const fetchBilling = async () => {
    setLoading(true);
    try {
      const r = await axios.get(`${API}/billing/status`, auth());
      setBilling(r.data);
      const cap = r.data?.payg?.payg_spend_cap_cents;
      setSpendCapInput(cap != null ? String(cap / 100) : '');
    } catch {
      setBilling(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchBilling(); }, []);

  useEffect(() => {
    if (location.hash === '#payg' && !loading) {
      document.getElementById('payg')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [location.hash, loading]);

  const startEnablePayg = async () => {
    setActionLoading(true);
    setError('');
    setSuccess('');
    try {
      const r = await axios.get(`${API}/billing/payg/preview`, auth());
      setConfirmPayg(r.data);
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not load PAYG preview.');
    } finally {
      setActionLoading(false);
    }
  };

  const savePayg = async ({ enabled, applyConversion = false }) => {
    setActionLoading(true);
    setError('');
    setSuccess('');
    try {
      const currentPayg = billing?.payg;
      const maxCapCents = currentPayg?.max_spend_cap_cents
        ?? confirmPayg?.max_spend_cap_cents
        ?? null;
      const sym = currencySymbol(
        billing?.plan?.currency || currentPayg?.overage_currency || confirmPayg?.overage_currency
      );
      const capDollars = spendCapInput === '' ? null : parseFloat(spendCapInput);
      const capCents = capDollars == null || Number.isNaN(capDollars)
        ? null
        : Math.round(capDollars * 100);

      if (enabled && capCents != null && maxCapCents != null && capCents > maxCapCents) {
        setError(`Spend cap cannot exceed ${sym}${(maxCapCents / 100).toFixed(2)} (2× your monthly plan price).`);
        setActionLoading(false);
        return;
      }

      const r = await axios.patch(`${API}/billing/payg`, {
        payg_enabled: enabled,
        payg_spend_cap_cents: capCents,
        apply_conversion_credit: applyConversion,
      }, auth());
      setSuccess(r.data.message);
      setConfirmPayg(null);
      await fetchBilling();
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not update PAYG settings.');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <Layout title="Plan & usage">
        <div style={{ padding: 24, color: 'var(--text-muted)' }}>Loading…</div>
      </Layout>
    );
  }

  const u = billing?.usage;
  if (!u) {
    return (
      <Layout title="Plan & usage">
        <div className="camp-card">
          <p style={{ color: 'var(--text-muted)' }}>Usage data is unavailable right now.</p>
        </div>
      </Layout>
    );
  }

  const paid = isPaidSubscription(billing.subscription_status);
  const planName = billing.plan?.name || u.plan_name || 'Free';
  const payg = billing.payg;
  const paygOn = !!payg?.payg_enabled;
  const sym = currencySymbol(payg?.overage_currency || billing.plan?.currency);
  const emailQuota = resolveEmailQuota(billing);
  const capacityLine = emailCapacitySentence(billing);
  const hasCanceled = !!billing.canceled_at;
  const credit = billing?.available_credit > 0
    ? billing.available_credit
    : (billing?.customer_balance < 0 ? Math.abs(billing.customer_balance) : 0);

  const primaryCta = (() => {
    if (demoMode) return null;
    if (!paid) {
      return { to: '/billing/plans', label: 'Choose a plan' };
    }
    if (!paygOn && emailQuota.at_limit_behavior === 'block' && (emailQuota.remaining ?? 1) <= 0) {
      return { to: '#payg', label: 'Enable Pay-As-You-Go', onClick: startEnablePayg };
    }
    if (!paygOn && emailQuota.limit != null && (emailQuota.used / Math.max(emailQuota.limit, 1)) >= 0.8) {
      return { to: '#payg', label: 'Enable Pay-As-You-Go', onClick: startEnablePayg };
    }
    return { to: '/billing/plans', label: 'Change plan' };
  })();

  return (
    <Layout title="Plan & usage">
      <div style={S.page}>
        {success && <Banner type="success">{success}</Banner>}
        {error && <Banner type="error">{error}</Banner>}

        <Card>
          <div style={S.planHero}>
          <div>
            <div style={S.eyebrow}>Your plan</div>
            <div style={S.planTitle}>
              {planName}
              {paid
                ? (
                  <span style={S.activePill}>
                    <FaCheckCircle style={{ fontSize: 10 }} />
                    {billing.subscription_status === 'trialing' ? 'Trial' : billing.subscription_status === 'past_due' ? 'Past due' : 'Active'}
                  </span>
                )
                : <span style={S.trialPill}>Free tier</span>}
              {paygOn && (
                <span style={{ ...S.activePill, background: 'rgba(37,99,235,0.12)', color: '#2563EB', borderColor: 'rgba(37,99,235,0.3)' }}>
                  PAYG
                </span>
              )}
            </div>
            {billing.current_period_end && paid && (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                {hasCanceled
                  ? <>Access ends {formatDate(billing.current_period_end)}</>
                  : <>Renews {formatDate(billing.current_period_end)}</>}
              </div>
            )}
          </div>
          {!demoMode && primaryCta && (
            primaryCta.onClick ? (
              <button
                type="button"
                className="btn btn--primary btn--sm"
                disabled={actionLoading || hasCanceled}
                onClick={primaryCta.onClick}
              >
                {primaryCta.label}
              </button>
            ) : (
              <Link to={primaryCta.to} className="btn btn--primary btn--sm">
                {primaryCta.label}
              </Link>
            )
          )}
          </div>
        </Card>

        <div className="row mb-3">
          <div className="col-lg-4 col-12">
            <InfoBox
              title={`${u.workspaces.used.toLocaleString()}${u.workspaces.limit == null ? '' : ` / ${u.workspaces.limit.toLocaleString()}`}`}
              text="Workspaces"
              theme="primary"
              icon="bi-building"
              progress={u.workspaces.limit == null ? undefined : Math.min(100, Math.round((u.workspaces.used / Math.max(u.workspaces.limit, 1)) * 100))}
              url="/workspaces"
              urlText="Manage"
            />
          </div>
          <div className="col-lg-4 col-12">
            <InfoBox
              title={`${u.contacts.used.toLocaleString()}${u.contacts.limit == null ? '' : ` / ${u.contacts.limit.toLocaleString()}`}`}
              text="Contacts"
              theme="primary"
              icon="bi-person-lines-fill"
              progress={u.contacts.limit == null ? undefined : Math.min(100, Math.round((u.contacts.used / Math.max(u.contacts.limit, 1)) * 100))}
            />
          </div>
          <div className="col-lg-4 col-12">
            <InfoBox
              title={`${emailQuota.used.toLocaleString()}${emailQuota.limit == null ? '' : ` / ${emailQuota.limit.toLocaleString()}`}`}
              text={emailQuota.period === 'billing_period' ? 'Emails this period' : 'Emails this month'}
              theme={emailQuota.at_limit_behavior === 'payg' ? 'warning' : 'success'}
              icon="bi-envelope"
              progress={emailQuota.limit == null ? undefined : Math.min(100, Math.round((emailQuota.used / Math.max(emailQuota.limit, 1)) * 100))}
            />
          </div>
        </div>

        <Callout theme="info" title="Can I send more emails?">
          <p className="mb-1 fw-semibold">{capacityLine}</p>
          <p className="mb-0 small text-body-secondary">
            Contacts and workspaces always stop at the plan limit. Only emails can continue past quota when PAYG is on.
          </p>
        </Callout>

        <div style={S.cardGrid}>
          <UsageCard
            icon={<FaBuilding />}
            label="Workspaces"
            used={u.workspaces.used}
            limit={u.workspaces.limit}
            hint="Hard limit — create another workspace only after upgrading."
          />
          <UsageCard
            icon={<FaAddressBook />}
            label="Contacts"
            used={u.contacts.used}
            limit={u.contacts.limit}
            hint="Hard limit across all workspaces. At the cap, new contacts are blocked."
          />
          <UsageCard
            icon={<FaEnvelope />}
            label={emailQuota.period === 'billing_period' ? 'Emails this period' : 'Emails this month'}
            used={emailQuota.used}
            limit={emailQuota.limit}
            hint={
              emailQuota.at_limit_behavior === 'payg'
                ? `Billing period quota${emailQuota.overage > 0 ? ` · ${emailQuota.overage.toLocaleString()} overage` : ''}${payg?.overage_accrued_cents ? ` · ${sym}${(payg.overage_accrued_cents / 100).toFixed(2)} accrued` : ''}. Extra emails bill until your spend cap.`
                : 'Campaigns, newsletters, tests, and automation emails. Resets on the 1st (calendar month) unless PAYG uses your Stripe period.'
            }
            paygOverage={emailQuota.at_limit_behavior === 'payg' && emailQuota.overage > 0}
            creditBalance={paygOn ? payg?.local_credit_cents : null}
            currencySym={sym}
          />
        </div>

        {credit > 0 && (
          <div className="camp-card" style={{ fontSize: 14, color: 'var(--text-muted)' }}>
            Account credit on file: <strong style={{ color: 'var(--text-primary)' }}>{sym}{(credit / 100).toFixed(2)}</strong>
            {' '}— applied automatically to your next invoice.
          </div>
        )}

        {!demoMode && paid && (
          <div className="camp-card" id="payg">
            <div style={S.eyebrow}>Email overage (Pay-As-You-Go)</div>
            <h3 style={{ fontSize: 18, fontWeight: 700, margin: '4px 0 8px', color: 'var(--text-primary)' }}>
              {paygOn ? 'PAYG is on' : 'Send past your included email quota'}
            </h3>
            <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.55, margin: 0 }}>
              Contacts and workspaces stay capped. With PAYG, emails beyond your included quota bill at{' '}
              <strong>
                {payg?.overage_unit_price_cents != null
                  ? `${sym}${(payg.overage_unit_price_cents / 100).toFixed(2)} each`
                  : 'the platform overage rate'}
              </strong>
              . Overage is limited to 2× your monthly plan price; you can set a lower spend cap.
            </p>

            {payg?.payg_overage_blocked && (
              <div style={{ ...S.warnBanner, marginTop: 12 }}>
                <FaExclamationTriangle />
                <span>Overage sending is paused after a failed charge. Resolve the invoice to resume.</span>
              </div>
            )}

            {(payg?.local_credit_cents || 0) > 0 && (
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 12 }}>
                Prepaid overage credit: {sym}{(payg.local_credit_cents / 100).toFixed(2)}
              </p>
            )}

            <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
              <div style={{ flex: '1 1 160px' }}>
                <label style={{ ...S.eyebrow, display: 'block', marginBottom: 6 }}>Monthly spend cap (optional)</label>
                <input
                  type="number"
                  min="0"
                  max={payg?.max_spend_cap_cents != null ? payg.max_spend_cap_cents / 100 : undefined}
                  step="0.01"
                  placeholder={
                    payg?.max_spend_cap_cents
                      ? `Max ${sym}${(payg.max_spend_cap_cents / 100).toFixed(2)}`
                      : 'Platform max'
                  }
                  value={spendCapInput}
                  onChange={(e) => setSpendCapInput(e.target.value)}
                  className="luxury-modal-input"
                  style={{ width: '100%', maxWidth: 200 }}
                  disabled={!paygOn && !confirmPayg}
                />
              </div>
              {paygOn ? (
                <>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={actionLoading}
                    onClick={() => savePayg({ enabled: true })}
                  >
                    Save spend cap
                  </button>
                  <button
                    type="button"
                    className="btn btn--danger btn--sm"
                    disabled={actionLoading}
                    onClick={() => {
                      if (window.confirm('Disable PAYG? Email sends will stop at your included quota again.')) {
                        savePayg({ enabled: false });
                      }
                    }}
                  >
                    Disable PAYG
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  disabled={actionLoading || hasCanceled}
                  onClick={startEnablePayg}
                >
                  Enable Pay-As-You-Go
                </button>
              )}
            </div>
          </div>
        )}

        {!demoMode && (
          <div className="camp-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Billing & subscription</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                Change plans, view invoices, or cancel renewal.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <Link to="/billing/plans" style={S.textLink}>
                Plans <FaArrowRight style={{ fontSize: 11 }} />
              </Link>
              <Link to="/billing/history" style={S.textLink}>
                Invoices <FaArrowRight style={{ fontSize: 11 }} />
              </Link>
              <Link to="/billing/subscription" style={S.textLink}>
                Manage subscription <FaArrowRight style={{ fontSize: 11 }} />
              </Link>
            </div>
          </div>
        )}

        {confirmPayg && (
          <div className="luxury-modal-overlay" onClick={() => setConfirmPayg(null)}>
            <div className="luxury-modal" onClick={(e) => e.stopPropagation()}>
              <div className="luxury-modal-header">
                <h3 className="luxury-modal-title">Enable Pay-As-You-Go?</h3>
              </div>
              <div className="luxury-modal-form">
                <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.55 }}>
                  Overage rate:{' '}
                  <strong>
                    {sym}{((confirmPayg.overage_unit_price_cents || 0) / 100).toFixed(2)}
                  </strong>{' '}
                  per email past your included quota
                  ({confirmPayg.emails_remaining?.toLocaleString()} of {confirmPayg.emails_included?.toLocaleString()} remaining).
                  {confirmPayg.max_spend_cap_cents > 0 && (
                    <>
                      {' '}Max overage spend is{' '}
                      <strong>{sym}{(confirmPayg.max_spend_cap_cents / 100).toFixed(2)}</strong>
                      {' '}(2× monthly plan).
                    </>
                  )}
                </p>
                {confirmPayg.will_apply_conversion_credit && (
                  <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 10, lineHeight: 1.55 }}>
                    Switching will convert your remaining prepaid balance of{' '}
                    <strong>{sym}{((confirmPayg.unused_prepaid_credit_cents || 0) / 100).toFixed(2)}</strong>{' '}
                    into Stripe credit for future invoices.
                  </p>
                )}
                <div style={{ marginTop: 16, display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn--secondary" onClick={() => setConfirmPayg(null)} disabled={actionLoading}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={actionLoading}
                    onClick={() => savePayg({
                      enabled: true,
                      applyConversion: !!confirmPayg.will_apply_conversion_credit,
                    })}
                  >
                    {actionLoading ? 'Enabling…' : 'Continue'}
                  </button>
                </div>
              </div>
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
  }}
  >
    {children}
  </div>
);

const UsageCard = ({ icon, label, used, limit, hint, paygOverage, creditBalance, currencySym }) => {
  const unlimited = limit === null || limit === undefined;
  const pct = unlimited ? 0 : Math.min(100, Math.round((used / Math.max(limit, 1)) * 100));
  const danger = !unlimited && used >= limit && !paygOverage;
  const warn = !unlimited && pct >= 80 && !danger;
  const color = paygOverage ? '#d97706' : danger ? '#dc2626' : warn ? '#d97706' : 'var(--accent, #2563EB)';
  const remaining = unlimited ? null : Math.max(0, limit - used);

  return (
    <div className="camp-card" style={S.card}>
      <div style={S.cardHeader}>
        <div style={{
          ...S.iconWrap,
          background: danger ? 'rgba(239,68,68,0.12)' : warn || paygOverage ? 'rgba(245,158,11,0.12)' : 'rgba(37,99,235,0.10)',
          color,
        }}
        >
          {icon}
        </div>
        <div style={{ flex: 1 }}>
          <div style={S.cardLabel}>{label}</div>
          <div style={S.bigNumber}>
            {used.toLocaleString()}
            <span style={S.fraction}> / {unlimited ? '∞' : limit.toLocaleString()}</span>
          </div>
        </div>
      </div>

      <div style={S.track}>
        <div style={{
          height: '100%',
          width: unlimited ? '12%' : `${Math.min(100, pct)}%`,
          background: unlimited ? 'rgba(16,185,129,0.5)' : color,
          borderRadius: 999,
          transition: 'width 200ms',
        }}
        />
      </div>

      <div style={S.cardFooter}>
        {unlimited ? (
          <span style={{ color: '#059669' }}>Unlimited on your plan</span>
        ) : paygOverage ? (
          <span style={{ color: '#b45309' }}>Past included quota — overage billing active</span>
        ) : danger ? (
          <span style={{ color: '#dc2626' }}>Limit reached</span>
        ) : (
          <span style={{ color: warn ? '#b45309' : 'var(--text-muted)' }}>
            {remaining.toLocaleString()} remaining
          </span>
        )}
      </div>

      {creditBalance != null && creditBalance > 0 && (
        <div style={S.hint}>Overage credit on file: {currencySym}{(creditBalance / 100).toFixed(2)}</div>
      )}

      {hint && <div style={S.hint}>{hint}</div>}
    </div>
  );
};

const S = {
  page: { maxWidth: 1000, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 },
  eyebrow: { fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 },
  planHero: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap',
  },
  planTitle: {
    fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', marginTop: 4,
    display: 'inline-flex', alignItems: 'center', gap: 10, textTransform: 'capitalize',
  },
  activePill: {
    display: 'inline-flex', alignItems: 'center', gap: 4,
    fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999,
    background: 'rgba(16,185,129,0.15)', color: '#059669',
    border: '1px solid rgba(16,185,129,0.3)',
    textTransform: 'uppercase', letterSpacing: 0.4,
  },
  trialPill: {
    fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999,
    background: 'rgba(245,158,11,0.15)', color: '#b45309',
    border: '1px solid rgba(245,158,11,0.3)',
    textTransform: 'uppercase', letterSpacing: 0.4,
  },
  answerCard: {
    background: 'rgba(37,99,235,0.05)',
    border: '1px solid rgba(37,99,235,0.18)',
  },
  answerText: {
    margin: '6px 0 0', fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.45,
  },
  cardGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 },
  card: { display: 'flex', flexDirection: 'column', gap: 14 },
  cardHeader: { display: 'flex', alignItems: 'flex-start', gap: 14 },
  iconWrap: {
    width: 44, height: 44, borderRadius: 12, display: 'grid', placeItems: 'center',
    fontSize: 20, flexShrink: 0,
  },
  cardLabel: { fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 600 },
  bigNumber: {
    fontSize: 28, fontWeight: 700, color: 'var(--text-primary)',
    marginTop: 2, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums',
  },
  fraction: { fontSize: 14, fontWeight: 500, color: 'var(--text-muted)' },
  track: { height: 8, borderRadius: 999, background: 'var(--glass-border)', overflow: 'hidden' },
  cardFooter: { fontSize: 12, fontWeight: 600 },
  hint: { fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, borderTop: '1px solid var(--glass-border)', paddingTop: 10 },
  textLink: { display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--accent, #2563EB)', fontWeight: 600, fontSize: 14 },
  warnBanner: {
    display: 'flex', alignItems: 'center', gap: 10, padding: 12, borderRadius: 10, fontSize: 13,
    background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', color: 'var(--text-primary)',
  },
};
