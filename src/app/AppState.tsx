import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { PlayerState, RegisterResponse } from '../../shared/contracts';
import { translate, type MessageKey } from '../i18n';
import { localeRepository } from '../services/browserLocale';
import type { Locale, OptionId } from '../types/domain';
import { ApiError, api } from '../services/api/client';

export type ActionResult =
  | { ok: true; player: PlayerState }
  | { ok: false; code: string; fields?: Record<string, string> };

interface AppStateValue {
  locale: Locale | null;
  activeLocale: Locale;
  setLocale: (locale: Locale) => void;
  localeLocked: boolean;
  t: (key: MessageKey, params?: Record<string, string | number>) => string;
  booting: boolean;
  connectionError: boolean;
  player: PlayerState | null;
  recoveryCode: string | null;
  refresh: () => Promise<void>;
  registerPlayer: (input: { email: string; departmentId: string; language: Locale }) => Promise<ActionResult>;
  recoverPlayer: (code: string) => Promise<ActionResult>;
  startPlayer: () => Promise<ActionResult>;
  answerPlayer: (questionId: string, optionId: OptionId) => Promise<ActionResult>;
  advancePlayer: () => Promise<ActionResult>;
  logoutPlayer: () => Promise<void>;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [preferredLocale, setPreferredLocale] = useState<Locale | null>(() => localeRepository.load());
  const [player, setPlayer] = useState<PlayerState | null>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [connectionError, setConnectionError] = useState(false);

  const locale = preferredLocale ?? player?.participant.language ?? null;
  const activeLocale: Locale = locale ?? 'es';
  const localeLocked = false;

  useEffect(() => {
    document.documentElement.lang = activeLocale;
  }, [activeLocale]);

  async function refresh() {
    try {
      const state = await api<PlayerState>('/api/v1/sessions/me');
      setPlayer(state);
      setConnectionError(false);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setPlayer(null);
        setConnectionError(false);
        return;
      }
      setConnectionError(true);
    } finally {
      setBooting(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function run(work: () => Promise<PlayerState>, rememberCode?: string): Promise<ActionResult> {
    try {
      const state = await work();
      setPlayer(state);
      setConnectionError(false);
      if (rememberCode) setRecoveryCode(rememberCode);
      return { ok: true, player: state };
    } catch (error) {
      if (error instanceof ApiError && error.code === 'CONNECTION') setConnectionError(true);
      if (error instanceof ApiError) return { ok: false, code: error.code, fields: error.fields };
      return { ok: false, code: 'INTERNAL' };
    }
  }

  const value = useMemo<AppStateValue>(
    () => ({
      locale,
      activeLocale,
      localeLocked,
      setLocale: (next) => {
        setPreferredLocale(next);
        localeRepository.save(next);
      },
      t: (key, params) => translate(activeLocale, key, params),
      booting,
      connectionError,
      player,
      recoveryCode,
      refresh,
      registerPlayer: async (input) => {
        try {
          const registered = await api<RegisterResponse>('/api/v1/participants/register', {
            method: 'POST',
            body: input,
          });
          const { recoveryCode: code, ...state } = registered;
          setPlayer(state);
          setRecoveryCode(code);
          setConnectionError(false);
          return { ok: true, player: state };
        } catch (error) {
          if (error instanceof ApiError && error.code === 'CONNECTION') setConnectionError(true);
          if (error instanceof ApiError) return { ok: false, code: error.code, fields: error.fields };
          return { ok: false, code: 'INTERNAL' };
        }
      },
      recoverPlayer: (code) =>
        run(() => api<PlayerState>('/api/v1/sessions/recover', { method: 'POST', body: { code } }), code.trim()),
      startPlayer: () => run(() => api<PlayerState>('/api/v1/game/start', { method: 'POST', body: {} })),
      answerPlayer: (questionId, optionId) =>
        run(() => api<PlayerState>('/api/v1/game/answer', { method: 'POST', body: { questionId, optionId } })),
      advancePlayer: () => run(() => api<PlayerState>('/api/v1/game/advance', { method: 'POST', body: {} })),
      logoutPlayer: async () => {
        try {
          await api<void>('/api/v1/sessions/logout', { method: 'POST', body: {} });
          setPlayer(null);
          setRecoveryCode(null);
          setConnectionError(false);
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            setPlayer(null);
            setRecoveryCode(null);
            return;
          }
          setConnectionError(true);
        }
      },
    }),
    [activeLocale, booting, connectionError, locale, localeLocked, player, recoveryCode],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const value = useContext(AppStateContext);
  if (!value) throw new Error('useAppState must be used within AppStateProvider');
  return value;
}
