import type { Locale } from '../types/domain';
import { ca } from './ca';
import { en } from './en';
import { es, type MessageKey } from './es';

export type { MessageKey };

const DICTIONARIES: Record<Locale, Record<MessageKey, string>> = { es, ca, en };

export function isMessageKey(value: string): value is MessageKey {
  return Object.prototype.hasOwnProperty.call(es, value);
}

export function translate(
  locale: Locale,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const template = DICTIONARIES[locale][key] ?? es[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) => {
    const value = params[token];
    return value === undefined ? `{${token}}` : String(value);
  });
}

export function translateMaybe(
  locale: Locale,
  key: string,
  params?: Record<string, string | number>,
): string {
  return isMessageKey(key) ? translate(locale, key, params) : key;
}
