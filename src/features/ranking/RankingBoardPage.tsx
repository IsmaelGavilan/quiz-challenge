import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RANKING_BOARD_SIZE } from '../../../shared/ranking';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { Logo } from '../../components/Logo';
import { FlagCa, FlagEs, FlagUk } from '../../components/Flags';
import type { Locale } from '../../types/domain';
import { cx } from '../../utils/cx';
import { BoardTable, Podium, toBoardRows } from './RankingParts';
import { useLiveRanking, useServerNow, type RankingConnection } from './useLiveRanking';

const LANGUAGE_OPTIONS: Array<{ locale: Locale; label: string; Flag: typeof FlagEs }> = [
  { locale: 'es', label: 'Español', Flag: FlagEs },
  { locale: 'ca', label: 'Català', Flag: FlagCa },
  { locale: 'en', label: 'English', Flag: FlagUk },
];

export function RankingBoardPage() {
  const { t, activeLocale, setLocale } = useAppState();
  const { snapshot, connection } = useLiveRanking();
  const [fullscreenNote, setFullscreenNote] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const now = useServerNow(snapshot?.generatedAt ?? null, connection === 'connected');
  const ordered = toBoardRows(snapshot?.standings ?? [], now);
  const podium = ordered.slice(0, 3);
  const visible = ordered.slice(0, RANKING_BOARD_SIZE);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  async function toggleFullscreen() {
    if (!document.fullscreenEnabled) {
      setFullscreenNote(t('ranking.fullscreenUnavailable'));
      return;
    }
    setFullscreenNote(null);
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }

  return (
    <div className="min-h-dvh px-4 py-8 sm:px-8">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.22em] text-amber-200 uppercase">{t('ranking.liveKicker')}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Logo size={56} />
              <h1 className="text-4xl font-extrabold tracking-tight sm:text-6xl">{t('ranking.liveTitle')}</h1>
              <ConnectionBadge connection={connection} />
            </div>
            <p className="mt-3 max-w-2xl text-lg text-slate-300">{t('ranking.liveSubtitle')}</p>
          </div>
          <div className="flex flex-col items-stretch gap-3 sm:items-end">
            <div role="radiogroup" aria-label={t('welcome.languageLabel')} className="flex flex-wrap gap-2">
              {LANGUAGE_OPTIONS.map((option) => {
                const selected = activeLocale === option.locale;
                return (
                  <button
                    key={option.locale}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setLocale(option.locale)}
                    className={cx(
                      'inline-flex min-h-12 items-center gap-2 rounded-2xl border px-3 text-base font-semibold',
                      selected
                        ? 'border-violet-300 bg-violet-500/20 text-white'
                        : 'border-white/15 text-slate-200 hover:bg-white/10',
                    )}
                  >
                    <option.Flag className="h-4 w-6 shrink-0 overflow-hidden rounded-sm" />
                    {option.label}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => void toggleFullscreen()}>
                {fullscreen ? t('ranking.exitFullscreen') : t('ranking.fullscreen')}
              </Button>
              <Link to="/admin/ranking" className="inline-flex min-h-12 items-center rounded-2xl border border-white/15 px-4 font-semibold text-violet-200 hover:bg-white/10">
                {t('ranking.backAdmin')}
              </Link>
            </div>
          </div>
        </header>
        {fullscreenNote ? <p role="status" className="text-amber-100">{fullscreenNote}</p> : null}
        {connection !== 'connected' && snapshot ? <p role="status" className="rounded-2xl border border-amber-200/30 bg-amber-300/10 px-4 py-3 text-amber-50">{t('ranking.stale')}</p> : null}
        {snapshot ? (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label={t('ranking.registered')} value={snapshot.stats.registered} />
            <Stat label={t('ranking.playing')} value={snapshot.stats.playing} />
            <Stat label={t('ranking.finished')} value={snapshot.stats.completed} />
            <Stat label={t('ranking.progress')} value={`${snapshot.stats.progressPercent}%`} />
          </dl>
        ) : (
          <p className="text-slate-300">{t('common.loading')}</p>
        )}
        <Podium rows={podium} />
        <section className="grid gap-3">
          <h2 className="text-2xl font-bold">{t('ranking.official')}</h2>
          <p className="text-sm text-slate-300">{t('ranking.liveHint')}</p>
          {visible.length === 0 ? <p className="text-slate-300">{t('ranking.noResults')}</p> : <BoardTable rows={visible} large />}
        </section>
      </div>
    </div>
  );
}

export function ConnectionBadge({ connection }: { connection: RankingConnection }) {
  const { t } = useAppState();
  const label = connection === 'connected' ? t('ranking.connected') : connection === 'reconnecting' ? t('ranking.reconnecting') : t('ranking.disconnected');
  return (
    <span
      data-testid="ranking-connection"
      className={cx(
        'inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-bold tracking-wide uppercase',
        connection === 'connected' ? 'bg-emerald-400/15 text-emerald-100' : 'bg-amber-300/15 text-amber-50',
      )}
    >
      <span className={cx('h-2.5 w-2.5 rounded-full', connection === 'connected' ? 'bg-emerald-300 motion-safe:animate-pulse' : 'bg-amber-200')} />
      {label}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-3xl border border-white/10 bg-[#0d1728]/70 px-4 py-4">
      <dt className="text-xs font-semibold tracking-wide text-slate-400 uppercase">{label}</dt>
      <dd className="mt-1 text-3xl font-extrabold tabular-nums">{value}</dd>
    </div>
  );
}

