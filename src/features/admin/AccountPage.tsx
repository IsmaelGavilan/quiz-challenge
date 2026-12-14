import { useState, type FormEvent } from 'react';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { fieldClass } from '../../components/fieldClass';
import { ApiError, api } from '../../services/api/client';

export function AccountPage() {
  const { t } = useAppState();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api('/api/v1/admin/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
      setCurrentPassword('');
      setNewPassword('');
      setNotice(t('admin.saved'));
    } catch (caught) {
      setError(caught instanceof ApiError && caught.code === 'INVALID_CREDENTIALS' ? t('admin.login.invalid') : t('admin.error'));
    }
  }

  return (
    <form className="grid max-w-lg gap-4" onSubmit={(event) => void save(event)}>
      <h1 className="text-3xl font-extrabold">{t('admin.users.changePassword')}</h1>
      <label className="grid gap-2 text-sm font-semibold">
        {t('admin.users.currentPassword')}
        <input className={fieldClass} type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
      </label>
      <label className="grid gap-2 text-sm font-semibold">
        {t('admin.users.newPassword')}
        <input className={fieldClass} type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
      </label>
      {notice ? <p className="text-emerald-100">{notice}</p> : null}
      {error ? <p role="alert" className="text-rose-200">{error}</p> : null}
      <Button type="submit" className="w-fit">{t('admin.users.changePassword')}</Button>
    </form>
  );
}
