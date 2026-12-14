import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { fieldClass } from '../../components/fieldClass';
import { LoadingScreen } from '../../components/LoadingScreen';
import { Logo } from '../../components/Logo';
import { Screen } from '../../components/Screen';
import { useLabels } from '../../hooks/useLabels';
import { api } from '../../services/api/client';
import type { DepartmentDto } from '../../../shared/contracts';
import { participantEmailError } from '../../../shared/email';
import { cx } from '../../utils/cx';

export function RegistrationPage() {
  const navigate = useNavigate();
  const { locale, player, booting, t, registerPlayer } = useAppState();
  const { departmentName } = useLabels();
  const [email, setEmail] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [emailError, setEmailError] = useState<'invalid' | 'taken' | null>(null);
  const [departmentError, setDepartmentError] = useState(false);
  const [formError, setFormError] = useState<'closed' | 'connection' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [departments, setDepartments] = useState<DepartmentDto[] | null>(null);
  const [departmentsFailed, setDepartmentsFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api<DepartmentDto[]>('/api/v1/departments')
      .then((list) => {
        if (!cancelled) setDepartments(list);
      })
      .catch(() => {
        if (!cancelled) setDepartmentsFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (booting) return <LoadingScreen label={t('common.loading')} />;
  if (!locale) return <Navigate to="/" replace />;
  if (player?.session.status === 'REGISTERED') return <Navigate to="/code" replace />;
  if (player?.session.status === 'IN_PROGRESS') {
    return (
      <Screen>
        <PlayerHeading />
        <Card className="mt-8">
          <h1 className="text-3xl font-extrabold tracking-tight">{t('register.resumeTitle')}</h1>
          <p className="mt-3 text-base leading-relaxed text-slate-300">
            {t('register.resumeBody', { nickname: player.participant.nickname })}
          </p>
          <Button className="mt-6" fullWidth onClick={() => navigate('/play')}>
            {t('register.resumeAction')}
          </Button>
        </Card>
      </Screen>
    );
  }
  if (player?.session.status === 'COMPLETED') {
    return (
      <Screen>
        <PlayerHeading />
        <Card className="mt-8">
          <h1 className="text-3xl font-extrabold tracking-tight">{t('register.completedTitle')}</h1>
          <p className="mt-3 text-base leading-relaxed text-slate-300">
            {t('register.completedBody', { nickname: player.participant.nickname })}
          </p>
          <Button className="mt-6" fullWidth onClick={() => navigate('/results')}>
            {t('register.viewResults')}
          </Button>
        </Card>
      </Screen>
    );
  }

  const visibleDepartments = departments ?? [];

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!locale || submitting) return;
    setEmailError(null);
    setDepartmentError(false);
    setFormError(null);
    const invalidEmail = participantEmailError(email) !== null;
    const missingDepartment = departmentId.length === 0;
    if (invalidEmail) setEmailError('invalid');
    if (missingDepartment) setDepartmentError(true);
    if (invalidEmail || missingDepartment) return;

    setSubmitting(true);
    const result = await registerPlayer({ email: email.trim(), departmentId, language: locale });
    setSubmitting(false);
    if (result.ok) {
      navigate('/code');
      return;
    }
    if (result.code === 'EMAIL_TAKEN' || result.fields?.email === 'duplicate') setEmailError('taken');
    else if (result.fields?.email) setEmailError('invalid');
    if (result.fields?.department || missingDepartment) setDepartmentError(true);
    if (result.code === 'REGISTRATION_CLOSED') setFormError('closed');
    if (result.code === 'CONNECTION' || result.code === 'INTERNAL') setFormError('connection');
  }

  return (
    <Screen>
      <PlayerHeading />
      <Card className="mt-8">
        <h1 className="text-3xl font-extrabold tracking-tight">{t('register.title')}</h1>
        <p className="mt-2 text-slate-300">{t('register.subtitle')}</p>
        <form className="mt-6 grid gap-5" onSubmit={(event) => void onSubmit(event)} noValidate>
          <div>
            <label htmlFor="email" className="mb-2 block text-sm font-semibold text-slate-200">
              {t('register.email')}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              value={email}
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={120}
              placeholder={t('register.emailPlaceholder')}
              aria-invalid={emailError !== null}
              aria-describedby={emailError ? 'email-error' : undefined}
              className={fieldClass}
              onChange={(event) => {
                setEmail(event.target.value);
                setEmailError(null);
              }}
            />
            {emailError ? (
              <p id="email-error" role="alert" className="mt-2 text-sm text-rose-200">
                {emailError === 'taken' ? t('register.errors.emailTaken') : t('register.errors.email')}
              </p>
            ) : null}
          </div>

          <div>
            <p id="department-label" className="mb-2 text-sm font-semibold text-slate-200">
              {t('register.department')}
            </p>
            <div role="radiogroup" aria-labelledby="department-label" className="grid grid-cols-2 gap-2">
              {visibleDepartments.map((department) => {
                const selected = departmentId === department.id;
                return (
                  <button
                    key={department.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setDepartmentId(department.id);
                      setDepartmentError(false);
                    }}
                    className={cx(
                      'min-h-14 rounded-2xl border px-3 py-2 text-sm font-semibold leading-tight',
                      selected
                        ? 'border-violet-300 bg-violet-500/20 text-white'
                        : 'border-white/10 bg-white/5 text-slate-100 hover:border-blue-300/60',
                    )}
                  >
                    {departmentName(department.id, department.name)}
                  </button>
                );
              })}
            </div>
            {departmentsFailed ? (
              <p role="alert" className="mt-2 text-sm text-rose-200">
                {t('common.connectionError')}
              </p>
            ) : null}
            {!departmentsFailed && departments === null ? (
              <p className="mt-2 text-sm text-slate-400">{t('common.loading')}</p>
            ) : null}
            {departmentError ? (
              <p role="alert" className="mt-2 text-sm text-rose-200">
                {t('register.errors.department')}
              </p>
            ) : null}
          </div>

          {formError ? (
            <p role="alert" className="text-sm text-rose-200">
              {formError === 'closed' ? t('register.errors.registrationClosed') : t('common.connectionError')}
            </p>
          ) : null}

          <Button type="submit" fullWidth disabled={submitting}>
            {submitting ? t('common.working') : t('register.start')}
          </Button>
        </form>
      </Card>
    </Screen>
  );
}

function PlayerHeading() {
  return (
    <div className="flex items-center gap-3">
      <Logo size={42} />
      <p className="text-xl font-extrabold tracking-tight">Quiz Challenge</p>
    </div>
  );
}
