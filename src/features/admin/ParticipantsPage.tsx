import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { fieldClass } from '../../components/fieldClass';
import { useLabels } from '../../hooks/useLabels';
import type { MessageKey } from '../../i18n';
import { ApiError, api } from '../../services/api/client';
import { formatDuration } from '../../utils/timer';
import { useAdminProfile } from './adminSession';

interface ParticipantRow {
  id: string;
  nickname: string;
  email: string | null;
  departmentId: string;
  departmentName: string;
  language: string;
  status: 'REGISTERED' | 'IN_PROGRESS' | 'COMPLETED';
  answered: number;
  correct: number;
  incorrect: number;
  durationMs: number | null;
  createdAt: string;
}

interface Detail extends ParticipantRow {
  answers: { questionId: string; prompt: string; selectedOptionId: string; isCorrect: boolean }[];
}

interface Department {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
}

const STATUS_KEY = {
  REGISTERED: 'admin.participants.registered',
  IN_PROGRESS: 'admin.participants.playing',
  COMPLETED: 'admin.participants.completed',
} as const satisfies Record<ParticipantRow['status'], MessageKey>;

export function ParticipantsPage() {
  const { t, activeLocale } = useAppState();
  const { departmentName } = useLabels();
  const profile = useAdminProfile();
  const [q, setQ] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [data, setData] = useState<{ items: ParticipantRow[]; total: number; pageSize: number } | null>(null);

  useEffect(() => {
    void api<Department[]>('/api/v1/admin/departments').then(setDepartments);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: '20', sort: 'createdAt', direction: 'desc' });
    if (q.trim()) params.set('q', q.trim());
    if (departmentId) params.set('departmentId', departmentId);
    if (status) params.set('status', status);
    let cancelled = false;
    void api<{ items: ParticipantRow[]; total: number; pageSize: number }>(`/api/v1/admin/participants?${params}`).then((value) => {
      if (!cancelled) setData(value);
    });
    return () => {
      cancelled = true;
    };
  }, [q, departmentId, status, page, revision]);

  async function remove(row: ParticipantRow) {
    if (!window.confirm(t('admin.participants.deleteConfirm', { nickname: row.nickname }))) return;
    setError(null);
    setNotice(null);
    try {
      await api(`/api/v1/admin/participants/${row.id}`, { method: 'DELETE', body: {} });
      setNotice(t('admin.participants.deleted'));
      setRevision((value) => value + 1);
    } catch (caught) {
      setError(caught instanceof ApiError && caught.code === 'FINALIST_LOCKED' ? t('admin.participants.finalistLocked') : t('admin.error'));
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="grid gap-5">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight">{t('admin.participants.title')}</h1>
        <p className="mt-2 text-slate-300">{t('admin.participants.demoNote')}</p>
        {profile.role === 'SUPER_ADMIN' ? <p className="mt-2 max-w-3xl text-sm text-slate-300">{t('admin.participants.deleteNote')}</p> : null}
      </header>
      {notice ? <p className="text-emerald-100">{notice}</p> : null}
      {error ? <p role="alert" className="text-rose-200">{error}</p> : null}
      <div className="grid gap-3 md:grid-cols-3">
        <input className={fieldClass} value={q} placeholder={t('admin.participants.nickname')} onChange={(event) => { setPage(1); setQ(event.target.value); }} />
        <select className={fieldClass} value={departmentId} onChange={(event) => { setPage(1); setDepartmentId(event.target.value); }}>
          <option value="">{t('admin.filters.all')}</option>
          {departments.map((department) => <option key={department.id} value={department.slug}>{departmentName(department.slug, department.name)}</option>)}
        </select>
        <select className={fieldClass} value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
          <option value="">{t('admin.filters.all')}</option>
          <option value="REGISTERED">{t('admin.participants.registered')}</option>
          <option value="IN_PROGRESS">{t('admin.participants.playing')}</option>
          <option value="COMPLETED">{t('admin.participants.completed')}</option>
        </select>
      </div>
      <div className="overflow-x-auto rounded-3xl border border-white/10 bg-[#0d1728]/70">
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead className="text-xs tracking-wide text-slate-400 uppercase">
            <tr>
              <th className="px-4 py-3">{t('admin.participants.nickname')}</th>
              <th className="px-4 py-3">{t('admin.participants.email')}</th>
              <th className="px-4 py-3">{t('admin.participants.department')}</th>
              <th className="px-4 py-3">{t('admin.participants.language')}</th>
              <th className="px-4 py-3">{t('admin.participants.status')}</th>
              <th className="px-4 py-3">{t('admin.participants.answered')}</th>
              <th className="px-4 py-3">{t('admin.participants.correct')}</th>
              <th className="px-4 py-3">{t('admin.participants.incorrect')}</th>
              <th className="px-4 py-3">{t('admin.participants.time')}</th>
              <th className="px-4 py-3">{t('admin.participants.registeredAt')}</th>
              {profile.role === 'SUPER_ADMIN' ? <th className="px-4 py-3">{t('admin.participants.delete')}</th> : null}
            </tr>
          </thead>
          <tbody>
            {data?.items.map((row) => (
              <tr key={row.id} className="border-t border-white/10">
                <td className="px-4 py-3 font-bold"><Link className="text-violet-100" to={`/admin/participants/${row.id}`}>{row.nickname}</Link></td>
                <td className="px-4 py-3">{row.email ?? '—'}</td>
                <td className="px-4 py-3">{departmentName(row.departmentId, row.departmentName)}</td>
                <td className="px-4 py-3">{row.language}</td>
                <td className="px-4 py-3">{t(STATUS_KEY[row.status])}</td>
                <td className="px-4 py-3 tabular-nums">{row.answered}</td>
                <td className="px-4 py-3 tabular-nums">{row.correct}</td>
                <td className="px-4 py-3 tabular-nums">{row.incorrect}</td>
                <td className="px-4 py-3 tabular-nums">{row.durationMs === null ? '—' : formatDuration(row.durationMs)}</td>
                <td className="px-4 py-3">{new Date(row.createdAt).toLocaleString(activeLocale)}</td>
                {profile.role === 'SUPER_ADMIN' ? (
                  <td className="px-4 py-3">
                    <button type="button" className="font-semibold text-rose-200" onClick={() => void remove(row)}>{t('admin.participants.delete')}</button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.items.length === 0 ? <p className="px-4 py-6 text-slate-300">{t('admin.participants.empty')}</p> : null}
      </div>
      <div className="flex items-center justify-between">
        <button type="button" className="min-h-11 rounded-xl border border-white/10 px-4" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>{t('admin.page.prev')}</button>
        <p className="text-sm text-slate-400">{page} / {pages}</p>
        <button type="button" className="min-h-11 rounded-xl border border-white/10 px-4" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>{t('admin.page.next')}</button>
      </div>
    </div>
  );
}

export function ParticipantDetailPage() {
  const { participantId } = useParams();
  const navigate = useNavigate();
  const { t } = useAppState();
  const { departmentName } = useLabels();
  const profile = useAdminProfile();
  const [row, setRow] = useState<Detail | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [nickname, setNickname] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');

  useEffect(() => {
    if (!participantId) return;
    void api<Detail>(`/api/v1/admin/participants/${participantId}`).then((value) => {
      setRow(value);
      setNickname(value.nickname);
      setDepartmentId(value.departmentId);
    });
    void api<Department[]>('/api/v1/admin/departments').then(setDepartments);
  }, [participantId]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!participantId) return;
    setError(null);
    try {
      const updated = await api<ParticipantRow>(`/api/v1/admin/participants/${participantId}`, {
        method: 'PATCH',
        body: { nickname, departmentId },
      });
      setRow((current) => current ? { ...current, ...updated } : current);
      setNotice(t('admin.saved'));
    } catch (caught) {
      setError(caught instanceof ApiError && caught.code === 'NICKNAME_TAKEN' ? t('admin.participants.nicknameTaken') : t('admin.error'));
    }
  }

  async function reissue() {
    if (!participantId || !row) return;
    if (!window.confirm(t('admin.participants.reissueConfirm', { nickname: row.nickname }))) return;
    setError(null);
    setNotice(null);
    try {
      const issued = await api<{ recoveryCode: string }>(`/api/v1/admin/participants/${participantId}/recovery-code`, {
        method: 'POST',
        body: {},
      });
      setIssuedCode(issued.recoveryCode);
      setCopyState('idle');
    } catch {
      setError(t('admin.error'));
    }
  }

  async function copyIssued() {
    if (!issuedCode) return;
    try {
      await navigator.clipboard.writeText(issuedCode);
      setCopyState('copied');
    } catch {
      setCopyState('error');
    }
  }

  async function remove() {
    if (!participantId || !row) return;
    if (!window.confirm(t('admin.participants.deleteConfirm', { nickname: row.nickname }))) return;
    setError(null);
    try {
      await api(`/api/v1/admin/participants/${participantId}`, { method: 'DELETE', body: {} });
      navigate('/admin/participants', { replace: true });
    } catch (caught) {
      setError(caught instanceof ApiError && caught.code === 'FINALIST_LOCKED' ? t('admin.participants.finalistLocked') : t('admin.error'));
    }
  }

  if (!row) return <p className="text-slate-300">{t('common.loading')}</p>;

  return (
    <div className="grid gap-5">
      <Link to="/admin/participants" className="text-sm font-semibold text-violet-200">{t('common.back')}</Link>
      <h1 className="text-3xl font-extrabold">{row.nickname}</h1>
      <p className="text-slate-300">{row.email ?? '—'}</p>
      <p className="text-slate-300">{t(STATUS_KEY[row.status])} · {departmentName(row.departmentId, row.departmentName)}</p>
      {profile.role === 'SUPER_ADMIN' ? (
        <form className="grid gap-3 rounded-3xl border border-white/10 p-5 md:grid-cols-2" onSubmit={(event) => void save(event)}>
          <label className="grid gap-2 text-sm font-semibold">
            {t('admin.participants.nickname')}
            <input className={fieldClass} value={nickname} onChange={(event) => setNickname(event.target.value)} />
          </label>
          <label className="grid gap-2 text-sm font-semibold">
            {t('admin.participants.department')}
            <select className={fieldClass} value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
              {departments.filter((department) => department.isActive).map((department) => (
                <option key={department.id} value={department.slug}>{departmentName(department.slug, department.name)}</option>
              ))}
            </select>
          </label>
          {notice ? <p className="text-emerald-100 md:col-span-2">{notice}</p> : null}
          {error ? <p role="alert" className="text-rose-200 md:col-span-2">{error}</p> : null}
          <div className="flex flex-wrap gap-3 md:col-span-2">
            <Button type="submit" className="md:w-fit">{t('admin.participants.saveCorrection')}</Button>
            <Button type="button" variant="secondary" data-testid="reissue-code" onClick={() => void reissue()}>{t('admin.participants.reissue')}</Button>
            <Button type="button" variant="danger" onClick={() => void remove()}>{t('admin.participants.delete')}</Button>
          </div>
          <p className="text-sm text-slate-300 md:col-span-2">{t('admin.participants.reissueNote')}</p>
          {issuedCode ? (
            <div className="grid gap-3 md:col-span-2">
              <p data-testid="issued-code" className="rounded-2xl border border-white/15 bg-black/25 px-4 py-5 text-center text-2xl font-extrabold tracking-[0.14em] break-all text-white select-all">
                {issuedCode}
              </p>
              <p className="text-sm text-slate-300">{t('admin.participants.reissueHow')}</p>
              <Button type="button" variant="secondary" className="md:w-fit" onClick={() => void copyIssued()}>
                {copyState === 'copied' ? t('code.copied') : t('code.copy')}
              </Button>
              {copyState === 'error' ? <p role="alert" className="text-sm text-rose-200">{t('code.copyError')}</p> : null}
            </div>
          ) : null}
        </form>
      ) : null}
      <h2 className="text-xl font-bold">{t('admin.participants.answers')}</h2>
      {row.answers.length === 0 ? <p className="text-slate-300">{t('admin.empty')}</p> : (
        <ul className="grid gap-2">
          {row.answers.map((answer) => (
            <li key={`${answer.questionId}-${answer.selectedOptionId}`} className="rounded-2xl border border-white/10 px-4 py-3">
              <p>{answer.prompt}</p>
              <p className="text-sm text-slate-400">{answer.selectedOptionId.toUpperCase()} · {answer.isCorrect ? t('admin.participants.correct') : t('admin.participants.incorrect')}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
