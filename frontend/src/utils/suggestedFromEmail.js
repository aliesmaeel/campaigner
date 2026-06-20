/** Build a suggested local-part@domain from a display name and verified sending domain. */
export function suggestedFromEmail(fromName, domain) {
  if (!fromName?.trim() || !domain) return '';
  const local = fromName
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._+-]/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '');
  if (!local) return '';
  return `${local}@${domain}`;
}
