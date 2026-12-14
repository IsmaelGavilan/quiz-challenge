import type { FastifyServerOptions } from 'fastify';

const redact = {
  paths: [
    'req.body.code',
    'req.body.recoveryCode',
    'req.body.password',
    'req.body.currentPassword',
    'req.body.newPassword',
    'req.body.activationToken',
    'req.body.token',
    'body.code',
    'body.recoveryCode',
    'body.password',
    'body.currentPassword',
    'body.newPassword',
    'body.activationToken',
    'body.token',
    'req.headers.cookie',
    'req.headers.authorization',
    'res.headers["set-cookie"]',
  ],
  censor: '[redacted]',
};

const serializers = {
  req(request: { method?: string; url?: string }) {
    return {
      method: request.method,
      url: request.url?.split('?')[0] ?? '',
    };
  },
  res(reply: { statusCode?: number }) {
    return { statusCode: reply.statusCode };
  },
};

export function appLoggerOptions(
  logger: FastifyServerOptions['logger'] | undefined,
): FastifyServerOptions['logger'] {
  if (logger === false) return false;
  if (logger === undefined && process.env.NODE_ENV === 'test') return false;
  const base = { level: 'info' as const, redact, serializers };
  if (logger === true || logger === undefined) return base;
  return { ...base, ...logger, redact, serializers };
}
