import type { ReactNode } from 'react';
import { cx } from '../utils/cx';

export function Screen({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className={cx('mx-auto flex min-h-dvh w-full flex-col px-4 py-6 sm:px-6', wide ? 'max-w-3xl' : 'max-w-lg')}>
      {children}
    </div>
  );
}
