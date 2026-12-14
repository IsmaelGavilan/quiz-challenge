import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { RankingSnapshot } from '../../../shared/ranking';
import { api } from '../../services/api/client';

export type RankingConnection = 'connected' | 'reconnecting' | 'disconnected';

declare global {
  interface Window {
    __quizRanking?: {
      disconnect: () => void;
      connect: () => void;
    };
  }
}

function isNewer(currentInstance: string, currentVersion: number, next: RankingSnapshot): boolean {
  if (next.instanceId !== currentInstance) return true;
  return next.version > currentVersion;
}

export function useLiveRanking() {
  const [snapshot, setSnapshot] = useState<RankingSnapshot | null>(null);
  const [connection, setConnection] = useState<RankingConnection>('reconnecting');
  const version = useRef(0);
  const instance = useRef('');
  const eventId = useRef<string | null>(null);

  useEffect(() => {
    let disposed = false;
    const socket: Socket = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      timeout: 8000,
    });

    const apply = (next: RankingSnapshot) => {
      if (!isNewer(instance.current, version.current, next)) return;
      instance.current = next.instanceId;
      version.current = next.version;
      eventId.current = next.eventId;
      setSnapshot(next);
    };

    const publishStatus = () => {
      if (disposed) return;
      if (socket.connected) setConnection('connected');
      else if (socket.active) setConnection('reconnecting');
      else setConnection('disconnected');
    };

    const subscribe = () => {
      if (!socket.connected || !eventId.current) return;
      socket.emit('ranking:subscribe', { eventId: eventId.current });
    };

    const loadHttp = () => {
      void api<RankingSnapshot>('/api/v1/ranking')
        .then((board) => {
          if (disposed) return;
          eventId.current = board.eventId;
          apply(board);
          subscribe();
        })
        .catch(() => {
          if (!disposed && !socket.connected) setConnection('disconnected');
        });
    };

    socket.on('connect', () => {
      publishStatus();
      if (eventId.current) subscribe();
      else loadHttp();
    });
    socket.on('disconnect', publishStatus);
    socket.on('connect_error', publishStatus);
    socket.on('ranking:snapshot', apply);
    socket.io.on('reconnect_attempt', publishStatus);
    loadHttp();

    window.__quizRanking = {
      disconnect: () => {
        socket.disconnect();
        publishStatus();
      },
      connect: () => {
        socket.connect();
        publishStatus();
      },
    };

    return () => {
      disposed = true;
      delete window.__quizRanking;
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);

  return { snapshot, connection };
}

export function useServerNow(generatedAt: string | null, running: boolean): number {
  const anchor = useRef({ server: Date.now(), received: Date.now() });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!generatedAt) return;
    const server = Date.parse(generatedAt);
    if (Number.isNaN(server)) return;
    anchor.current = { server, received: Date.now() };
    setNow(server);
  }, [generatedAt]);

  useEffect(() => {
    if (!running) return undefined;
    const id = window.setInterval(() => {
      setNow(anchor.current.server + (Date.now() - anchor.current.received));
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  return now;
}
