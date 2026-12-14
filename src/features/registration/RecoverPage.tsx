import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { fieldClass } from '../../components/fieldClass';
import { LoadingScreen } from '../../components/LoadingScreen';
import { Logo } from '../../components/Logo';
import { Screen } from '../../components/Screen';

export function RecoverPage() {
  const navigate = useNavigate();
  const { booting, t, recoverPlayer } = useAppState();
  const [code, setCode] = useState('');
  const [error, setError] = useState<'invalid' | 'limited' | 'connection' | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (booting) return <LoadingScreen label={t('common.loading')} />;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    if (!code.trim()) {
      setError('invalid');
      return;
    }
    setSubmitting(true);
    const result = await recoverPlayer(code);
    setSubmitting(false);
    if (!result.ok) {
      if (result.code === 'RATE_LIMITED') setError('limited');
      else if (result.code === 'CONNECTION') setError('connection');
      else setError('invalid');
      return;
    }
    if (result.player.session.status === 'COMPLETED') navigate('/results');
    else if (result.player.session.status === 'IN_PROGRESS') navigate('/play');
    else navigate('/code');
  }

  return (
    <Screen>
      <div className="flex items-center gap-3">
        <Logo size={42} />
        <p className="text-xl font-extrabold tracking-tight">Quiz Challenge</p>
      </div>
      <Card className="mt-8">
        <h1 className="text-3xl font-extrabold tracking-tight">{t('recover.title')}</h1>
        <p className="mt-2 text-slate-300">{t('recover.subtitle')}</p>
        <form className="mt-6 grid gap-5" onSubmit={(event) => void onSubmit(event)} noValidate>
          <div>
            <label htmlFor="recovery-code" className="mb-2 block text-sm font-semibold text-slate-200">
              {t('recover.code')}
            </label>
            <input
              id="recovery-code"
              name="recovery-code"
              value={code}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder={t('recover.placeholder')}
              aria-invalid={error !== null}
              className={`${fieldClass} text-center text-lg font-bold tracking-[0.08em] uppercase`}
              onChange={(event) => {
                setCode(event.target.value);
                setError(null);
              }}
            />
            {error ? (
              <p role="alert" className="mt-2 text-sm text-rose-200">
                {error === 'limited' ? t('recover.rateLimited') : error === 'connection' ? t('common.connectionError') : t('recover.invalid')}
              </p>
            ) : null}
          </div>
          <Button type="submit" fullWidth disabled={submitting}>
            {submitting ? t('common.working') : t('recover.submit')}
          </Button>
          <Button type="button" variant="secondary" fullWidth onClick={() => navigate('/')}>
            {t('common.back')}
          </Button>
        </form>
      </Card>
    </Screen>
  );
}
