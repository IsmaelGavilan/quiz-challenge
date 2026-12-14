import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { FinalProposal } from '../../../shared/final';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { fieldClass } from '../../components/fieldClass';
import { api } from '../../services/api/client';
import { formatDuration } from '../../utils/timer';
import { useAdminProfile } from './adminSession';

interface Selection {
  position: number;
  questionId: string;
  summary: string;
}

interface QuestionRow {
  id: string;
  summary: string;
  phase: string;
  status: string;
}

export function FinalPage() {
  const { t } = useAppState();
  const profile = useAdminProfile();
  const [limit, setLimit] = useState(10);
  const [selected, setSelected] = useState<Selection[]>([]);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<QuestionRow[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void api<{ numberOfFinalQuestions: number }[]>('/api/v1/admin/events').then((rows) => {
      if (rows[0]) setLimit(rows[0].numberOfFinalQuestions);
    });
    void api<Selection[]>('/api/v1/admin/final-selection').then(setSelected);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams({ page: '1', pageSize: '20', status: 'published' });
    if (query.trim()) params.set('q', query.trim());
    let cancelled = false;
    void api<{ items: QuestionRow[] }>(`/api/v1/admin/questions?${params}`).then((value) => {
      if (!cancelled) setFound(value.items.filter((item) => item.status !== 'archived'));
    });
    return () => {
      cancelled = true;
    };
  }, [query]);

  function add(row: QuestionRow) {
    if (selected.some((item) => item.questionId === row.id) || selected.length >= limit) return;
    setSelected((current) => [...current, { position: current.length, questionId: row.id, summary: row.summary }]);
  }

  function move(index: number, direction: -1 | 1) {
    const next = index + direction;
    if (next < 0 || next >= selected.length) return;
    setSelected((current) => {
      const copy = [...current];
      const [item] = copy.splice(index, 1);
      if (!item) return current;
      copy.splice(next, 0, item);
      return copy;
    });
  }

  async function save() {
    const rows = await api<Selection[]>('/api/v1/admin/final-selection', {
      method: 'PUT',
      body: { questionIds: selected.map((item) => item.questionId) },
    });
    setSelected(rows);
    setNotice(t('admin.saved'));
  }

  return (
    <div className="grid gap-5">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-extrabold">{t('admin.final.title')}</h1>
          <Link to="/ranking-final" className="inline-flex min-h-12 items-center rounded-2xl border border-white/15 px-4 font-semibold text-violet-200 hover:bg-white/10">
            {t('final.openRanking')}
          </Link>
        </div>
        <p className="mt-2 max-w-3xl text-slate-300">{t('admin.final.lead')}</p>
        <p className="mt-2 max-w-3xl text-sm text-slate-300">{t('admin.final.offlineStart')}</p>
        <p className="mt-2 text-sm text-amber-100">{t('admin.final.notLive')}</p>
      </header>
      {notice ? <p className="text-emerald-100">{notice}</p> : null}
      {profile.role === 'SUPER_ADMIN' ? <FinalistPicker /> : null}
      <section className="grid gap-3">
        <h2 className="text-xl font-bold">{t('admin.final.selected')} ({selected.length}/{limit})</h2>
        {selected.length === 0 ? <p className="text-slate-300">{t('admin.empty')}</p> : null}
        <ol className="grid gap-2">
          {selected.map((item, index) => (
            <li key={item.questionId} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 px-4 py-3">
              <span>{index + 1}. {item.summary}</span>
              <span className="flex gap-2">
                <button type="button" className="font-semibold text-violet-200" onClick={() => move(index, -1)}>↑</button>
                <button type="button" className="font-semibold text-violet-200" onClick={() => move(index, 1)}>↓</button>
                <button type="button" className="font-semibold text-rose-200" onClick={() => setSelected((current) => current.filter((row) => row.questionId !== item.questionId))}>{t('admin.questions.delete')}</button>
              </span>
            </li>
          ))}
        </ol>
        <Button type="button" className="w-fit" onClick={() => void save()}>{t('admin.final.save')}</Button>
      </section>
      <section className="grid gap-3">
        <input className={fieldClass} value={query} placeholder={t('admin.questions.search')} onChange={(event) => setQuery(event.target.value)} />
        <ul className="grid gap-2">
          {found.map((row) => (
            <li key={row.id} className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 px-4 py-3">
              <span>{row.summary || t('admin.questions.untitled')}</span>
              <button type="button" className="font-semibold text-violet-200" onClick={() => add(row)}>{t('admin.final.selected')}</button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function FinalistPicker() {
  const { t } = useAppState();
  const [proposal, setProposal] = useState<FinalProposal | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api<FinalProposal>('/api/v1/admin/final/proposal').then(setProposal).catch(() => setError('CONNECTION'));
  }, []);

  async function confirm() {
    setError(null);
    try {
      setProposal(await api<FinalProposal>('/api/v1/admin/final/finalists', { method: 'POST', body: {} }));
    } catch {
      setError('FINALISTS');
    }
  }

  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{t('admin.final.proposal')}</h2>
        <Link className="font-semibold text-violet-200" to="/admin/final/control">{t('admin.final.control')}</Link>
      </div>
      {proposal?.shortfall ? <p className="text-amber-100">{t('admin.final.shortfall')}</p> : null}
      {proposal?.confirmed ? <p className="text-emerald-100">{t('admin.final.confirmed')}</p> : null}
      {error ? <p className="text-rose-200">{error}</p> : null}
      <ul className="grid gap-2">
        {proposal?.candidates.filter((item) => item.proposed).map((item) => (
          <li key={item.nickname} className="flex flex-wrap justify-between gap-2 rounded-2xl border border-white/10 px-4 py-3">
            <span className="font-bold">{item.nickname}</span>
            <span>{item.departmentName}</span>
            <span className="tabular-nums">{item.correctAnswers}</span>
            <span className="tabular-nums">{formatDuration(item.durationMs)}</span>
          </li>
        ))}
      </ul>
      <Button type="button" className="w-fit" disabled={proposal?.confirmed || proposal?.eligible === 0} onClick={() => void confirm()}>{t('admin.final.confirm')}</Button>
    </section>
  );
}
