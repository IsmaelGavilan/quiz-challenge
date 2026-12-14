export const PARTICIPANT_EMAIL_DOMAIN = 'icmab.es';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeParticipantEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function participantEmailError(raw: string): 'required' | 'invalid' | null {
  const email = normalizeParticipantEmail(raw);
  if (!email) return 'required';
  if (email.length > 120 || !EMAIL_PATTERN.test(email)) return 'invalid';
  const domain = email.slice(email.lastIndexOf('@') + 1);
  if (domain !== PARTICIPANT_EMAIL_DOMAIN) return 'invalid';
  return null;
}
