import { Check, X } from 'lucide-react';
import type { OptionId } from '../../types/domain';
import { cx } from '../../utils/cx';

type Tone = 'idle' | 'correct' | 'wrong' | 'muted';

export function AnswerButton({
  index,
  text,
  tone,
  disabled,
  onSelect,
}: {
  index: number;
  text: string;
  tone: Tone;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onSelect}
      className={cx(
        'flex min-h-[4.5rem] w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left text-base font-semibold leading-snug transition sm:text-lg',
        tone === 'idle' && 'border-white/15 bg-white/5 hover:border-violet-300 hover:bg-violet-500/10',
        tone === 'correct' &&
          'border-emerald-300 bg-emerald-500/30 text-emerald-50 disabled:border-emerald-300 disabled:bg-emerald-500/30 disabled:text-emerald-50 disabled:opacity-100',
        tone === 'wrong' &&
          'border-rose-300 bg-rose-500/35 text-rose-50 disabled:border-rose-300 disabled:bg-rose-500/35 disabled:text-rose-50 disabled:opacity-100',
        tone === 'muted' &&
          'border-white/10 bg-white/[0.03] text-slate-500 disabled:text-slate-500 disabled:opacity-100',
        disabled && 'cursor-default',
      )}
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-black/20 text-sm tabular-nums">
        {index + 1}
      </span>
      <span className="flex-1 break-words">{text}</span>
      {tone === 'correct' ? <Check aria-hidden="true" className="shrink-0" /> : null}
      {tone === 'wrong' ? <X aria-hidden="true" className="shrink-0" /> : null}
    </button>
  );
}

export function answerTone(optionId: OptionId, correctOptionId: OptionId, selectedOptionId: OptionId | null): Tone {
  if (!selectedOptionId) return 'idle';
  if (optionId === correctOptionId) return 'correct';
  if (optionId === selectedOptionId) return 'wrong';
  return 'muted';
}
