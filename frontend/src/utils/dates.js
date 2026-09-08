/**
 * Date display formatting.
 *
 * Dates are shown day-first (25/12/2026). A bare `toLocaleDateString()` follows
 * the viewer's browser locale, so US visitors saw 12/25/2026 — hence the single
 * explicit locale here. Route every date render through `formatDate` rather
 * than calling `toLocaleDateString` directly, so this stays the one place to
 * change it.
 *
 * Times of day are deliberately not covered: en-GB would render them 24-hour,
 * and the app shows 12-hour clocks.
 */
export const DATE_LOCALE = 'en-GB';

/**
 * @param {Date|string|number} value  A Date, ISO string, or epoch milliseconds.
 * @param {Intl.DateTimeFormatOptions} [options]
 * @returns {string} Empty string when the value is missing or unparseable.
 */
export function formatDate(value, options) {
  if (value === null || value === undefined || value === '') return '';

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  return date.toLocaleDateString(DATE_LOCALE, options);
}
