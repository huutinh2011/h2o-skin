import fp from 'fastify-plugin';
import { z } from 'zod';
import { models } from '../models/index.js';

export default fp(async (app) => {
  app.get('/catalog/services', async (request) => {
    const query = request.query as any;
    return models.Service.find({ active: true, ...(query.branchId ? { branchIds: query.branchId } : {}) })
      .populate('categoryId').limit(100);
  });

  app.get('/catalog/branches', async () => models.Branch.find({}).sort({ name: 1 }));

  app.post('/catalog/services', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    const schema = z.object({ code: z.string(), name: z.string(), categoryId: z.string(), durationMin: z.number().positive(), referencePrice: z.number().nonnegative(), branchIds: z.array(z.string()) });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return models.Service.create(parsed.data);
  });
});
