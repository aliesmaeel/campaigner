import React, { useState, useEffect, useRef } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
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
import { RecurrenceFields } from './Newsletters';

const BASE_STEPS = ['Details', 'Design', 'Audience', 'Schedule'];
const RSS_STEPS = ['Details', 'RSS Feed', 'Audience', 'Schedule'];

const EMPTY_RSS_FIELD_MAP = {
  title: '',
  link: '',
  guid: '',
  excerpt: '',
  published_at: '',
};

const RSS_FIELD_LABELS = [
  { key: 'title', label: 'Title' },
  { key: 'link', label: 'Link' },
  { key: 'guid', label: 'Guid / ID' },
  { key: 'excerpt', label: 'Excerpt' },
  { key: 'published_at', label: 'Published date' },
];

const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const guessTimezone = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; }
  catch { return 'UTC'; }
};

const scheduleLabel = (r) => {
  if (r.frequency === 'monthly') {
    const dayLabel = r.day_of_month === 0 ? 'Last day' : `Day ${r.day_of_month ?? 1}`;
    return `Monthly · ${dayLabel} · ${r.send_time}`;
  }
  return `Weekly · ${DOW_SHORT[r.day_of_week ?? 1]} · ${r.send_time}`;
};

export default function NewsletterEditor() {
  const { workspaceId, newsletterId } = useParams();
  const navigate = useNavigate();
  const demoMode = isDemoMode();
  const viewOnly = demoMode;

  const [newsletter, setNewsletter] = useState(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [showSendNow, setShowSendNow] = useState(false);
  const [sendNowMsg, setSendNowMsg] = useState(null);
  const [tags, setTags] = useState([]);
  const [segments, setSegments] = useState([]);

  const [details, setDetails] = useState({ name: '', subject: '', from_name: '', from_email: '', reply_to: '' });

  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [selectedTemplateHtml, setSelectedTemplateHtml] = useState('');
  const [selectedTemplateJson, setSelectedTemplateJson] = useState('');
  const [editorMode, setEditorMode] = useState(false);
  const [editorInit, setEditorInit] = useState({ html: '', json: '' });
  const [savedHtml, setSavedHtml] = useState('');
  const [savedJson, setSavedJson] = useState('');
  const [editorKey, setEditorKey] = useState(0);
  const [importHtmlOpen, setImportHtmlOpen] = useState(false);

  const [proTemplates, setProTemplates] = useState([]);
  const [proLoading, setProLoading] = useState(true);
  const [openingProId, setOpeningProId] = useState(null);

  const [savedTemplates, setSavedTemplates] = useState([]);
  const [showSaveTemplateModal, setShowSaveTemplateModal] = useState(false);
  const [pendingTemplateData, setPendingTemplateData] = useState(null);
  const [templateName, setTemplateName] = useState('');
  const [templateDesc, setTemplateDesc] = useState('');
  const [templateSaving, setTemplateSaving] = useState(false);

  const [audienceType, setAudienceType] = useState('all');
  const [audienceTagIds, setAudienceTagIds] = useState([]);
  const [audienceSegmentId, setAudienceSegmentId] = useState(null);

  const [contentSource, setContentSource] = useState('manual');
  const [rssFeedUrl, setRssFeedUrl] = useState('');
  const [rssMaxItems, setRssMaxItems] = useState(10);
  const [rssPreview, setRssPreview] = useState([]);
  const [rssTesting, setRssTesting] = useState(false);
  const [rssIntro, setRssIntro] = useState('');
  const [rssFieldMap, setRssFieldMap] = useState({ ...EMPTY_RSS_FIELD_MAP });
  const [rssAvailableFields, setRssAvailableFields] = useState([]);

  const [recurrence, setRecurrence] = useState({
    frequency: 'weekly', day_of_week: 1, day_of_month: 1, send_time: '09:00', timezone: guessTimezone(),
  });
  const [status, setStatus] = useState('active');

  const [sendingStatus, setSendingStatus] = useState(null);
  useDashboardChrome(editorMode); // keep dashboard modal styling in full-screen editor mode
  const fromEmailManual = useRef(false);

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  useEffect(() => {
    loadNewsletter();
    loadTags();
    loadSegments();
    loadSavedTemplates();
    loadSendingStatus();
  }, [newsletterId]);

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
      const res = await axios.get(`${API_BASE}/sending-domain`, { headers: headers() });
      setSendingStatus(res.data);
    } catch { setSendingStatus(null); }
  };

  useEffect(() => {
    if (!sendingStatus || !newsletter || fromEmailManual.current) return;
    setDetails((d) => {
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
  }, [sendingStatus, newsletter]);

  const loadNewsletter = async () => {
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${newsletterId}`,
        { headers: headers() }
      );
      const n = res.data;
      setNewsletter(n);
      fromEmailManual.current = Boolean(n.from_email);
      setDetails({ name: n.name, subject: n.subject, from_name: n.from_name, from_email: n.from_email, reply_to: n.reply_to || '' });
      setContentSource(n.content_source === 'rss' ? 'rss' : 'manual');
      setRssFeedUrl(n.rss_feed_url || '');
      setRssMaxItems(n.rss_max_items || 10);
      setRssFieldMap({
        ...EMPTY_RSS_FIELD_MAP,
        ...(n.rss_field_map && typeof n.rss_field_map === 'object' ? n.rss_field_map : {}),
      });
      setRssIntro(n.content_source === 'rss' ? (n.content_html || '') : '');
      setSavedHtml(n.content_html || '');
      setSavedJson(n.content_json ? JSON.stringify(n.content_json) : '');
      setAudienceType(n.audience_type || 'all');
      setAudienceTagIds(n.audience_tag_ids || []);
      setAudienceSegmentId(n.audience_segment_id || null);
      setStatus(n.status || 'active');
      setRecurrence({
        frequency: n.frequency || 'weekly',
        day_of_week: n.day_of_week ?? 1,
        day_of_month: n.day_of_month ?? 1,
        send_time: (n.send_time || '09:00').slice(0, 5),
        timezone: n.timezone || guessTimezone(),
      });
      if (n.content_html && n.content_source !== 'rss') setSelectedTemplate('custom');
    } catch { setError('Failed to load newsletter'); }
    finally { setLoading(false); }
  };

  const loadTags = async () => {
    try {
      const res = await axios.get(`${API_BASE}/workspaces/${workspaceId}/tags`, { headers: headers() });
      setTags(res.data);
    } catch {}
  };

  const loadSegments = async () => {
    try {
      const res = await axios.get(`${API_BASE}/workspaces/${workspaceId}/segments`, { headers: headers() });
      setSegments(Array.isArray(res.data) ? res.data : []);
    } catch {}
  };

  const loadSavedTemplates = async () => {
    try {
      const res = await axios.get(`${API_BASE}/workspaces/${workspaceId}/email-templates`, { headers: headers() });
      setSavedTemplates(res.data);
    } catch {}
  };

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

  const saveDetails = async () => {
    if (viewOnly) {
      setStep(1);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${newsletterId}`,
        {
          ...details,
          content_source: contentSource,
          ...(contentSource === 'rss'
            ? { rss_feed_url: rssFeedUrl || null, rss_max_items: rssMaxItems }
            : { rss_feed_url: null }),
        },
        { headers: headers() }
      );
      setNewsletter(prev => prev ? {
        ...prev,
        ...details,
        content_source: contentSource,
        rss_feed_url: contentSource === 'rss' ? rssFeedUrl : null,
        rss_max_items: rssMaxItems,
      } : prev);
      setStep(1);
    } catch (e) { setError(e.response?.data?.message || 'Failed to save'); }
    finally { setSaving(false); }
  };

  const buildRssFieldMapPayload = () => {
    const payload = {};
    Object.entries(rssFieldMap).forEach(([key, value]) => {
      if (value && String(value).trim()) payload[key] = String(value).trim();
    });
    return Object.keys(payload).length ? payload : null;
  };

  const saveRssDesign = async () => {
    if (viewOnly) {
      setStep(2);
      return;
    }
    if (!rssFeedUrl.trim()) {
      setError('RSS feed URL is required');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${newsletterId}`,
        {
          content_source: 'rss',
          rss_feed_url: rssFeedUrl.trim(),
          rss_max_items: rssMaxItems,
          rss_field_map: buildRssFieldMapPayload(),
          content_html: rssIntro || null,
          content_json: null,
        },
        { headers: headers() }
      );
      setNewsletter(res.data);
      setSavedHtml(res.data.content_html || '');
      setRssFieldMap({
        ...EMPTY_RSS_FIELD_MAP,
        ...(res.data.rss_field_map && typeof res.data.rss_field_map === 'object' ? res.data.rss_field_map : {}),
      });
      setStep(2);
    } catch (e) { setError(e.response?.data?.message || e.response?.data?.errors?.rss_feed_url?.[0] || 'Failed to save'); }
    finally { setSaving(false); }
  };

  const testRssFeed = async () => {
    if (!rssFeedUrl.trim()) {
      setError('Enter an RSS feed URL first');
      return;
    }
    setRssTesting(true);
    setError(null);
    setRssPreview([]);
    try {
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${newsletterId}/test-feed`,
        {
          rss_feed_url: rssFeedUrl.trim(),
          rss_max_items: rssMaxItems,
          rss_field_map: buildRssFieldMapPayload(),
        },
        { headers: headers() }
      );
      setRssPreview(res.data.items || []);
      setRssAvailableFields(Array.isArray(res.data.available_fields) ? res.data.available_fields : []);
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to fetch feed');
    } finally {
      setRssTesting(false);
    }
  };

  const handleDesignSave = async ({ html, json }) => {
    setSaving(true);
    try {
      await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${newsletterId}`,
        { content_html: html, content_json: JSON.parse(json) },
        { headers: headers() }
      );
      setSavedHtml(html);
      setSavedJson(json);
      setSelectedTemplate('custom');
      setSelectedTemplateHtml('');
      setSelectedTemplateJson('');
      setEditorMode(false);
      setStep(2);
    } catch (e) { setError(e.response?.data?.message || 'Failed to save design'); }
    finally { setSaving(false); }
  };

  const saveAudience = async () => {
    if (viewOnly) {
      setStep(3);
      return;
    }
    setSaving(true);
    try {
      await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${newsletterId}`,
        { audience_type: audienceType, audience_tag_ids: audienceType === 'tags' ? audienceTagIds : [], audience_segment_id: audienceType === 'segment' ? audienceSegmentId : null },
        { headers: headers() }
      );
      setStep(3);
    } catch (e) { setError(e.response?.data?.message || 'Failed to save'); }
    finally { setSaving(false); }
  };

  const saveSchedule = async () => {
    setBusy(true);
    setError(null);
    try {
      const payload = {
        frequency: recurrence.frequency,
        send_time: recurrence.send_time,
        timezone: recurrence.timezone,
        ...(recurrence.frequency === 'weekly'
          ? { day_of_week: Number(recurrence.day_of_week) }
          : { day_of_month: Number(recurrence.day_of_month) }),
      };
      const res = await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${newsletterId}`,
        payload,
        { headers: headers() }
      );
      setNewsletter(res.data);
      navigate(`/workspaces/${workspaceId}/newsletters`);
    } catch (e) { setError(e.response?.data?.message || 'Failed to save schedule'); }
    finally { setBusy(false); }
  };

  const designReady = contentSource === 'rss'
    ? Boolean(rssFeedUrl.trim())
    : Boolean(savedHtml);

  const handleSendNow = async () => {
    setBusy(true);
    setError(null);
    setSendNowMsg(null);
    try {
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${newsletterId}/send-now`,
        {},
        { headers: headers() }
      );
      setShowSendNow(false);
      setSendNowMsg(`Newsletter queued for sending to ${res.data.recipients} recipient(s).`);
    } catch (e) {
      setShowSendNow(false);
      setError(e.response?.data?.message || 'Failed to send newsletter');
    } finally { setBusy(false); }
  };

  const toggleStatus = async () => {
    const action = status === 'active' ? 'pause' : 'resume';
    setBusy(true);
    setError(null);
    try {
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${newsletterId}/${action}`,
        {},
        { headers: headers() }
      );
      setNewsletter(res.data);
      setStatus(res.data.status);
    } catch (e) { setError(e.response?.data?.message || 'Failed to update status'); }
    finally { setBusy(false); }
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

  const handleDownloadPreview = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/newsletters/${newsletterId}/preview-html`,
        { headers: headers() }
      );
      const slug = (details.name || `newsletter-${newsletterId}`).replace(/[^\w.-]+/g, '-').toLowerCase();
      downloadHtmlFile(res.data.html, `${slug}-preview.html`);
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to generate preview HTML');
    } finally { setBusy(false); }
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

  const hasNewTemplateSelection = selectedTemplate && selectedTemplate !== 'custom';

  const handleHtmlImport = (template) => {
    if (savedHtml && !window.confirm('Replace your current design with the imported HTML?')) return;
    const json = JSON.stringify(template);
    setSelectedTemplate('imported');
    setSelectedTemplateHtml('');
    setSelectedTemplateJson(json);
    setEditorKey(k => k + 1);
    setEditorInit({ html: '', json });
    setImportHtmlOpen(false);
    setEditorMode(true);
  };

  const handleEditorHtmlImport = (template) => {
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
    <Layout title="Newsletter Editor">
      <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>Loading newsletter…</div>
    </Layout>
  );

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
            readOnly={viewOnly}
          />
        </div>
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
                  <input className="luxury-modal-input" value={templateName} onChange={e => setTemplateName(e.target.value)} placeholder="e.g. Monthly Newsletter" autoFocus required />
                </div>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Description <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
                  <input className="luxury-modal-input" value={templateDesc} onChange={e => setTemplateDesc(e.target.value)} placeholder="Short description of this template" />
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

  const STEPS = contentSource === 'rss' ? RSS_STEPS : BASE_STEPS;

  return (
    <Layout title={newsletter?.name || 'Newsletter Editor'}>
      <div className="camp-steps">
        {STEPS.map((s, i) => (
          <React.Fragment key={s}>
            <button
              className={`camp-step${step === i ? ' camp-step--active' : ''}${i < step ? ' camp-step--done' : ''}`}
              onClick={() => setStep(i)}
            >
              <span className="camp-step__num">{i < step ? '✓' : i + 1}</span>
              <span className="camp-step__label">{s}</span>
            </button>
            {i < STEPS.length - 1 && <div className={`camp-step__line${i < step ? ' camp-step__line--done' : ''}`} />}
          </React.Fragment>
        ))}
      </div>

      {error && <div className="import-error-msg" style={{ marginBottom: 16 }}>{error}</div>}
      {sendNowMsg && (
        <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 8, background: 'rgba(34,197,94,0.12)', border: '1px solid rgba(34,197,94,0.35)', color: '#16a34a', fontSize: 14 }}>
          {sendNowMsg}
        </div>
      )}

      {!demoMode && <SendingDomainBanner status={sendingStatus} />}

      {/* Step 0: Details */}
      {step === 0 && (
        <div className="camp-card">
          <h3 className="camp-card__title">Newsletter Details</h3>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: -4, marginBottom: 20 }}>
            Changes apply to future sends only — emails already sent are not affected.
          </p>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Newsletter Name *</label>
            <input className="luxury-modal-input" value={details.name} onChange={e => setDetails({ ...details, name: e.target.value })} />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Email Subject *</label>
            <input className="luxury-modal-input" value={details.subject} onChange={e => setDetails({ ...details, subject: e.target.value })} placeholder="Use {{name}} or {{email}} for personalisation" />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">From Name *</label>
            <input className="luxury-modal-input" value={details.from_name} onChange={e => handleFromNameChange(e.target.value)} />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">From Email *</label>
            <input
              type="email"
              className="luxury-modal-input"
              value={details.from_email}
              onChange={e => handleFromEmailChange(e.target.value)}
              placeholder={sendingStatus?.domain ? `news@${sendingStatus.domain}` : 'you@example.com'}
            />
            {sendingStatus?.domain && (
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                Must use your sending domain: @{sendingStatus.domain}
              </p>
            )}
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Reply-To <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
            <input type="email" className="luxury-modal-input" value={details.reply_to} onChange={e => setDetails({ ...details, reply_to: e.target.value })} />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Content source *</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="camp-radio">
                <input
                  type="radio"
                  checked={contentSource === 'manual'}
                  onChange={() => setContentSource('manual')}
                  disabled={viewOnly}
                />
                <div className="camp-radio__body">
                  <div className="camp-radio__title">Manual design</div>
                  <div className="camp-radio__desc">Design the email once in the editor; the same content is reused each send</div>
                </div>
              </label>
              <label className="camp-radio">
                <input
                  type="radio"
                  checked={contentSource === 'rss'}
                  onChange={() => setContentSource('rss')}
                  disabled={viewOnly}
                />
                <div className="camp-radio__body">
                  <div className="camp-radio__title">RSS feed</div>
                  <div className="camp-radio__desc">Auto-build a digest from new blog posts (up to 10 per send)</div>
                </div>
              </label>
            </div>
          </div>
          <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn--primary" onClick={saveDetails} disabled={saving || !details.name || !details.subject || !details.from_name || !details.from_email}>
              {saving ? 'Saving…' : contentSource === 'rss' ? 'Next: RSS Feed →' : 'Next: Design →'}
            </button>
          </div>
        </div>
      )}

      {/* Step 1: Design / RSS */}
      {step === 1 && contentSource === 'rss' && (
        <div className="camp-card">
          <h3 className="camp-card__title">RSS Feed</h3>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: -4, marginBottom: 20 }}>
            On each scheduled send, SwiftCampaign fetches new posts since the last email and builds a digest (newest first, max {rssMaxItems}).
            If there are no new posts, that occurrence is skipped.
          </p>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Feed URL *</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                className="luxury-modal-input"
                value={rssFeedUrl}
                onChange={e => setRssFeedUrl(e.target.value)}
                placeholder="https://example.com/feed.xml"
                disabled={viewOnly}
                style={{ flex: '1 1 240px', minWidth: 0 }}
              />
              <button
                type="button"
                className="btn btn--secondary"
                onClick={testRssFeed}
                disabled={rssTesting || !rssFeedUrl.trim() || viewOnly}
                style={{ flex: '0 0 auto', whiteSpace: 'nowrap' }}
              >
                {rssTesting ? 'Testing…' : 'Test feed / detect fields'}
              </button>
            </div>
            {rssAvailableFields.length > 0 && (
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8, marginBottom: 0 }}>
                Detected tags: {rssAvailableFields.join(', ')}
              </p>
            )}
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Max posts per email</label>
            <select
              className="luxury-modal-input"
              value={rssMaxItems}
              onChange={e => setRssMaxItems(Number(e.target.value))}
              disabled={viewOnly}
              style={{ maxWidth: 120 }}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Field mapping</label>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '0 0 10px' }}>
              If your feed uses custom tags (e.g. <code>title_en</code>), map them here. Click <strong>Test feed / detect fields</strong> first to load available tags.
            </p>
            <div style={{ display: 'grid', gap: 10 }}>
              {RSS_FIELD_LABELS.map(({ key, label }) => {
                const selected = rssFieldMap[key] || '';
                const options = [...rssAvailableFields];
                if (selected && !options.includes(selected)) options.unshift(selected);
                return (
                  <div key={key} style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 10, alignItems: 'center' }}>
                    <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{label}</span>
                    <select
                      className="luxury-modal-input"
                      value={selected}
                      disabled={viewOnly}
                      onChange={e => setRssFieldMap(prev => ({ ...prev, [key]: e.target.value }))}
                    >
                      <option value="">Default (standard RSS/Atom)</option>
                      {options.map(name => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Optional intro HTML</label>
            <textarea
              className="luxury-modal-input"
              rows={4}
              value={rssIntro}
              onChange={e => setRssIntro(e.target.value)}
              placeholder={'<p>Here\'s what\'s new this week…</p>'}
              disabled={viewOnly}
            />
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
              Shown above the list of posts. Leave blank for a short default intro.
            </p>
          </div>
          {rssPreview.length > 0 && (
            <div style={{ marginBottom: 20, border: '1px solid var(--glass-border)', borderRadius: 8, padding: 12 }}>
              <p style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '0 0 10px' }}>
                Latest posts ({rssPreview.length})
              </p>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {rssPreview.map(item => (
                  <li key={item.guid} style={{ marginBottom: 8, fontSize: 14 }}>
                    {item.link ? (
                      <a href={item.link} target="_blank" rel="noreferrer">{item.title}</a>
                    ) : item.title}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
            <button className="btn btn--secondary" onClick={() => setStep(0)}>← Back</button>
            <button className="btn btn--primary" onClick={saveRssDesign} disabled={saving || !rssFeedUrl.trim() || viewOnly}>
              {saving ? 'Saving…' : 'Next: Audience →'}
            </button>
          </div>
        </div>
      )}

      {step === 1 && contentSource === 'manual' && (
        <div className="camp-card">
          <h3 className="camp-card__title">Email Design</h3>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: -4, marginBottom: 20 }}>
            Changes apply to future sends only — emails already sent are not affected.
          </p>

          {savedHtml && (
            <div style={{ marginBottom: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <span style={{ fontSize: 14, color: '#22c55e', fontWeight: 600 }}>✓ Email design saved</span>
                <button className="btn btn--secondary btn--sm" onClick={() => { setEditorInit({ html: savedHtml, json: savedJson }); setEditorMode(true); }}>Edit Design</button>
              </div>
              <iframe
                srcDoc={savedHtml}
                title="Email Preview"
                style={{ width: '100%', height: 400, border: '1px solid var(--glass-border)', borderRadius: 8, background: '#fff' }}
              />
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 12, marginBottom: 0 }}>
                Choose a different template below to replace your current design.
              </p>
            </div>
          )}

          {!savedHtml && (
            <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 20 }}>Choose a starting template or start from scratch.</p>
          )}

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

          <section style={{ marginBottom: 24 }}>
            <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>Quick start</p>
            <div className="template-gallery">
              {TEMPLATES.map(t => (
                <div
                  key={t.id}
                  className={`template-card${selectedTemplate === t.id ? ' template-card--selected' : ''}`}
                  onClick={() => { setSelectedTemplate(t.id); setSelectedTemplateHtml(''); setSelectedTemplateJson(JSON.stringify(t.data)); }}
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

          {!proLoading && proTemplates.length > 0 && (
            <section style={{ marginBottom: 24 }}>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
                Professional templates ({proTemplates.length})
              </p>
              <div className="template-gallery template-gallery--pro">
                {proTemplates.map((t) => (
                  <div
                    key={t.id}
                    className={`template-card${selectedTemplate === 'pro-' + t.id ? ' template-card--selected' : ''}${openingProId === t.id ? ' template-card--loading' : ''}`}
                    onClick={openingProId ? undefined : async () => {
                      setOpeningProId(t.id);
                      setSelectedTemplate('pro-' + t.id);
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
            </section>
          )}

          {savedTemplates.length > 0 && (
            <section style={{ marginBottom: 8 }}>
              <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>My Saved Templates</p>
              <div className="template-gallery">
                {savedTemplates.map(t => (
                  <div
                    key={t.id}
                    className={`template-card${selectedTemplate === 'saved-' + t.id ? ' template-card--selected' : ''}`}
                    onClick={async () => {
                      setSelectedTemplate('saved-' + t.id);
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
                  </div>
                ))}
              </div>
            </section>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
            <button className="btn btn--secondary" onClick={() => setStep(0)}>← Back</button>
            {savedHtml && !hasNewTemplateSelection ? (
              <button className="btn btn--primary" onClick={() => setStep(2)}>Next: Audience →</button>
            ) : (
              <button className="btn btn--primary" disabled={!selectedTemplate} onClick={openEditor}>Open Editor →</button>
            )}
          </div>
        </div>
      )}

      {/* Step 2: Audience */}
      {step === 2 && (
        <div className="camp-card">
          <h3 className="camp-card__title">Select Audience</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 24 }}>
            <label className="camp-radio">
              <input type="radio" checked={audienceType === 'all'} onChange={() => setAudienceType('all')} />
              <div className="camp-radio__body">
                <div className="camp-radio__title">All Contacts</div>
                <div className="camp-radio__desc">Send to every active contact in this workspace</div>
              </div>
            </label>
            <label className="camp-radio">
              <input type="radio" checked={audienceType === 'tags'} onChange={() => setAudienceType('tags')} />
              <div className="camp-radio__body">
                <div className="camp-radio__title">By Tags</div>
                <div className="camp-radio__desc">Send only to contacts with specific tags</div>
              </div>
            </label>
            <label className="camp-radio">
              <input type="radio" checked={audienceType === 'segment'} onChange={() => setAudienceType('segment')} />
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
                >
                  <option value="">Choose a segment…</option>
                  {segments.map(seg => (
                    <option key={seg.id} value={seg.id}>{seg.name}</option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
            <button className="btn btn--secondary" onClick={() => setStep(1)}>← Back</button>
            <button
              className="btn btn--primary"
              onClick={saveAudience}
              disabled={
                saving
                || (audienceType === 'tags' && audienceTagIds.length === 0)
                || (audienceType === 'segment' && !audienceSegmentId)
              }
            >
              {saving ? 'Saving…' : 'Next: Schedule →'}
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Schedule */}
      {step === 3 && newsletter && (
        <div className="camp-card">
          <h3 className="camp-card__title">Recurring Schedule</h3>

          <div className="camp-review-grid" style={{ marginBottom: 20 }}>
            <div className="camp-review-row">
              <span className="camp-review-label">Status</span>
              <span className="camp-review-value" style={{ color: status === 'active' ? '#22c55e' : 'var(--text-muted)' }}>
                {status === 'active' ? 'Active' : 'Paused'}
              </span>
            </div>
            <div className="camp-review-row">
              <span className="camp-review-label">Schedule</span>
              <span className="camp-review-value">{scheduleLabel(recurrence)} ({recurrence.timezone})</span>
            </div>
            <div className="camp-review-row">
              <span className="camp-review-label">Audience</span>
              <span className="camp-review-value">
                {audienceType === 'all'
                  ? 'All active contacts'
                  : audienceType === 'segment'
                    ? `Segment: ${segments.find(s => s.id === audienceSegmentId)?.name || 'Selected'}`
                    : `${audienceTagIds.length} tag(s) selected`}
              </span>
            </div>
            <div className="camp-review-row">
              <span className="camp-review-label">Content</span>
              <span className="camp-review-value" style={{ color: designReady ? '#22c55e' : '#f87171' }}>
                {contentSource === 'rss'
                  ? (designReady ? `✓ RSS · ${rssFeedUrl}` : '✗ Feed URL required')
                  : (savedHtml ? '✓ Design ready' : '✗ Not designed yet')}
              </span>
            </div>
            {newsletter.next_run_at && status === 'active' && (
              <div className="camp-review-row">
                <span className="camp-review-label">Next run</span>
                <span className="camp-review-value">{new Date(newsletter.next_run_at).toLocaleString()}</span>
              </div>
            )}
          </div>

          <div style={{ marginBottom: 8 }}>
            <RecurrenceFields form={recurrence} setForm={setRecurrence} />
          </div>

          {!sendingStatus?.verified && (
            <p style={{ fontSize: 13, color: '#f59e0b', marginTop: 8 }}>
              Verify your sending domain in Email setup before this newsletter can send.
            </p>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn--secondary" onClick={() => setStep(2)}>← Back</button>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn--secondary" onClick={handleDownloadPreview} disabled={busy || (contentSource === 'manual' && !savedHtml) || (contentSource === 'rss' && !rssFeedUrl.trim())}>
                ⬇ Download HTML preview
              </button>
              <button type="button" className="btn btn--secondary" onClick={() => navigate(`/workspaces/${workspaceId}/newsletters/${newsletterId}/reports`)}>
                📊 View reports
              </button>
              {!viewOnly && (
                <>
                  <button type="button" className="btn btn--secondary" onClick={toggleStatus} disabled={busy}>
                    {status === 'active' ? '⏸ Pause' : '▶ Resume'}
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => setShowSendNow(true)}
                    disabled={busy || !designReady || !sendingStatus?.verified}
                    title={!sendingStatus?.verified ? 'Verify your sending domain in Email setup first' : undefined}
                  >
                    🚀 Send Now
                  </button>
                  <button className="btn btn--primary" onClick={saveSchedule} disabled={busy || !designReady}>
                    {busy ? 'Saving…' : 'Save Schedule'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Send Now Confirm */}
      {showSendNow && (
        <div className="luxury-modal-overlay" onClick={() => setShowSendNow(false)}>
          <div className="luxury-modal" onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Send Newsletter Now</h3>
              <button className="luxury-modal-close" onClick={() => setShowSendNow(false)}><FiX /></button>
            </div>
            <div className="luxury-modal-body">
              <p className="luxury-modal-text">
                Send "<strong>{details.name}</strong>" to its full audience right now?
                This sends immediately and does not change the recurring schedule
                (it will still run again on {scheduleLabel(recurrence)}).
              </p>
            </div>
            <div className="luxury-modal-actions">
              <button className="luxury-modal-cancel" onClick={() => setShowSendNow(false)}>Cancel</button>
              <button className="luxury-modal-submit" onClick={handleSendNow} disabled={busy}>
                {busy ? 'Sending…' : 'Send Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save as Template Modal */}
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
                <input className="luxury-modal-input" value={templateName} onChange={e => setTemplateName(e.target.value)} placeholder="e.g. Monthly Newsletter" autoFocus required />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Description <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
                <input className="luxury-modal-input" value={templateDesc} onChange={e => setTemplateDesc(e.target.value)} placeholder="Short description of this template" />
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
