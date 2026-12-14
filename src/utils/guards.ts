import type { Locale, OptionId, SessionStatus } from '../types/domain';
import { LOCALES, OPTION_IDS } from '../types/domain';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

export function isOptionId(value: unknown): value is OptionId {
  return typeof value === 'string' && (OPTION_IDS as readonly string[]).includes(value);
}

const SESSION_STATUSES = ['in_progress', 'feedback', 'completed'] as const;

export function isSessionStatus(value: unknown): value is SessionStatus {
  return typeof value === 'string' && (SESSION_STATUSES as readonly string[]).includes(value);
}
