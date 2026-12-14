import { useEffect, useState, type FormEvent } from 'react';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { fieldClass } from '../../components/fieldClass';
import { useLabels } from '../../hooks/useLabels';
import { ApiError, api } from '../../services/api/client';

interface Department {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
  participantCount: number;
}

export function DepartmentsPage() {
  const { t } = useAppState();
  const { departmentName } = useLabels();
  const [rows, setRows] = useState<Department[]>([]);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [error, setError] = useState<string | null>(null);

  function load() {
    void api<Department[]>('/api/v1/admin/departments').then(setRows);
  }

  useEffect(load, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await api('/api/v1/admin/departments', { method: 'POST', body: { name, slug: slug || undefined } });
      setName('');
      setSlug('');
      load();
    } catch (caught) {
      setError(caught instanceof ApiError && caught.code === 'DUPLICATE' ? t('admin.error') : t('admin.error'));
    }
  }

  async function toggle(row: Department) {
    await api(`/api/v1/admin/departments/${row.id}`, { method: 'PATCH', body: { isActive: !row.isActive } });
    load();
  }

  async function rename(row: Department) {
    const next = window.prompt(t('admin.departments.title'), row.name);
    if (!next || next === row.name) return;
    await api(`/api/v1/admin/departments/${row.id}`, { method: 'PATCH', body: { name: next } });
    load();
  }

  return (
    <div className="grid gap-5">
      <h1 className="text-3xl font-extrabold">{t('admin.departments.title')}</h1>
      <form className="grid gap-3 md:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => void create(event)}>
        <input className={fieldClass} value={name} onChange={(event) => setName(event.target.value)} placeholder={t('admin.events.name')} required />
        <input className={fieldClass} value={slug} onChange={(event) => setSlug(event.target.value)} placeholder={t('admin.departments.slug')} />
        <Button type="submit">{t('admin.departments.create')}</Button>
      </form>
      {error ? <p role="alert" className="text-rose-200">{error}</p> : null}
      <div className="overflow-x-auto rounded-3xl border border-white/10">
        <table className="w-full text-left text-sm">
          <thead className="text-xs tracking-wide text-slate-400 uppercase">
            <tr>
              <th className="px-4 py-3">{t('admin.events.name')}</th>
              <th className="px-4 py-3">{t('admin.departments.slug')}</th>
              <th className="px-4 py-3">{t('admin.departments.participants')}</th>
              <th className="px-4 py-3">{t('admin.participants.status')}</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-white/10">
                <td className="px-4 py-3 font-semibold">{departmentName(row.slug, row.name)}</td>
                <td className="px-4 py-3 font-mono text-xs">{row.slug}</td>
                <td className="px-4 py-3 tabular-nums">{row.participantCount}</td>
                <td className="px-4 py-3">{row.isActive ? t('admin.questions.published') : t('admin.departments.inactive')}</td>
                <td className="px-4 py-3 text-right">
                  <button type="button" className="mr-3 font-semibold text-violet-200" onClick={() => void rename(row)}>{t('admin.questions.edit')}</button>
                  <button type="button" className="font-semibold text-violet-200" onClick={() => void toggle(row)}>
                    {row.isActive ? t('admin.departments.deactivate') : t('admin.departments.activate')}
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
