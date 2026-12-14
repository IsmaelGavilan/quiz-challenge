import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppState } from '../../app/AppState';
import { fieldClass } from '../../components/fieldClass';
import type { MessageKey } from '../../i18n';
import { api } from '../../services/api/client';
import { useLabels } from '../../hooks/useLabels';

interface QuestionRow {
  id: string;
  category: string;
  categorySlug: string;
  difficulty: 'easy' | 'medium' | 'hard';
  phase: 'qualifying' | 'final';
  status: 'draft' | 'published' | 'archived';
  summary: string;
  translationsComplete: boolean;
  updatedAt: string;
}

interface Page {
  items: QuestionRow[];
  page: number;
  pageSize: number;
  total: number;
}

const STATUS_KEY = {
  draft: 'admin.questions.draft',
  published: 'admin.questions.published',
  archived: 'admin.questions.archived',
} as const satisfies Record<QuestionRow['status'], MessageKey>;

const PHASE_KEY = {
  qualifying: 'admin.questions.phase.qualifying',
  final: 'admin.questions.phase.final',
} as const satisfies Record<QuestionRow['phase'], MessageKey>;

export function QuestionsPage() {
  const { t, activeLocale } = useAppState();
  const { difficultyName, categoryName } = useLabels();
  const [q, setQ] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [status, setStatus] = useState('');
  const [phase, setPhase] = useState('');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('updatedAt');
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: '20', sort, direction: sort === 'updatedAt' ? 'desc' : 'asc' });
    if (q.trim()) params.set('q', q.trim());
    if (difficulty) params.set('difficulty', difficulty);
    if (status) params.set('status', status);
    if (phase) params.set('phase', phase);
    let cancelled = false;
    void api<Page>(`/api/v1/admin/questions?${params.toString()}`)
      .then((value) => {
        if (!cancelled) {
          setData(value);
          setError(false);
        }
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [q, difficulty, status, phase, page, sort]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">{t('admin.questions.title')}</h1>
          <p className="mt-2 max-w-3xl text-slate-300">{t('admin.questions.intro')}</p>
        </div>
        <Link to="/admin/questions/new" className="inline-flex min-h-12 items-center rounded-2xl bg-gradient-to-r from-blue-500 to-violet-500 px-4 font-semibold">
          {t('admin.questions.new')}
        </Link>
      </header>
      <div className="grid gap-3 md:grid-cols-4">
        <input className={fieldClass} value={q} placeholder={t('admin.questions.search')} onChange={(event) => { setPage(1); setQ(event.target.value); }} />
        <select className={fieldClass} value={difficulty} onChange={(event) => { setPage(1); setDifficulty(event.target.value); }}>
          <option value="">{t('admin.filters.all')}</option>
          <option value="easy">{difficultyName('easy')}</option>
          <option value="medium">{difficultyName('medium')}</option>
          <option value="hard">{difficultyName('hard')}</option>
        </select>
        <select className={fieldClass} value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
          <option value="">{t('admin.filters.all')}</option>
          <option value="draft">{t('admin.questions.draft')}</option>
          <option value="published">{t('admin.questions.published')}</option>
          <option value="archived">{t('admin.questions.archived')}</option>
        </select>
        <select className={fieldClass} value={phase} onChange={(event) => { setPage(1); setPhase(event.target.value); }}>
          <option value="">{t('admin.filters.all')}</option>
          <option value="qualifying">{t('admin.questions.phase.qualifying')}</option>
          <option value="final">{t('admin.questions.phase.final')}</option>
        </select>
      </div>
      {error ? <p role="alert" className="text-rose-200">{t('common.connectionError')}</p> : null}
      <div className="overflow-x-auto rounded-3xl border border-white/10 bg-[#0d1728]/70">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="text-xs tracking-wide text-slate-400 uppercase">
            <tr>
              <th className="px-4 py-3">{t('admin.questions.colId')}</th>
              <th className="px-4 py-3">{t('admin.questions.colPrompt')}</th>
              <th className="px-4 py-3">{t('admin.questions.colCategory')}</th>
              <th className="px-4 py-3"><button type="button" onClick={() => setSort('difficulty')}>{t('admin.questions.colDifficulty')}</button></th>
              <th className="px-4 py-3"><button type="button" onClick={() => setSort('phase')}>{t('admin.questions.colPhase')}</button></th>
              <th className="px-4 py-3"><button type="button" onClick={() => setSort('status')}>{t('admin.questions.colStatus')}</button></th>
              <th className="px-4 py-3">{t('admin.questions.colTranslations')}</th>
              <th className="px-4 py-3"><button type="button" onClick={() => setSort('updatedAt')}>{t('admin.questions.colUpdated')}</button></th>
            </tr>
          </thead>
          <tbody>
            {data?.items.map((row) => (
              <tr key={row.id} className="border-t border-white/10">
                <td className="px-4 py-3 font-mono text-xs">{row.id}</td>
                <td className="px-4 py-3">
                  <Link className="font-semibold text-violet-100" to={`/admin/questions/${row.id}`}>{row.summary || t('admin.questions.untitled')}</Link>
                </td>
                <td className="px-4 py-3">{categoryName(row.categorySlug, row.category)}</td>
                <td className="px-4 py-3">{difficultyName(row.difficulty)}</td>
                <td className="px-4 py-3">{t(PHASE_KEY[row.phase])}</td>
                <td className="px-4 py-3">{t(STATUS_KEY[row.status])}</td>
                <td className="px-4 py-3">{row.translationsComplete ? t('admin.questions.translations.complete') : t('admin.questions.translations.pending')}</td>
                <td className="px-4 py-3 tabular-nums">{new Date(row.updatedAt).toLocaleString(activeLocale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.items.length === 0 ? <p className="px-4 py-6 text-slate-300">{t('admin.questions.noResults')}</p> : null}
      </div>
      <div className="flex items-center justify-between gap-3">
        <button type="button" className="min-h-11 rounded-xl border border-white/10 px-4" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>{t('admin.page.prev')}</button>
        <p className="text-sm text-slate-400">{page} / {pages}</p>
        <button type="button" className="min-h-11 rounded-xl border border-white/10 px-4" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>{t('admin.page.next')}</button>
      </div>
    </div>
  );
}
