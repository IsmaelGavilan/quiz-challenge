import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { LoadingScreen } from '../../components/LoadingScreen';
import { Logo } from '../../components/Logo';
import { ProgressBar } from '../../components/ProgressBar';
import { Screen } from '../../components/Screen';
import { TimerDisplay } from '../../components/TimerDisplay';
import { useElapsedTime } from '../../hooks/useElapsedTime';
import { useLabels } from '../../hooks/useLabels';
import type { OptionId } from '../../types/domain';
import { AnswerButton, answerTone } from './AnswerButton';

export function QuizPage() {
  const navigate = useNavigate();
  const { player, booting, connectionError, refresh, t, answerPlayer, advancePlayer } = useAppState();
  const { categoryName } = useLabels();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const startedAt = player?.session.startedAt ?? null;
  const finishedAt = player?.session.finishedAt ?? null;
  const liveElapsed = useElapsedTime(startedAt, finishedAt, player?.session.serverNow ?? null);
  const elapsedMs = player?.result && finishedAt ? player.result.durationMs : liveElapsed;
  const question = player?.question ?? null;
  const revealed = player?.revealed ?? null;

  useEffect(() => {
    if (!question) return;
    if (!revealed) headingRef.current?.focus();
    if (revealed) nextRef.current?.focus();
  }, [question, revealed]);

  useEffect(() => {
    if (!player || !question || revealed || pending) return undefined;
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || !question) return;
      const index = Number(event.key) - 1;
      const option = question.options[index];
      if (!option) return;
      event.preventDefault();
      void choose(option.id);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [player, question, revealed, pending]);

  if (booting) return <LoadingScreen label={t('common.loading')} />;
  if (connectionError && !player) {
    return (
      <LoadingScreen
        label={t('common.connectionError')}
        action={<Button fullWidth onClick={() => void refresh()}>{t('common.retry')}</Button>}
      />
    );
  }
  if (!player) return <Navigate to="/register" replace />;
  if (player.session.status === 'REGISTERED') return <Navigate to="/code" replace />;
  if (player.session.status === 'COMPLETED' && !revealed) return <Navigate to="/results" replace />;
  if (!question) {
    return (
      <LoadingScreen
        label={t('common.connectionError')}
        action={<Button fullWidth onClick={() => void refresh()}>{t('common.retry')}</Button>}
      />
    );
  }

  const total = player.session.totalQuestions;
  const current = player.session.currentQuestionIndex + 1;
  const isLast = player.session.currentQuestionIndex >= total - 1;
  const locked = pending || revealed?.isCorrect === true;

  async function choose(optionId: OptionId) {
    if (!question || pending || revealed?.isCorrect) return;
    setPending(true);
    setActionError(null);
    const result = await answerPlayer(question.id, optionId);
    setPending(false);
    if (!result.ok) {
      setActionError(result.code === 'QUALIFYING_CLOSED' ? t('game.qualifyingClosed') : t('game.answerRejected'));
    }
  }

  async function goNext() {
    if (!player || pending) return;
    if (isLast || player.session.status === 'COMPLETED') {
      navigate('/results');
      return;
    }
    setPending(true);
    setActionError(null);
    const result = await advancePlayer();
    setPending(false);
    if (!result.ok) {
      setActionError(result.code === 'QUALIFYING_CLOSED' ? t('game.qualifyingClosed') : t('game.answerRejected'));
    }
  }

  return (
    <Screen wide>
      <header className="mb-4 grid grid-cols-[1fr_auto] items-center gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Logo size={40} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-300">quizmab</p>
            <p className="truncate text-lg font-bold">{player.participant.nickname}</p>
          </div>
        </div>
        <TimerDisplay
          elapsedMs={elapsedMs}
          frozen={Boolean(finishedAt)}
          label={finishedAt ? t('quiz.finalTime') : t('quiz.timerLabel')}
        />
      </header>

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-300">
          <p aria-live="polite">{t('quiz.progressAria', { current, total })}</p>
          <p>
            {t('quiz.correctLabel')}: <span className="font-bold text-white tabular-nums">{player.session.correctCount}</span>
          </p>
        </div>

        <div key={question.id} className="rise-in">
          <p className="text-xs font-semibold tracking-[0.16em] text-violet-200 uppercase">
            {categoryName(question.category)}
          </p>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="mt-3 text-2xl leading-snug font-bold break-words text-white sm:text-3xl"
          >
            {question.prompt}
          </h1>

          <div className="mt-6 grid gap-3" role="group" aria-label={t('quiz.answersLabel')}>
            {question.options.map((option, index) => (
              <AnswerButton
                key={option.id}
                index={index}
                text={option.text}
                disabled={locked}
                tone={answerTone(option.id, revealed?.correctOptionId ?? 'a', revealed?.selectedOptionId ?? null)}
                onSelect={() => void choose(option.id)}
              />
            ))}
          </div>
        </div>

        <div className="mt-6 grid gap-4">
          <div className="min-h-8" role="status" aria-live="polite">
            {revealed ? (
              <p className={`text-lg font-bold ${revealed.isCorrect ? 'text-emerald-200' : 'text-rose-200'}`}>
                {revealed.isCorrect ? t('quiz.correct') : t('quiz.incorrect')}
              </p>
            ) : null}
            {revealed && !revealed.isCorrect ? <p className="text-sm text-slate-300">{t('quiz.tryAgain')}</p> : null}
            {actionError ? <p className="text-sm text-rose-200">{actionError}</p> : null}
          </div>
          <ProgressBar value={player.session.answeredCount} max={total} label={t('quiz.answersLabel')} />
          {revealed ? (
            <Button ref={nextRef} fullWidth disabled={pending} onClick={() => void goNext()}>
              {isLast ? t('quiz.seeResults') : t('quiz.next')}
            </Button>
          ) : null}
        </div>
      </Card>
    </Screen>
  );
}
