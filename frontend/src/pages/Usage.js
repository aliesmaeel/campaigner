import React, { useEffect, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { FaBuilding, FaAddressBook, FaEnvelope, FaArrowRight, FaCheckCircle } from 'react-icons/fa';
import Layout from '../components/Layout';
import { isDemoMode } from '../utils/authToken';



export default function Usage() {
  const demoMode = isDemoMode();
  const [billing, setBilling] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios.get(`${API}/billing/status`)
      .then(r => setBilling(r.data))
      .catch(() => setBilling(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <Layout title="Usage">
        <div style={{ padding: 24, color: 'var(--text-muted)' }}>Loading…</div>
      </Layout>
    );
  }

  const u = billing?.usage;
  if (!u) {
    return (
      <Layout title="Usage">
        <div className="camp-card">
          <p style={{ color: 'var(--text-muted)' }}>Usage data is unavailable right now.</p>
        </div>
      </Layout>
    );
  }

  const isActive = billing.subscription_status === 'active';
  const planName = billing.plan?.name || u.plan_name || 'Free';

  return (
    <Layout title="Usage">
      <div style={S.page}>

        {/* Plan header */}
        <div className="camp-card" style={S.planHero}>
          <div>
            <div style={S.eyebrow}>Your plan</div>
            <div style={S.planTitle}>
              {planName}
              {isActive
                ? <span style={S.activePill}><FaCheckCircle style={{ fontSize: 10 }} /> Active</span>
                : <span style={S.trialPill}>Free tier</span>}
            </div>
            {billing.current_period_end && isActive && (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                Renews on {new Date(billing.current_period_end).toLocaleDateString()}
              </div>
            )}
          </div>
         
        </div>

        {/* Three big usage cards */}
        <div style={S.cardGrid}>
          <UsageCard
            icon={<FaBuilding />}
            label="Workspaces"
            used={u.workspaces.used}
            limit={u.workspaces.limit}
            hint="Organizational containers for your contacts and campaigns."
          />
          <UsageCard
            icon={<FaAddressBook />}
            label="Contacts"
            used={u.contacts.used}
            limit={u.contacts.limit}
            hint="Total contacts across all your workspaces."
          />
          <UsageCard
            icon={<FaEnvelope />}
            label="Emails this month"
            used={u.emails_this_month.used}
            limit={u.emails_this_month.limit}
            hint="Campaigns plus form automation emails. Resets on the 1st of every month."
          />
        </div>

        {/* Footer hint */}
        {!demoMode && (
        <div className="camp-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>Need more capacity?</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
              Upgrade your plan anytime — Stripe credits the unused portion of your current plan automatically.
            </div>
          </div>
          <Link to="/billing/plans" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--accent, #2563EB)', fontWeight: 600, fontSize: 14 }}>
            View plans <FaArrowRight style={{ fontSize: 11 }} />
          </Link>
        </div>
        )}
      </div>
    </Layout>
  );
}

const UsageCard = ({ icon, label, used, limit, hint }) => {
  const unlimited = limit === null || limit === undefined;
  const pct = unlimited ? 0 : Math.min(100, Math.round((used / limit) * 100));
  const danger = !unlimited && used >= limit;
  const warn = !unlimited && pct >= 80 && !danger;
  const color = danger ? '#dc2626' : warn ? '#d97706' : 'var(--accent, #2563EB)';
  const remaining = unlimited ? null : Math.max(0, limit - used);

  return (
    <div className="camp-card" style={S.card}>
      <div style={S.cardHeader}>
        <div style={{ ...S.iconWrap, background: danger ? 'rgba(239,68,68,0.12)' : warn ? 'rgba(245,158,11,0.12)' : 'rgba(37,99,235,0.10)', color }}>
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
          width: unlimited ? '12%' : `${pct}%`,
          background: unlimited ? 'rgba(16,185,129,0.5)' : color,
          borderRadius: 999, transition: 'width 200ms',
        }} />
      </div>

      <div style={S.cardFooter}>
        {unlimited ? (
          <span style={{ color: '#059669' }}>Unlimited on your plan</span>
        ) : danger ? (
          <span style={{ color: '#dc2626' }}>Limit reached — upgrade to add more</span>
        ) : warn ? (
          <span style={{ color: '#b45309' }}>{remaining.toLocaleString()} remaining</span>
        ) : (
          <span style={{ color: 'var(--text-muted)' }}>{remaining.toLocaleString()} remaining</span>
        )}
      </div>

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
};
