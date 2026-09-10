import React, { useState } from 'react';
import { FaTag, FaEnvelope, FaClock, FaCodeBranch, FaTrash, FaWpforms, FaBolt, FaTimes } from 'react-icons/fa';
import SegmentRuleBuilder from '../SegmentRuleBuilder';
import TemplatePickerDropdown from '../TemplatePickerDropdown';
import { KIND_DRIP, TRIGGERS, emptyStep } from './model';

const Icon = ({ kind }) => ({
  trig: <FaBolt />, form: <FaWpforms />, mail: <FaEnvelope />, tag: <FaTag />, untag: <FaTag />, cond: <FaCodeBranch />,
}[kind]);

function Card({ icon, title, sub, tools, children, trigger, id, error }) {
  return (
    <div id={id} className={`stepc${trigger ? ' stepc--trig' : ''}${error ? ' stepc--invalid' : ''}`}>
      <span className={`stepc__ic ic--${icon === 'form' ? 'trig' : icon}`}><Icon kind={icon} /></span>
      <div style={{ minWidth: 0 }}>
        <div className="stepc__ttl">{title}</div>
        {sub && <div className="stepc__sub">{sub}</div>}
        {children}
        {error && <div className="stepc__err" role="alert">{error}</div>}
      </div>
      <div className="stepc__tools">{tools}</div>
    </div>
  );
}

const Field = ({ label, children, full }) => (
  <div className={`stepc__f${full ? ' stepc__f--full' : ''}`} style={full ? { gridColumn: '1 / -1' } : undefined}>
    <label>{label}</label>{children}
  </div>
);

function Wait({ days, onChange, onRemove, readOnly }) {
  return (
    <span className="tl__wait">
      <FaClock size={11} /> wait
      <input type="number" min={0} max={365} value={days} disabled={readOnly} onChange={(e) => onChange(e.target.value)} aria-label="Days to wait" />
      days
      {!readOnly && <button type="button" onClick={onRemove} title="Remove wait"><FaTimes size={11} /></button>}
    </span>
  );
}

function Plus({ options, onPick, readOnly }) {
  const [open, setOpen] = useState(false);
  if (readOnly) return <div className="tl__link" />;
  return (
    <div className="tl__plus" role="button" tabIndex={0} aria-label="Add a step" onClick={() => setOpen((o) => !o)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen((o) => !o); }}>
      +
      {open && (
        <div className="tl__picker" onClick={(e) => e.stopPropagation()}>
          {options.map((o) => (
            <button type="button" key={o.id} className="tl__opt" onClick={() => { setOpen(false); onPick(o.id); }}>
              <span className={`tl__dot ic--${o.icon}`}><Icon kind={o.icon} /></span>{o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const WORKFLOW_OPTIONS = [
  { id: 'send_email', label: 'Send email', icon: 'mail' },
  { id: 'delay', label: 'Wait', icon: 'cond', iconOverride: 'wait' },
  { id: 'add_tag', label: 'Add tag', icon: 'tag' },
  { id: 'remove_tag', label: 'Remove tag', icon: 'untag' },
  { id: 'condition', label: 'Continue only if…', icon: 'cond' },
];
const DRIP_OPTIONS = [{ id: 'send_email', label: 'Send email', icon: 'mail' }];

/**
 * The vertical builder. Renders either kind of draft; the parent owns state
 * and receives a whole new draft on every change.
 */
export default function Timeline({ draft, onChange, onSwitchKey, tags, campaigns, apiKeys, workspaceId, auth, readOnly, issues = [] }) {
  const issueFor = (kind, index) => issues.find((i) => i.kind === kind && (index === undefined || i.index === index))?.message;
  const isDrip = draft.kind === KIND_DRIP;
  const set = (patch) => onChange({ ...draft, ...patch });

  // ---- workflow helpers ----
  const setStep = (i, patch) => set({ steps: draft.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const setCfg = (i, patch) => set({ steps: draft.steps.map((s, j) => (j === i ? { ...s, config: { ...s.config, ...patch } } : s)) });
  const removeStep = (i) => set({ steps: draft.steps.filter((_, j) => j !== i) });
  const insertAfter = (i, id) => {
    const next = id === 'delay' ? emptyStep('delay')
      : id === 'condition' ? emptyStep('condition')
        : id === 'send_email' ? emptyStep('action')
          : { type: 'action', config: { action: id, tag_id: '' }, is_active: true };
    const steps = [...draft.steps];
    steps.splice(i + 1, 0, next);
    set({ steps });
  };

  // ---- drip helpers ----
  const setEmail = (i, patch) => set({ emails: draft.emails.map((e, j) => (j === i ? { ...e, ...patch } : e)) });
  const removeEmail = (i) => set({ emails: draft.emails.filter((_, j) => j !== i) });
  const insertEmailAfter = (i) => {
    const emails = [...draft.emails];
    emails.splice(i + 1, 0, { name: `Follow-up ${emails.length + 1}`, delay_days: i < 0 ? 0 : 3, email_template_id: '', subject: 'Following up', is_active: true });
    set({ emails });
  };
  const toggleTag = (id) => set({
    submission_tag_ids: draft.submission_tag_ids.includes(id) ? draft.submission_tag_ids.filter((t) => t !== id) : [...draft.submission_tag_ids, id],
  });

  const sel = (props) => <select className="luxury-modal-input" disabled={readOnly} {...props} />;
  const inp = (props) => <input className="luxury-modal-input" disabled={readOnly} {...props} />;

  const trigger = isDrip ? (
    <Card icon="form" trigger id="auto-trigger" error={issueFor('trigger')} title="When a form is submitted" sub="Every submission that uses this API key — website form or Zapier">
      <div className="stepc__fields">
        <Field label="Trigger">{inp({ value: 'Form submitted', readOnly: true })}</Field>
        <Field label="API key (required)">
          {sel({
            value: String(draft.id || ''),
            required: true,
            onChange: (e) => onSwitchKey && onSwitchKey(e.target.value),
            children: [
              ...(draft.id ? [] : [<option key="" value="">Select API key…</option>]),
              ...apiKeys.map((k) => <option key={k.id} value={k.id}>{k.name} ({k.key_prefix}…)</option>),
              <option key="__new" value="__new">+ Create a new key…</option>,
            ],
          })}
        </Field>
      </div>
    </Card>
  ) : (
    <Card icon="trig" trigger id="auto-trigger" error={issueFor('trigger')} title={TRIGGERS[draft.trigger_type]?.label || 'Trigger'} sub={TRIGGERS[draft.trigger_type]?.help}>
      <div className="stepc__fields">
        <Field label="Trigger">
          {sel({
            value: draft.trigger_type,
            onChange: (e) => set({ trigger_type: e.target.value, trigger_config: { tag_id: '', campaign_id: '', event: 'open', form_type: '' } }),
            children: Object.entries(TRIGGERS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>),
          })}
        </Field>
        {draft.trigger_type === 'tag_added' && (
          <Field label="Tag">
            {sel({ value: draft.trigger_config.tag_id, onChange: (e) => set({ trigger_config: { ...draft.trigger_config, tag_id: e.target.value } }),
              children: [<option key="" value="">Select tag…</option>, ...tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)] })}
          </Field>
        )}
        {draft.trigger_type === 'campaign_engagement' && (
          <>
            <Field label="Campaign">
              {sel({ value: draft.trigger_config.campaign_id, onChange: (e) => set({ trigger_config: { ...draft.trigger_config, campaign_id: e.target.value } }),
                children: [<option key="" value="">Select campaign…</option>, ...campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)] })}
            </Field>
            <Field label="Event">
              {sel({ value: draft.trigger_config.event, onChange: (e) => set({ trigger_config: { ...draft.trigger_config, event: e.target.value } }),
                children: [<option key="open" value="open">Opened</option>, <option key="click" value="click">Clicked</option>] })}
            </Field>
          </>
        )}
        {draft.trigger_type === 'form_submission' && (
          <Field label="Form type (optional)">{inp({ value: draft.trigger_config.form_type, placeholder: 'any', onChange: (e) => set({ trigger_config: { ...draft.trigger_config, form_type: e.target.value } }) })}</Field>
        )}
        {draft.trigger_type === 'form_submission' && (
          <div className="stepc__sub" style={{ gridColumn: '1 / -1' }}>Runs for submissions from any API key. To attach emails to one specific key, use a Form drip instead.</div>
        )}
      </div>
    </Card>
  );

  const emailCount = isDrip ? draft.emails.length : draft.steps.filter((s) => s.type === 'action' && s.config.action === 'send_email').length;

  // Template + subject belong to this email; the sender is one per automation
  // (that is how the API stores it), so those inputs are bound to the shared
  // draft values and every card shows the same thing.
  const sendFields = (values, onTemplate, onSubject) => (
    <>
      <div className="stepc__fields">
        <Field label="Template">
          <TemplatePickerDropdown workspaceId={workspaceId} auth={auth} value={values.email_template_id || ''} preferSubject onChange={onTemplate} />
        </Field>
        <Field label="Subject">{inp({ value: values.subject || '', onChange: (e) => onSubject(e.target.value) })}</Field>
        <Field label="From name">{inp({ value: draft.from_name, placeholder: 'Your Company', onChange: (e) => set({ from_name: e.target.value }) })}</Field>
        <Field label="From email">{inp({ type: 'email', value: draft.from_email, placeholder: 'hello@yourdomain.com', onChange: (e) => set({ from_email: e.target.value }) })}</Field>
        <Field label="Reply-to (optional)" full>{inp({ type: 'email', value: draft.reply_to || '', placeholder: 'support@yourdomain.com', onChange: (e) => set({ reply_to: e.target.value }) })}</Field>
      </div>
      {emailCount > 1 && <div className="stepc__sub" style={{ marginTop: 6 }}>Sender is shared by all {emailCount} emails in this automation.</div>}
    </>
  );

  const tools = (onRemove) => (!readOnly && <button type="button" onClick={onRemove} title="Remove step"><FaTrash size={12} /></button>);

  return (
    <div className="tl">
      <div className="tl__seg">
        {trigger}
        <div className="tl__link" />
        {isDrip ? (
          <>
            <Card icon="tag" title="Add tags" sub="Immediately, to every contact who submits">
              <div className="stepc__fields stepc__fields--one"><Field label="Tags">
                <div className="tagchips">
                  {tags.length === 0 && <span className="stepc__sub">No tags yet — create tags under Contacts.</span>}
                  {tags.map((t) => {
                    const on = draft.submission_tag_ids.includes(Number(t.id));
                    return <button type="button" key={t.id} className={`tagchip${on ? ' on' : ''}`} disabled={readOnly} style={on ? { background: t.color } : undefined} onClick={() => toggleTag(Number(t.id))}>{t.name}</button>;
                  })}
                </div>
              </Field></div>
            </Card>
            <div className="tl__link" />
            <Plus readOnly={readOnly} options={DRIP_OPTIONS} onPick={() => insertEmailAfter(-1)} />
            <div className="tl__link" />
          </>
        ) : (
          <>
            <Plus readOnly={readOnly} options={WORKFLOW_OPTIONS} onPick={(id) => insertAfter(-1, id)} />
            <div className="tl__link" />
          </>
        )}
      </div>

      {isDrip && draft.emails.map((e, i) => (
        <div className="tl__seg" key={i}>
          {i > 0 && (<><Wait days={e.delay_days} readOnly={readOnly} onChange={(v) => setEmail(i, { delay_days: v })} onRemove={() => setEmail(i, { delay_days: 0 })} /><div className="tl__link" /></>)}
          <Card icon="mail" id={`auto-email-${i}`} error={issueFor('email', i) || (i === 0 ? issueFor('sender') : undefined)} title={`Send email · ${e.name || 'Email'}`} sub={i === 0 && !Number(e.delay_days) ? 'Immediately' : `${e.delay_days || 0} day(s) after the previous email`} tools={tools(() => removeEmail(i))}>
            {sendFields(e,
              ({ email_template_id, subject }) => setEmail(i, { email_template_id, ...(subject && !e.subject.trim() ? { subject } : {}) }),
              (subject) => setEmail(i, { subject }))}
            <div className="stepc__fields stepc__fields--one" style={{ marginTop: 8 }}><Field label="Step name">{inp({ value: e.name, onChange: (ev) => setEmail(i, { name: ev.target.value }) })}</Field></div>
          </Card>
          <div className="tl__link" />
          <Plus readOnly={readOnly} options={DRIP_OPTIONS} onPick={() => insertEmailAfter(i)} />
          {i < draft.emails.length - 1 && <div className="tl__link" />}
        </div>
      ))}

      {!isDrip && draft.steps.map((s, i) => {
        if (s.type === 'delay') {
          return (
            <div className="tl__seg" key={i}>
              <Wait days={s.config.delay_days ?? 0} readOnly={readOnly} onChange={(v) => setCfg(i, { delay_days: v })} onRemove={() => removeStep(i)} />
              <div className="tl__link" />
              <Plus readOnly={readOnly} options={WORKFLOW_OPTIONS} onPick={(id) => insertAfter(i, id)} />
              {i < draft.steps.length - 1 && <div className="tl__link" />}
            </div>
          );
        }
        let card;
        if (s.type === 'condition') {
          card = (
            <Card icon="cond" id={`auto-step-${i}`} error={issueFor('step', i)} title="Continue only if…" sub="Contacts who don't match stop here" tools={tools(() => removeStep(i))}>
              <div style={{ marginTop: 10 }}>
                <SegmentRuleBuilder workspaceId={workspaceId} showPreview={false}
                  rules={{ match: s.config.match || 'all', conditions: s.config.conditions || [] }}
                  onChange={(rules) => setStep(i, { config: rules })} />
              </div>
            </Card>
          );
        } else if (s.config.action === 'send_email') {
          card = (
            <Card icon="mail" id={`auto-step-${i}`} error={issueFor('step', i) || (draft.steps.findIndex((x) => x.type === 'action' && x.config.action === 'send_email') === i ? issueFor('sender') : undefined)} title="Send email" tools={tools(() => removeStep(i))}>
              {sendFields(s.config,
                ({ email_template_id, subject }) => setCfg(i, { email_template_id, ...(subject && !String(s.config.subject || '').trim() ? { subject } : {}) }),
                (subject) => setCfg(i, { subject }))}
            </Card>
          );
        } else {
          const add = s.config.action === 'add_tag';
          card = (
            <Card icon={add ? 'tag' : 'untag'} id={`auto-step-${i}`} error={issueFor('step', i)} title={add ? 'Add tag' : 'Remove tag'} tools={tools(() => removeStep(i))}>
              <div className="stepc__fields stepc__fields--one"><Field label="Tag">
                {sel({ value: s.config.tag_id || '', onChange: (e) => setCfg(i, { tag_id: e.target.value }),
                  children: [<option key="" value="">Select tag…</option>, ...tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)] })}
              </Field></div>
            </Card>
          );
        }
        return (
          <div className="tl__seg" key={i}>
            {card}
            <div className="tl__link" />
            <Plus readOnly={readOnly} options={WORKFLOW_OPTIONS} onPick={(id) => insertAfter(i, id)} />
            {i < draft.steps.length - 1 && <div className="tl__link" />}
          </div>
        );
      })}
    </div>
  );
}
