import type { GameResult } from '../types/domain';
import { STORAGE_KEYS, readJson, type KeyValueStore } from './storage';

export interface ResultRepository {
  list(): GameResult[];
  save(result: GameResult): void;
  clear(): void;
}

function isGameResult(value: unknown): value is GameResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as GameResult;
  return (
    typeof result.sessionId === 'string' &&
    typeof result.nickname === 'string' &&
    typeof result.departmentId === 'string' &&
    typeof result.correctCount === 'number' &&
    typeof result.incorrectCount === 'number' &&
    typeof result.totalQuestions === 'number' &&
    typeof result.accuracyPercent === 'number' &&
    typeof result.elapsedMs === 'number' &&
    typeof result.finishedAt === 'string' &&
    result.stage === 'qualifying'
  );
}

export function createResultRepository(store: KeyValueStore): ResultRepository {
  return {
    list() {
      const stored = readJson(store, STORAGE_KEYS.results);
      if (!Array.isArray(stored)) return [];
      return stored.filter((item) => isGameResult(item));
    },
    save(result) {
      const current = this.list().filter((item) => item.sessionId !== result.sessionId);
      store.setItem(STORAGE_KEYS.results, JSON.stringify([...current, result]));
    },
    clear() {
      store.removeItem(STORAGE_KEYS.results);
    },
  };
}
