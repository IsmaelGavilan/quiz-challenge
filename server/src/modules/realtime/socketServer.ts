import type { FastifyInstance } from 'fastify';
import { Server } from 'socket.io';
import { z } from 'zod';
import type { RankingSnapshot } from '../../../../shared/ranking.js';
import { env } from '../../config/env.js';
import { getCurrentEvent } from '../events/eventService.js';
import { bindRankingServer } from './rankingHub.js';
import { rankingRoom } from './rankingEvents.js';
import { flushRankingNow } from './rankingPublisher.js';
import { readRanking } from './rankingService.js';
import { bindFinalServer, finalRoom } from '../final/finalPublisher.js';
import { finalistParticipantId, readPublicFinal } from '../final/finalService.js';
import { markFinalistGone, markFinalistPresent } from '../final/finalPresence.js';
import { participantIdFromToken, SESSION_COOKIE } from '../sessions/sessionService.js';

const subscribeBody = z.object({ eventId: z.string().min(1).max(80) }).strict();

// La sala y los móviles pueden compartir la red del centro.
const MAX_CONNECTIONS_PER_IP = 400;
const MAX_SUBSCRIBE_PER_SOCKET = 30;

function originAllowed(origin: string | undefined): boolean {
  if (!origin || origin === env.CLIENT_ORIGIN) return true;
  if (env.NODE_ENV === 'production') return false;
  try {
    const url = new URL(origin);
    return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

export function attachRealtime(app: FastifyInstance): Server {
  const io = new Server(app.server, {
    cors: {
      origin: (origin, callback) => {
        if (originAllowed(origin)) callback(null, true);
        else callback(new Error('Origen no permitido'), false);
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
    maxHttpBufferSize: 8_192,
    allowRequest: (request, callback) => {
      const origin = request.headers.origin;
      if (originAllowed(origin)) {
        callback(null, true);
        return;
      }
      callback('Origen no permitido', false);
    },
  });
  bindRankingServer(io);
  bindFinalServer(io);

  const connections = new Map<string, number>();
  io.use((socket, next) => {
    const ip = socket.handshake.address;
    const current = connections.get(ip) ?? 0;
    if (current >= MAX_CONNECTIONS_PER_IP) {
      next(new Error('RATE_LIMITED'));
      return;
    }
    connections.set(ip, current + 1);
    socket.on('disconnect', () => {
      const left = (connections.get(ip) ?? 1) - 1;
      if (left <= 0) connections.delete(ip);
      else connections.set(ip, left);
    });
    next();
  });

  io.on('connection', (socket) => {
    let subscriptions = 0;
    socket.on('disconnect', () => markFinalistGone(socket.id));
    socket.on('ranking:subscribe', async (payload: unknown, ack?: (result: { ok: boolean; error?: string }) => void) => {
      const reply = typeof ack === 'function' ? ack : () => undefined;
      subscriptions += 1;
      if (subscriptions > MAX_SUBSCRIBE_PER_SOCKET) {
        reply({ ok: false, error: 'RATE_LIMITED' });
        socket.disconnect(true);
        return;
      }
      const parsed = subscribeBody.safeParse(payload);
      if (!parsed.success) {
        reply({ ok: false, error: 'VALIDATION' });
        return;
      }
      try {
        const current = await getCurrentEvent();
        if (parsed.data.eventId !== current.id) {
          reply({ ok: false, error: 'FORBIDDEN' });
          return;
        }
        for (const room of socket.rooms) {
          if (room.startsWith('event:') && room.endsWith(':ranking')) socket.leave(room);
        }
        await socket.join(rankingRoom(current.id));
        await flushRankingNow();
        const snapshot: RankingSnapshot = await readRanking(current.id);
        socket.emit('ranking:snapshot', snapshot);
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'UNAVAILABLE' });
      }
    });

    socket.on('ranking:unsubscribe', async (payload: unknown, ack?: (result: { ok: boolean; error?: string }) => void) => {
      const reply = typeof ack === 'function' ? ack : () => undefined;
      const parsed = subscribeBody.safeParse(payload);
      if (!parsed.success) {
        reply({ ok: false, error: 'VALIDATION' });
        return;
      }
      await socket.leave(rankingRoom(parsed.data.eventId));
      reply({ ok: true });
    });

    socket.on('final:subscribe', async (payload: unknown, ack?: (result: { ok: boolean; error?: string }) => void) => {
      const reply = typeof ack === 'function' ? ack : () => undefined;
      subscriptions += 1;
      if (subscriptions > MAX_SUBSCRIBE_PER_SOCKET) {
        reply({ ok: false, error: 'RATE_LIMITED' });
        socket.disconnect(true);
        return;
      }
      const parsed = subscribeBody.safeParse(payload);
      if (!parsed.success) {
        reply({ ok: false, error: 'VALIDATION' });
        return;
      }
      try {
        const current = await getCurrentEvent();
        if (parsed.data.eventId !== current.id) {
          reply({ ok: false, error: 'FORBIDDEN' });
          return;
        }
        for (const room of socket.rooms) {
          if (room.startsWith('event:') && room.endsWith(':final')) socket.leave(room);
        }
        await socket.join(finalRoom(current.id));
        socket.emit('final:state', await readPublicFinal(current.id));
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'UNAVAILABLE' });
      }
    });

    socket.on('final:presence', async (payload: unknown, ack?: (result: { ok: boolean; error?: string }) => void) => {
      const reply = typeof ack === 'function' ? ack : () => undefined;
      const parsed = subscribeBody.safeParse(payload);
      if (!parsed.success) {
        reply({ ok: false, error: 'VALIDATION' });
        return;
      }
      try {
        const current = await getCurrentEvent();
        if (parsed.data.eventId !== current.id) {
          reply({ ok: false, error: 'FORBIDDEN' });
          return;
        }
        const token = cookieValue(socket.handshake.headers.cookie, SESSION_COOKIE);
        const participantId = await participantIdFromToken(token);
        if (!participantId || !(await finalistParticipantId(current.id, participantId))) {
          reply({ ok: false, error: 'FORBIDDEN' });
          return;
        }
        markFinalistPresent(participantId, socket.id);
        reply({ ok: true });
      } catch {
        reply({ ok: false, error: 'UNAVAILABLE' });
      }
    });
  });

  app.addHook('onClose', async () => {
    bindRankingServer(null);
    bindFinalServer(null);
    await io.close();
  });

  return io;
}

function cookieValue(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}
