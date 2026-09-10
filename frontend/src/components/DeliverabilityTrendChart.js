import React, { useEffect, useRef, useState } from 'react';
import './DeliverabilityTrendChart.css';

const PLOT_HEIGHT = 160;
const X_AXIS_BAND = 24;
const MARGIN = { top: 12, right: 12, left: 48 };
const MAX_BAR_WIDTH = 24;
const MIN_X_LABEL_SPACING = 64;
const DAY_SECONDS = 86400;

function useElementWidth(ref) {
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return width;
}

/** Round axis ticks (1 / 2 / 5 × 10^n) from zero up to at least `max`. */
function axisTicks(max, isRate) {
  const target = 4;
  const safeMax = max > 0 ? max : (isRate ? 0.01 : 4);
  const raw = safeMax / target;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  let step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  if (!isRate) step = Math.max(1, step);

  const count = Math.ceil(safeMax / step);
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

function formatAxisValue(value, isRate) {
  if (isRate) return `${parseFloat((value * 100).toFixed(3))}%`;
  if (value >= 1000000) return `${parseFloat((value / 1000000).toFixed(1))}M`;
  if (value >= 1000) return `${parseFloat((value / 1000).toFixed(1))}K`;
  return String(value);
}

function formatExactValue(value, isRate, metricId) {
  if (isRate) return `${(value * 100).toFixed(metricId === 'complaint_rate' ? 3 : 2)}%`;
  return Math.round(value).toLocaleString();
}

function formatTickTime(iso, period) {
  const d = new Date(iso);
  if (period >= DAY_SECONDS) return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatFullTime(iso, period) {
  const d = new Date(iso);
  if (period >= DAY_SECONDS) {
    return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * Count series omit empty periods; zero-fill them across the range so the
 * time axis stays even (otherwise Sep 5 and Sep 7 sit side by side).
 */
function fillCountGaps(points, period, start, end) {
  if (points.length === 0 || !period) return points;

  const step = period * 1000;
  const byTime = new Map(points.map((p) => [Date.parse(p.timestamp), p]));
  const first = Date.parse(points[0].timestamp);
  const last = Date.parse(points[points.length - 1].timestamp);
  const startMs = start ? Date.parse(start) : first;
  const endMs = Math.max(end ? Date.parse(end) : last, last);

  let from = first;
  while (from - step >= startMs) from -= step;

  const filled = [];
  for (let t = from; t <= endMs && filled.length < 1000; t += step) {
    filled.push(byTime.get(t) || { timestamp: new Date(t).toISOString(), value: 0 });
  }
  return filled;
}

/** Column with a 4px rounded data-end and a square baseline. */
function columnPath(cx, width, yTop, yBase) {
  const height = yBase - yTop;
  if (height <= 0) return '';
  const r = Math.min(4, width / 2, height);
  const left = cx - width / 2;
  const right = cx + width / 2;
  return `M${left},${yBase} V${yTop + r} Q${left},${yTop} ${left + r},${yTop} `
    + `H${right - r} Q${right},${yTop} ${right},${yTop + r} V${yBase} Z`;
}

function summaryCaption(isRate, statistic) {
  if (isRate) return 'Average for range';
  return statistic === 'average' ? 'Average per period' : 'Total for range';
}

export default function DeliverabilityTrendChart({ metric, period, isRate, statistic, start, end }) {
  const plotRef = useRef(null);
  const width = useElementWidth(plotRef);
  const [active, setActive] = useState(null);

  // A missing rate is unknown, not zero, so only counts are gap-filled.
  const points = isRate
    ? metric.datapoints || []
    : fillCountGaps(metric.datapoints || [], period, start, end);
  const values = points.map((p) => p.value);
  const threshold = isRate ? metric.threshold : null;

  // Rates always show the warning line so a healthy value reads as healthy.
  const domainMax = Math.max(0, ...values, threshold?.warning ?? 0);
  const ticks = axisTicks(domainMax, isRate);
  const top = ticks[ticks.length - 1] || 1;

  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const band = points.length > 0 ? plotWidth / points.length : 0;
  const baseline = MARGIN.top + PLOT_HEIGHT;
  const svgHeight = baseline + X_AXIS_BAND;
  const x = (i) => MARGIN.left + band * (i + 0.5);
  const y = (v) => baseline - (v / top) * PLOT_HEIGHT;

  const maxLabels = Math.max(1, Math.floor(plotWidth / MIN_X_LABEL_SPACING));
  const labelEvery = Math.max(1, Math.ceil(points.length / maxLabels));
  const barWidth = Math.min(MAX_BAR_WIDTH, band * 0.6);

  const thresholdLines = threshold
    ? [
      { key: 'warning', label: 'Warning', value: threshold.warning },
      { key: 'critical', label: 'Critical', value: threshold.critical },
    ].filter((t) => t.value != null && t.value <= top)
    : [];

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(p.value)}`).join(' ');
  const areaPath = points.length > 1
    ? `${linePath} L${x(points.length - 1)},${baseline} L${x(0)},${baseline} Z`
    : '';

  const onPointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - rect.left - MARGIN.left) / band);
    setActive(i >= 0 && i < points.length ? i : null);
  };

  const onKeyDown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    setActive((current) => {
      const next = (current ?? points.length - 1) + delta;
      return Math.min(points.length - 1, Math.max(0, next));
    });
  };

  const activePoint = active != null ? points[active] : null;
  const canPlot = points.length > 1 && width > 0;

  return (
    <div className="dlv-chart">
      <div className="dlv-chart__head">
        <span className="dlv-chart__title">{metric.name}</span>
        <span className="dlv-chart__value">{metric.summary?.formatted ?? '—'}</span>
      </div>
      <div className="dlv-chart__caption">{summaryCaption(isRate, statistic)}</div>

      <div className="dlv-chart__plot" ref={plotRef}>
        {points.length === 0 && (
          <div className="dlv-chart__empty">No data in this range.</div>
        )}
        {points.length === 1 && (
          <div className="dlv-chart__empty">
            Only one data point in this range. Choose 1 week or longer to see a trend.
          </div>
        )}
        {canPlot && (
          <>
            <svg
              width={width}
              height={svgHeight}
              role="img"
              aria-label={`${metric.name}: ${metric.summary?.formatted ?? ''}. Use the arrow keys to read each period.`}
              tabIndex={0}
              onPointerMove={onPointerMove}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(points.length - 1)}
              onBlur={() => setActive(null)}
              onKeyDown={onKeyDown}
            >
              {ticks.map((t) => (
                <g key={t}>
                  <line
                    x1={MARGIN.left}
                    x2={MARGIN.left + plotWidth}
                    y1={y(t)}
                    y2={y(t)}
                    className={t === 0 ? 'dlv-chart__baseline' : 'dlv-chart__grid'}
                  />
                  <text x={MARGIN.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="dlv-chart__tick">
                    {formatAxisValue(t, isRate)}
                  </text>
                </g>
              ))}

              {thresholdLines.map((t) => (
                <g key={t.key}>
                  <line
                    x1={MARGIN.left}
                    x2={MARGIN.left + plotWidth}
                    y1={y(t.value)}
                    y2={y(t.value)}
                    className={`dlv-chart__threshold dlv-chart__threshold--${t.key}`}
                  />
                  <text x={MARGIN.left + plotWidth} y={y(t.value) - 5} textAnchor="end" className="dlv-chart__tick">
                    {t.label} {formatAxisValue(t.value, true)}
                  </text>
                </g>
              ))}

              {isRate ? (
                <>
                  <path d={areaPath} className="dlv-chart__area" />
                  <path d={linePath} className="dlv-chart__line" />
                  {activePoint && (
                    <line x1={x(active)} x2={x(active)} y1={MARGIN.top} y2={baseline} className="dlv-chart__crosshair" />
                  )}
                  <circle
                    cx={x(active ?? points.length - 1)}
                    cy={y(points[active ?? points.length - 1].value)}
                    r={4}
                    className="dlv-chart__dot"
                  />
                </>
              ) : (
                points.map((p, i) => (
                  <path
                    key={p.timestamp}
                    d={columnPath(x(i), barWidth, y(p.value), baseline)}
                    className={`dlv-chart__bar${active === i ? ' dlv-chart__bar--active' : ''}`}
                  />
                ))
              )}

              {points.map((p, i) => (i % labelEvery === 0 ? (
                <text key={p.timestamp} x={x(i)} y={baseline + 16} textAnchor="middle" className="dlv-chart__tick">
                  {formatTickTime(p.timestamp, period)}
                </text>
              ) : null))}
            </svg>

            {activePoint && (
              <div
                className="dlv-chart__tooltip"
                style={{
                  left: Math.min(Math.max(x(active), 64), width - 64),
                  top: Math.max(y(activePoint.value) - 10, 0),
                }}
              >
                <strong>{formatExactValue(activePoint.value, isRate, metric.id)}</strong>
                <span>{formatFullTime(activePoint.timestamp, period)}</span>
              </div>
            )}
          </>
        )}
      </div>

      {points.length > 0 && (
        <details className="dlv-chart__table">
          <summary>View as table</summary>
          <table className="admin-table" style={{ fontSize: 12, marginTop: 6 }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>{period >= DAY_SECONDS ? 'Day' : 'Period starting'}</th>
                <th style={{ textAlign: 'right' }}>{isRate ? 'Rate' : 'Count'}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.timestamp}>
                  <td>{formatFullTime(p.timestamp, period)}</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {formatExactValue(p.value, isRate, metric.id)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}
