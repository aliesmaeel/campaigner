import React, { useState, useEffect, useRef } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { FiX } from 'react-icons/fi';
import Layout, { useDashboardChrome } from '../components/Layout';
import SendingDomainBanner from '../components/SendingDomainBanner';
import EasyEmailEditor from '../components/EasyEmailEditor';
import ImportHtmlModal from '../components/ImportHtmlModal';
import { TEMPLATES } from '../email-editor/emailStarters';
import { loadProTemplateManifest, loadProTemplateData } from '../email-editor/proTemplates';
import { suggestedFromEmail } from '../utils/suggestedFromEmail';
import { defaultSenderFields } from '../utils/defaultSenderFields';
import { isDemoMode } from '../utils/authToken';
import { TIMEZONES } from './Newsletters';

export { TEMPLATES };

const MAX_TEST_RECIPIENTS = 10;

const parseRecipientEmails = (text) => {
  const parts = String(text || '')
    .split(/[\s,;]+/)
    .map(e => e.trim().toLowerCase())
    .filter(Boolean);
  const unique = [...new Set(parts)];
  return unique.filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)).slice(0, MAX_TEST_RECIPIENTS);
};

// ─── Step indicators ─────────────────────────────────────────────────────────
const CAMPAIGN_STEPS = ['Details', 'Design', 'Audience', 'Review'];
const TEST_STEPS = ['Details', 'Design', 'Recipients', 'Review'];

const guessTimezone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }
  catch { return 'UTC'; }
};

// ─── Main CampaignEditor component ──────────────────────────────────────────
export default function CampaignEditor() {
  const { workspaceId, campaignId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isTest = location.pathname.includes('/test-emails');
  const resource = isTest ? 'test-emails' : 'campaigns';
  const STEPS = isTest ? TEST_STEPS : CAMPAIGN_STEPS;
  const listPath = `/workspaces/${workspaceId}/${resource}`;
  const reportPath = isTest
    ? `/workspaces/${workspaceId}/test-emails/reports/${campaignId}`
    : `/workspaces/${workspaceId}/reports/${campaignId}`;

  const demoMode = isDemoMode();

  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading]   = useState(true);
  const [step, setStep]         = useState(0); // 0=Details 1=Design 2=Audience/Recipients 3=Review
  const [saving, setSaving]     = useState(false);
  const [sending, setSending]   = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [error, setError]       = useState(null);
  const [tags, setTags]         = useState([]);
  const [segments, setSegments] = useState([]);

  // Step 0 — details (mirror campaign fields for editing)
  const [details, setDetails] = useState({ name: '', subject: '', from_name: '', from_email: '', reply_to: '' });
  const [abType, setAbType] = useState(''); // '' | 'subject' | 'send_time'
  const [subjectB, setSubjectB] = useState('');
  const [abSplitPercent, setAbSplitPercent] = useState(50);

  // Step 1 — design
  const [selectedTemplate, setSelectedTemplate]   = useState(null);
  const [selectedTemplateHtml, setSelectedTemplateHtml] = useState('');
  const [selectedTemplateJson, setSelectedTemplateJson] = useState('');
  // Theme name to persist on next design save (null = leave existing DB value unchanged).
  const [pendingThemeName, setPendingThemeName] = useState(null);
  const [designThemeName, setDesignThemeName] = useState(null);
  const [editorMode, setEditorMode] = useState(false);
  const [editorInit, setEditorInit] = useState({ html: '', json: '' });
  const [savedHtml, setSavedHtml]   = useState('');
  const [savedJson, setSavedJson]   = useState('');
  const [editorKey, setEditorKey] = useState(0);
  const [importHtmlOpen, setImportHtmlOpen] = useState(false);

  // Pro templates
  const [proTemplates, setProTemplates] = useState([]);
  const [proLoading, setProLoading] = useState(true);
  const [openingProId, setOpeningProId] = useState(null);
  const [proSearch, setProSearch] = useState('');

  // Saved templates
  const [savedTemplates, setSavedTemplates]             = useState([]);
  const [showSaveTemplateModal, setShowSaveTemplateModal] = useState(false);
  const [pendingTemplateData, setPendingTemplateData]   = useState(null);
  const [templateName, setTemplateName]                 = useState('');
  const [templateDesc, setTemplateDesc]                 = useState('');
  const [templateSaving, setTemplateSaving]             = useState(false);

  // Step 2 — audience (campaigns) or recipients (test emails)
  const [audienceType, setAudienceType] = useState('all');
  const [audienceTagIds, setAudienceTagIds] = useState([]);
  const [audienceSegmentId, setAudienceSegmentId] = useState(null);
  const [audienceEmailsText, setAudienceEmailsText] = useState('');

  // Step 3 — schedule (campaigns only)
  const [sendType, setSendType]       = useState('now'); // 'now' | 'schedule'
  const [scheduledAt, setScheduledAt] = useState('');
  const [scheduledAtB, setScheduledAtB] = useState('');
  const [scheduleTz, setScheduleTz]   = useState(guessTimezone());
  const [optimizeSendTime, setOptimizeSendTime] = useState(false);
  const [audienceCount, setAudienceCount] = useState(null);
  const [audienceCountLoading, setAudienceCountLoading] = useState(false);

  const [sendingStatus, setSendingStatus] = useState(null);
  useDashboardChrome(editorMode); // keep dashboard modal styling in full-screen editor mode
  const fromEmailManual = useRef(false);

  const handleFromNameChange = (from_name) => {
    setDetails(d => ({
      ...d,
      from_name,
      ...(sendingStatus?.domain && !fromEmailManual.current
        ? { from_email: suggestedFromEmail(from_name, sendingStatus.domain) }
        : {}),
    }));
  };

  const handleFromEmailChange = (from_email) => {
    fromEmailManual.current = true;
    setDetails(d => ({ ...d, from_email }));
  };

  const token   = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  useEffect(() => {
    loadCampaign();
    loadTags();
    loadSegments();
    loadSavedTemplates();
    loadSendingStatus();
  }, [campaignId]);

  useEffect(() => {
    let cancelled = false;
    setProLoading(true);
    loadProTemplateManifest()
      .then((items) => { if (!cancelled) setProTemplates(items); })
      .catch(() => { if (!cancelled) setProTemplates([]); })
      .finally(() => { if (!cancelled) setProLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const loadSendingStatus = async () => {
    try {
      const res = await axios.get(
        `${API_BASE}/sending-domain`,
        { headers: headers() }
      );
      setSendingStatus(res.data);
    } catch {
      setSendingStatus(null);
    }
  };

  useEffect(() => {
    if (!sendingStatus || !campaign || fromEmailManual.current) return;
    setDetails(d => {
      if (d.from_email && d.from_name) return d;
      const defaults = defaultSenderFields(sendingStatus);
      const from_name = d.from_name || defaults.from_name;
      const from_email = d.from_email || defaults.from_email;
      if (!from_name && !from_email) return d;
      if (defaults.emailIsSavedDefault && !d.from_email) {
        fromEmailManual.current = true;
      }
      return { ...d, from_name, from_email };
    });
  }, [sendingStatus, campaign]);

  const isSent = campaign?.status === 'sent';
  const viewOnly = isSent || demoMode;

  const loadCampaign = async () => {
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/${resource}/${campaignId}`,
        { headers: headers() }
      );
      const c = res.data;
      setCampaign(c);
      fromEmailManual.current = Boolean(c.from_email);
      setDetails({ name: c.name, subject: c.subject, from_name: c.from_name, from_email: c.from_email, reply_to: c.reply_to || '' });
      if (!isTest) {
        const type = c.ab_enabled ? (c.ab_type || 'subject') : '';
        setAbType(type);
        setSubjectB(c.subject_b || '');
        setAbSplitPercent(c.ab_split_percent ?? 50);
        if (type === 'send_time') {
          setSendType('schedule');
          setOptimizeSendTime(false);
        } else {
          setOptimizeSendTime(Boolean(c.optimize_send_time));
        }
        if (c.timezone) setScheduleTz(c.timezone);
      }
      setSavedHtml(c.content_html || '');
      setSavedJson(c.content_json ? JSON.stringify(c.content_json) : '');
      setDesignThemeName(c.design_theme_name || null);
      setPendingThemeName(null);
      setAudienceType(c.audience_type || (isTest ? 'emails' : 'all'));
      setAudienceTagIds(c.audience_tag_ids || []);
      setAudienceSegmentId(c.audience_segment_id || null);
      setAudienceEmailsText((c.audience_emails || []).join('\n'));
      if (c.content_html) setSelectedTemplate('custom');
    } catch { setError(isTest ? 'Failed to load test email' : 'Failed to load campaign'); }
    finally  { setLoading(false); }
  };

  const loadTags = async () => {
    if (isTest) return;
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/tags`,
        { headers: headers() }
      );
      setTags(res.data);
    } catch {}
  };

  const loadSegments = async () => {
    if (isTest) return;
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/segments`,
        { headers: headers() }
      );
      setSegments(Array.isArray(res.data) ? res.data : []);
    } catch {}
  };

  const loadSavedTemplates = async () => {
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/email-templates`,
        { headers: headers() }
      );
      setSavedTemplates(res.data);
    } catch {}
  };

  const handleSaveTemplate = (data) => {
    setPendingTemplateData(data);
    setTemplateName('');
    setTemplateDesc('');
    setShowSaveTemplateModal(true);
  };

  const confirmSaveTemplate = async (e) => {
    e.preventDefault();
    if (!pendingTemplateData || !templateName.trim()) return;
    setTemplateSaving(true);
    try {
      await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/email-templates`,
        {
          name: templateName.trim(),
          description: templateDesc.trim() || null,
          content_html: pendingTemplateData.html,
          content_json: JSON.parse(pendingTemplateData.json),
        },
        { headers: headers() }
      );
      setShowSaveTemplateModal(false);
      setPendingTemplateData(null);
      loadSavedTemplates();
    } catch {}
    finally { setTemplateSaving(false); }
  };

  const deleteSavedTemplate = async (id) => {
    try {
      await axios.delete(
        `${API_BASE}/workspaces/${workspaceId}/email-templates/${id}`,
        { headers: headers() }
      );
      setSavedTemplates(prev => prev.filter(t => t.id !== id));
      if (selectedTemplate === 'saved-' + id) setSelectedTemplate(null);
    } catch {}
  };

  const saveDetails = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = { ...details };
      if (!isTest) {
        payload.ab_enabled = Boolean(abType);
        payload.ab_type = abType || null;
        payload.subject_b = abType === 'subject' ? subjectB : null;
        payload.ab_split_percent = abType ? abSplitPercent : 50;
      }
      await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/${resource}/${campaignId}`,
        payload,
        { headers: headers() }
      );
      setStep(1);
    } catch (e) { setError(e.response?.data?.message || 'Failed to save'); }
    finally { setSaving(false); }
  };

  const handleDesignSave = async ({ html, json }) => {
    setSaving(true);
    try {
      const payload = { content_html: html, content_json: JSON.parse(json) };
      if (pendingThemeName !== null) {
        payload.design_theme_name = pendingThemeName;
      }
      await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/${resource}/${campaignId}`,
        payload,
        { headers: headers() }
      );
      setSavedHtml(html);
      setSavedJson(json);
      if (pendingThemeName !== null) {
        setDesignThemeName(pendingThemeName);
        setPendingThemeName(null);
      }
      setSelectedTemplate('custom');
      setSelectedTemplateHtml('');
      setSelectedTemplateJson('');
      setEditorMode(false);
      setStep(2);
    } catch (e) { setError(e.response?.data?.message || 'Failed to save design'); }
    finally { setSaving(false); }
  };

  const loadAudienceCount = async () => {
    setAudienceCountLoading(true);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/${resource}/${campaignId}/audience-count`,
        { headers: headers() }
      );
      setAudienceCount(typeof res.data.recipients === 'number' ? res.data.recipients : null);
    } catch {
      setAudienceCount(null);
    } finally {
      setAudienceCountLoading(false);
    }
  };

  useEffect(() => {
    if (step === 3 && campaignId) {
      loadAudienceCount();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, campaignId, workspaceId, resource]);

  const saveAudience = async () => {
    setSaving(true);
    setError(null);
    try {
      if (isTest) {
        const emails = parseRecipientEmails(audienceEmailsText);
        if (emails.length === 0) {
          setError(`Add at least one valid recipient email (up to ${MAX_TEST_RECIPIENTS}).`);
          setSaving(false);
          return;
        }
        await axios.put(
          `${API_BASE}/workspaces/${workspaceId}/${resource}/${campaignId}`,
          { audience_emails: emails },
          { headers: headers() }
        );
        setAudienceEmailsText(emails.join('\n'));
      } else {
        await axios.put(
          `${API_BASE}/workspaces/${workspaceId}/${resource}/${campaignId}`,
          {
            audience_type: audienceType,
            audience_tag_ids: audienceType === 'tags' ? audienceTagIds : [],
            audience_segment_id: audienceType === 'segment' ? audienceSegmentId : null,
          },
          { headers: headers() }
        );
      }
      setStep(3);
    } catch (e) { setError(e.response?.data?.message || 'Failed to save'); }
    finally { setSaving(false); }
  };

  const downloadHtmlFile = (html, filename) => {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const designSlug = () => (details.name || `${resource}-${campaignId}`).replace(/[^\w.-]+/g, '-').toLowerCase();

  // html: the design to export; falls back to the last saved design.
  const handleDownloadDesignHtml = (html = savedHtml) => {
    if (!html) return;
    downloadHtmlFile(html, `${designSlug()}-design.html`);
  };

  const handleDownloadDesignPdf = async (html = null) => {
    if (!html && !savedHtml) return;
    setDownloadingPdf(true);
    setError(null);
    try {
      const url_ = `${API_BASE}/workspaces/${workspaceId}/${resource}/${campaignId}/design/pdf`;
      const res = html
        ? await axios.post(url_, { html }, { headers: headers(), responseType: 'blob' })
        : await axios.get(url_, { headers: headers(), responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${designSlug()}-design.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      let message = 'Failed to generate design PDF';
      if (e.response?.data instanceof Blob) {
        try { message = JSON.parse(await e.response.data.text()).message || message; } catch { /* keep default */ }
      }
      setError(message);
    } finally {
      setDownloadingPdf(false);
    }
  };

  // Called from the editor toolbar with the current (possibly unsaved) design.
  const handleEditorDownload = (format, { html }) => {
    if (format === 'pdf') handleDownloadDesignPdf(html);
    else handleDownloadDesignHtml(html);
  };

  const handleDownloadPreview = async () => {
    setSending(true);
    setError(null);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/${resource}/${campaignId}/preview-html`,
        { headers: headers() }
      );
      const slug = (details.name || `${resource}-${campaignId}`).replace(/[^\w.-]+/g, '-').toLowerCase();
      downloadHtmlFile(res.data.html, `${slug}-send-preview.html`);
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to generate preview HTML');
    } finally {
      setSending(false);
    }
  };

  const handleSend = async () => {
    setSending(true);
    setError(null);
    try {
      const effectiveSendType = abType === 'send_time' ? 'schedule' : sendType;
      const useOptimize = !isTest && abType !== 'send_time' && optimizeSendTime;
      if (!isTest && effectiveSendType === 'schedule' && scheduledAt) {
        const schedulePayload = {
          scheduled_at: scheduledAt,
          timezone: scheduleTz,
          optimize_send_time: useOptimize,
        };
        if (abType === 'send_time') {
          schedulePayload.scheduled_at_b = scheduledAtB;
        }
        await axios.post(
          `${API_BASE}/workspaces/${workspaceId}/${resource}/${campaignId}/schedule`,
          schedulePayload,
          { headers: headers() }
        );
        navigate(listPath);
      } else {
        const sendPayload = isTest ? {} : { optimize_send_time: useOptimize };
        await axios.post(
          `${API_BASE}/workspaces/${workspaceId}/${resource}/${campaignId}/send`,
          sendPayload,
          { headers: headers() }
        );
        navigate(isTest ? reportPath : listPath);
      }
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to send');
    } finally {
      setSending(false);
    }
  };

  const recipientEmails = parseRecipientEmails(audienceEmailsText);

  const filteredProTemplates = proSearch.trim()
    ? proTemplates.filter((t) => {
        const q = proSearch.trim().toLowerCase();
        return t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q);
      })
    : proTemplates;

  const hasNewTemplateSelection = selectedTemplate && selectedTemplate !== 'custom';

  const handleHtmlImport = (template) => {
    if (savedHtml && !window.confirm('Replace your current design with the imported HTML?')) return;
    const json = JSON.stringify(template);
    setSelectedTemplate('imported');
    setPendingThemeName('Imported HTML');
    setSelectedTemplateHtml('');
    setSelectedTemplateJson(json);
    setEditorKey(k => k + 1);
    setEditorInit({ html: '', json });
    setImportHtmlOpen(false);
    setEditorMode(true);
  };

  const handleEditorHtmlImport = (template) => {
    setPendingThemeName('Imported HTML');
    setEditorKey(k => k + 1);
    setEditorInit({ html: '', json: JSON.stringify(template) });
  };

  const openEditor = () => {
    if (hasNewTemplateSelection && savedHtml) {
      if (!window.confirm('Replace your current design with the selected template?')) return;
    }
    setEditorInit(hasNewTemplateSelection
      ? { html: selectedTemplateHtml, json: selectedTemplateJson }
      : { html: savedHtml, json: savedJson });
    setEditorMode(true);
  };

  if (loading) return (
    <Layout title="Campaign Editor">
      <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>Loading campaign…</div>
    </Layout>
  );

  // In editor mode, show full-screen Easy Email
  if (editorMode) {
    return (
      <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#1a1a2e', display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <EasyEmailEditor
            key={editorKey}
            initialHtml={editorInit.html}
            initialJson={editorInit.json || null}
            subject={details.subject}
            subTitle={details.name}
            onSave={viewOnly ? undefined : handleDesignSave}
            onSaveTemplate={viewOnly ? undefined : handleSaveTemplate}
            workspaceId={workspaceId}
            onBack={() => setEditorMode(false)}
            backLabel="← Back"
            toolbarTitle={details.name}
            onImportDesign={viewOnly ? undefined : handleEditorHtmlImport}
            onDownload={handleEditorDownload}
            downloadingPdf={downloadingPdf}
            readOnly={viewOnly}
          />
        </div>

        {/* Save as Template modal — must live here so it renders over the full-screen editor */}
        {showSaveTemplateModal && (
          <div className="luxury-modal-overlay" style={{ zIndex: 1100 }} onClick={() => setShowSaveTemplateModal(false)}>
            <div className="luxury-modal" onClick={e => e.stopPropagation()}>
              <div className="luxury-modal-header">
                <h3 className="luxury-modal-title">Save as Template</h3>
                <button className="luxury-modal-close" onClick={() => setShowSaveTemplateModal(false)}><FiX /></button>
              </div>
              <form onSubmit={confirmSaveTemplate} className="luxury-modal-form">
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Template Name *</label>
                  <input
                    className="luxury-modal-input"
                    value={templateName}
                    onChange={e => setTemplateName(e.target.value)}
                    placeholder="e.g. Monthly Newsletter"
                    autoFocus
                    required
                  />
                </div>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Description <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
                  <input
                    className="luxury-modal-input"
                    value={templateDesc}
                    onChange={e => setTemplateDesc(e.target.value)}
                    placeholder="Short description of this template"
                  />
                </div>
                <div className="luxury-modal-actions">
                  <button type="button" className="luxury-modal-cancel" onClick={() => setShowSaveTemplateModal(false)}>Cancel</button>
                  <button type="submit" className="luxury-modal-submit" disabled={templateSaving || !templateName.trim()}>
                    {templateSaving ? 'Saving…' : 'Save Template'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <Layout title={campaign?.name || (isTest ? 'Test email' : 'Campaign Editor')}>
      {/* Step indicator */}
      <div className="camp-steps">
        {STEPS.map((s, i) => (
          <React.Fragment key={s}>
            <button
              className={`camp-step${step === i ? ' camp-step--active' : ''}${i < step ? ' camp-step--done' : ''}`}
              onClick={() => (isSent || i < step) && setStep(i)}
            >
              <span className="camp-step__num">{i < step ? '✓' : i + 1}</span>
              <span className="camp-step__label">{s}</span>
            </button>
            {i < STEPS.length - 1 && <div className={`camp-step__line${i < step ? ' camp-step__line--done' : ''}`} />}
          </React.Fragment>
        ))}
      </div>

      {error && <div className="import-error-msg" style={{ marginBottom: 16 }}>{error}</div>}

      {campaign?.status === 'failed' && campaign?.failure_reason && (
        <div className="import-error-msg" style={{ marginBottom: 16 }} role="alert">
          Send failed: {campaign.failure_reason} Fix the issue below and try sending again.
        </div>
      )}

      {!viewOnly && (
        <SendingDomainBanner status={sendingStatus} />
      )}

      {/* ── Step 0: Details ── */}
      {step === 0 && (
        <div className="camp-card">
          <h3 className="camp-card__title">{isTest ? 'Test email details' : 'Campaign Details'}</h3>
          {isSent && (
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
              This {isTest ? 'test email' : 'campaign'} has been sent. Details cannot be changed.
            </p>
          )}
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">{isTest ? 'Name *' : 'Campaign Name *'}</label>
            <input className="luxury-modal-input" value={details.name} onChange={e => setDetails({ ...details, name: e.target.value })} readOnly={viewOnly} />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Email Subject *</label>
            <input className="luxury-modal-input" value={details.subject} onChange={e => setDetails({ ...details, subject: e.target.value })} placeholder="Use {{name}} or {{email}} for personalisation" readOnly={viewOnly} />
          </div>
          {!isTest && !isSent && (
            <>
              <div className="luxury-modal-field" style={{ marginTop: 8 }}>
                <label className="luxury-modal-label">A/B testing</label>
                <select
                  className="luxury-modal-input"
                  value={abType}
                  onChange={e => {
                    const next = e.target.value;
                    setAbType(next);
                    if (next === 'send_time') {
                      setSendType('schedule');
                      setOptimizeSendTime(false);
                    }
                    if (next !== 'subject') setSubjectB('');
                  }}
                >
                  <option value="">Off</option>
                  <option value="subject">Subject lines</option>
                  <option value="send_time">Send times</option>
                </select>
              </div>
              {abType === 'subject' && (
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Subject B *</label>
                  <input
                    className="luxury-modal-input"
                    value={subjectB}
                    onChange={e => setSubjectB(e.target.value)}
                    placeholder="Alternative subject line"
                  />
                </div>
              )}
              {abType && (
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">
                    Split for Variant A: {abSplitPercent}%
                  </label>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={abSplitPercent}
                    onChange={e => setAbSplitPercent(Number(e.target.value))}
                    style={{ width: '100%' }}
                  />
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                    {abType === 'subject'
                      ? `${abSplitPercent}% get Subject A, ${100 - abSplitPercent}% get Subject B.`
                      : `${abSplitPercent}% send at Time A, ${100 - abSplitPercent}% send at Time B.`}
                  </p>
                </div>
              )}
            </>
          )}
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">From Name *</label>
            <input className="luxury-modal-input" value={details.from_name} onChange={e => handleFromNameChange(e.target.value)} readOnly={viewOnly} />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">From Email *</label>
            <input
              type="email"
              className="luxury-modal-input"
              value={details.from_email}
              onChange={e => handleFromEmailChange(e.target.value)}
              placeholder={sendingStatus?.domain ? `news@${sendingStatus.domain}` : 'you@example.com'}
              readOnly={viewOnly}
            />
            {sendingStatus?.domain && !isSent && (
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                Must use your sending domain: @{sendingStatus.domain}
              </p>
            )}
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Reply-To <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
            <input type="email" className="luxury-modal-input" value={details.reply_to} onChange={e => setDetails({ ...details, reply_to: e.target.value })} readOnly={viewOnly} />
          </div>
          <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
            {isSent ? (
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => navigate(reportPath)}
              >
                View Report →
              </button>
            ) : (
              <button className="btn btn--primary" onClick={saveDetails} disabled={saving || !details.name || !details.subject || !details.from_name || !details.from_email || (abType === 'subject' && !subjectB)}>
                {saving ? 'Saving…' : 'Next: Design →'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Step 1: Design ── */}
      {step === 1 && (
        <div className="camp-card--full">
          <h3 className="camp-card__title">Email Design</h3>

          {savedHtml && (
            <div style={{ marginBottom: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 12, flexWrap: 'wrap' }}>
                <div>
                  <span style={{ fontSize: 14, color: '#22c55e', fontWeight: 600 }}>✓ Email design saved</span>
                  {designThemeName && (
                    <span style={{ display: 'block', marginTop: 4, fontSize: 13, color: 'var(--text-muted)' }}>
                      Theme: {designThemeName}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn--secondary btn--sm" onClick={() => handleDownloadDesignHtml()} title="Download the saved design as an .html file">
                    ⬇ HTML
                  </button>
                  <button type="button" className="btn btn--secondary btn--sm" onClick={() => handleDownloadDesignPdf()} disabled={downloadingPdf} title="Download the saved design as a PDF">
                    {downloadingPdf ? 'Generating PDF…' : '⬇ PDF'}
                  </button>
                  {!viewOnly && (
                    <button className="btn btn--secondary btn--sm" onClick={() => { setEditorInit({ html: savedHtml, json: savedJson }); setEditorMode(true); }}>Edit Design</button>
                  )}
                </div>
              </div>
              <iframe
                srcDoc={savedHtml}
                title="Email Preview"
                style={{ width: '100%', height: 400, border: '1px solid var(--glass-border)', borderRadius: 8, background: '#fff' }}
              />
              {!viewOnly && (
                <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 12, marginBottom: 0 }}>
                  Choose a different template below to replace your current design.
                </p>
              )}
            </div>
          )}

          {!savedHtml && (
            <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 20 }}>Choose a starting template or start from scratch.</p>
          )}

          {!viewOnly && (
            <section style={{ marginBottom: 24 }}>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
                Import
              </p>
              <button type="button" className="btn btn--secondary" onClick={() => setImportHtmlOpen(true)}>
                Import HTML / MJML
              </button>
              <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                Paste existing email HTML to convert it into editable blocks.
              </p>
            </section>
          )}

          <section style={{ marginBottom: 24 }}>
            <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
              Quick start
            </p>
            <div className="template-gallery">
              {TEMPLATES.map(t => (
                <div
                  key={t.id}
                  className={`template-card${selectedTemplate === t.id ? ' template-card--selected' : ''}`}
                  onClick={isSent ? undefined : () => {
                    setSelectedTemplate(t.id);
                    setPendingThemeName(t.name);
                    setSelectedTemplateHtml('');
                    setSelectedTemplateJson(JSON.stringify(t.data));
                  }}
                  style={isSent ? { pointerEvents: 'none', opacity: 0.7 } : undefined}
                >
                  <div className="template-card__preview" style={{ background: t.color + '22', borderBottom: `3px solid ${t.color}` }}>
                    <div style={{ width: 40, height: 40, borderRadius: 8, background: t.color, margin: '0 auto 8px' }} />
                    <div style={{ height: 6, background: t.color + '88', borderRadius: 3, marginBottom: 6 }} />
                    <div style={{ height: 4, background: t.color + '44', borderRadius: 3, marginBottom: 4 }} />
                    <div style={{ height: 4, background: t.color + '44', borderRadius: 3, width: '70%' }} />
                  </div>
                  <div className="template-card__info">
                    <div className="template-card__name">{t.name}</div>
                    <div className="template-card__desc">{t.description}</div>
                  </div>
                  {selectedTemplate === t.id && <div className="template-card__check">✓</div>}
                </div>
              ))}
            </div>
          </section>

          <section style={{ marginBottom: 24 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
              <div>
                <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', margin: 0 }}>
                  Professional templates{proTemplates.length > 0 ? ` (${proTemplates.length})` : ''}
                </p>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                  Ready-made designs from Easy Email Pro
                </p>
              </div>
              {proTemplates.length > 6 && (
                <input
                  type="search"
                  className="luxury-modal-input"
                  placeholder="Search templates…"
                  value={proSearch}
                  onChange={(e) => setProSearch(e.target.value)}
                  style={{ maxWidth: 220, margin: 0 }}
                  disabled={isSent}
                />
              )}
            </div>
            {proLoading ? (
              <p style={{ color: 'var(--text-muted)' }}>Loading professional templates…</p>
            ) : proTemplates.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                Professional templates unavailable. Run <code style={{ fontSize: 12 }}>npm run build:templates</code> in the frontend folder.
              </p>
            ) : filteredProTemplates.length === 0 ? (
              <p style={{ color: 'var(--text-muted)' }}>No templates match your search.</p>
            ) : (
              <div className="template-gallery template-gallery--pro">
                {filteredProTemplates.map((t) => (
                  <div
                    key={t.id}
                    className={`template-card${selectedTemplate === 'pro-' + t.id ? ' template-card--selected' : ''}${openingProId === t.id ? ' template-card--loading' : ''}`}
                    onClick={isSent || openingProId ? undefined : async () => {
                      setOpeningProId(t.id);
                      setSelectedTemplate('pro-' + t.id);
                      setPendingThemeName(t.name);
                      try {
                        const data = await loadProTemplateData(t.id);
                        setSelectedTemplateHtml('');
                        setSelectedTemplateJson(JSON.stringify({
                          ...data,
                          subject: data.subject || t.name,
                          subTitle: data.subTitle || t.description || '',
                        }));
                      } catch {
                        setError('Failed to load template design');
                      } finally {
                        setOpeningProId(null);
                      }
                    }}
                    style={isSent ? { pointerEvents: 'none', opacity: 0.7 } : undefined}
                  >
                    <div className="template-card__preview template-card__preview--image">
                      <img src={t.thumbnail} alt="" loading="lazy" />
                    </div>
                    <div className="template-card__info">
                      <div className="template-card__name">{t.name}</div>
                      <div className="template-card__desc">{t.description}</div>
                    </div>
                    {selectedTemplate === 'pro-' + t.id && <div className="template-card__check">✓</div>}
                  </div>
                ))}
              </div>
            )}
          </section>

          {savedTemplates.length > 0 && (
            <section style={{ marginBottom: 8 }}>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>My Saved Templates</p>
              <div className="template-gallery">
                {savedTemplates.map(t => (
                  <div
                    key={t.id}
                    className={`template-card${selectedTemplate === 'saved-' + t.id ? ' template-card--selected' : ''}`}
                    onClick={isSent ? undefined : async () => {
                      setSelectedTemplate('saved-' + t.id);
                      setPendingThemeName(t.name);
                      setSelectedTemplateHtml('');
                      setSelectedTemplateJson('');
                      try {
                        const res = await axios.get(
                          `${API_BASE}/workspaces/${workspaceId}/email-templates/${t.id}`,
                          { headers: headers() }
                        );
                        setSelectedTemplateHtml(res.data.content_html || '');
                        setSelectedTemplateJson(res.data.content_json ? JSON.stringify(res.data.content_json) : '');
                      } catch {}
                    }}
                    style={isSent ? { pointerEvents: 'none', opacity: 0.7 } : undefined}
                  >
                    <div className="template-card__preview" style={{ background: 'rgba(255,215,0,0.06)', borderBottom: '3px solid #ffd700', minHeight: 80, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 6 }}>
                      <div style={{ width: 36, height: 36, borderRadius: 6, background: '#ffd700', opacity: 0.7 }} />
                      <div style={{ height: 5, background: 'rgba(255,215,0,0.5)', borderRadius: 3, width: '70%' }} />
                      <div style={{ height: 4, background: 'rgba(255,215,0,0.3)', borderRadius: 3, width: '50%' }} />
                    </div>
                    <div className="template-card__info">
                      <div className="template-card__name">{t.name}</div>
                      <div className="template-card__desc">{t.description || 'Saved template'}</div>
                    </div>
                    {selectedTemplate === 'saved-' + t.id && <div className="template-card__check">✓</div>}
                    {!viewOnly && (
                    <button
                      className="template-card__del"
                      title="Delete template"
                      onClick={e => { e.stopPropagation(); deleteSavedTemplate(t.id); }}
                    ><FiX /></button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
            <button className="btn btn--secondary" onClick={() => setStep(0)}>← Back</button>
            {!viewOnly && (
              savedHtml && !hasNewTemplateSelection ? (
                <button className="btn btn--primary" onClick={() => setStep(2)}>
                  {isTest ? 'Next: Recipients →' : 'Next: Audience →'}
                </button>
              ) : (
                <button className="btn btn--primary" disabled={!selectedTemplate} onClick={openEditor}>
                  Open Editor →
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* ── Step 2: Audience / Recipients ── */}
      {step === 2 && (
        <div className="camp-card">
          {isTest ? (
            <>
              <h3 className="camp-card__title">Recipients</h3>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
                Enter up to {MAX_TEST_RECIPIENTS} email addresses (one per line, or separated by commas). Recipients do not need to be workspace contacts.
              </p>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Email addresses *</label>
                <textarea
                  className="luxury-modal-input"
                  rows={6}
                  value={audienceEmailsText}
                  onChange={e => setAudienceEmailsText(e.target.value)}
                  placeholder={"you@example.com\nteammate@example.com"}
                  readOnly={viewOnly}
                  style={{ resize: 'vertical', fontFamily: 'inherit' }}
                />
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                  {recipientEmails.length} valid address{recipientEmails.length !== 1 ? 'es' : ''}
                  {recipientEmails.length >= MAX_TEST_RECIPIENTS ? ` (max ${MAX_TEST_RECIPIENTS})` : ''}
                </p>
              </div>
            </>
          ) : (
            <>
              <h3 className="camp-card__title">Select Audience</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 24 }}>
                <label className="camp-radio">
                  <input type="radio" checked={audienceType === 'all'} onChange={() => setAudienceType('all')} disabled={isSent} />
                  <div className="camp-radio__body">
                    <div className="camp-radio__title">All Contacts</div>
                    <div className="camp-radio__desc">Send to every active contact in this workspace</div>
                  </div>
                </label>
                <label className="camp-radio">
                  <input type="radio" checked={audienceType === 'tags'} onChange={() => setAudienceType('tags')} disabled={isSent} />
                  <div className="camp-radio__body">
                    <div className="camp-radio__title">By Tags</div>
                    <div className="camp-radio__desc">Send only to contacts with specific tags</div>
                  </div>
                </label>
                <label className="camp-radio">
                  <input type="radio" checked={audienceType === 'segment'} onChange={() => setAudienceType('segment')} disabled={isSent} />
                  <div className="camp-radio__body">
                    <div className="camp-radio__title">By Segment</div>
                    <div className="camp-radio__desc">Send to contacts matching a behavioral segment</div>
                  </div>
                </label>
              </div>

              {audienceType === 'tags' && (
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Select Tags</label>
                  {tags.length === 0 ? (
                    <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No tags in this workspace.</p>
                  ) : (
                    <div className="luxury-tag-selector">
                      {tags.map(tag => (
                        <label key={tag.id} className="luxury-tag-option">
                          <input
                            type="checkbox"
                            checked={audienceTagIds.includes(tag.id)}
                            onChange={e => setAudienceTagIds(prev => e.target.checked ? [...prev, tag.id] : prev.filter(id => id !== tag.id))}
                            disabled={isSent}
                          />
                          <span className="luxury-tag-label" style={{ backgroundColor: tag.color }}>{tag.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {audienceType === 'segment' && (
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Select Segment</label>
                  {segments.length === 0 ? (
                    <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                      No segments yet. Create one under Segments in the sidebar.
                    </p>
                  ) : (
                    <select
                      className="luxury-modal-input"
                      value={audienceSegmentId || ''}
                      onChange={e => setAudienceSegmentId(e.target.value ? Number(e.target.value) : null)}
                      disabled={isSent}
                    >
                      <option value="">Choose a segment…</option>
                      {segments.map(seg => (
                        <option key={seg.id} value={seg.id}>{seg.name}</option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
            <button className="btn btn--secondary" onClick={() => setStep(1)}>← Back</button>
            {!viewOnly && (
              <button
                className="btn btn--primary"
                onClick={saveAudience}
                disabled={
                  saving
                  || (isTest
                    ? recipientEmails.length === 0
                    : (audienceType === 'tags' && audienceTagIds.length === 0)
                      || (audienceType === 'segment' && !audienceSegmentId))
                }
              >
                {saving ? 'Saving…' : 'Next: Review →'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Step 3: Review & Send ── */}
      {step === 3 && campaign && (
        <div className="camp-card">
          <h3 className="camp-card__title">Review &amp; Send</h3>

          <div className="camp-review-grid">
            <div className="camp-review-row">
              <span className="camp-review-label">{isTest ? 'Test email' : 'Campaign'}</span>
              <span className="camp-review-value">{details.name}</span>
            </div>
            <div className="camp-review-row">
              <span className="camp-review-label">Subject</span>
              <span className="camp-review-value">
                {abType === 'subject' ? `A: ${details.subject} · B: ${subjectB}` : details.subject}
              </span>
            </div>
            {abType === 'send_time' && (
              <div className="camp-review-row">
                <span className="camp-review-label">A/B send times</span>
                <span className="camp-review-value">
                  {abSplitPercent}% at Time A · {100 - abSplitPercent}% at Time B
                </span>
              </div>
            )}
            {!isTest && optimizeSendTime && abType !== 'send_time' && (
              <div className="camp-review-row">
                <span className="camp-review-label">Send time</span>
                <span className="camp-review-value">Optimized per contact (24h window)</span>
              </div>
            )}
            <div className="camp-review-row">
              <span className="camp-review-label">From</span>
              <span className="camp-review-value">{details.from_name} &lt;{details.from_email}&gt;</span>
            </div>
            <div className="camp-review-row">
              <span className="camp-review-label">{isTest ? 'Recipients' : 'Audience'}</span>
              <span className="camp-review-value">
                {isTest
                  ? (recipientEmails.length === 0
                    ? 'No recipients'
                    : recipientEmails.length === 1
                      ? recipientEmails[0]
                      : `${recipientEmails.length} addresses`)
                  : (
                    <>
                      {audienceType === 'all'
                        ? 'All active contacts'
                        : audienceType === 'segment'
                          ? `Segment: ${segments.find(s => s.id === audienceSegmentId)?.name || 'Selected'}`
                          : `${audienceTagIds.length} tag(s) selected`}
                      {audienceCountLoading
                        ? ' · Counting…'
                        : audienceCount !== null
                          ? ` · ${audienceCount.toLocaleString()} contact${audienceCount === 1 ? '' : 's'}`
                          : ''}
                    </>
                  )}
              </span>
            </div>
            <div className="camp-review-row">
              <span className="camp-review-label">Email Design</span>
              <span className="camp-review-value" style={{ color: savedHtml ? '#22c55e' : '#f87171' }}>
                {savedHtml ? '✓ Ready' : '✗ Not designed yet'}
              </span>
            </div>
          </div>

          {!isSent && !isTest && (
          <div style={{ marginTop: 24 }}>
            <label className="luxury-modal-label">When to send</label>
            {abType === 'send_time' ? (
              <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '8px 0 16px' }}>
                Send-time A/B requires two scheduled times. Variant A sends at Time A; Variant B at Time B.
              </p>
            ) : (
              <div style={{ display: 'flex', gap: 10, marginTop: 8, marginBottom: 16 }}>
                {['now', 'schedule'].map(t => {
                  const active = sendType === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={active}
                      style={{
                        flex: 1,
                        padding: '12px 16px',
                        borderRadius: 10,
                        cursor: 'pointer',
                        fontWeight: active ? 700 : 500,
                        border: active ? '2px solid #6366f1' : '1px solid var(--border, #d1d5db)',
                        background: active ? 'rgba(99,102,241,0.12)' : 'transparent',
                        color: active ? '#4338ca' : 'var(--text-muted, #6b7280)',
                        boxShadow: active ? '0 2px 8px rgba(99,102,241,0.18)' : 'none',
                        transition: 'all 0.15s ease',
                      }}
                      onClick={() => setSendType(t)}
                    >
                      {active ? '✓ ' : ''}{t === 'now' ? 'Send Now' : 'Schedule'}
                    </button>
                  );
                })}
              </div>
            )}
            {(abType === 'send_time' || sendType === 'schedule') && (
              <>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">
                    {abType === 'send_time'
                      ? 'Time A *'
                      : optimizeSendTime
                        ? 'Window start / fallback time *'
                        : 'Schedule Date & Time'}
                  </label>
                  <input
                    type="datetime-local"
                    className="luxury-modal-input"
                    value={scheduledAt}
                    min={(() => {
                      const d = new Date(Date.now() + 60000 - new Date().getTimezoneOffset() * 60000);
                      return d.toISOString().slice(0, 16);
                    })()}
                    onChange={e => setScheduledAt(e.target.value)}
                  />
                </div>
                {abType === 'send_time' && (
                  <div className="luxury-modal-field">
                    <label className="luxury-modal-label">Time B *</label>
                    <input
                      type="datetime-local"
                      className="luxury-modal-input"
                      value={scheduledAtB}
                      min={scheduledAt || (() => {
                        const d = new Date(Date.now() + 60000 - new Date().getTimezoneOffset() * 60000);
                        return d.toISOString().slice(0, 16);
                      })()}
                      onChange={e => setScheduledAtB(e.target.value)}
                    />
                  </div>
                )}
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Timezone</label>
                  <select
                    className="luxury-modal-input"
                    value={scheduleTz}
                    onChange={e => setScheduleTz(e.target.value)}
                  >
                    {!TIMEZONES.includes(scheduleTz) && scheduleTz && (
                      <option value={scheduleTz}>{scheduleTz}</option>
                    )}
                    {TIMEZONES.map(tz => <option key={tz} value={tz}>{tz}</option>)}
                  </select>
                </div>
              </>
            )}
            {abType !== 'send_time' && (
              <div className="luxury-modal-field" style={{ marginTop: 8 }}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    cursor: 'pointer',
                    fontSize: 14,
                    color: 'var(--text, #111827)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={optimizeSendTime}
                    onChange={e => setOptimizeSendTime(e.target.checked)}
                    style={{ marginTop: 3 }}
                  />
                  <span>
                    <strong style={{ fontWeight: 600,color: 'var(--text-muted)' }}>Optimize send time</strong>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.4 }}>
                      Send each contact at their usual open hour (from past opens). Contacts without enough history
                      get the {sendType === 'schedule' ? 'scheduled' : 'start'} time. Delivery may span up to 24 hours.
                    </span>
                  </span>
                </label>
              </div>
            )}
          </div>
          )}

          {!viewOnly && sendingStatus && !sendingStatus.verified && (
            <div
              role="alert"
              style={{
                marginTop: 20,
                marginBottom: 4,
                padding: '12px 14px',
                borderRadius: 10,
                borderLeft: '4px solid #f59e0b',
                background: 'rgba(245, 158, 11, 0.1)',
                fontSize: 13,
                lineHeight: 1.5,
                color: 'var(--text-primary)',
              }}
            >
              Send is disabled until your sending domain is verified.
              {' '}
              <button
                type="button"
                onClick={() => navigate('/email-setup')}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: '#2563eb',
                  fontWeight: 700,
                  cursor: 'pointer',
                  fontSize: 'inherit',
                }}
              >
                Open Email setup →
              </button>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn--secondary" onClick={() => setStep(2)}>← Back</button>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={handleDownloadPreview}
                disabled={sending || !savedHtml}
              >
                ⬇ Download HTML preview
              </button>
              {!viewOnly && (
              <button
                className="btn btn--primary"
                onClick={handleSend}
                disabled={
                  sending ||
                  !savedHtml ||
                  (!isTest && (abType === 'send_time' || sendType === 'schedule') && !scheduledAt) ||
                  (!isTest && abType === 'send_time' && !scheduledAtB) ||
                  !sendingStatus?.verified
                }
                title={!sendingStatus?.verified ? 'Verify your sending domain in Email setup first' : undefined}
              >
                {sending
                  ? 'Sending…'
                  : isTest
                    ? '🚀 Send test email'
                    : (abType === 'send_time' || sendType === 'schedule')
                      ? '📅 Schedule Campaign'
                      : '🚀 Send Campaign'}
              </button>
              )}
              {isSent && (
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => navigate(reportPath)}
                >
                  View Report →
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Save as Template Modal ── */}
      {showSaveTemplateModal && (
        <div className="luxury-modal-overlay" onClick={() => setShowSaveTemplateModal(false)}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Save as Template</h3>
              <button className="luxury-modal-close" onClick={() => setShowSaveTemplateModal(false)}><FiX /></button>
            </div>
            <form onSubmit={confirmSaveTemplate} className="luxury-modal-form">
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Template Name *</label>
                <input
                  className="luxury-modal-input"
                  value={templateName}
                  onChange={e => setTemplateName(e.target.value)}
                  placeholder="e.g. Monthly Newsletter"
                  autoFocus
                  required
                />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Description <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
                <input
                  className="luxury-modal-input"
                  value={templateDesc}
                  onChange={e => setTemplateDesc(e.target.value)}
                  placeholder="Short description of this template"
                />
              </div>
              <div className="luxury-modal-actions">
                <button type="button" className="luxury-modal-cancel" onClick={() => setShowSaveTemplateModal(false)}>Cancel</button>
                <button type="submit" className="luxury-modal-submit" disabled={templateSaving || !templateName.trim()}>
                  {templateSaving ? 'Saving…' : 'Save Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ImportHtmlModal
        open={importHtmlOpen}
        onClose={() => setImportHtmlOpen(false)}
        onImport={handleHtmlImport}
        subject={details.subject}
        subTitle={details.name}
      />
    </Layout>
  );
}
