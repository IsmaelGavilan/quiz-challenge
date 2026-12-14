import type { Locale } from '../types/domain';
import { isLocale } from '../utils/guards';
import { STORAGE_KEYS, type KeyValueStore } from './storage';

export interface LocaleRepository {
  load(): Locale | null;
  save(locale: Locale): void;
}

export function createLocaleRepository(store: KeyValueStore): LocaleRepository {
  return {
    load() {
      const value = store.getItem(STORAGE_KEYS.locale);
      return isLocale(value) ? value : null;
    },
    save(locale) {
      store.setItem(STORAGE_KEYS.locale, locale);
    },
  };
}
