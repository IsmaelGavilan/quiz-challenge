import type { FastifyRequest } from 'fastify';

/**
 * Fastify rellena `request.ip` con la IP del socket.
 * Solo usa X-Forwarded-For si el peer inmediato está en TRUSTED_PROXIES.
 */
export function clientIp(request: FastifyRequest): string {
  const value = request.ip?.trim();
  return value ? value.slice(0, 64) : 'unknown';
}
