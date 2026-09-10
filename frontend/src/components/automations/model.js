/**
 * Pure model for the Automations screen.
 *
 * Two things live in the same list and builder but save to different places:
 *  - workflows  → /workflows (trigger + delay/condition/action steps)
 *  - form drips → PUT /api-keys/{id} (submission tags + timed template emails)
 * Everything here converts between API rows and one builder-shaped draft, and
 * back, so the UI never needs to know which it is holding.
 */

export const KIND_WORKFLOW = 'workflow';
export const KIND_DRIP = 'drip';

export const TRIGGERS = {
  tag_added: { label: 'Tag added', help: 'Starts for every contact who receives this tag' },
  campaign_engagement: { label: 'Campaign opened / clicked', help: 'Starts when a contact engages with a campaign' },
  form_submission: { label: 'Form submitted', help: 'Starts on a website form or Zapier submission' },
};

export function emptyStep(type = 'action') {
  if (type === 'delay') return { type: 'delay', config: { delay_days: 3 }, is_active: true };
  if (type === 'condition') return { type: 'condition', config: { match: 'all', conditions: [] }, is_active: true };
  return { type: 'action', config: { action: 'send_email', email_template_id: '', subject: 'Hello {{first_name}}' }, is_active: true };
}

export function emptyWorkflowDraft(sender = {}) {
  return {
    kind: KIND_WORKFLOW,
    id: null,
    name: 'New automation',
    status: 'draft',
    trigger_type: 'tag_added',
    trigger_config: { tag_id: '', campaign_id: '', event: 'open', form_type: '' },
    from_name: sender.from_name || '',
    from_email: sender.from_email || '',
    reply_to: '',
    steps: [emptyStep('action')],
  };
}

export function workflowToDraft(wf) {
  return {
    kind: KIND_WORKFLOW,
    id: wf.id,
    name: wf.name || '',
    status: wf.status || 'draft',
    trigger_type: wf.trigger_type,
    trigger_config: {
      tag_id: wf.trigger_config?.tag_id != null ? String(wf.trigger_config.tag_id) : '',
      campaign_id: wf.trigger_config?.campaign_id != null ? String(wf.trigger_config.campaign_id) : '',
      event: wf.trigger_config?.event || 'open',
      form_type: wf.trigger_config?.form_type || '',
    },
    from_name: wf.from_name || '',
    from_email: wf.from_email || '',
    reply_to: wf.reply_to || '',
    steps: (wf.steps || []).map((s) => ({
      type: s.type,
      config: { ...(s.config || {}) },
      is_active: s.is_active !== false,
    })),
    active_enrollments_count: wf.active_enrollments_count ?? 0,
    updated_at: wf.updated_at || null,
  };
}

export function workflowToPayload(draft) {
  const trigger_config = {};
  if (draft.trigger_type === 'tag_added') {
    trigger_config.tag_id = Number(draft.trigger_config.tag_id);
  } else if (draft.trigger_type === 'campaign_engagement') {
    trigger_config.campaign_id = Number(draft.trigger_config.campaign_id);
    trigger_config.event = draft.trigger_config.event || 'open';
  } else {
    trigger_config.form_type = draft.trigger_config.form_type || null;
  }
  return {
    name: draft.name,
    trigger_type: draft.trigger_type,
    trigger_config,
    from_name: draft.from_name || null,
    from_email: draft.from_email || null,
    reply_to: draft.reply_to || null,
    steps: draft.steps.map((s) => {
      const config = { ...s.config };
      if (s.type === 'delay') config.delay_days = Number(config.delay_days) || 0;
      if (s.type === 'action' && config.action === 'send_email') {
        config.email_template_id = config.email_template_id ? Number(config.email_template_id) : null;
      }
      if (s.type === 'action' && (config.action === 'add_tag' || config.action === 'remove_tag')) {
        config.tag_id = Number(config.tag_id);
      }
      return { type: s.type, config, is_active: s.is_active !== false };
    }),
  };
}

/** A drip is one API key's submission tags + lifecycle emails, drawn as a timeline. */
export function dripFromKey(key) {
  const emails = (key.lifecycle_steps || key.lifecycleSteps || []).map((s) => ({
    name: s.name || '',
    delay_days: s.delay_days ?? 0,
    email_template_id: s.email_template_id ? String(s.email_template_id) : '',
    subject: s.subject || '',
    is_active: s.is_active !== false,
  }));
  return {
    kind: KIND_DRIP,
    id: key.id,
    name: key.name || 'Form drip',
    key_prefix: key.key_prefix,
    key_active: key.is_active !== false,
    status: emails.length && key.is_active !== false ? 'active' : 'draft',
    submission_tag_ids: (key.submission_tag_ids || []).map(Number),
    from_name: key.lifecycle_from_name || '',
    from_email: key.lifecycle_from_email || '',
    reply_to: key.lifecycle_reply_to || '',
    emails,
    updated_at: key.updated_at || null,
  };
}

export function dripToPayload(draft) {
  return {
    submission_tag_ids: draft.submission_tag_ids,
    lifecycle_from_name: draft.from_name.trim() || null,
    lifecycle_from_email: draft.from_email.trim() || null,
    lifecycle_reply_to: draft.reply_to.trim() || null,
    lifecycle_steps: draft.emails.map((e) => ({
      name: e.name.trim() || 'Email',
      delay_days: Number(e.delay_days) || 0,
      email_template_id: e.email_template_id ? Number(e.email_template_id) : null,
      subject: e.subject.trim(),
      is_active: e.is_active !== false,
    })),
  };
}

/** A key only counts as a drip once it has something to do on submit. */
export function hasDripConfig(drip) {
  return drip.emails.length > 0 || drip.submission_tag_ids.length > 0;
}

/** Empty drip payload — used to remove a drip without touching the key. */
export const EMPTY_DRIP_PAYLOAD = {
  submission_tag_ids: [],
  lifecycle_from_name: null,
  lifecycle_from_email: null,
  lifecycle_reply_to: null,
  lifecycle_steps: [],
};

/** Prefill the sender from Email setup when the draft has none. */
export function withSenderDefaults(draft, sender) {
  if (draft.from_name || draft.from_email || !sender) return draft;
  return { ...draft, from_name: sender.from_name || '', from_email: sender.from_email || '' };
}

/** Human summary for the list row. */
export function describe(item, { tags = [], campaigns = [] } = {}) {
  if (item.kind === KIND_DRIP) {
    const n = item.emails.length;
    const t = item.submission_tag_ids.length;
    return [`Key: ${item.name}`, n ? `${n} email${n === 1 ? '' : 's'}` : 'no emails yet', t ? `${t} tag${t === 1 ? '' : 's'}` : null]
      .filter(Boolean).join(' · ');
  }
  let trigger;
  if (item.trigger_type === 'tag_added') {
    const t = tags.find((x) => String(x.id) === String(item.trigger_config.tag_id));
    trigger = `Tag added: ${t?.name || '—'}`;
  } else if (item.trigger_type === 'campaign_engagement') {
    const c = campaigns.find((x) => String(x.id) === String(item.trigger_config.campaign_id));
    trigger = `${item.trigger_config.event === 'click' ? 'Clicked' : 'Opened'}: ${c?.name || '—'}`;
  } else {
    trigger = 'Form submitted';
  }
  const n = item.steps.filter((s) => s.type !== 'delay').length;
  return `${trigger} · ${n} step${n === 1 ? '' : 's'}`;
}

/**
 * Everything the API would reject, with the card it belongs to so the builder
 * can outline it: { message, kind: 'trigger'|'sender'|'step'|'email', index?, field? }.
 */
export function validationIssues(draft) {
  const issues = [];
  if (draft.kind === KIND_DRIP) {
    if (draft.emails.length && (!draft.from_name.trim() || !draft.from_email.trim())) {
      issues.push({ message: 'Add a from name and from email for the emails.', kind: 'sender' });
    }
    draft.emails.forEach((e, index) => {
      if (!e.email_template_id) issues.push({ message: 'Every email needs a template.', kind: 'email', index, field: 'template' });
      if (!e.subject.trim()) issues.push({ message: 'Every email needs a subject.', kind: 'email', index, field: 'subject' });
    });
    return issues;
  }
  if (!draft.name.trim()) issues.push({ message: 'Give the automation a name.', kind: 'name' });
  if (draft.trigger_type === 'tag_added' && !draft.trigger_config.tag_id) issues.push({ message: 'Choose the tag that starts it.', kind: 'trigger', field: 'tag' });
  if (draft.trigger_type === 'campaign_engagement' && !draft.trigger_config.campaign_id) issues.push({ message: 'Choose the campaign.', kind: 'trigger', field: 'campaign' });
  if (!draft.steps.length) issues.push({ message: 'Add at least one step.', kind: 'steps' });
  const sends = draft.steps.filter((s) => s.type === 'action' && s.config.action === 'send_email');
  if (sends.length && (!draft.from_name.trim() || !draft.from_email.trim())) {
    issues.push({ message: 'Add a from name and from email for the emails.', kind: 'sender' });
  }
  draft.steps.forEach((s, index) => {
    if (s.type !== 'action') return;
    if (s.config.action === 'send_email' && !s.config.email_template_id) issues.push({ message: 'Every email needs a template.', kind: 'step', index, field: 'template' });
    if (s.config.action !== 'send_email' && !s.config.tag_id) issues.push({ message: 'Every tag step needs a tag.', kind: 'step', index, field: 'tag' });
  });
  return issues;
}

/** First problem as a sentence, or '' when the draft is saveable. */
export function validateDraft(draft) {
  return validationIssues(draft)[0]?.message || '';
}

/** Starting points: workflow drafts with the steps filled in. */
export const PATTERNS = [
  {
    id: 'welcome',
    title: 'Welcome series',
    blurb: 'After a form signup: welcome, then two follow-ups.',
    beats: ['form', 'email', '3d', 'email', '5d', 'email'],
    build: (sender) => ({
      ...emptyWorkflowDraft(sender),
      name: 'Welcome series',
      trigger_type: 'form_submission',
      steps: [
        { type: 'action', config: { action: 'send_email', email_template_id: '', subject: 'Welcome aboard, {{first_name}}' }, is_active: true },
        { type: 'delay', config: { delay_days: 3 }, is_active: true },
        { type: 'action', config: { action: 'send_email', email_template_id: '', subject: 'Three things to try first' }, is_active: true },
        { type: 'delay', config: { delay_days: 5 }, is_active: true },
        { type: 'action', config: { action: 'send_email', email_template_id: '', subject: 'Still here if you need us' }, is_active: true },
      ],
    }),
  },
  {
    id: 'nurture',
    title: 'Tag → nurture',
    blurb: 'When you tag a contact, send a short sequence.',
    beats: ['tag', 'email', '2d', 'email'],
    build: (sender) => ({
      ...emptyWorkflowDraft(sender),
      name: 'Nurture sequence',
      trigger_type: 'tag_added',
      steps: [
        { type: 'action', config: { action: 'send_email', email_template_id: '', subject: 'Hello {{first_name}}' }, is_active: true },
        { type: 'delay', config: { delay_days: 2 }, is_active: true },
        { type: 'action', config: { action: 'send_email', email_template_id: '', subject: 'One more thing' }, is_active: true },
      ],
    }),
  },
  {
    id: 'reengage',
    title: 'Re-engage non-openers',
    blurb: "Didn't open a campaign? Wait, check, try again, then tag as cold.",
    beats: ['campaign', '4d', 'if', 'email', 'tag'],
    build: (sender) => ({
      ...emptyWorkflowDraft(sender),
      name: 'Re-engage non-openers',
      trigger_type: 'campaign_engagement',
      trigger_config: { tag_id: '', campaign_id: '', event: 'open', form_type: '' },
      steps: [
        { type: 'delay', config: { delay_days: 4 }, is_active: true },
        { type: 'condition', config: { match: 'all', conditions: [] }, is_active: true },
        { type: 'action', config: { action: 'send_email', email_template_id: '', subject: 'In case you missed it' }, is_active: true },
        { type: 'action', config: { action: 'add_tag', tag_id: '' }, is_active: true },
      ],
    }),
  },
];
