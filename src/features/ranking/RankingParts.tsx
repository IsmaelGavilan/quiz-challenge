import { orderStandings, standingTimeMs, type StandingRow } from '../../../shared/ranking';
import { useAppState } from '../../app/AppState';
import { useLabels } from '../../hooks/useLabels';
import { cx } from '../../utils/cx';
import { formatDuration } from '../../utils/timer';

export interface BoardRow {
  position: number;
  nickname: string;
  departmentId: string;
  departmentName: string;
  correctAnswers: number;
  answeredCount: number;
  timeMs: number;
  status: 'playing' | 'completed';
}

export function toBoardRows(rows: StandingRow[], nowMs: number, limit?: number): BoardRow[] {
  const ordered = orderStandings(rows, nowMs);
  const visible = limit === undefined ? ordered : ordered.slice(0, limit);
  return visible.map((row) => ({
    position: row.position,
    nickname: row.nickname,
    departmentId: row.departmentId,
    departmentName: row.departmentName,
    correctAnswers: row.correctAnswers,
    answeredCount: row.answeredCount,
    timeMs: standingTimeMs(row, nowMs),
    status: row.status,
  }));
}

export function Podium({ rows }: { rows: BoardRow[] }) {
  const { t } = useAppState();
  const { departmentName } = useLabels();
  const visual = [rows[1], rows[0], rows[2]].filter((row): row is BoardRow => row !== undefined);

  return (
    <section data-testid="podium" className="grid gap-3">
      <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{t('ranking.podium')}</h2>
      {visual.length === 0 ? (
        <p className="text-slate-300">{t('ranking.noPodium')}</p>
      ) : (
        <ol className="grid items-end gap-3 sm:grid-cols-3">
          {visual.map((row) => (
            <li
              key={row.nickname}
              className={cx(
                'motion-safe:transition-transform motion-safe:duration-500 rounded-3xl border border-white/10 px-4 py-5 text-center',
                podiumPlaceClass(row.position),
              )}
            >
              <p className="text-sm font-bold tracking-[0.2em] text-amber-100 uppercase">{row.position}</p>
              <p className="mt-2 text-2xl font-extrabold sm:text-3xl">{row.nickname}</p>
              <p className="mt-1 text-slate-300">{departmentName(row.departmentId, row.departmentName)}</p>
              <p className="mt-3 text-xl font-bold tabular-nums">{t('ranking.correctOf', { correct: row.correctAnswers, total: row.answeredCount })}</p>
              <p className="text-slate-300 tabular-nums">{formatDuration(row.timeMs)}</p>
              <p className="mt-1 text-sm font-semibold text-slate-400">{row.status === 'playing' ? t('ranking.rowPlaying') : t('ranking.rowFinished')}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function BoardTable({ rows, large = false }: { rows: BoardRow[]; large?: boolean }) {
  const { t } = useAppState();
  const { departmentName } = useLabels();
  return (
    <div data-testid="ranking-board" className="overflow-x-auto rounded-3xl border border-white/10 bg-[#0d1728]/70">
      <table className={cx('w-full min-w-[680px] text-left', large ? 'text-lg' : 'text-sm')}>
        <thead className="text-xs tracking-wide text-slate-400 uppercase">
          <tr>
            <th className="px-4 py-4 font-semibold">{t('admin.ranking.position')}</th>
            <th className="px-4 py-4 font-semibold">{t('admin.participants.nickname')}</th>
            <th className="px-4 py-4 font-semibold">{t('admin.participants.department')}</th>
            <th className="px-4 py-4 font-semibold">{t('admin.participants.correct')}</th>
            <th className="px-4 py-4 font-semibold">{t('admin.participants.time')}</th>
            <th className="px-4 py-4 font-semibold">{t('admin.participants.status')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.nickname} className={cx('border-t border-white/10 motion-safe:transition-colors motion-safe:duration-500', tone(row.position))}>
              <td className="px-4 py-4 font-extrabold tabular-nums">{row.position}</td>
              <td className="px-4 py-4 font-bold">{row.nickname}</td>
              <td className="px-4 py-4">{departmentName(row.departmentId, row.departmentName)}</td>
              <td className="px-4 py-4 tabular-nums">{t('ranking.correctOf', { correct: row.correctAnswers, total: row.answeredCount })}</td>
              <td className="px-4 py-4 tabular-nums">{formatDuration(row.timeMs)}</td>
              <td className="px-4 py-4">{row.status === 'playing' ? t('ranking.rowPlaying') : t('ranking.rowFinished')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function podiumPlaceClass(position: number): string {
  if (position === 1) return 'order-1 bg-amber-300/15 sm:order-2 sm:-translate-y-3';
  if (position === 2) return 'order-2 bg-slate-200/10 sm:order-1';
  return 'order-3 bg-orange-400/10';
}

function tone(position: number): string {
  if (position === 1) return 'bg-amber-300/10';
  if (position === 2) return 'bg-slate-200/5';
  if (position === 3) return 'bg-orange-400/10';
  return '';
}
