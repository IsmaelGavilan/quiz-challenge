import type { ReactNode } from 'react';
import { Logo } from './Logo';
import { Screen } from './Screen';

export function LoadingScreen({ label, action }: { label: string; action?: ReactNode }) {
  return (
    <Screen>
      <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
        <Logo size={72} />
        <p className="mt-6 text-lg text-slate-200">{label}</p>
        {action ? <div className="mt-6 w-full max-w-xs">{action}</div> : null}
      </div>
    </Screen>
  );
}
