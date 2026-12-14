import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { questionRepository } from '../../services/browserRepositories';
import type { Question } from '../../types/domain';

interface AdminDataValue {
  questions: Question[];
  replaceQuestions: (questions: Question[]) => void;
  resetQuestions: () => void;
}

const AdminDataContext = createContext<AdminDataValue | null>(null);

export function AdminDataProvider({ children }: { children: ReactNode }) {
  const [questions, setQuestions] = useState<Question[]>(() => questionRepository.list());
  const value = useMemo<AdminDataValue>(
    () => ({
      questions,
      replaceQuestions: (next) => {
        questionRepository.saveAll(next);
        setQuestions(next);
      },
      resetQuestions: () => {
        questionRepository.resetToSeed();
        setQuestions(questionRepository.list());
      },
    }),
    [questions],
  );
  return <AdminDataContext.Provider value={value}>{children}</AdminDataContext.Provider>;
}

export function useAdminData(): AdminDataValue {
  const value = useContext(AdminDataContext);
  if (!value) throw new Error('useAdminData must be used within AdminDataProvider');
  return value;
}
