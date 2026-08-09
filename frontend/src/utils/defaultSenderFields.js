import { suggestedFromEmail } from './suggestedFromEmail';

/**
 * Prefill From name / From email from Email setup "Default sender".
 * Prefers the saved ses_sender_email over guessing from the display name.
 *
 * @param {{ domain?: string|null, ses_sender_name?: string|null, ses_sender_email?: string|null }|null|undefined} sendingStatus
 * @returns {{ from_name: string, from_email: string, emailIsSavedDefault: boolean }}
 */
export function defaultSenderFields(sendingStatus) {
  const domain = sendingStatus?.domain || '';
  const from_name = (sendingStatus?.ses_sender_name || '').trim();
  const savedEmail = (sendingStatus?.ses_sender_email || '').trim();

  let from_email = savedEmail;
  if (!from_email && from_name && domain) {
    from_email = suggestedFromEmail(from_name, domain);
  }

  return {
    from_name,
    from_email,
    emailIsSavedDefault: Boolean(savedEmail),
  };
}
