import fp from 'fastify-plugin';
import { z } from 'zod';
import { models } from '../models/index.js';
import { requirePermission } from '../middleware/rbac.js';

export default fp(async (app) => {
  app.post('/cms/articles', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('cms.manage')(request);
    const parsed = z.object({ title: z.string(), slug: z.string(), body: z.string(), status: z.enum(['draft','review','published','archived']).default('draft') }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return models.Article.create(parsed.data);
  });

  app.post('/vouchers', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('cms.manage')(request);
    const parsed = z.object({ code: z.string(), type: z.enum(['percent','fixed']), value: z.number().positive(), minSpend: z.number().nonnegative().optional(), branchIds: z.array(z.string()).default([]), startsAt: z.coerce.date(), endsAt: z.coerce.date(), active: z.boolean().default(true) }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return models.Voucher.create(parsed.data);
  });

  app.get('/reports/summary', { onRequest: [(app as any).authenticate] }, async (request) => {
    await requirePermission('reports.read')(request);
    const query = request.query as any;
    const match: any = {};
    if (query.branchId) match.branchId = query.branchId;
    const [revenue, appointments, inventory] = await Promise.all([
      models.Payment.aggregate([{ $match: { ...match, status: 'succeeded' } }, { $group: { _id: null, total: { $sum: '$total' } } }]),
      models.Appointment.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      models.InventoryMovement.aggregate([{ $match: match }, { $group: { _id: '$type', qty: { $sum: '$qty' } } }])
    ]);
    return { revenue: revenue[0]?.total ?? 0, appointments, inventory };
  });

  app.get('/audit-logs', { onRequest: [(app as any).authenticate] }, async (request) => {
    await requirePermission('audit.read')(request);
    const query = request.query as any;
    return models.AuditLog.find({ ...(query.branchId ? { branchId: query.branchId } : {}), ...(query.resourceType ? { resourceType: query.resourceType } : {}) }).sort({ createdAt: -1 }).limit(500);
  });
});
