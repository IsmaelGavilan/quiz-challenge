import { useEffect, useRef, useState } from 'react';
import { getElapsedMs } from '../utils/timer';

/**
 * El número mostrado sigue el reloj del servidor.
 * serverNow corrige el desfase del dispositivo; no es el tiempo oficial.
 */
export function useElapsedTime(
  startedAt: string | null,
  finishedAt: string | null,
  serverNow?: string | null,
): number {
  const [now, setNow] = useState(() => Date.now());
  const offsetRef = useRef(0);
  const seenServerNow = useRef<string | null>(null);

  if (serverNow && seenServerNow.current !== serverNow) {
    const parsed = Date.parse(serverNow);
    if (!Number.isNaN(parsed)) {
      offsetRef.current = parsed - Date.now();
      seenServerNow.current = serverNow;
    }
  }

  useEffect(() => {
    if (!startedAt || finishedAt) return undefined;
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 250);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [startedAt, finishedAt]);

  if (!startedAt) return 0;
  const estimatedNow = now + offsetRef.current;
  return getElapsedMs({ startedAt, finishedAt }, finishedAt ? Date.parse(finishedAt) : estimatedNow);
}
