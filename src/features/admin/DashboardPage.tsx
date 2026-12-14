import { useEffect, useState } from 'react';
import { useAppState } from '../../app/AppState';
import { api } from '../../services/api/client';

interface Dashboard {
  event: { name: string; status: string };
  participants: number;
  playing: number;
  completed: number;
  questions: number;
  published: number;
  drafts: number;
  qualifying: number;
  finalQuestions: number;
}

export function DashboardPage() {
  const { t } = useAppState();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api<Dashboard>('/api/v1/admin/dashboard')
      .then((value) => {
        if (!cancelled) setData(value);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="grid gap-5">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight">{t('admin.dashboard.title')}</h1>
        <p className="mt-2 max-w-3xl text-slate-300">{t('admin.dashboard.intro')}</p>
      </header>
      {error ? <p role="alert" className="text-rose-200">{t('common.connectionError')}</p> : null}
      {!data && !error ? <p className="text-slate-300">{t('common.loading')}</p> : null}
      {data ? (
        <>
          <section className="rounded-3xl border border-white/10 bg-[#0d1728]/70 p-5">
            <p className="text-sm font-semibold text-slate-400">{data.event.name}</p>
            <p className="mt-1 text-2xl font-extrabold">{data.event.status}</p>
          </section>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Stat label={t('admin.stats.participants')} value={data.participants} hint={t('admin.stats.participantsHint')} />
            <Stat label={t('admin.dashboard.playing')} value={data.playing} />
            <Stat label={t('admin.dashboard.completed')} value={data.completed} />
            <Stat label={t('admin.stats.created')} value={data.questions} />
            <Stat label={t('admin.stats.published')} value={data.published} />
            <Stat label={t('admin.dashboard.drafts')} value={data.drafts} />
            <Stat label={t('admin.dashboard.qualifyingQuestions')} value={data.qualifying} />
            <Stat label={t('admin.dashboard.finalQuestions')} value={data.finalQuestions} />
          </div>
        </>
      ) : null}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <article className="rounded-3xl border border-white/10 bg-[#0d1728]/70 p-5">
      <p className="text-sm font-semibold text-slate-400">{label}</p>
      <p className="mt-2 text-3xl font-extrabold tabular-nums">{value}</p>
      {hint ? <p className="mt-2 text-sm text-slate-400">{hint}</p> : null}
    </article>
  );
}
