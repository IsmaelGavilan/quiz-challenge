/**
 * localStorage guarda el idioma elegido y la demostración local del panel.
 * La partida real, las respuestas y el tiempo oficial viven en PostgreSQL.
 * La cookie de sesión no contiene el código de recuperación.
 */

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const STORAGE_KEYS = {
  locale: 'quiz-challenge.locale',
  session: 'quiz-challenge.session.v1',
  questions: 'quiz-challenge.questions.v1',
  results: 'quiz-challenge.results.v1',
} as const;

export function createMemoryStore(): KeyValueStore {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

export function createBrowserStore(): KeyValueStore {
  if (typeof localStorage === 'undefined') {
    throw new Error('localStorage is not available');
  }
  return localStorage;
}

export function readJson(store: KeyValueStore, key: string): unknown {
  const raw = store.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}
