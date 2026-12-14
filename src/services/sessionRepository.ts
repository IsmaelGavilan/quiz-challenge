import type { GameSession } from '../types/domain';
import { parseSession } from '../utils/session';
import { STORAGE_KEYS, readJson, type KeyValueStore } from './storage';

export interface SessionRepository {
  load(): GameSession | null;
  save(session: GameSession): void;
  clear(): void;
}

export function createSessionRepository(store: KeyValueStore): SessionRepository {
  return {
    load() {
      return parseSession(readJson(store, STORAGE_KEYS.session));
    },
    save(session) {
      store.setItem(STORAGE_KEYS.session, JSON.stringify(session));
    },
    clear() {
      store.removeItem(STORAGE_KEYS.session);
    },
  };
}
