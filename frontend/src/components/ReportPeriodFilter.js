import React from 'react';

export default function ReportPeriodFilter({ from, to, onChange, disabled = false }) {
  return (
    <div className="reports-period">
      <div className="reports-toolbar__field reports-period__field">
        <label className="luxury-modal-label" htmlFor="report-period-from">Start date</label>
        <input
          id="report-period-from"
          type="date"
          className="luxury-modal-input"
          value={from || ''}
          max={to || undefined}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value, to)}
        />
      </div>
      <div className="reports-toolbar__field reports-period__field">
        <label className="luxury-modal-label" htmlFor="report-period-to">End date</label>
        <input
          id="report-period-to"
          type="date"
          className="luxury-modal-input"
          value={to || ''}
          min={from || undefined}
          disabled={disabled}
          onChange={(e) => onChange(from, e.target.value)}
        />
      </div>
      {(from || to) && (
        <button
          type="button"
          className="btn btn--ghost btn--sm reports-period__clear"
          disabled={disabled}
          onClick={() => onChange('', '')}
        >
          Clear dates
        </button>
      )}
    </div>
  );
}
