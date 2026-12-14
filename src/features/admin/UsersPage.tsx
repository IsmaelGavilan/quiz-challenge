import { useEffect, useState, type FormEvent } from 'react';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { fieldClass } from '../../components/fieldClass';
import type { MessageKey } from '../../i18n';
import { api } from '../../services/api/client';
import type { AdminProfile } from './adminSession';

const ROLE_KEY = {
  SUPER_ADMIN: 'admin.role.SUPER_ADMIN',
  ADMIN: 'admin.role.ADMIN',
} as const satisfies Record<AdminProfile['role'], MessageKey>;

export function UsersPage() {
  const { t, activeLocale } = useAppState();
  const [rows, setRows] = useState<AdminProfile[]>([]);
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'SUPER_ADMIN'>('ADMIN');
  const [token, setToken] = useState<string | null>(null);

  function load() {
    void api<AdminProfile[]>('/api/v1/admin/users').then(setRows);
  }

  useEffect(load, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    const created = await api<{ activationToken: string }>('/api/v1/admin/users', { method: 'POST', body: { username, role } });
    setToken(created.activationToken);
    setUsername('');
    load();
  }

  async function setActive(row: AdminProfile, isActive: boolean) {
    if (!isActive && !window.confirm(t('admin.users.deactivate'))) return;
    await api(`/api/v1/admin/users/${row.id}`, { method: 'PATCH', body: { isActive } });
    load();
  }

  async function changeRole(row: AdminProfile, next: AdminProfile['role']) {
    await api(`/api/v1/admin/users/${row.id}`, { method: 'PATCH', body: { role: next } });
    load();
  }

  return (
    <div className="grid gap-5">
      <h1 className="text-3xl font-extrabold">{t('admin.users.title')}</h1>
      <form className="grid gap-3 md:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => void create(event)}>
        <input className={fieldClass} value={username} onChange={(event) => setUsername(event.target.value)} placeholder={t('admin.login.username')} required />
        <select className={fieldClass} value={role} onChange={(event) => setRole(event.target.value as typeof role)}>
          <option value="ADMIN">{t('admin.role.ADMIN')}</option>
          <option value="SUPER_ADMIN">{t('admin.role.SUPER_ADMIN')}</option>
        </select>
        <Button type="submit">{t('admin.users.create')}</Button>
      </form>
      {token ? (
        <div className="rounded-2xl border border-amber-300/40 bg-amber-400/10 p-4">
          <p className="text-sm text-amber-50">{t('admin.users.tokenOnce')}</p>
          <textarea className={`${fieldClass} mt-3`} readOnly rows={3} value={token} />
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-3xl border border-white/10">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-xs tracking-wide text-slate-400 uppercase">
            <tr>
              <th className="px-4 py-3">{t('admin.login.username')}</th>
              <th className="px-4 py-3">{t('admin.users.create')}</th>
              <th className="px-4 py-3">{t('admin.participants.status')}</th>
              <th className="px-4 py-3">{t('admin.users.lastLogin')}</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-white/10">
                <td className="px-4 py-3 font-semibold">{row.username}</td>
                <td className="px-4 py-3">
                  <select className={fieldClass} value={row.role} onChange={(event) => void changeRole(row, event.target.value as AdminProfile['role'])}>
                    <option value="ADMIN">{t(ROLE_KEY.ADMIN)}</option>
                    <option value="SUPER_ADMIN">{t(ROLE_KEY.SUPER_ADMIN)}</option>
                  </select>
                </td>
                <td className="px-4 py-3">{row.isActive ? t('admin.questions.published') : t('admin.departments.inactive')}</td>
                <td className="px-4 py-3">{row.lastLoginAt ? new Date(row.lastLoginAt).toLocaleString(activeLocale) : t('admin.users.never')}</td>
                <td className="px-4 py-3 text-right">
                  <button type="button" className="font-semibold text-violet-200" onClick={() => void setActive(row, !row.isActive)}>
                    {row.isActive ? t('admin.users.deactivate') : t('admin.users.reactivate')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
