import { formatDuration } from '../utils/timer';

export function TimerDisplay({
  elapsedMs,
  label,
  frozen = false,
}: {
  elapsedMs: number;
  label: string;
  frozen?: boolean;
}) {
  return (
    <div
      className={`rounded-full border px-4 py-2 text-right ${
        frozen ? 'border-emerald-300/40 bg-emerald-400/10' : 'border-white/10 bg-white/5'
      }`}
    >
      <p className="text-[11px] font-semibold tracking-[0.16em] text-slate-400 uppercase">{label}</p>
      <p className="text-2xl font-bold tabular-nums tracking-wide" aria-live="off" data-testid="game-timer">
        <span className="sr-only">{label} </span>
        {formatDuration(elapsedMs)}
      </p>
    </div>
  );
}
