import type { Locale } from '../types/domain';
import { isMessageKey, translateMaybe } from '../i18n';
import { LANGUAGE_KEYS } from '../i18n/labels';
import { useAppState } from '../app/AppState';

export function useLabels() {
  const { t, activeLocale } = useAppState();

  return {
    t,
    activeLocale,
    departmentName: (id: string, fallback?: string) => {
      const key = `departments.${id}`;
      return isMessageKey(key) ? t(key) : (fallback ?? id);
    },
    categoryName: (id: string, fallback?: string) => {
      const key = `categories.${id}`;
      return isMessageKey(key) ? t(key) : (fallback ?? id);
    },
    difficultyName: (id: string) => translateMaybe(activeLocale, `difficulties.${id}`),
    languageName: (locale: Locale) => t(LANGUAGE_KEYS[locale]),
  };
}
