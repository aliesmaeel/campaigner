import React, { useState, useEffect, useMemo, useCallback } from 'react';
import axios from 'axios';
import { FaSync, FaExclamationTriangle, FaCheckCircle, FaInfoCircle, FaPowerOff, FaUndo } from 'react-icons/fa';
import { API_BASE as API } from '../config';

const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

const VERDICT = {
  ok: { color: '#15803d', bg: 'rgba(21,128,61,0.12)', icon: FaCheckCircle, label: 'Safe' },
  tight: { color: '#b45309', bg: 'rgba(180,83,9,0.12)', icon: FaExclamationTriangle, label: 'Tight' },
  critical: { color: '#b91c1c', bg: 'rgba(185,28,28,0.12)', icon: FaExclamationTriangle, label: 'Will break' },
  unknown: { color: '#64748b', bg: 'rgba(100,116,139,0.12)', icon: FaInfoCircle, label: 'Unknown' },
};

const mb = (v) => (v >= 1024 ? `${(v / 1024).toFixed(2)} GB` : `${Math.round(v)} MB`);

const duration = (secs) => {
  if (secs == null) return '—';
  if (secs < 60) return `${secs}s`;
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m ${s}s`;
};

/**
 * Mirrors QueueCapacityPlanner::project() so the sliders respond instantly.
 * Keep the two in step — the backend copy is the one under test.
 */
function project(inputs, plan) {
  const totalWorkers = plan.mailWorkers + plan.defaultWorkers;
  const pacerRate = inputs.ses.pacer_rate;
  const secondsPerEmail = Math.max(0.01, plan.secondsPerEmail);
  const perWorkerRate = 1 / secondsPerEmail;

  const workerCeiling = plan.mailWorkers * perWorkerRate;
  const throughput = Math.min(pacerRate, workerCeiling);
  const optimalMailWorkers = Math.max(1, Math.ceil(pacerRate * secondsPerEmail));

  const rss = inputs.measured.worker_rss_mb || 80;
  const overhead = inputs.server.overhead_mb;
  const baseline = inputs.server.baseline_mb;
  const total = inputs.server.memory.total_mb;

  const typicalQueue = totalWorkers * rss + overhead;
  const worstQueue = plan.mailWorkers * plan.mailMemory + plan.defaultWorkers * plan.defaultMemory + overhead;
  const typicalFree = total - (baseline + typicalQueue);
  const worstFree = total - (baseline + worstQueue);

  let memVerdict = 'unknown';
  if (total > 0) {
    const share = worstFree / total;
    memVerdict = worstFree < 0 ? 'critical' : share < 0.1 ? 'critical' : share < 0.2 ? 'tight' : 'ok';
  }

  const cores = Math.max(1, inputs.server.cpu.cores);
  const queueCpu = totalWorkers * plan.cpuPerWorker;
  const webBudget = cores * (1 - inputs.assumptions.web_cpu_reserve);

  const sendSeconds = throughput > 0 ? Math.ceil(plan.campaignSize / throughput) : null;
  const floorSeconds = pacerRate > 0 ? Math.ceil(plan.campaignSize / pacerRate) : null;
  const dailyRemaining = inputs.ses.remaining;

  return {
    throughput: {
      perSecond: Math.round(throughput * 100) / 100,
      boundBy: workerCeiling < pacerRate ? 'workers' : 'ses',
      optimalMailWorkers,
      wastedMailWorkers: Math.max(0, plan.mailWorkers - optimalMailWorkers),
      workerCeiling: Math.round(workerCeiling * 100) / 100,
    },
    memory: {
      total, baseline, overhead, rss,
      typicalQueue, worstQueue, typicalFree, worstFree,
      verdict: memVerdict,
    },
    cpu: {
      cores,
      queueLoad: Math.round(queueCpu * 100) / 100,
      webBudget: Math.round(webBudget * 100) / 100,
      verdict: queueCpu > cores ? 'critical' : queueCpu > webBudget ? 'tight' : 'ok',
    },
    campaign: {
      sendSeconds,
      floorSeconds,
      exceedsDailyQuota: dailyRemaining >= 0 && plan.campaignSize > dailyRemaining,
      dailyRemaining,
    },
  };
}

const Verdict = ({ verdict, children }) => {
  const v = VERDICT[verdict] || VERDICT.unknown;
  const Icon = v.icon;
  return (
    <span
      className="d-inline-flex align-items-center gap-2"
      style={{ color: v.color, background: v.bg, borderRadius: 6, padding: '2px 10px', fontSize: 12, fontWeight: 600 }}
    >
      <Icon aria-hidden /> {children || v.label}
    </span>
  );
};

const Stat = ({ label, value, hint, tone }) => (
  <div className="col-sm-6 col-xl-3">
    <div style={{ padding: '12px 14px', border: '1px solid var(--bs-border-color)', borderRadius: 8, height: '100%' }}>
      <div className="text-body-secondary" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.04em' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.25, color: tone || 'inherit' }}>{value}</div>
      {hint && <div className="text-body-secondary" style={{ fontSize: 12 }}>{hint}</div>}
    </div>
  </div>
);

const Slider = ({ id, label, min, max, step = 1, value, onChange, suffix, hint }) => (
  <div className="mb-3">
    <div className="d-flex justify-content-between align-items-baseline">
      <label className="luxury-modal-label mb-1" htmlFor={id}>{label}</label>
      <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{value}{suffix}</span>
    </div>
    <input
      id={id}
      type="range"
      className="form-range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
    {hint && <div className="text-body-secondary" style={{ fontSize: 12 }}>{hint}</div>}
  </div>
);

const AdminQueueTuningPanel = () => {
  const [inputs, setInputs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const [plan, setPlan] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await axios.get(`${API}/admin/queue/tuning`, auth());
      setInputs(r.data);
      setPlan((prev) => prev || {
        mailWorkers: r.data.settings['supervisor-mail'].maxProcesses,
        defaultWorkers: r.data.settings['supervisor-default'].maxProcesses,
        mailMemory: r.data.settings['supervisor-mail'].memory,
        defaultMemory: r.data.settings['supervisor-default'].memory,
        mailNice: r.data.settings['supervisor-mail'].nice,
        defaultNice: r.data.settings['supervisor-default'].nice,
        campaignSize: 50000,
        secondsPerEmail: r.data.measured.seconds_per_email || 0.28,
        cpuPerWorker: r.data.assumptions.cpu_per_worker,
      });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load queue tuning data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const result = useMemo(
    () => (inputs && plan ? project(inputs, plan) : null),
    [inputs, plan],
  );

  const set = (patch) => setPlan((p) => ({ ...p, ...patch }));

  const save = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const r = await axios.put(`${API}/admin/queue/tuning`, {
        'supervisor-mail': { maxProcesses: plan.mailWorkers, memory: plan.mailMemory, nice: plan.mailNice },
        'supervisor-default': { maxProcesses: plan.defaultWorkers, memory: plan.defaultMemory, nice: plan.defaultNice },
      }, auth());
      setNotice(r.data.message);
      setInputs((i) => ({ ...i, settings: r.data.settings, saved_at: r.data.saved_at }));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const applyNow = async () => {
    if (!window.confirm('Restart Horizon now? In-flight jobs finish first, but sending pauses until your process manager brings the master back.')) return;
    setSaving(true);
    setError('');
    try {
      const r = await axios.post(`${API}/admin/queue/tuning/apply`, {}, auth());
      setNotice(r.data.message);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to restart Horizon');
    } finally {
      setSaving(false);
    }
  };

  const resetAll = async () => {
    if (!window.confirm('Discard overrides and fall back to config/horizon.php?')) return;
    setSaving(true);
    try {
      const r = await axios.delete(`${API}/admin/queue/tuning`, auth());
      setNotice(r.data.message);
      setInputs((i) => ({ ...i, settings: r.data.settings, saved_at: null }));
      set({
        mailWorkers: r.data.settings['supervisor-mail'].maxProcesses,
        defaultWorkers: r.data.settings['supervisor-default'].maxProcesses,
        mailMemory: r.data.settings['supervisor-mail'].memory,
        defaultMemory: r.data.settings['supervisor-default'].memory,
        mailNice: r.data.settings['supervisor-mail'].nice,
        defaultNice: r.data.settings['supervisor-default'].nice,
      });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reset');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="text-body-secondary" style={{ fontSize: 13 }}>Loading queue tuning…</p>;
  if (error && !inputs) return <div className="alert alert-danger" style={{ fontSize: 13 }}>{error}</div>;
  if (!inputs || !plan || !result) return null;

  const { server, ses, measured, throughput } = inputs;
  const dirty =
    plan.mailWorkers !== inputs.settings['supervisor-mail'].maxProcesses ||
    plan.defaultWorkers !== inputs.settings['supervisor-default'].maxProcesses ||
    plan.mailMemory !== inputs.settings['supervisor-mail'].memory ||
    plan.defaultMemory !== inputs.settings['supervisor-default'].memory ||
    plan.mailNice !== inputs.settings['supervisor-mail'].nice ||
    plan.defaultNice !== inputs.settings['supervisor-default'].nice;

  const worstPct = server.memory.total_mb > 0
    ? Math.min(100, Math.round(((server.memory.total_mb - result.memory.worstFree) / server.memory.total_mb) * 100))
    : 0;
  const typicalPct = server.memory.total_mb > 0
    ? Math.min(100, Math.round(((server.memory.total_mb - result.memory.typicalFree) / server.memory.total_mb) * 100))
    : 0;

  return (
    <div>
      {error && <div className="alert alert-danger" style={{ fontSize: 13 }}>{error}</div>}
      {notice && <div className="alert alert-info" style={{ fontSize: 13 }}>{notice}</div>}

      {/* ---- The ceiling that governs everything ---- */}
      <div className="camp-card camp-card--full mb-4">
        <div className="d-flex justify-content-between align-items-start flex-wrap gap-2">
          <div>
            <h3 className="camp-card__title" style={{ marginTop: 0 }}>Sending ceiling</h3>
            <p className="text-body-secondary mb-3" style={{ fontSize: 13, lineHeight: 1.5, maxWidth: '46rem' }}>
              Every send waits for a token from the shared Redis bucket in <code>SesSendPacer</code>, so
              total throughput can never exceed the SES rate no matter how many mail workers run.
              Workers past the optimum block in <code>wait()</code> and buy nothing.
            </p>
          </div>
          <button className="btn btn--secondary btn--sm" onClick={load} disabled={loading}>
            <FaSync /> Refresh
          </button>
        </div>
        <div className="row g-3">
          <Stat
            label="SES max send rate"
            value={`${ses.max_send_rate}/s`}
            hint={`pacer targets ${ses.pacer_rate}/s (${ses.source})`}
          />
          <Stat
            label="Optimal mail workers"
            value={result.throughput.optimalMailWorkers}
            hint={`saturates SES at ${measured.seconds_per_email || plan.secondsPerEmail}s/email`}
          />
          <Stat
            label="Fastest possible 50k"
            value={duration(Math.ceil(50000 / ses.pacer_rate))}
            hint="hard floor — more workers cannot beat it"
          />
          <Stat
            label="SES daily remaining"
            value={ses.remaining < 0 ? 'Unlimited' : ses.remaining.toLocaleString()}
            hint={ses.daily_limit > 0 ? `of ${ses.daily_limit.toLocaleString()}/day` : 'quota unknown'}
          />
        </div>
      </div>

      {/* ---- Live host measurements ---- */}
      <div className="camp-card camp-card--full mb-4">
        <h3 className="camp-card__title" style={{ marginTop: 0 }}>Measured right now</h3>
        <div className="row g-3">
          <Stat label="Total RAM" value={mb(server.memory.total_mb)} hint={`${mb(server.memory.available_mb)} available`} />
          <Stat
            label="Real RSS per worker"
            value={measured.worker_rss_mb ? `${measured.worker_rss_mb} MB` : '—'}
            hint={`config 'memory' is ${plan.mailMemory} MB — a restart threshold, not usage`}
          />
          <Stat label="CPU" value={`${server.cpu.cores} cores`} hint={`load ${server.cpu.load_1} / ${server.cpu.load_5} / ${server.cpu.load_15}`} />
          <Stat
            label="Everything else"
            value={mb(server.baseline_mb)}
            hint="MySQL, Redis, PHP-FPM, nginx, OS"
          />
        </div>
        {server.memory.swap_used_mb > 0 && (
          <p className="mb-0 mt-3" style={{ fontSize: 12, color: '#b45309' }}>
            <FaExclamationTriangle aria-hidden /> {mb(server.memory.swap_used_mb)} of swap is in use — the box is already over-committed.
          </p>
        )}
      </div>

      {/* ---- The calculator ---- */}
      <div className="row g-4">
        <div className="col-lg-5">
          <div className="camp-card camp-card--full" style={{ height: '100%' }}>
            <h3 className="camp-card__title" style={{ marginTop: 0 }}>What if…</h3>

            <Slider
              id="tune-mail" label="supervisor-mail maxProcesses" min={1} max={32}
              value={plan.mailWorkers} onChange={(v) => set({ mailWorkers: v })}
              hint={`campaign & newsletter blasts · optimal is ${result.throughput.optimalMailWorkers}`}
            />
            <Slider
              id="tune-default" label="supervisor-default maxProcesses" min={1} max={32}
              value={plan.defaultWorkers} onChange={(v) => set({ defaultWorkers: v })}
              hint="imports, webhooks, workflows, DNS checks"
            />
            <Slider
              id="tune-mail-mem" label="supervisor-mail memory limit" min={64} max={1024} step={32}
              value={plan.mailMemory} onChange={(v) => set({ mailMemory: v })} suffix=" MB"
              hint="Horizon restarts a worker above this — it sets the worst case"
            />
            <Slider
              id="tune-default-mem" label="supervisor-default memory limit" min={64} max={1024} step={32}
              value={plan.defaultMemory} onChange={(v) => set({ defaultMemory: v })} suffix=" MB"
              hint="imports stream rows, so this one genuinely needs headroom"
            />
            <Slider
              id="tune-mail-nice" label="supervisor-mail nice" min={0} max={19}
              value={plan.mailNice} onChange={(v) => set({ mailNice: v })}
              hint="higher = yields CPU to the website during a blast"
            />

            <hr />
            <Slider
              id="tune-campaign" label="Campaign size to simulate" min={1000} max={200000} step={1000}
              value={plan.campaignSize} onChange={(v) => set({ campaignSize: v })} suffix=" contacts"
            />
            <Slider
              id="tune-twork" label="Worker time per email" min={0.05} max={1.5} step={0.01}
              value={plan.secondsPerEmail} onChange={(v) => set({ secondsPerEmail: v })} suffix="s"
              hint={measured.seconds_per_email
                ? `measured ${measured.seconds_per_email}s from real sends`
                : 'no measurement yet — assumed'}
            />
            <Slider
              id="tune-cpu" label="CPU per busy worker" min={0.1} max={1} step={0.05}
              value={plan.cpuPerWorker} onChange={(v) => set({ cpuPerWorker: v })} suffix=" core"
              hint="rest of the time it waits on the SES API"
            />
          </div>
        </div>

        <div className="col-lg-7">
          <div className="camp-card camp-card--full mb-4">
            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
              <h3 className="camp-card__title" style={{ margin: 0 }}>Projected result</h3>
              <Verdict verdict={result.memory.verdict === 'critical' || result.cpu.verdict === 'critical' ? 'critical'
                : result.memory.verdict === 'tight' || result.cpu.verdict === 'tight' ? 'tight' : 'ok'} />
            </div>

            <div className="row g-3 mb-3">
              <Stat
                label="Throughput"
                value={`${result.throughput.perSecond}/s`}
                hint={result.throughput.boundBy === 'ses'
                  ? 'capped by SES — adding workers changes nothing'
                  : `worker-bound · ${result.throughput.optimalMailWorkers} workers would reach the SES cap`}
                tone={result.throughput.boundBy === 'ses' ? '#15803d' : '#b45309'}
              />
              <Stat
                label={`Send ${plan.campaignSize.toLocaleString()} contacts`}
                value={duration(result.campaign.sendSeconds)}
                hint={`floor at SES cap: ${duration(result.campaign.floorSeconds)}`}
              />
              <Stat
                label="RAM — typical"
                value={mb(result.memory.typicalQueue)}
                hint={`${mb(result.memory.typicalFree)} free · ${typicalPct}% used`}
              />
              <Stat
                label="RAM — worst case"
                value={mb(result.memory.worstQueue)}
                hint={result.memory.worstFree < 0
                  ? `${mb(Math.abs(result.memory.worstFree))} OVER capacity`
                  : `${mb(result.memory.worstFree)} free · ${worstPct}% used`}
                tone={result.memory.worstFree < 0 ? '#b91c1c' : undefined}
              />
            </div>

            {/* memory bar */}
            <div className="mb-2" style={{ fontSize: 12 }} >
              <div className="d-flex justify-content-between text-body-secondary">
                <span>Memory at worst case</span>
                <span>{mb(server.memory.total_mb)} total</span>
              </div>
              <div style={{ height: 22, borderRadius: 6, overflow: 'hidden', display: 'flex', border: '1px solid var(--bs-border-color)' }}>
                <div style={{ width: `${Math.min(100, (result.memory.baseline / server.memory.total_mb) * 100)}%`, background: '#94a3b8' }} title="Everything else" />
                <div style={{ width: `${Math.min(100, (result.memory.worstQueue / server.memory.total_mb) * 100)}%`, background: result.memory.worstFree < 0 ? '#b91c1c' : '#2355a7' }} title="Queue workers" />
              </div>
              <div className="d-flex gap-3 mt-1 text-body-secondary">
                <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#94a3b8', borderRadius: 2 }} /> Other services {mb(result.memory.baseline)}</span>
                <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#2355a7', borderRadius: 2 }} /> Queue {mb(result.memory.worstQueue)}</span>
              </div>
            </div>

            <div className="row g-3 mt-1">
              <Stat
                label="CPU demand from queue"
                value={`${result.cpu.queueLoad} / ${result.cpu.cores} cores`}
                hint={`keep under ${result.cpu.webBudget} so the site stays responsive`}
                tone={result.cpu.verdict === 'critical' ? '#b91c1c' : result.cpu.verdict === 'tight' ? '#b45309' : undefined}
              />
              <Stat
                label="Wasted mail workers"
                value={result.throughput.wastedMailWorkers}
                hint={result.throughput.wastedMailWorkers > 0
                  ? `≈ ${mb(result.throughput.wastedMailWorkers * result.memory.rss)} of RAM for zero speed`
                  : 'none — sized to the SES cap'}
                tone={result.throughput.wastedMailWorkers > 0 ? '#b45309' : '#15803d'}
              />
            </div>

            {/* plain-language verdicts */}
            <ul className="mt-3 mb-0" style={{ fontSize: 13, lineHeight: 1.6, paddingLeft: '1.1rem' }}>
              {result.throughput.wastedMailWorkers > 0 && (
                <li>
                  <strong>{plan.mailWorkers} mail workers is {result.throughput.wastedMailWorkers} too many.</strong>{' '}
                  {result.throughput.optimalMailWorkers} already reaches the SES cap of {ses.pacer_rate}/s; the rest sit blocked on the pacer.
                </li>
              )}
              {result.memory.worstFree < 0 && (
                <li style={{ color: '#b91c1c' }}>
                  <strong>This will not fit.</strong> Worst case needs {mb(Math.abs(result.memory.worstFree))} more than the box has — MySQL or the workers get OOM-killed.
                </li>
              )}
              {result.cpu.verdict !== 'ok' && (
                <li>
                  Queue wants {result.cpu.queueLoad} of {result.cpu.cores} cores. Raise <code>nice</code> on supervisor-mail
                  (currently {plan.mailNice}) so PHP-FPM keeps priority while a blast runs.
                </li>
              )}
              {result.campaign.exceedsDailyQuota && (
                <li>
                  {plan.campaignSize.toLocaleString()} contacts exceeds the {result.campaign.dailyRemaining.toLocaleString()} sends left
                  in the SES 24-hour quota — the tail will fail regardless of worker count.
                </li>
              )}
              {result.throughput.wastedMailWorkers === 0 && result.memory.verdict === 'ok' && result.cpu.verdict === 'ok' && (
                <li style={{ color: '#15803d' }}>
                  Sized correctly: saturates SES, fits in RAM at worst case, and leaves CPU for the website.
                </li>
              )}
            </ul>
          </div>

          {/* ---- Apply ---- */}
          <div className="camp-card camp-card--full">
            <h3 className="camp-card__title" style={{ marginTop: 0 }}>Apply</h3>
            <p className="text-body-secondary mb-3" style={{ fontSize: 13, lineHeight: 1.5 }}>
              Saving writes an override on top of <code>config/horizon.php</code>. Horizon reads its config once at
              master boot, so nothing changes until you restart — and the restart only comes back if Horizon runs
              under supervisor/systemd with <code>autorestart=true</code>.
              {inputs.saved_at && <> Last saved {new Date(inputs.saved_at).toLocaleString()}.</>}
            </p>
            <div className="d-flex gap-2 flex-wrap">
              <button className="btn btn--primary btn--sm" onClick={save} disabled={saving || !dirty}>
                {saving ? 'Saving…' : dirty ? 'Save settings' : 'Saved'}
              </button>
              <button className="btn btn--secondary btn--sm" onClick={applyNow} disabled={saving}>
                <FaPowerOff /> Restart Horizon
              </button>
              <button className="btn btn--secondary btn--sm" onClick={resetAll} disabled={saving}>
                <FaUndo /> Reset to config file
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ---- Where the time actually went ---- */}
      {throughput.samples.length > 0 && (
        <div className="camp-card camp-card--full mt-4">
          <h3 className="camp-card__title" style={{ marginTop: 0 }}>Recent blasts — sending vs waiting</h3>
          <p className="text-body-secondary mb-3" style={{ fontSize: 13, lineHeight: 1.5, maxWidth: '46rem' }}>
            Duty cycle is the share of a blast's wall-clock time that had any send activity. A low
            number means the campaign was idle, not slow — worker count will not fix that.
          </p>
          <div style={{ overflowX: 'auto' }}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Blast</th><th>Sent</th><th>Sending time</th><th>Wall clock</th>
                  <th>Rate while sending</th><th>Duty cycle</th>
                </tr>
              </thead>
              <tbody>
                {throughput.samples.map((s) => (
                  <tr key={s.label}>
                    <td>{s.label}</td>
                    <td>{s.sends.toLocaleString()}</td>
                    <td>{duration(s.active_seconds)}</td>
                    <td>{duration(s.wall_seconds)}</td>
                    <td>{s.sustained_per_second}/s</td>
                    <td style={{ color: s.duty_cycle < 0.5 ? '#b45309' : '#15803d', fontWeight: 600 }}>
                      {(s.duty_cycle * 100).toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminQueueTuningPanel;
