import type { ReactNode } from 'react';
import { cx } from '../utils/cx';

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={cx(
        'rounded-3xl border border-white/10 bg-[#0d1728]/80 p-5 shadow-2xl shadow-black/30 backdrop-blur-md sm:p-7',
        className,
      )}
    >
      {children}
    </section>
  );
}
