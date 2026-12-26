import type { FastifyReply, FastifyRequest } from 'fastify';
import { models } from '../models/index.js';

export async function writeAudit(input: {
  request: FastifyRequest;
  action: string;
  resourceType: string;
  resourceId?: string;
  branchId?: string;
  diff?: unknown;
}) {
  const user = (input.request as any).user as { sub?: string; roles?: string[]; branchIds?: string[] } | undefined;
  await models.AuditLog.create({
    actorId: user?.sub,
    roles: user?.roles ?? [],
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    branchId: input.branchId,
    diff: input.diff,
    ip: input.request.ip,
    userAgent: input.request.headers['user-agent']
  });
}

export function auditResponse(action: string, resourceType: string) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    if (reply.statusCode >= 400) return;
    await writeAudit({
      request,
      action,
      resourceType,
      resourceId: (request.params as any)?.id,
      branchId: (request.params as any)?.branchId ?? (request.body as any)?.branchId
    });
  };
}
