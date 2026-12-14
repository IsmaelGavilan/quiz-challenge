import type { FinalLanguage, FinalQuestionView, FinalRankingRow } from '../../../shared/final';
import { formatDuration } from '../../utils/timer';

export function questionCopy(question: FinalQuestionView, language: FinalLanguage) {
  return question.translations[language].text ? question.translations[language] : question.translations.es;
}

export function FinalRankingList({ rows }: { rows: FinalRankingRow[] }) {
  return (
    <ol data-testid="final-ranking" className="grid gap-2">
      {rows.map((row) => (
        <li key={`${row.position}-${row.nickname}`} className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
          <span className="text-lg font-extrabold tabular-nums">{row.position}</span>
          <span>
            <span className="block font-bold">{row.nickname}</span>
            <span className="text-sm text-slate-300">{row.departmentName}</span>
          </span>
          <span className="font-bold tabular-nums">{row.correctAnswers}/10</span>
          <span className="text-sm tabular-nums text-slate-300">{formatDuration(row.totalResponseTimeMs)}</span>
        </li>
      ))}
    </ol>
  );
}

