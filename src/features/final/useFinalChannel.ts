import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { countdownMark, type FinalSnapshot } from '../../../shared/final';
import type { RankingConnection } from '../ranking/useLiveRanking';

function accept(instanceId: string, version: number, next: FinalSnapshot): boolean {
  if (!instanceId || next.instanceId !== instanceId) return true;
  return next.version >= version;
}

export function useFinalChannel(presence = false) {
  const [snapshot, setSnapshot] = useState<FinalSnapshot | null>(null);
  const [connection, setConnection] = useState<RankingConnection>('reconnecting');
  const [now, setNow] = useState(() => Date.now());
  const version = useRef(0);
  const instance = useRef('');
  const offset = useRef(0);

  const apply = useCallback((next: FinalSnapshot) => {
    if (!accept(instance.current, version.current, next)) return;
    instance.current = next.instanceId;
    version.current = next.version;
    offset.current = Date.parse(next.serverNow) - Date.now();
    setSnapshot(next);
  }, []);

  useEffect(() => {
    let disposed = false;
    const socket: Socket = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 3000,
      withCredentials: true,
    });

    async function pullAndJoin() {
      const response = await fetch('/api/v1/final/live', { credentials: 'include', headers: { 'X-Quiz-Client': 'web' } });
      if (!response.ok || disposed) return;
      const body = (await response.json()) as FinalSnapshot;
      apply(body);
      socket.emit('final:subscribe', { eventId: body.eventId });
      if (presence) socket.emit('final:presence', { eventId: body.eventId });
    }

    socket.on('connect', () => {
      if (!disposed) setConnection('connected');
      void pullAndJoin();
    });
    socket.on('disconnect', () => {
      if (!disposed) setConnection(socket.active ? 'reconnecting' : 'disconnected');
    });
    socket.on('final:state', (body: FinalSnapshot) => {
      if (!disposed) apply(body);
    });
    socket.on('final:question', (body: FinalSnapshot) => {
      if (!disposed) apply(body);
    });

    void pullAndJoin();
    const clock = window.setInterval(() => setNow(Date.now()), 200);
    return () => {
      disposed = true;
      window.clearInterval(clock);
      socket.close();
    };
  }, [presence, apply]);

  useEffect(() => {
    if (snapshot?.status !== 'COUNTDOWN' || !snapshot.countdownEndsAt) return;
    let cancelled = false;
    let interval = 0;
    const pull = () => {
      void fetch('/api/v1/final/live', { credentials: 'include', headers: { 'X-Quiz-Client': 'web' } })
        .then((response) => (response.ok ? (response.json() as Promise<FinalSnapshot>) : null))
        .then((body) => {
          if (!cancelled && body) apply(body);
        })
        .catch(() => undefined);
    };
    const endsAt = Date.parse(snapshot.countdownEndsAt);
    const delay = Math.max(0, endsAt - (Date.now() + offset.current));
    const timeout = window.setTimeout(() => {
      pull();
      interval = window.setInterval(pull, 400);
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      window.clearInterval(interval);
    };
  }, [snapshot?.status, snapshot?.countdownEndsAt, apply]);

  const serverNow = now + offset.current;
  const countdown = snapshot?.status === 'COUNTDOWN' && snapshot.countdownStartsAt
    ? countdownMark(Date.parse(snapshot.countdownStartsAt), serverNow)
    : null;
  const closesAt = snapshot?.question?.closesAt ? Date.parse(snapshot.question.closesAt) : null;
  const remainingMs = snapshot?.status === 'QUESTION_ACTIVE' && closesAt != null ? Math.max(0, closesAt - serverNow) : 0;

  return { snapshot, connection, remainingMs, countdown };
}
