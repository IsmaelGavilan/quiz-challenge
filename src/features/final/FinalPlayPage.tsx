import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { FinalOptionId, FinalPlayerView } from '../../../shared/final';
import { useAppState } from '../../app/AppState';
import { LoadingScreen } from '../../components/LoadingScreen';
import { Screen } from '../../components/Screen';
import { ApiError, api } from '../../services/api/client';
import { cx } from '../../utils/cx';
import { FinalRankingList, questionCopy } from './FinalStage';
import { useFinalChannel } from './useFinalChannel';

const REASONS = {
  QUALIFYING_INCOMPLETE: 'final.incomplete',
  NOT_SELECTED: 'final.notSelected',
  NOT_CONFIRMED: 'final.notConfirmed',
} as const;

export function FinalPlayPage() {
  const { t, locale } = useAppState();
  const channel = useFinalChannel(true);
  const [view, setView] = useState<FinalPlayerView | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void api<FinalPlayerView>('/api/v1/final/me')
      .then((value) => {
        if (!cancelled) setView(value);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof ApiError ? reason.code : 'CONNECTION');
      });
    return () => {
      cancelled = true;
    };
  }, [channel.snapshot?.version, channel.snapshot?.instanceId, channel.snapshot?.status]);

  if (!view && !error) return <LoadingScreen label={t('common.loading')} />;
  if (error === 'UNAUTHENTICATED') {
    return (
      <Screen>
        <div className="mx-auto flex max-w-lg flex-1 flex-col justify-center gap-4 py-8">
          <h1 className="text-3xl font-extrabold">{t('final.needCode')}</h1>
          <p className="text-slate-300">{t('final.needCodeBody')}</p>
          <Link className="font-semibold text-violet-200" to="/recover">{t('final.useCode')}</Link>
        </div>
      </Screen>
    );
  }
  if (!view || !view.eligible || !view.snapshot) {
    const reason = view?.reason ? t(REASONS[view.reason]) : t('final.notConfirmed');
    return (
      <Screen>
        <div className="mx-auto flex max-w-lg flex-1 flex-col justify-center gap-4 py-8">
          <h1 className="text-3xl font-extrabold">{reason}</h1>
          <Link className="font-semibold text-violet-200" to="/ranking">{t('final.rankingLink')}</Link>
        </div>
      </Screen>
    );
  }

  const player = view;
  const snapshot = channel.snapshot ?? player.snapshot;
  if (!snapshot) return <LoadingScreen label={t('common.loading')} />;
  const question = snapshot.question;
  const copy = question ? questionCopy(question, locale ?? 'es') : null;
  const closed = Boolean(question?.closedAt);
  const timeUp = snapshot.status === 'QUESTION_ACTIVE' && channel.remainingMs <= 0;
  const seconds = Math.ceil(channel.remainingMs / 1000);

  async function choose(optionId: FinalOptionId) {
    if (!question || player.registeredAnswer || pending || closed || timeUp) return;
    setPending(true);
    setError(null);
    try {
      const next = await api<FinalPlayerView>('/api/v1/final/answer', {
        method: 'POST',
        body: { finalQuestionId: question.id, optionId },
      });
      setView(next);
    } catch (reason: unknown) {
      setError(reason instanceof ApiError ? reason.code : 'CONNECTION');
    } finally {
      setPending(false);
    }
  }

  return (
    <Screen>
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 py-6">
        <header>
          <p className="text-xs font-bold tracking-[0.2em] text-violet-200 uppercase">{t('final.liveTitle')}</p>
          <h1 className="mt-2 text-3xl font-extrabold" data-testid="final-status">{snapshot.status === 'COUNTDOWN' ? (channel.countdown ?? '3') : t('final.congrats')}</h1>
          <p className="mt-2 text-sm text-slate-300">{t('admin.final.lateRule')}</p>
          <p className="mt-1 text-sm text-slate-300">{t('admin.final.scoreRule')}</p>
        </header>

        {(snapshot.status === 'READY' || snapshot.status === 'WAITING' || snapshot.status === 'NOT_READY') ? (
          <p className="text-xl font-semibold" data-testid="final-lobby">{t('final.lobby')}</p>
        ) : null}

        {snapshot.status === 'COUNTDOWN' ? (
          <p data-testid="final-countdown" className="text-center text-8xl font-extrabold motion-safe:transition-transform">{channel.countdown ?? 'GO'}</p>
        ) : null}

        {question && copy ? (
          <section className="grid gap-4">
            <div className="flex items-center justify-between gap-3">
              <p className="font-bold">{t('final.question', { current: question.position, total: question.total })}</p>
              {snapshot.status === 'QUESTION_ACTIVE' ? <p className="text-3xl font-extrabold tabular-nums" data-testid="final-timer">{seconds}</p> : null}
            </div>
            <h2 data-testid="final-prompt" className="text-2xl font-extrabold">{copy.text}</h2>
            <div className="grid gap-3" role="group" aria-label={t('final.question', { current: question.position, total: question.total })}>
              {copy.options.map((option) => {
                const selected = view.yourOptionId === option.id;
                const correct = closed && question.correctOptionId === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    data-testid="final-option"
                    disabled={pending || view.registeredAnswer || closed || timeUp || snapshot.status !== 'QUESTION_ACTIVE'}
                    onClick={() => void choose(option.id)}
                    className={cx(
                      'min-h-16 rounded-2xl border px-4 text-left text-lg font-bold',
                      correct ? 'border-emerald-300/50 bg-emerald-400/15' : selected ? 'border-violet-300/50 bg-violet-400/15' : 'border-white/10 bg-white/5',
                    )}
                  >
                    {option.text}
                  </button>
                );
              })}
            </div>
            {view.registeredAnswer && !closed ? <p data-testid="final-registered">{t('final.registered')}</p> : null}
            {closed ? (
              <p data-testid="final-reveal">
                {view.registeredAnswer ? (view.yourCorrect ? t('final.correct') : t('final.incorrect')) : t('final.missed')}
              </p>
            ) : null}
          </section>
        ) : null}

        <p data-testid="final-score">{t('final.score')}: {view.scoreCorrect}</p>
        {error ? <p className="text-rose-200">{error}</p> : null}
        {snapshot.outcome ? (
          <p data-testid="final-outcome" className="text-2xl font-extrabold">
            {snapshot.outcome.kind === 'winner' ? `${t('final.winner')}: ${snapshot.outcome.nickname}` : `${t('final.tie')}: ${snapshot.outcome.nicknames.join(', ')}`}
          </p>
        ) : null}
        {snapshot.ranking && snapshot.status !== 'QUESTION_ACTIVE' ? (
          <section>
            <h2 className="mb-2 text-xl font-bold">{t('final.ranking')}</h2>
            <FinalRankingList rows={snapshot.ranking} />
          </section>
        ) : null}
      </div>
    </Screen>
  );
}
