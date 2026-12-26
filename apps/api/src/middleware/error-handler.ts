import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

export function errorHandler(error: FastifyError, request: FastifyRequest, reply: FastifyReply) {
  const statusCode = error.statusCode ?? 500;
  request.log.error({ err: error, method: request.method, url: request.url }, 'Request failed');
  reply.code(statusCode).send({
    error: {
      code: (error as any).code && (error as any).code !== 'FST_ERR_VALIDATION' ? (error as any).code : 'INTERNAL_ERROR',
      message: statusCode < 500 ? error.message : 'Internal server error',
      requestId: request.id
    }
  });
}
