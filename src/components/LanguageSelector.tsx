import type { Locale } from '../types/domain';
import { cx } from '../utils/cx';
import { FlagCa, FlagEs, FlagUk } from './Flags';

const OPTIONS: Array<{ locale: Locale; label: string; Flag: typeof FlagEs }> = [
  { locale: 'es', label: 'Español', Flag: FlagEs },
  { locale: 'ca', label: 'Català', Flag: FlagCa },
  { locale: 'en', label: 'English', Flag: FlagUk },
];

export function LanguageSelector({
  value,
  onChange,
  label,
  locked = false,
}: {
  value: Locale | null;
  onChange: (locale: Locale) => void;
  label: string;
  locked?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-3">
      {OPTIONS.map((option) => {
        const selected = value === option.locale;
        return (
          <button
            key={option.locale}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={locked}
            onClick={() => onChange(option.locale)}
            className={cx(
              'flex min-h-16 items-center gap-4 rounded-2xl border px-4 text-left text-lg font-semibold transition',
              selected
                ? 'border-violet-300 bg-violet-500/15 text-white'
                : 'border-white/10 bg-white/5 text-slate-100 hover:border-blue-300/70',
            )}
          >
            <option.Flag className="h-6 w-9 shrink-0 overflow-hidden rounded-sm shadow-sm" />
            <span className="flex-1">{option.label}</span>
            <span
              className={cx(
                'h-5 w-5 rounded-full border',
                selected ? 'border-violet-200 bg-violet-300' : 'border-white/20',
              )}
              aria-hidden="true"
            />
          </button>
        );
      })}
    </div>
  );
}
