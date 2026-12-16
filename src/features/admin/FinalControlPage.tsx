import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FINAL_QUESTION_TIME_MS, type FinalAdminView } from '../../../shared/final';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { ApiError, api } from '../../services/api/client';
import { FinalRankingList } from '../final/FinalStage';
import { useFinalChannel } from '../final/useFinalChannel';

export function FinalControlPage() {
  const { t } = useAppState();
  const channel = useFinalChannel(false);
  const [view, setView] = useState<FinalAdminView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const pull = () => {
      void api<FinalAdminView>('/api/v1/admin/final/control')
        .then((value) => {
          if (!cancelled) setView(value);
        })
        .catch((reason: unknown) => {
          if (!cancelled) setError(reason instanceof ApiError ? reason.code : 'CONNECTION');
        });
    };
    pull();
    const id = window.setInterval(pull, 1000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [channel.snapshot?.version]);

  async function run(path: string, body?: unknown, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setPending(true);
    setError(null);
    try {
      setView(await api<FinalAdminView>(path, { method: 'POST', body: body ?? {} }));
    } catch (reason: unknown) {
      setError(reason instanceof ApiError ? reason.code : 'CONNECTION');
    } finally {
      setPending(false);
    }
  }

  const snapshot = view?.snapshot;
  const liveQuestion = channel.snapshot?.question ?? snapshot?.question ?? null;

  return (
    <div className="grid gap-5">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-extrabold">{t('admin.nav.finalControl')}</h1>
          <Link to="/ranking-final" className="inline-flex min-h-12 items-center rounded-2xl border border-white/15 px-4 font-semibold text-violet-200 hover:bg-white/10">
            {t('final.openRanking')}
          </Link>
        </div>
        <p className="mt-2 max-w-3xl text-sm text-slate-300">{t('admin.final.scoreRule')}</p>
        <p className="mt-1 max-w-3xl text-sm text-slate-300">{t('admin.final.lateRule')}</p>
        <p className="mt-1 max-w-3xl text-sm text-slate-300">{t('admin.final.offlineStart')}</p>
      </header>
      {error ? <p className="text-rose-200">{error}</p> : null}
      <p data-testid="final-admin-status" className="text-xl font-bold">{snapshot?.status ?? '…'}</p>
      <section className="grid gap-3 sm:grid-cols-2">
        <article className="rounded-2xl border border-white/10 p-4">
          <h2 className="font-bold">{t('admin.final.connected')}</h2>
          <p>{view?.connectedNicknames.join(', ') || '—'}</p>
        </article>
        <article className="rounded-2xl border border-white/10 p-4">
          <h2 className="font-bold">{t('admin.final.disconnected')}</h2>
          <p>{view?.disconnectedNicknames.join(', ') || '—'}</p>
        </article>
      </section>
      {liveQuestion ? (
        <p>
          {t('final.question', { current: liveQuestion.position, total: liveQuestion.total })} · {t('admin.final.received')} {liveQuestion.answersReceived}/{liveQuestion.answersExpected} · {t('admin.final.pending')} {view?.pendingAnswers ?? 0}
          {channel.snapshot?.status === 'QUESTION_ACTIVE' ? ` · ${Math.ceil(channel.remainingMs / 1000)}s` : ''}
        </p>
      ) : null}
      <p className="max-w-3xl text-sm text-slate-300">{t('admin.final.time')}</p>
      <div className="flex flex-wrap items-end gap-3">
        <Button disabled={pending || !view?.controls.prepare} onClick={() => void run('/api/v1/admin/final/prepare', { questionTimeSeconds: FINAL_QUESTION_TIME_MS / 1000 })}>{t('admin.final.prepare')}</Button>
        <Button disabled={pending || !view?.controls.start} onClick={() => void run('/api/v1/admin/final/start', {}, t('admin.final.confirmStart'))}>{t('admin.final.start')}</Button>
        <Button disabled={pending || !view?.controls.showResults} variant="secondary" onClick={() => void run('/api/v1/admin/final/results', {})}>{t('admin.final.results')}</Button>
        <Button disabled={pending || !view?.controls.next} variant="secondary" onClick={() => void run('/api/v1/admin/final/next', {})}>{t('admin.final.next')}</Button>
        <Button disabled={pending || !view?.controls.finish} variant="danger" onClick={() => void run('/api/v1/admin/final/finish', {}, t('admin.final.confirmFinish'))}>{t('admin.final.finish')}</Button>
        <Button disabled={pending || !view} variant="danger" data-testid="reset-final" onClick={() => void run(`/api/v1/admin/events/${view?.snapshot.eventId}/reset-final`, {}, t('admin.events.resetFinalConfirm'))}>{t('admin.events.resetFinal')}</Button>
      </div>
      <p className="max-w-3xl text-sm text-slate-300">{t('admin.events.resetFinalNote')}</p>
      {snapshot?.ranking ? <FinalRankingList rows={snapshot.ranking} /> : null}
      {snapshot?.outcome ? (
        <p data-testid="final-outcome" className="text-2xl font-extrabold">
          {snapshot.outcome.kind === 'winner' ? `${t('final.winner')}: ${snapshot.outcome.nickname}` : `${t('final.tie')}: ${snapshot.outcome.nicknames.join(', ')}`}
        </p>
      ) : null}
    </div>
  );
}
