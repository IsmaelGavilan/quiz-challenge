import { Writable } from 'node:stream';
import type { FastifyInstance, FastifyServerOptions } from 'fastify';
import { afterEach, expect, test } from 'vitest';
import { buildApp } from '../src/app/buildApp.js';
import { parseTrustedProxies } from '../src/config/env.js';
import { RECOVER_CODE_LIMIT, RECOVER_IP_LIMIT } from '../src/modules/sessions/rateLimit.js';

const apps: FastifyInstance[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

test('rechaza confiar en todos los proxies', () => {
  expect(parseTrustedProxies('')).toBe(false);
  expect(parseTrustedProxies('false')).toBe(false);
  expect(parseTrustedProxies('127.0.0.1, ::1')).toBe('127.0.0.1,::1');
  expect(() => parseTrustedProxies('true')).toThrow(/true/);
  expect(() => parseTrustedProxies('*')).toThrow(/\*/);
  expect(() => parseTrustedProxies('0.0.0.0/0')).toThrow(/todas las direcciones/);
  expect(() => parseTrustedProxies('::/0')).toThrow(/todas las direcciones/);
});

test('ignora X-Forwarded-For si el proxy no está autorizado', async () => {
  const app = await openApp({ trustedProxies: false });
  for (let attempt = 0; attempt < RECOVER_IP_LIMIT; attempt += 1) {
    const response = await recover(app, `QZ-UNTRUSTED-${attempt}`, `198.51.100.${attempt + 1}`);
    expect(response.statusCode).toBe(401);
  }
  const blocked = await recover(app, 'QZ-UNTRUSTED-LAST', '198.51.100.200');
  expect(blocked.statusCode).toBe(429);
  expect(blocked.json().error.code).toBe('RATE_LIMITED');
});

const loopbackProxies = '127.0.0.1,::ffff:127.0.0.1,::1';

test('separa a los jugadores cuando el proxy inmediato es de confianza', async () => {
  const app = await openApp({ trustedProxies: loopbackProxies });
  for (let attempt = 0; attempt < RECOVER_IP_LIMIT; attempt += 1) {
    const response = await recover(app, `QZ-TRUSTED-A-${attempt}`, '203.0.113.10');
    expect(response.statusCode).toBe(401);
  }
  const samePlayer = await recover(app, 'QZ-TRUSTED-A-LAST', '203.0.113.10');
  expect(samePlayer.statusCode).toBe(429);

  const otherPlayer = await recover(app, 'QZ-TRUSTED-B-1', '203.0.113.11');
  expect(otherPlayer.statusCode).toBe(401);
});

test('limita el mismo código aunque llegue desde muchas IP', async () => {
  const app = await openApp({ trustedProxies: loopbackProxies });
  const repeated = 'QZ-SAME-CODE-HUNT';
  for (let attempt = 0; attempt < RECOVER_CODE_LIMIT; attempt += 1) {
    const response = await recover(app, repeated, `203.0.113.${attempt + 20}`);
    expect(response.statusCode).toBe(401);
  }
  const blocked = await recover(app, repeated, '203.0.113.80');
  expect(blocked.statusCode).toBe(429);
  expect(blocked.json().error.code).toBe('RATE_LIMITED');

  const differentCode = await recover(app, 'QZ-OTHER-CODE-OK', '203.0.113.81');
  expect(differentCode.statusCode).toBe(401);
});

test('los logs no contienen el código de recuperación', async () => {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(String(chunk));
      callback();
    },
  });
  const app = await openApp({
    logger: { level: 'info', stream } as FastifyServerOptions['logger'],
  });

  const registered = await app.inject({
    method: 'POST',
    url: '/api/v1/participants/register',
    headers: { 'x-quiz-client': 'web', 'content-type': 'application/json' },
    payload: { email: 'logsafe@icmab.es', departmentId: 'investigacion', language: 'es' },
  });
  expect(registered.statusCode).toBe(201);
  const issued = registered.json().recoveryCode as string;

  const recovered = await app.inject({
    method: 'POST',
    url: '/api/v1/sessions/recover',
    headers: { 'x-quiz-client': 'web', 'content-type': 'application/json' },
    payload: { code: issued },
  });
  expect(recovered.statusCode).toBe(200);

  const missed = 'QZ-NOT-IN-LOGS';
  await app.inject({
    method: 'POST',
    url: '/api/v1/sessions/recover',
    headers: { 'x-quiz-client': 'web', 'content-type': 'application/json' },
    payload: { code: missed },
  });

  app.log.info({ body: { code: issued, recoveryCode: missed } }, 'probe');
  const output = lines.join('\n');
  expect(lines.length).toBeGreaterThan(0);
  expect(output.includes(issued)).toBe(false);
  expect(output.includes(missed)).toBe(false);
  expect(output.includes('[redacted]')).toBe(true);
});

async function openApp(options: { trustedProxies?: string | false; logger?: FastifyServerOptions['logger'] }) {
  const app = await buildApp({ logger: options.logger ?? false, trustedProxies: options.trustedProxies });
  apps.push(app);
  return app;
}

function recover(app: FastifyInstance, code: string, forwardedFor: string) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/sessions/recover',
    remoteAddress: '127.0.0.1',
    headers: {
      'x-quiz-client': 'web',
      'content-type': 'application/json',
      'x-forwarded-for': forwardedFor,
    },
    payload: { code },
  });
}
