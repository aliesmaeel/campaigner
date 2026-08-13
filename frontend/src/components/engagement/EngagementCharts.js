import React from 'react';

export const pct = (n) => (n == null || Number.isNaN(n) ? '—' : `${Number(n).toFixed(2)}%`);

export const shortLink = (url, max = 48) => {
  if (!url) return '';
  const s = url.replace(/^https?:\/\//i, '');
  return s.length > max ? `${s.slice(0, max)}…` : s;
};

export function DonutChart({ segments, size = 168 }) {
  const filtered = segments.filter((s) => s.value > 0);
  const total = filtered.reduce((sum, s) => sum + s.value, 0) || 1;
  const r = 38;
  const stroke = 14;
  const cx = 50;
  const cy = 50;
  const circumference = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="campaign-report-donut">
      <svg
        className="campaign-report-donut__svg"
        viewBox="0 0 100 100"
        width={size}
        height={size}
        role="img"
        aria-label="Delivery breakdown chart"
      >
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(107,114,128,0.2)" strokeWidth={stroke} />
        {filtered.map((seg) => {
          const dash = (seg.value / total) * circumference;
          const el = (
            <circle
              key={seg.label}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={seg.color}
              strokeWidth={stroke}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform={`rotate(-90 ${cx} ${cy})`}
            />
          );
          offset += dash;
          return el;
        })}
        <text x={cx} y={cy - 4} textAnchor="middle" fontSize="11" fill="var(--text-muted)">Total</text>
        <text x={cx} y={cy + 12} textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--text-primary)">
          {total.toLocaleString()}
        </text>
      </svg>
      <div className="campaign-report-donut__legend">
        {segments.map((seg) => (
          <div key={seg.label} className="campaign-report-donut__legend-item">
            <span className="campaign-report-donut__swatch" style={{ background: seg.color }} />
            <span className="campaign-report-donut__legend-label">{seg.label}</span>
            <span className="campaign-report-donut__legend-value">
              {seg.value.toLocaleString()}
              {seg.rate != null ? ` (${pct(seg.rate)})` : ''}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FunnelBarChart({ items }) {
  const maxRate = Math.max(...items.map((i) => i.rate || 0), 1);
  return (
    <div className="campaign-report-funnel-chart">
      {items.map((item) => {
        const barPct = Math.max(6, ((item.rate || 0) / maxRate) * 100);
        return (
          <div key={item.label} className="campaign-report-funnel-chart__col">
            <div className="campaign-report-funnel-chart__rate" style={{ color: item.color }}>
              {pct(item.rate)}
            </div>
            <div className="campaign-report-funnel-chart__bar-wrap">
              <div
                className="campaign-report-funnel-chart__bar"
                style={{ height: `${barPct}%`, background: item.color }}
              />
            </div>
            <div className="campaign-report-funnel-chart__name">{item.label}</div>
            <div className="campaign-report-funnel-chart__detail">{item.detail}</div>
          </div>
        );
      })}
    </div>
  );
}

export function HorizontalBarChart({ items, valueKey = 'value', labelKey = 'label', color = '#8b5cf6', formatValue }) {
  const max = Math.max(...items.map((i) => i[valueKey] || 0), 0.0001);
  const fmt = formatValue || ((v) => String(v));

  return (
    <div className="campaign-report-bars">
      {items.map((item, i) => (
        <div key={i} className="campaign-report-bars__row">
          <span className="campaign-report-bars__label" title={item[labelKey]}>{item[labelKey]}</span>
          <span className="campaign-report-bars__value">{fmt(item[valueKey])}</span>
          <div className="campaign-report-bars__track">
            <div
              className="campaign-report-bars__fill"
              style={{
                width: `${Math.min(100, ((item[valueKey] || 0) / max) * 100)}%`,
                background: item.color || color,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function StatSection({ title, stats }) {
  return (
    <div className="camp-card camp-card--full">
      <h4 className="campaign-report__section-title">{title}</h4>
      <div className="campaign-stats-row" style={{ marginBottom: 0 }}>
        {stats.map((s) => {
          const clickable = typeof s.onClick === 'function' && Number(s.value) > 0;
          return (
            <div
              key={s.label}
              className="campaign-stat-card"
              role={clickable ? 'button' : undefined}
              tabIndex={clickable ? 0 : undefined}
              onClick={clickable ? s.onClick : undefined}
              onKeyDown={clickable ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  s.onClick();
                }
              } : undefined}
              style={clickable ? { cursor: 'pointer' } : undefined}
              title={clickable ? `View ${s.label.toLowerCase()} recipients` : undefined}
            >
              <div className="campaign-stat-card__value" style={s.color ? { color: s.color } : undefined}>
                {s.value ?? 0}
              </div>
              <div className="campaign-stat-card__label">{s.label}</div>
              {s.sub && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{s.sub}</div>}
              {clickable && (
                <div style={{ fontSize: 11, color: 'var(--accent, #2563eb)', marginTop: 6 }}>View list</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
