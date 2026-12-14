import type { Event } from '../types/domain';

/**
 * Evento único de la fase 1.
 * El modelo ya admite varios eventos; la gestión de más de uno llegará con el servidor.
 */
export const CURRENT_EVENT: Event = {
  id: 'event-demo-2026',
  name: 'Quiz Challenge',
  status: 'qualifying',
  qualifyingQuestionCount: 20,
  qualifyingBankSize: 200,
  finalQuestionCount: 10,
  finalistCount: 10,
};
