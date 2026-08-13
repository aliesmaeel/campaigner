/** Subscription statuses that keep paid plan limits (mirrors User::ACTIVE_SUBSCRIPTION_STATUSES). */
export const PAID_SUBSCRIPTION_STATUSES = ['active', 'trialing', 'past_due'];

export function isPaidSubscription(status) {
  return PAID_SUBSCRIPTION_STATUSES.includes(status);
}

export function currencySymbol(currency) {
  return ({ usd: '$', gbp: '£', eur: '€' }[(currency || 'usd').toLowerCase()]) || '$';
}

/**
 * Single email quota view for PlanStrip + Plan & usage page.
 * Prefers API `email_quota`; falls back to usage / PAYG meter.
 */
export function resolveEmailQuota(billing) {
  if (billing?.email_quota) {
    return billing.email_quota;
  }

  const payg = billing?.payg;
  const month = billing?.usage?.emails_this_month || {};
  const unlimited = month.limit == null;

  if (payg?.payg_enabled && payg?.meter) {
    const used = Number(payg.meter.used_quantity) || 0;
    const limit = Number(payg.meter.included_quantity) || 0;
    const overage = Number(payg.meter.overage_quantity) || 0;
    return {
      used,
      limit: limit || null,
      overage,
      remaining: limit > 0 ? Math.max(0, limit - used) : null,
      period: 'billing_period',
      period_label: 'this billing period',
      period_start: payg.meter.period_start,
      period_end: payg.meter.period_end,
      at_limit_behavior: 'payg',
      can_send_more: !payg.payg_overage_blocked,
    };
  }

  const used = Number(month.used) || 0;
  const limit = unlimited ? null : Number(month.limit);
  return {
    used,
    limit,
    overage: 0,
    remaining: limit == null ? null : Math.max(0, limit - used),
    period: 'calendar_month',
    period_label: 'this month',
    period_start: null,
    period_end: null,
    at_limit_behavior: unlimited ? 'unlimited' : 'block',
    can_send_more: unlimited || used < limit,
  };
}

/** One-sentence answer: can they send more emails? */
export function emailCapacitySentence(billing) {
  const q = resolveEmailQuota(billing);
  const payg = billing?.payg;
  const sym = currencySymbol(payg?.overage_currency || billing?.plan?.currency);

  if (q.at_limit_behavior === 'unlimited') {
    return 'You can send emails with no monthly cap on this plan.';
  }

  if (q.at_limit_behavior === 'payg') {
    if (payg?.payg_overage_blocked) {
      return 'Overage sending is paused after a failed charge — fix the invoice to resume.';
    }
    const rate = payg?.overage_unit_price_cents != null
      ? `${sym}${(payg.overage_unit_price_cents / 100).toFixed(2)}/email`
      : 'the overage rate';
    if ((q.overage || 0) > 0) {
      return `Past included quota: extra emails bill at ${rate} until your spend cap.`;
    }
    const left = q.remaining ?? 0;
    return `You can send ${left.toLocaleString()} more included emails ${q.period_label}; then PAYG overage applies at ${rate}.`;
  }

  const left = q.remaining ?? 0;
  if (left <= 0) {
    return 'Email limit reached — upgrade your plan or enable Pay-As-You-Go to keep sending.';
  }
  return `You can send ${left.toLocaleString()} more emails ${q.period_label}. At the limit, sends stop unless you upgrade or enable PAYG.`;
}
