export type EmailError = 'required' | 'invalid';

export {
  normalizeParticipantEmail as normalizeEmail,
  participantEmailError as validateEmail,
} from '../../../shared/email.js';
