import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import type { FinalPlayerView } from '../../../shared/final';
import { api } from '../../services/api/client';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { LoadingScreen } from '../../components/LoadingScreen';
import { Logo } from '../../components/Logo';
import { Screen } from '../../components/Screen';
import { useLabels } from '../../hooks/useLabels';
import { formatDuration } from '../../utils/timer';

export function ResultsPage() {
  const { player, booting, connectionError, refresh, t } = useAppState();
  const { departmentName } = useLabels();

  if (booting) return <LoadingScreen label={t('common.loading')} />;
  if (connectionError && !player) {
    return (
      <LoadingScreen
        label={t('common.connectionError')}
        action={<Button fullWidth onClick={() => void refresh()}>{t('common.retry')}</Button>}
      />
    );
  }
  if (!player) return <Navigate to="/" replace />;
  if (!player.result) {
    return <Navigate to={player.session.status === 'REGISTERED' ? '/code' : '/play'} replace />;
  }

  const score = player.result;
  const finalGate = useFinalGate();

  return (
    <Screen>
      <div className="flex flex-1 flex-col justify-center py-4">
        <div className="rise-in">
          <div className="mb-6 flex items-center gap-3">
            <Logo size={42} />
            <p className="text-xl font-extrabold">Quiz Challenge</p>
          </div>
          <Card className="text-center">
            <p className="text-xs font-semibold tracking-[0.22em] text-emerald-200 uppercase">
              {t('results.completed')}
            </p>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
              {t('results.congrats', { nickname: player.participant.nickname })}
            </h1>
            <p className="mt-2 text-slate-300">{departmentName(player.participant.departmentId, player.participant.departmentName)}</p>

            <div className="relative mx-auto mt-6 grid h-36 w-36 place-items-center">
              <ScoreRing percent={score.accuracyPercent} />
              <p className="absolute text-4xl font-extrabold tabular-nums">{score.accuracyPercent}%</p>
            </div>

            <dl className="mt-6 grid grid-cols-2 gap-3 text-left">
              <Stat label={t('results.correct')} value={`${score.correctAnswers}/${score.totalQuestions}`} />
              <Stat label={t('results.incorrect')} value={String(score.incorrectAnswers)} />
              <Stat label={t('results.accuracy')} value={`${score.accuracyPercent}%`} />
              <Stat label={t('results.time')} value={formatDuration(score.durationMs)} />
            </dl>

            <p className="mt-6 text-sm leading-relaxed text-slate-300">{t('results.positionNote')}</p>
            <p className="mt-3 text-sm text-slate-400">{t('results.closeHint')}</p>
            {finalGate?.eligible ? (
              <Link className="mt-4 inline-flex font-bold text-violet-200" to="/final">{t('final.enter')}</Link>
            ) : finalGate?.reason === 'NOT_SELECTED' ? (
              <p className="mt-4 text-sm text-slate-300">{t('final.notSelected')} <Link className="font-bold text-violet-200" to="/ranking">{t('final.rankingLink')}</Link></p>
            ) : null}
          </Card>
        </div>
      </div>
    </Screen>
  );
}

function useFinalGate(): FinalPlayerView | null {
  const [view, setView] = useState<FinalPlayerView | null>(null);
  useEffect(() => {
    let cancelled = false;
    void api<FinalPlayerView>('/api/v1/final/me')
      .then((value) => {
        if (!cancelled) setView(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return view;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <dt className="text-xs font-semibold tracking-wide text-slate-400 uppercase">{label}</dt>
      <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

function ScoreRing({ percent }: { percent: number }) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, percent)) / 100) * circumference;
  return (
    <svg viewBox="0 0 140 140" className="h-36 w-36" aria-hidden="true">
      <circle cx="70" cy="70" r={radius} stroke="rgba(255,255,255,0.08)" strokeWidth="10" fill="none" />
      <circle
        cx="70"
        cy="70"
        r={radius}
        stroke="#a78bfa"
        strokeWidth="10"
        fill="none"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform="rotate(-90 70 70)"
      />
    </svg>
  );
}
