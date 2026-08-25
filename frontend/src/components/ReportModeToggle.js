import React from 'react';

export default function ReportModeToggle({
  mode,
  onChange,
  disabled = false,
  campaignLabel = 'By campaign',
  datesLabel = 'By date range',
}) {
  return (
    <div className="reports-mode" role="group" aria-label="Report by">
      <button
        type="button"
        className={`reports-mode__btn${mode === 'campaign' ? ' reports-mode__btn--active' : ''}`}
        disabled={disabled}
        aria-pressed={mode === 'campaign'}
        onClick={() => onChange('campaign')}
      >
        {campaignLabel}
      </button>
      <button
        type="button"
        className={`reports-mode__btn${mode === 'dates' ? ' reports-mode__btn--active' : ''}`}
        disabled={disabled}
        aria-pressed={mode === 'dates'}
        onClick={() => onChange('dates')}
      >
        {datesLabel}
      </button>
    </div>
  );
}
