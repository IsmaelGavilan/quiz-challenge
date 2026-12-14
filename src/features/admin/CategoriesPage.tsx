import { useEffect, useState, type FormEvent } from 'react';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { fieldClass } from '../../components/fieldClass';
import { useLabels } from '../../hooks/useLabels';
import { api } from '../../services/api/client';

interface Category {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  isQualifyingPool: boolean;
  questionCount: number;
}

export function CategoriesPage() {
  const { t } = useAppState();
  const { categoryName } = useLabels();
  const [rows, setRows] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  function load() {
    void api<Category[]>('/api/v1/admin/categories').then(setRows);
  }

  useEffect(load, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    await api('/api/v1/admin/categories', { method: 'POST', body: { name } });
    setName('');
    setNotice(t('admin.saved'));
    load();
  }

  async function toggle(row: Category) {
    await api(`/api/v1/admin/categories/${row.id}`, { method: 'PATCH', body: { isActive: !row.isActive } });
    load();
  }

  async function rename(row: Category) {
    const next = window.prompt(t('admin.categories.title'), row.name);
    if (!next || next === row.name) return;
    await api(`/api/v1/admin/categories/${row.id}`, { method: 'PATCH', body: { name: next } });
    load();
  }

  return (
    <div className="grid gap-5">
      <h1 className="text-3xl font-extrabold">{t('admin.categories.title')}</h1>
      <p className="max-w-3xl text-slate-300">{t('admin.categories.intro')}</p>
      {notice ? <p className="text-emerald-100">{notice}</p> : null}
      <form className="flex flex-wrap gap-3" onSubmit={(event) => void create(event)}>
        <input className={`${fieldClass} max-w-sm`} value={name} onChange={(event) => setName(event.target.value)} placeholder={t('admin.categories.create')} />
        <Button type="submit">{t('admin.categories.create')}</Button>
      </form>
      <div className="overflow-x-auto rounded-3xl border border-white/10">
        <table className="w-full text-left text-sm">
          <thead className="text-xs tracking-wide text-slate-400 uppercase">
            <tr>
              <th className="px-4 py-3">{t('admin.form.category')}</th>
              <th className="px-4 py-3">{t('admin.categories.count')}</th>
              <th className="px-4 py-3">{t('admin.participants.status')}</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t border-white/10">
                <td className="px-4 py-3 font-semibold">
                  {categoryName(row.slug, row.name)}
                  {row.isQualifyingPool ? (
                    <span className="ml-2 rounded-full bg-violet-500/20 px-2 py-1 text-xs font-bold tracking-wide text-violet-100 uppercase">
                      {t('admin.categories.pool')}
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3 tabular-nums">{row.questionCount}</td>
                <td className="px-4 py-3">{row.isActive ? t('admin.questions.published') : t('admin.departments.inactive')}</td>
                <td className="px-4 py-3 text-right">
                  <button type="button" className="mr-3 font-semibold text-violet-200" onClick={() => void rename(row)}>{t('admin.questions.edit')}</button>
                  <button type="button" className="font-semibold text-violet-200" onClick={() => void toggle(row)}>{row.isActive ? t('admin.categories.archive') : t('admin.departments.activate')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="px-4 py-6 text-slate-300">{t('admin.empty')}</p> : null}
      </div>
    </div>
  );
}
