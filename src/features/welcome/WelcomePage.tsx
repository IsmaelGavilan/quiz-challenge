import { useNavigate } from 'react-router-dom';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { LanguageSelector } from '../../components/LanguageSelector';
import { Logo } from '../../components/Logo';
import { Screen } from '../../components/Screen';
import { LoadingScreen } from '../../components/LoadingScreen';

export function WelcomePage() {
  const navigate = useNavigate();
  const { locale, setLocale, localeLocked, player, booting, connectionError, refresh, t } = useAppState();

  if (booting) return <LoadingScreen label={locale ? t('common.loading') : '…'} />;

  const destination = !player
    ? '/register'
    : player.session.status === 'REGISTERED'
      ? '/code'
      : player.session.status === 'COMPLETED'
        ? '/results'
        : '/play';
  const continueLabel = !player
    ? t('welcome.continue')
    : player.session.status === 'COMPLETED'
      ? t('welcome.viewResults')
      : player.session.status === 'IN_PROGRESS'
        ? t('welcome.continueGame')
        : t('welcome.continue');

  return (
    <Screen>
      <div className="flex flex-1 flex-col justify-center py-6">
        <div className="rise-in">
          <div className="mb-8 text-center">
            <div className="relative mx-auto w-fit">
              <div className="absolute inset-2 -z-10 rounded-full bg-violet-500/40 blur-2xl" />
              <Logo size={96} />
            </div>
            {locale ? (
              <p className="mt-6 text-xs font-semibold tracking-[0.28em] text-blue-200/80 uppercase">
                {t('admin.competition.qualifying')}
              </p>
            ) : null}
            <h1 className="mt-3 text-5xl font-extrabold tracking-tight text-white">Quiz Challenge</h1>
            <p className="mx-auto mt-4 max-w-sm text-lg leading-relaxed text-slate-300">
              {locale
                ? t('welcome.subtitle')
                : 'Elige tu idioma · Tria el teu idioma · Choose your language'}
            </p>
          </div>

          <Card>
            {connectionError ? (
              <div className="mb-5" role="alert">
                <p className="text-sm leading-relaxed text-rose-100">{t('common.connectionError')}</p>
                <Button className="mt-3" variant="secondary" fullWidth onClick={() => void refresh()}>
                  {t('common.retry')}
                </Button>
              </div>
            ) : null}
            <LanguageSelector
              value={locale}
              onChange={setLocale}
              locked={localeLocked}
              label={locale ? t('welcome.languageLabel') : 'Español, Català, English'}
            />
            {localeLocked ? <p className="mt-4 text-sm leading-relaxed text-slate-400">{t('welcome.lockedLanguage')}</p> : null}
            <Button className="mt-6" fullWidth disabled={!locale || connectionError} onClick={() => navigate(destination)}>
              {locale ? continueLabel : 'Continuar'}
            </Button>
            <Button className="mt-3" variant="secondary" fullWidth onClick={() => navigate('/recover')}>
              {locale ? t('welcome.recover') : 'Recuperar partida'}
            </Button>
          </Card>
        </div>
      </div>
    </Screen>
  );
}
