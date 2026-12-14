import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { CircleCheck } from 'lucide-react';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { LoadingScreen } from '../../components/LoadingScreen';
import { Logo } from '../../components/Logo';
import { Screen } from '../../components/Screen';

export function RecoveryCodePage() {
  const navigate = useNavigate();
  const { player, booting, recoveryCode, t, startPlayer } = useAppState();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<'questions' | 'closed' | 'connection' | null>(null);

  if (booting) return <LoadingScreen label={t('common.loading')} />;
  if (!player) return <Navigate to="/register" replace />;
  if (player.session.status === 'IN_PROGRESS') return <Navigate to="/play" replace />;
  if (player.session.status === 'COMPLETED') return <Navigate to="/results" replace />;

  async function copyCode() {
    if (!recoveryCode) return;
    try {
      await navigator.clipboard.writeText(recoveryCode);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
  }

  async function start() {
    if (starting) return;
    setStarting(true);
    setStartError(null);
    const result = await startPlayer();
    setStarting(false);
    if (result.ok) {
      navigate('/play');
      return;
    }
    if (result.code === 'NOT_ENOUGH_QUESTIONS') setStartError('questions');
    else if (result.code === 'QUALIFYING_CLOSED' || result.code === 'REGISTRATION_CLOSED') setStartError('closed');
    else setStartError('connection');
  }

  return (
    <Screen>
      <div className="flex items-center gap-3">
        <Logo size={42} />
        <p className="text-xl font-extrabold tracking-tight">Quiz Challenge</p>
      </div>
      <Card className="mt-8 text-center">
        <CircleCheck className="mx-auto text-emerald-300" size={48} aria-hidden="true" />
        <p className="mt-4 text-xs font-semibold tracking-[0.22em] text-emerald-200 uppercase">{t('code.title')}</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight">
          {t('code.welcome', { nickname: player.participant.nickname })}
        </h1>
        <p data-testid="player-nickname" className="mt-2 text-lg font-bold">{player.participant.nickname}</p>
        <p className="text-sm text-slate-300">{t('code.assigned')}</p>
        {recoveryCode ? (
          <>
            <p className="mt-4 text-base leading-relaxed text-slate-300">{t('code.body')}</p>
            <p
              data-testid="recovery-code"
              className="mt-5 rounded-2xl border border-white/15 bg-black/25 px-4 py-5 text-2xl font-extrabold tracking-[0.14em] break-all text-white select-all sm:text-3xl"
            >
              {recoveryCode}
            </p>
            <Button className="mt-4" variant="secondary" fullWidth onClick={() => void copyCode()}>
              {copyState === 'copied' ? t('code.copied') : t('code.copy')}
            </Button>
            {copyState === 'error' ? (
              <p role="alert" className="mt-2 text-sm text-rose-200">
                {t('code.copyError')}
              </p>
            ) : null}
          </>
        ) : (
          <p className="mt-4 text-base leading-relaxed text-slate-300">{t('code.hidden')}</p>
        )}
        <p className="mt-4 text-sm leading-relaxed text-slate-400">{t('code.waiting')}</p>
        {startError ? (
          <p role="alert" className="mt-4 text-sm text-rose-200">
            {startError === 'questions' ? t('code.notEnough') : startError === 'closed' ? t('code.closed') : t('common.connectionError')}
          </p>
        ) : null}
        <Button className="mt-6" fullWidth disabled={starting} onClick={() => void start()}>
          {starting ? t('common.working') : t('code.start')}
        </Button>
      </Card>
    </Screen>
  );
}
