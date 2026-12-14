import { useAppState } from '../../app/AppState';
import { useLabels } from '../../hooks/useLabels';
import type { RankingEntry } from '../../types/domain';
import { cx } from '../../utils/cx';
import { formatDuration } from '../../utils/timer';

export function RankingTable({ entries, large = false }: { entries: RankingEntry[]; large?: boolean }) {
  const { t } = useAppState();
  const { departmentName } = useLabels();

  return (
    <div className="overflow-x-auto rounded-3xl border border-white/10 bg-[#0d1728]/70">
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
          {entries.map((entry) => (
            <tr key={entry.participantId} className={cx('border-t border-white/10', rowTone(entry.position))}>
              <td className="px-4 py-4 font-extrabold tabular-nums">{entry.position > 0 ? entry.position : '—'}</td>
              <td className="px-4 py-4 font-bold">{entry.nickname}</td>
              <td className="px-4 py-4">{departmentName(entry.departmentId, entry.departmentLabel)}</td>
              <td className="px-4 py-4 tabular-nums">{entry.correctCount}</td>
              <td className="px-4 py-4 tabular-nums">{entry.elapsedMs < 0 ? '—' : formatDuration(entry.elapsedMs)}</td>
              <td className="px-4 py-4">
                <span
                  className={cx(
                    'inline-flex rounded-full px-3 py-1 text-xs font-bold tracking-wide uppercase',
                    entry.status === 'playing' ? 'bg-sky-400/15 text-sky-100' : 'bg-emerald-400/15 text-emerald-100',
                  )}
                >
                  {entry.status === 'playing' ? t('admin.ranking.playing') : t('admin.ranking.finished')}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function rowTone(position: number): string {
  if (position === 1) return 'bg-amber-300/10';
  if (position === 2) return 'bg-slate-200/5';
  if (position === 3) return 'bg-orange-400/10';
  return '';
}
