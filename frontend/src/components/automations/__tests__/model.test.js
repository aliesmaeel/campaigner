import {
  workflowToDraft, workflowToPayload, dripFromKey, dripToPayload, describe as describeItem, validateDraft, PATTERNS, emptyWorkflowDraft,
  hasDripConfig, withSenderDefaults, validationIssues,
} from '../model';

test('workflow rows round-trip through the draft without losing steps or trigger config', () => {
  const wf = {
    id: 7, name: 'Webinar follow-up', status: 'active', trigger_type: 'tag_added', trigger_config: { tag_id: 3 },
    from_name: 'Sophion', from_email: 'hello@example.com', reply_to: null,
    steps: [
      { type: 'action', config: { action: 'send_email', email_template_id: 9, subject: 'Hi' }, is_active: true },
      { type: 'delay', config: { delay_days: 3 }, is_active: true },
      { type: 'action', config: { action: 'add_tag', tag_id: 5 }, is_active: true },
    ],
    active_enrollments_count: 4,
  };
  const draft = workflowToDraft(wf);
  expect(draft.trigger_config.tag_id).toBe('3');
  const payload = workflowToPayload(draft);
  expect(payload.trigger_config).toEqual({ tag_id: 3 });
  expect(payload.steps[0].config.email_template_id).toBe(9);
  expect(payload.steps[1].config.delay_days).toBe(3);
  expect(payload.steps[2].config.tag_id).toBe(5);
});

test('a drip is one API key: tags + timed emails, and saves back to the key payload', () => {
  const key = {
    id: 2, name: 'Contact Form', key_prefix: 'pk_live_3f9a', is_active: true, submission_tag_ids: ['4', 8],
    lifecycle_from_name: 'Sophion', lifecycle_from_email: 'hello@example.com', lifecycle_reply_to: '',
    lifecycle_steps: [{ name: 'Welcome', delay_days: 0, email_template_id: 11, subject: 'Welcome!' }],
  };
  const draft = dripFromKey(key);
  expect(draft.kind).toBe('drip');
  expect(draft.status).toBe('active');
  expect(draft.submission_tag_ids).toEqual([4, 8]);
  const payload = dripToPayload(draft);
  expect(payload.lifecycle_steps[0]).toEqual({ name: 'Welcome', delay_days: 0, email_template_id: 11, subject: 'Welcome!', is_active: true });
  expect(payload.lifecycle_reply_to).toBeNull();
});

test('a key with no emails is a draft drip', () => {
  expect(dripFromKey({ id: 1, name: 'Shopify', is_active: true }).status).toBe('draft');
});

test('describe summarises rows in the list', () => {
  const wf = workflowToDraft({ id: 1, name: 'x', trigger_type: 'tag_added', trigger_config: { tag_id: 3 }, steps: [{ type: 'action', config: {} }, { type: 'delay', config: {} }] });
  expect(describeItem(wf, { tags: [{ id: 3, name: 'Webinar' }] })).toBe('Tag added: Webinar · 1 step');
  expect(describeItem(dripFromKey({ id: 1, name: 'Contact Form', lifecycle_steps: [{}, {}], submission_tag_ids: [1] }))).toBe('Key: Contact Form · 2 emails · 1 tag');
});

test('validateDraft blocks the mistakes the API would reject', () => {
  const d = emptyWorkflowDraft();
  expect(validateDraft(d)).toMatch(/tag that starts/);
  d.trigger_config.tag_id = '1';
  expect(validateDraft(d)).toMatch(/from name/);
  d.from_name = 'A'; d.from_email = 'a@b.co';
  expect(validateDraft(d)).toMatch(/template/);
  d.steps[0].config.email_template_id = '3';
  expect(validateDraft(d)).toBe('');
});

test('every pattern builds a valid-shaped workflow draft', () => {
  for (const p of PATTERNS) {
    const d = p.build({ from_name: 'A', from_email: 'a@b.co' });
    expect(d.kind).toBe('workflow');
    expect(d.steps.length).toBeGreaterThan(0);
    expect(workflowToPayload(d).steps).toHaveLength(d.steps.length);
  }
});

test('a key is listed as a drip only once it has tags or emails', () => {
  expect(hasDripConfig(dripFromKey({ id: 1, name: 'k' }))).toBe(false);
  expect(hasDripConfig(dripFromKey({ id: 1, name: 'k', submission_tag_ids: [2] }))).toBe(true);
  expect(hasDripConfig(dripFromKey({ id: 1, name: 'k', lifecycle_steps: [{}] }))).toBe(true);
});

test('sender defaults fill an empty drip but never overwrite a saved sender', () => {
  const sender = { from_name: 'Sophion', from_email: 'hello@example.com' };
  expect(withSenderDefaults(dripFromKey({ id: 1, name: 'k' }), sender).from_email).toBe('hello@example.com');
  const saved = dripFromKey({ id: 1, name: 'k', lifecycle_from_name: 'Me', lifecycle_from_email: 'me@x.co' });
  expect(withSenderDefaults(saved, sender).from_email).toBe('me@x.co');
});

test('validationIssues points at the exact email that is missing a template', () => {
  const drip = dripFromKey({ id: 1, name: 'k', lifecycle_from_name: 'A', lifecycle_from_email: 'a@b.co',
    lifecycle_steps: [{ email_template_id: 3, subject: 'ok' }, { email_template_id: null, subject: 'ok' }] });
  expect(validationIssues(drip)).toEqual([{ message: 'Every email needs a template.', kind: 'email', index: 1, field: 'template' }]);
});
