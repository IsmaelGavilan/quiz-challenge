import type { FormEvent } from 'react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { fieldClass } from '../../components/fieldClass';
import { Logo } from '../../components/Logo';
import { Screen } from '../../components/Screen';
import { ApiError, api } from '../../services/api/client';

export function AdminLoginPage() {
  const { t } = useAppState();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api('/api/v1/admin/auth/login', { method: 'POST', body: { username, password } });
      navigate('/admin', { replace: true });
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : 'INTERNAL';
      setError(code === 'RATE_LIMITED' ? t('admin.login.rateLimited') : code === 'CONNECTION' ? t('common.connectionError') : t('admin.login.invalid'));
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
        <h1 className="text-3xl font-extrabold tracking-tight">{t('admin.login.title')}</h1>
        <form className="mt-6 grid gap-4" onSubmit={(event) => void onSubmit(event)}>
          <label className="grid gap-2 text-sm font-semibold text-slate-200">
            {t('admin.login.username')}
            <input className={fieldClass} autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} />
          </label>
          <label className="grid gap-2 text-sm font-semibold text-slate-200">
            {t('admin.login.password')}
            <input className={fieldClass} type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          {error ? <p role="alert" className="text-sm text-rose-200">{error}</p> : null}
          <Button type="submit" fullWidth disabled={submitting}>{submitting ? t('common.working') : t('admin.login.submit')}</Button>
        </form>
        <p className="mt-4 text-sm text-slate-400">
          <Link className="font-semibold text-violet-200" to="/admin/activate">{t('admin.activate.title')}</Link>
        </p>
      </Card>
    </Screen>
  );
}
