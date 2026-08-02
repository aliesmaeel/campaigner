import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { API_BASE } from '../config';
import { getAuthToken, isDemoMode } from '../utils/authToken';

function scoreColor(score) {
  if (score >= 80) return '#22c55e';
  if (score >= 60) return '#f59e0b';
  return '#ef4444';
}

/**
 * Compact topbar chip: latest deliverability score → Email setup.
 */
export default function SenderHealthBadge({ enabled = true }) {
  const navigate = useNavigate();
  const [latest, setLatest] = useState(null);

  const load = useCallback(async () => {
    if (!enabled || isDemoMode()) {
      setLatest(null);
      return;
    }
    const token = getAuthToken();
    if (!token) return;
    try {
      const res = await axios.get(`${API_BASE}/sending-domain/deliverability`, {
        headers: { Authorization: `Bearer ${token}` },
        params: { days: 1 },
      });
      setLatest(res.data?.latest ?? null);
    } catch {
      setLatest(null);
    }
  }, [enabled]);

  useEffect(() => {
    load();
  }, [load]);

  if (!enabled || isDemoMode() || !latest || latest.score == null) {
    return null;
  }

  const color = scoreColor(latest.score);
  const title = [
    `Sender health: ${latest.score}/100`,
    latest.domain ? `Domain: ${latest.domain}` : null,
    `SPF ${latest.spf_status}`,
    `DKIM ${latest.dkim_status}`,
    `DMARC ${latest.dmarc_status}`,
  ].filter(Boolean).join(' · ');

  return (
    <button
      type="button"
      className="topbar__sender-health"
      onClick={() => navigate('/email-setup')}
      title={title}
      aria-label={title}
    >
      <span className="topbar__sender-health-dot" style={{ background: color }} aria-hidden />
      <span className="topbar__sender-health-label">Sender health</span>
      <span className="topbar__sender-health-score" style={{ color }}>{latest.score}</span>
    </button>
  );
}
