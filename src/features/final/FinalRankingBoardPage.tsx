import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FINAL_QUESTION_COUNT, type FinalRankingRow } from '../../../shared/final';
import { useAppState } from '../../app/AppState';
import { Button } from '../../components/Button';
import { Logo } from '../../components/Logo';
import { FlagCa, FlagEs, FlagUk } from '../../components/Flags';
import { useLabels } from '../../hooks/useLabels';
import type { Locale } from '../../types/domain';
import { cx } from '../../utils/cx';
import { formatDuration } from '../../utils/timer';
import { ConnectionBadge } from '../ranking/RankingBoardPage';
import { useFinalChannel } from './useFinalChannel';

const LANGUAGE_OPTIONS: Array<{ locale: Locale; label: string; Flag: typeof FlagEs }> = [
  { locale: 'es', label: 'Español', Flag: FlagEs },
  { locale: 'ca', label: 'Català', Flag: FlagCa },
  { locale: 'en', label: 'English', Flag: FlagUk },
];

export function FinalRankingBoardPage() {
  const { t, activeLocale, setLocale } = useAppState();
  const { departmentName } = useLabels();
  const { snapshot, connection } = useFinalChannel(false);
  const [fullscreenNote, setFullscreenNote] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const rows = snapshot?.ranking ?? [];
  const podium = [rows[1], rows[0], rows[2]].filter((row): row is FinalRankingRow => row !== undefined);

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
            <p className="text-xs font-semibold tracking-[0.22em] text-amber-200 uppercase">{t('final.ranking')}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Logo size={56} />
              <h1 className="text-4xl font-extrabold tracking-tight sm:text-6xl">{t('final.liveTitle')}</h1>
              <ConnectionBadge connection={connection} />
            </div>
            <p className="mt-3 max-w-2xl text-lg text-slate-300">{t('final.rankingSubtitle')}</p>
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
              <Link to="/admin/final/control" className="inline-flex min-h-12 items-center rounded-2xl border border-white/15 px-4 font-semibold text-violet-200 hover:bg-white/10">
                {t('ranking.backAdmin')}
              </Link>
            </div>
          </div>
        </header>
        {fullscreenNote ? <p role="status" className="text-amber-100">{fullscreenNote}</p> : null}
        {snapshot?.status === 'QUESTION_ACTIVE' && rows.length > 0 ? <p className="text-sm text-slate-300">{t('final.rankingHold')}</p> : null}
        {snapshot?.outcome ? (
          <p data-testid="final-outcome" className="text-3xl font-extrabold">
            {snapshot.outcome.kind === 'winner'
              ? `${t('final.winner')}: ${snapshot.outcome.nickname}`
              : `${t('final.tie')}: ${snapshot.outcome.nicknames.join(', ')}`}
          </p>
        ) : null}
        {!snapshot ? <p className="text-slate-300">{t('common.loading')}</p> : null}
        {snapshot && rows.length === 0 ? (
          <section className="grid gap-3">
            <p className="text-slate-300">{t('final.rankingEmpty')}</p>
            {snapshot.finalists.length > 0 ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {snapshot.finalists.map((person) => (
                  <li key={person.nickname} className="rounded-2xl border border-white/10 px-4 py-3 text-xl font-bold">
                    {person.nickname}
                    <span className="ml-2 text-base font-medium text-slate-300">{departmentName(person.departmentId, person.departmentName)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}
        {rows.length > 0 ? (
          <>
            <section data-testid="final-podium" className="grid gap-3">
              <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t('ranking.podium')}</h2>
              <ol className="grid items-end gap-3 sm:grid-cols-3">
                {podium.map((row) => (
                  <li
                    key={row.nickname}
                    className={cx(
                      'rounded-3xl border border-white/10 px-4 py-5 text-center',
                      row.position === 1 ? 'bg-amber-300/15 sm:-translate-y-3' : row.position === 2 ? 'bg-slate-200/10' : 'bg-orange-400/10',
                    )}
                  >
                    <p className="text-sm font-bold tracking-[0.2em] text-amber-100 uppercase">{row.position}</p>
                    <p className="mt-2 text-2xl font-extrabold sm:text-3xl">{row.nickname}</p>
                    <p className="mt-1 text-slate-300">{departmentName(row.departmentId, row.departmentName)}</p>
                    <p className="mt-3 text-xl font-bold tabular-nums">{t('ranking.correctOf', { correct: row.correctAnswers, total: FINAL_QUESTION_COUNT })}</p>
                    <p className="text-slate-300 tabular-nums">{formatDuration(row.totalResponseTimeMs)}</p>
                  </li>
                ))}
              </ol>
            </section>
            <div data-testid="final-ranking" className="overflow-x-auto rounded-3xl border border-white/10 bg-[#0d1728]/70">
              <table className="w-full min-w-[680px] text-left text-lg">
                <thead className="text-xs tracking-wide text-slate-400 uppercase">
                  <tr>
                    <th className="px-4 py-4 font-semibold">{t('admin.ranking.position')}</th>
                    <th className="px-4 py-4 font-semibold">{t('admin.participants.nickname')}</th>
                    <th className="px-4 py-4 font-semibold">{t('admin.participants.department')}</th>
                    <th className="px-4 py-4 font-semibold">{t('admin.participants.correct')}</th>
                    <th className="px-4 py-4 font-semibold">{t('admin.participants.time')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.nickname} className="border-t border-white/10">
                      <td className="px-4 py-4 font-extrabold tabular-nums">{row.position}</td>
                      <td className="px-4 py-4 font-bold">{row.nickname}</td>
                      <td className="px-4 py-4 text-slate-300">{departmentName(row.departmentId, row.departmentName)}</td>
                      <td className="px-4 py-4 tabular-nums">{t('ranking.correctOf', { correct: row.correctAnswers, total: FINAL_QUESTION_COUNT })}</td>
                      <td className="px-4 py-4 tabular-nums">{formatDuration(row.totalResponseTimeMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
