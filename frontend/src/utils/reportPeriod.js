import { formatDate } from './dates';
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function parseReportDate(value) {
  return YMD.test(value || '') ? value : '';
}

function pad(n) {
  return String(n).padStart(2, '0');
}

export function localYmd(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function startOfLocalDayIso(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0).toISOString();
}

export function endOfLocalDayIso(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString();
}

/** Query/body params for engagement APIs. Dates are inclusive local calendar days. */
export function reportPeriodParams(fromYmd, toYmd) {
  const params = {};
  const from = parseReportDate(fromYmd);
  const to = parseReportDate(toYmd);
  if (from) params.from = startOfLocalDayIso(from);
  if (to) params.to = endOfLocalDayIso(to);
  return params;
}

export function formatReportPeriodLabel(fromYmd, toYmd) {
  const from = parseReportDate(fromYmd);
  const to = parseReportDate(toYmd);
  if (!from && !to) return null;
  const fmt = (ymd) => {
    const [y, m, d] = ymd.split('-').map(Number);
    return formatDate(new Date(y, m - 1, d));
  };
  if (from && to) return `${fmt(from)} – ${fmt(to)}`;
  if (from) return `From ${fmt(from)}`;
  return `Through ${fmt(to)}`;
}

export function isDatesReportMode(searchParams) {
  return searchParams.get('mode') === 'dates';
}

export function readPeriodFromSearch(searchParams) {
  return {
    from: parseReportDate(searchParams.get('from')),
    to: parseReportDate(searchParams.get('to')),
  };
}

function copyPreservedParams(searchParams) {
  const next = new URLSearchParams();
  const demo = searchParams.get('demo');
  if (demo) next.set('demo', demo);
  return next;
}

export function campaignModeSearch(searchParams) {
  return copyPreservedParams(searchParams);
}

export function datesModeSearch(searchParams, fromYmd, toYmd) {
  const next = copyPreservedParams(searchParams);
  next.set('mode', 'dates');
  const from = parseReportDate(fromYmd);
  const to = parseReportDate(toYmd);
  if (from) next.set('from', from);
  if (to) next.set('to', to);
  return next;
}

export function searchToQuery(searchParams) {
  const qs = searchParams.toString();
  return qs ? `?${qs}` : '';
}
