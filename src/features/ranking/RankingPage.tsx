import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RANKING_BOARD_SIZE, type AdminRankingSnapshot, type RankingWaitingRow } from '../../../shared/ranking';
import { useAppState } from '../../app/AppState';
import { fieldClass } from '../../components/fieldClass';
import { api } from '../../services/api/client';
import { ConnectionBadge } from './RankingBoardPage';
import { BoardTable, Podium, toBoardRows } from './RankingParts';
import { useLiveRanking, useServerNow } from './useLiveRanking';

export function RankingPage() {
  const { t } = useAppState();
  const { snapshot, connection } = useLiveRanking();
  const now = useServerNow(snapshot?.generatedAt ?? null, connection === 'connected');
  const [waiting, setWaiting] = useState<RankingWaitingRow[]>([]);
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('all');

  useEffect(() => {
    if (!snapshot) return;
    let cancelled = false;
    void api<AdminRankingSnapshot>('/api/v1/admin/ranking')
      .then((board) => {
        if (!cancelled) setWaiting(board.waiting);
      })
      .catch(() => {
        if (!cancelled) setWaiting([]);
      });
    return () => {
      cancelled = true;
    };
  }, [snapshot]);

  const departments = useMemo(() => {
    const names = new Map<string, string>();
    for (const row of snapshot?.standings ?? []) names.set(row.departmentId, row.departmentName);
    for (const row of waiting) names.set(row.departmentId, row.departmentName);
    return [...names.entries()];
  }, [snapshot, waiting]);

  const needle = query.trim().toLocaleLowerCase('es');
  const matches = (nickname: string, departmentId: string) =>
    (department === 'all' || departmentId === department) &&
    (needle.length === 0 || nickname.toLocaleLowerCase('es').includes(needle));

  const ordered = toBoardRows(snapshot?.standings ?? [], now);
  const visible = ordered
    .filter((row) => row.position <= RANKING_BOARD_SIZE)
    .filter((row) => matches(row.nickname, row.departmentId));
  const waitingVisible = waiting.filter((row) => matches(row.nickname, row.departmentId));

  return (
    <div className="grid gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-extrabold tracking-tight">{t('admin.ranking.title')}</h1>
            <ConnectionBadge connection={connection} />
          </div>
          <p className="mt-2 max-w-3xl text-slate-300">{t('admin.ranking.note')}</p>
        </div>
        <Link to="/ranking" className="inline-flex min-h-12 items-center rounded-2xl border border-white/15 px-4 font-semibold hover:bg-white/10">
          {t('admin.ranking.openBoard')}
        </Link>
      </header>
      {connection !== 'connected' && snapshot ? <p role="status" className="text-amber-100">{t('ranking.stale')}</p> : null}
      {snapshot ? (
        <p className="text-sm text-slate-300">
          {t('ranking.registered')} {snapshot.stats.registered} · {t('ranking.playing')} {snapshot.stats.playing} · {t('ranking.finished')} {snapshot.stats.completed} · {t('ranking.progress')} {snapshot.stats.progressPercent}%
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-2 text-sm font-semibold text-slate-200">
          {t('admin.ranking.search')}
          <input className={fieldClass} value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label className="grid gap-2 text-sm font-semibold text-slate-200">
          {t('admin.ranking.department')}
          <select className={fieldClass} value={department} onChange={(event) => setDepartment(event.target.value)}>
            <option value="all">{t('admin.ranking.allDepartments')}</option>
            {departments.map(([id, name]) => (
              <option key={id} value={id}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      <Podium rows={ordered.slice(0, 3)} />
      <section className="grid gap-3">
        <h2 className="text-xl font-bold">{t('ranking.official')}</h2>
        {visible.length === 0 ? <p className="text-slate-300">{t('ranking.noResults')}</p> : <BoardTable rows={visible} />}
      </section>
      <section className="grid gap-3">
        <h2 className="text-xl font-bold">{t('admin.ranking.waiting')}</h2>
        {waitingVisible.length === 0 ? (
          <p className="text-slate-300">{t('admin.empty')}</p>
        ) : (
          <ul className="grid gap-2">
            {waitingVisible.map((row) => (
              <li key={row.nickname} className="rounded-2xl border border-white/10 px-4 py-3">
                <span className="font-bold">{row.nickname}</span>
                <span className="ml-3 text-slate-300">{row.departmentName}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
