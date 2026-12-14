import type { FormEvent } from 'react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { fieldClass } from '../../components/fieldClass';
import { Logo } from '../../components/Logo';
import { Screen } from '../../components/Screen';
import { ApiError, api } from '../../services/api/client';

export function AdminActivatePage() {
  const { t } = useAppState();
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api('/api/v1/admin/auth/activate', { method: 'POST', body: { token: token.trim(), password } });
      setDone(true);
    } catch (caught) {
      setError(caught instanceof ApiError && caught.code === 'CONNECTION' ? t('common.connectionError') : t('admin.activate.invalid'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen>
      <div className="flex items-center gap-3">
        <Logo size={42} />
        <p className="text-xl font-extrabold tracking-tight">Quiz Challenge</p>
      </div>
      <Card className="mt-8">
        <h1 className="text-3xl font-extrabold tracking-tight">{t('admin.activate.title')}</h1>
        {done ? (
          <p className="mt-4 text-emerald-100">
            {t('admin.activate.done')} <Link className="font-semibold text-violet-200" to="/admin/login">{t('admin.login.submit')}</Link>
          </p>
        ) : (
          <form className="mt-6 grid gap-4" onSubmit={(event) => void onSubmit(event)}>
            <label className="grid gap-2 text-sm font-semibold text-slate-200">
              {t('admin.activate.token')}
              <textarea className={fieldClass} rows={3} value={token} onChange={(event) => setToken(event.target.value)} autoComplete="off" />
            </label>
            <label className="grid gap-2 text-sm font-semibold text-slate-200">
              {t('admin.activate.password')}
              <input className={fieldClass} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            {error ? <p role="alert" className="text-sm text-rose-200">{error}</p> : null}
            <Button type="submit" fullWidth disabled={submitting}>{submitting ? t('common.working') : t('admin.activate.submit')}</Button>
          </form>
        )}
      </Card>
    </Screen>
  );
}
