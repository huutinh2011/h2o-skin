import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ZodSchema } from 'zod';

export function validateBody(schema: ZodSchema) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid request body', details: result.error.flatten() } });
      return;
    }
    request.body = result.data;
  };
}
