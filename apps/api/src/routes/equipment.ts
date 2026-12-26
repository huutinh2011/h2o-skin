import fp from 'fastify-plugin';
import { z } from 'zod';
import { models } from '../models/index.js';
import { requireBranchScope, requirePermission } from '../middleware/rbac.js';

export default fp(async (app) => {
  app.get('/equipment', { onRequest: [(app as any).authenticate] }, async (request) => {
    await requirePermission('equipment.manage')(request);
    const branchId = (request.query as any)?.branchId;
    if (!request.user || !(request.user as any).roles?.includes('super_admin')) requireBranchScope(request);
    return models.Equipment.find(branchId ? { branchId } : {}).populate('branchId', 'code name').sort({ name: 1 });
  });

  app.patch('/equipment/:id/status', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('equipment.manage')(request);
    const parsed = z.object({
      branchId: z.string().regex(/^[a-f\d]{24}$/i),
      status: z.enum(['operational', 'maintenance', 'inactive']),
      lastMaintenanceAt: z.coerce.date().optional(),
      nextMaintenanceAt: z.coerce.date().optional(),
      notes: z.string().max(500).optional()
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    requireBranchScope(request);
    const { branchId, ...updates } = parsed.data;
    const equipment = await models.Equipment.findOneAndUpdate(
      { _id: (request.params as any).id, branchId },
      { $set: updates },
      { new: true, runValidators: true }
    );
    if (!equipment) return reply.code(404).send({ error: { code: 'EQUIPMENT_NOT_FOUND' } });
    return equipment;
  });
});
