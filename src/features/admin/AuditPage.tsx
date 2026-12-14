import { useEffect, useState } from 'react';
import { useAppState } from '../../app/AppState';
import { api } from '../../services/api/client';

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  username: string | null;
  createdAt: string;
}

export function AuditPage() {
  const { t, activeLocale } = useAppState();
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void api<{ items: AuditRow[]; total: number; pageSize: number }>(`/api/v1/admin/audit-logs?page=${page}&pageSize=20`).then((value) => {
      if (!cancelled) {
        setRows(value.items);
        setTotal(value.total);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [page]);

  const pages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="grid gap-5">
      <h1 className="text-3xl font-extrabold">{t('admin.audit.title')}</h1>
      <div className="overflow-x-auto rounded-3xl border border-white/10">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="text-xs tracking-wide text-slate-400 uppercase">
            <tr>
              <th className="px-4 py-3">{t('admin.audit.when')}</th>
              <th className="px-4 py-3">{t('admin.audit.actor')}</th>
              <th className="px-4 py-3">{t('admin.participants.status')}</th>
              <th className="px-4 py-3">{t('admin.questions.colId')}</th>
            </tr>
          </thead>
          <tbody>
            {rows?.map((row) => (
              <tr key={row.id} className="border-t border-white/10">
                <td className="px-4 py-3">{new Date(row.createdAt).toLocaleString(activeLocale)}</td>
                <td className="px-4 py-3">{row.username ?? '—'}</td>
                <td className="px-4 py-3 font-semibold">{row.action}</td>
                <td className="px-4 py-3">{row.entityType}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows && rows.length === 0 ? <p className="px-4 py-6 text-slate-300">{t('admin.audit.empty')}</p> : null}
      </div>
      <div className="flex items-center justify-between">
        <button type="button" className="min-h-11 rounded-xl border border-white/10 px-4" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>{t('admin.page.prev')}</button>
        <p className="text-sm text-slate-400">{page} / {pages}</p>
        <button type="button" className="min-h-11 rounded-xl border border-white/10 px-4" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>{t('admin.page.next')}</button>
      </div>
    </div>
  );
}
