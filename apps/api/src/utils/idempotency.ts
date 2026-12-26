import type { FastifyRequest } from 'fastify';

export function requireIdempotencyKey(request: FastifyRequest) {
  const key = request.headers['idempotency-key'];
  if (typeof key !== 'string' || key.length < 8) {
    throw Object.assign(new Error('Idempotency-Key header is required'), { statusCode: 400, code: 'IDEMPOTENCY_KEY_REQUIRED' });
  }
  return key;
}
