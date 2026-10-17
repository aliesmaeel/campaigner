import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { FaPlus, FaTrash } from 'react-icons/fa';
import { API_BASE } from '../config';

const emptyCondition = () => ({
  type: 'subscribed',
  within_days: 7,
});

export function defaultRules() {
  return {
    match: 'all',
    conditions: [emptyCondition()],
  };
}

function conditionSummary(c, campaigns, tags) {
  if (!c) return '';
  if (c.type === 'campaign_received') {
    const camp = campaigns.find(x => x.id === Number(c.campaign_id));
    const name = camp?.name || (c.campaign_id ? `Campaign #${c.campaign_id}` : 'a campaign');
    if (c.operator === 'did_not') return `did not receive “${name}”`;
    return `received “${name}”`;
  }
  if (c.type === 'campaign_engagement') {
    const camp = campaigns.find(x => x.id === Number(c.campaign_id));
    const name = camp?.name || (c.campaign_id ? `Campaign #${c.campaign_id}` : 'a campaign');
    const eventLabel = c.event === 'click' ? 'clicked' : 'opened';
    if (c.operator === 'did') return `${eventLabel} “${name}”`;
    return `did not ${c.event === 'click' ? 'click' : 'open'} “${name}”`;
  }
  if (c.type === 'engagement_window') {
    if (c.operator === 'never') {
      return c.event === 'click' ? 'never clicked anything' : 'never opened anything';
    }
    const verb = c.event === 'click' ? 'clicked a link' : 'opened an email';
    return `${verb} in the last ${c.within_days || '?'} days`;
  }
  if (c.type === 'subscribed') {
    return `subscribed in the last ${c.within_days || '?'} days`;
  }
  if (c.type === 'tag') {
    const names = (c.tag_ids || [])
      .map(id => tags.find(t => t.id === id)?.name || `#${id}`)
      .join(', ');
    return `has any of tags: ${names || '(none)'}`;
  }
  return c.type;
}

/**
 * Rule builder for behavioral segments.
 */
export default function SegmentRuleBuilder({
  workspaceId,
  rules,
  onChange,
  disabled = false,
  showPreview = true,
}) {
  const [campaigns, setCampaigns] = useState([]);
  const [tags, setTags] = useState([]);
  const [previewCount, setPreviewCount] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });

  useEffect(() => {
    if (!workspaceId) return;
    Promise.all([
      axios.get(`${API_BASE}/workspaces/${workspaceId}/campaigns`, {
        headers: headers(),
        params: { per_page: 100 },
      }),
      axios.get(`${API_BASE}/workspaces/${workspaceId}/tags`, { headers: headers() }),
    ]).then(([campRes, tagRes]) => {
      const list = campRes.data?.data || campRes.data || [];
      setCampaigns(Array.isArray(list) ? list : []);
      setTags(Array.isArray(tagRes.data) ? tagRes.data : []);
    }).catch(() => {
      setCampaigns([]);
      setTags([]);
    });
  }, [workspaceId]);

  const match = rules?.match || 'all';
  const conditions = Array.isArray(rules?.conditions) ? rules.conditions : [];

  const setMatch = (value) => onChange({ ...rules, match: value });

  const updateCondition = (index, patch) => {
    const next = conditions.map((c, i) => (i === index ? { ...c, ...patch } : c));
    onChange({ ...rules, conditions: next });
  };

  const replaceCondition = (index, nextCondition) => {
    const next = conditions.map((c, i) => (i === index ? nextCondition : c));
    onChange({ ...rules, conditions: next });
  };

  const addCondition = () => {
    if (conditions.length >= 10) return;
    onChange({ ...rules, conditions: [...conditions, emptyCondition()] });
  };

  const removeCondition = (index) => {
    if (conditions.length <= 1) return;
    onChange({
      ...rules,
      conditions: conditions.filter((_, i) => i !== index),
    });
  };

  const changeType = (index, type) => {
    if (type === 'campaign_engagement') {
      replaceCondition(index, {
        type: 'campaign_engagement',
        campaign_id: campaigns[0]?.id || '',
        event: 'open',
        operator: 'did',
      });
    } else if (type === 'campaign_received') {
      replaceCondition(index, {
        type: 'campaign_received',
        campaign_id: campaigns[0]?.id || '',
        operator: 'did',
      });
    } else if (type === 'engagement_window') {
      replaceCondition(index, {
        type: 'engagement_window',
        event: 'click',
        operator: 'did',
        within_days: 30,
      });
    } else if (type === 'subscribed') {
      replaceCondition(index, { type: 'subscribed', within_days: 7 });
    } else if (type === 'tag') {
      replaceCondition(index, { type: 'tag', operator: 'has_any', tag_ids: [] });
    }
  };

  const applyNonOpenersPreset = () => {
    const campaignId = campaigns.find(c => c.status === 'sent')?.id || campaigns[0]?.id || '';
    onChange({
      match: 'all',
      conditions: [
        { type: 'campaign_received', campaign_id: campaignId, operator: 'did' },
        {
          type: 'campaign_engagement',
          campaign_id: campaignId,
          event: 'open',
          operator: 'did_not',
        },
      ],
    });
  };

  const refreshPreview = useCallback(async () => {
    if (!showPreview || !workspaceId) return;
    setPreviewLoading(true);
    setPreviewError('');
    try {
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/segments/preview-count`,
        { rules },
        { headers: headers() }
      );
      setPreviewCount(typeof res.data.recipients === 'number' ? res.data.recipients : null);
    } catch (err) {
      setPreviewCount(null);
      const errors = err.response?.data?.errors;
      const first = errors && Object.values(errors).flat()[0];
      setPreviewError(first || err.response?.data?.message || 'Could not preview count');
    } finally {
      setPreviewLoading(false);
    }
  }, [workspaceId, rules, showPreview]);

  useEffect(() => {
    if (!showPreview) return undefined;
    const t = setTimeout(() => { refreshPreview(); }, 400);
    return () => clearTimeout(t);
  }, [refreshPreview, showPreview]);

  const toggleTag = (index, tagId, checked) => {
    const current = conditions[index]?.tag_ids || [];
    const tag_ids = checked
      ? [...new Set([...current, tagId])]
      : current.filter(id => id !== tagId);
    updateCondition(index, { tag_ids });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {!disabled && (
        <div>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={applyNonOpenersPreset}
            disabled={campaigns.length === 0}
            title="Prefill rules for contacts who received a campaign but did not open it"
          >
            Preset: Non-openers of a campaign…
          </button>
        </div>
      )}

      <div className="luxury-modal-field">
        <label className="luxury-modal-label">Match</label>
        <select
          className="luxury-modal-input"
          value={match}
          onChange={e => setMatch(e.target.value)}
          disabled={disabled}
        >
          <option value="all">All conditions (AND)</option>
          <option value="any">Any condition (OR)</option>
        </select>
      </div>

      {conditions.map((c, index) => (
        <div
          key={index}
          style={{
            border: '1px solid var(--border)',
            borderRadius: 10,
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            background: 'var(--bg-elevated, var(--surface))',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
              Condition {index + 1}
            </span>
            {!disabled && conditions.length > 1 && (
              <button
                type="button"
                className="btn btn--danger btn--sm"
                onClick={() => removeCondition(index)}
                aria-label="Remove condition"
              >
                <FaTrash />
              </button>
            )}
          </div>

          <div className="luxury-modal-field" style={{ marginBottom: 0 }}>
            <label className="luxury-modal-label">Type</label>
            <select
              className="luxury-modal-input"
              value={c.type}
              onChange={e => changeType(index, e.target.value)}
              disabled={disabled}
            >
              <option value="subscribed">Subscribed recently</option>
              <option value="engagement_window">Engagement in a time window</option>
              <option value="campaign_engagement">Engagement with a campaign</option>
              <option value="campaign_received">Received a campaign</option>
              <option value="tag">Has tags</option>
            </select>
          </div>

          {c.type === 'campaign_received' && (
            <>
              <div className="luxury-modal-field" style={{ marginBottom: 0 }}>
                <label className="luxury-modal-label">Campaign</label>
                <select
                  className="luxury-modal-input"
                  value={c.campaign_id || ''}
                  onChange={e => updateCondition(index, { campaign_id: Number(e.target.value) || '' })}
                  disabled={disabled}
                >
                  <option value="">Select campaign…</option>
                  {campaigns.map(camp => (
                    <option key={camp.id} value={camp.id}>{camp.name}</option>
                  ))}
                </select>
              </div>
              <div className="luxury-modal-field" style={{ marginBottom: 0 }}>
                <label className="luxury-modal-label">Operator</label>
                <select
                  className="luxury-modal-input"
                  value={c.operator || 'did'}
                  onChange={e => updateCondition(index, { operator: e.target.value })}
                  disabled={disabled}
                >
                  <option value="did">Did</option>
                  <option value="did_not">Did not</option>
                </select>
              </div>
              {c.operator === 'did_not' && (
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                  Everyone who was not on that send, including contacts who never received it.
                </p>
              )}
            </>
          )}

          {c.type === 'subscribed' && (
            <div className="luxury-modal-field" style={{ marginBottom: 0 }}>
              <label className="luxury-modal-label">Within days</label>
              <input
                type="number"
                className="luxury-modal-input"
                min={1}
                max={3650}
                value={c.within_days ?? 7}
                onChange={e => updateCondition(index, { within_days: Number(e.target.value) || 1 })}
                disabled={disabled}
              />
            </div>
          )}

          {c.type === 'engagement_window' && (
            <>
              <div className="luxury-modal-field" style={{ marginBottom: 0 }}>
                <label className="luxury-modal-label">Event</label>
                <select
                  className="luxury-modal-input"
                  value={c.event || 'open'}
                  onChange={e => updateCondition(index, { event: e.target.value })}
                  disabled={disabled}
                >
                  <option value="open">Opened</option>
                  <option value="click">Clicked</option>
                </select>
              </div>
              <div className="luxury-modal-field" style={{ marginBottom: 0 }}>
                <label className="luxury-modal-label">Operator</label>
                <select
                  className="luxury-modal-input"
                  value={c.operator || 'did'}
                  onChange={e => {
                    const operator = e.target.value;
                    const patch = { operator };
                    if (operator === 'did' && !c.within_days) patch.within_days = 30;
                    updateCondition(index, patch);
                  }}
                  disabled={disabled}
                >
                  <option value="did">Did (within days)</option>
                  <option value="never">Never</option>
                </select>
              </div>
              {c.operator !== 'never' && (
                <div className="luxury-modal-field" style={{ marginBottom: 0 }}>
                  <label className="luxury-modal-label">Within days</label>
                  <input
                    type="number"
                    className="luxury-modal-input"
                    min={1}
                    max={3650}
                    value={c.within_days ?? 30}
                    onChange={e => updateCondition(index, { within_days: Number(e.target.value) || 1 })}
                    disabled={disabled}
                  />
                </div>
              )}
              {c.operator === 'never' && (
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                  Includes contacts who never received mail (they have never opened).
                </p>
              )}
            </>
          )}

          {c.type === 'campaign_engagement' && (
            <>
              <div className="luxury-modal-field" style={{ marginBottom: 0 }}>
                <label className="luxury-modal-label">Campaign</label>
                <select
                  className="luxury-modal-input"
                  value={c.campaign_id || ''}
                  onChange={e => updateCondition(index, { campaign_id: Number(e.target.value) || '' })}
                  disabled={disabled}
                >
                  <option value="">Select campaign…</option>
                  {campaigns.map(camp => (
                    <option key={camp.id} value={camp.id}>{camp.name}</option>
                  ))}
                </select>
              </div>
              <div className="luxury-modal-field" style={{ marginBottom: 0 }}>
                <label className="luxury-modal-label">Event</label>
                <select
                  className="luxury-modal-input"
                  value={c.event || 'open'}
                  onChange={e => updateCondition(index, { event: e.target.value })}
                  disabled={disabled}
                >
                  <option value="open">Opened</option>
                  <option value="click">Clicked</option>
                </select>
              </div>
              <div className="luxury-modal-field" style={{ marginBottom: 0 }}>
                <label className="luxury-modal-label">Operator</label>
                <select
                  className="luxury-modal-input"
                  value={c.operator || 'did'}
                  onChange={e => updateCondition(index, { operator: e.target.value })}
                  disabled={disabled}
                >
                  <option value="did">Did</option>
                  <option value="did_not">Did not</option>
                </select>
              </div>
            </>
          )}

          {c.type === 'tag' && (
            <div className="luxury-modal-field" style={{ marginBottom: 0 }}>
              <label className="luxury-modal-label">Tags (any of)</label>
              {tags.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>No tags in this workspace.</p>
              ) : (
                <div className="luxury-tag-selector">
                  {tags.map(tag => (
                    <label key={tag.id} className="luxury-tag-option">
                      <input
                        type="checkbox"
                        checked={(c.tag_ids || []).includes(tag.id)}
                        onChange={e => toggleTag(index, tag.id, e.target.checked)}
                        disabled={disabled}
                      />
                      <span className="luxury-tag-label" style={{ backgroundColor: tag.color }}>{tag.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
            {conditionSummary(c, campaigns, tags)}
          </p>
        </div>
      ))}

      {!disabled && conditions.length < 10 && (
        <button type="button" className="btn btn--secondary btn--sm" onClick={addCondition}>
          <FaPlus /> Add condition
        </button>
      )}

      {showPreview && (
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          {previewLoading
            ? 'Counting matching contacts…'
            : previewError
              ? <span style={{ color: 'var(--danger)' }}>{previewError}</span>
              : previewCount !== null
                ? <>Matches <strong style={{ color: 'var(--text-primary)' }}>{previewCount.toLocaleString()}</strong> eligible contact{previewCount !== 1 ? 's' : ''}</>
                : null}
        </div>
      )}
    </div>
  );
}
