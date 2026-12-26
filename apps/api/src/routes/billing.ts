import fp from 'fastify-plugin';
import { z } from 'zod';
import crypto from 'node:crypto';
import { models } from '../models/index.js';
import { requirePermission, requireBranchScope } from '../middleware/rbac.js';
import { requireIdempotencyKey } from '../utils/idempotency.js';

export default fp(async (app) => {
  app.get('/invoices', { onRequest: [(app as any).authenticate] }, async (request) => {
    await requirePermission('billing.manage')(request);
    requireBranchScope(request);
    const query = request.query as any;
    return models.Invoice.find({
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.from || query.to ? { createdAt: { ...(query.from ? { $gte: new Date(query.from) } : {}), ...(query.to ? { $lt: new Date(query.to) } : {}) } } : {})
    }).populate('patientId', 'code demographics').populate('branchId', 'code name')
      .sort({ createdAt: -1 }).limit(500);
  });

  app.post('/invoices', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('billing.manage')(request);
    requireBranchScope(request);
    const parsed = z.object({
      branchId: z.string().regex(/^[a-f\d]{24}$/i),
      idempotencyKey: z.string().min(12).max(120),
      patient: z.object({ fullName: z.string().trim().min(2).max(120), phone: z.string().trim().min(8).max(30) }),
      paymentMethod: z.enum(['cash','bank_transfer','card','unpaid']),
      items: z.array(z.object({
        name: z.string().trim().min(1).max(200), quantity: z.number().positive(),
        unitPrice: z.number().nonnegative(), taxRatePct: z.number().min(0).max(100).default(0)
      })).min(1).max(100)
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const replay = await models.Invoice.findOne({ idempotencyKey: parsed.data.idempotencyKey });
    if (replay) return { invoice: replay, replayed: true };
    const patient = await models.Patient.findOneAndUpdate(
      { 'demographics.phone': parsed.data.patient.phone },
      { $setOnInsert: {
        code: `H2O-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        demographics: parsed.data.patient,
        consentFlags: { medicalRecord: false, photography: false, marketing: false }
      } },
      { upsert: true, new: true, runValidators: true }
    );
    if (patient.demographics?.fullName !== parsed.data.patient.fullName) {
      patient.set('demographics.fullName', parsed.data.patient.fullName);
      await patient.save();
    }
    const items = parsed.data.items.map(item => {
      const amount = Math.round(item.quantity * item.unitPrice);
      const taxAmount = Math.round(amount * item.taxRatePct / 100);
      return { ...item, amount, taxAmount };
    });
    const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
    const taxTotal = items.reduce((sum, item) => sum + item.taxAmount, 0);
    const total = subtotal + taxTotal;
    const receiptNo = `H2O-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const [invoice] = await models.Invoice.create([{
      patientId: patient._id, branchId: parsed.data.branchId, idempotencyKey: parsed.data.idempotencyKey,
      receiptNo, kind: 'service', items, subtotal, taxTotal, total,
      paymentMethod: parsed.data.paymentMethod, status: 'issued'
    }]);
    if (parsed.data.paymentMethod !== 'unpaid') {
      await models.Payment.create([{
        invoiceId: invoice._id, patientId: patient._id, branchId: parsed.data.branchId,
        items: [{ name: `Phiếu ${receiptNo}`, amount: total }], total,
        status: 'succeeded', idempotencyKey: parsed.data.idempotencyKey
      }]);
      invoice.status = 'paid';
      invoice.paidAt = new Date();
      await invoice.save();
    }
    const invoiceForResponse: any = invoice.toObject();
    invoiceForResponse.patientId = { _id: patient._id, code: patient.code, demographics: patient.demographics };
    return reply.code(201).send({ invoice: invoiceForResponse, replayed: false });
  });

  app.post('/invoices/:id/payment', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('billing.manage')(request);
    const parsed = z.object({
      idempotencyKey: z.string().min(12).max(120),
      paymentMethod: z.enum(['cash','bank_transfer','card'])
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const invoice = await models.Invoice.findById((request.params as any).id);
    if (!invoice) return reply.code(404).send({ error: { code: 'INVOICE_NOT_FOUND' } });
    requireBranchScope({ ...request, body: { branchId: String(invoice.branchId) } } as any);
    if (invoice.status === 'paid') return reply.code(409).send({ error: { code: 'INVOICE_ALREADY_PAID' } });
    if (['void','refunded'].includes(invoice.status)) return reply.code(409).send({ error: { code: 'INVOICE_NOT_PAYABLE' } });
    const existing = await models.Payment.findOne({ idempotencyKey: parsed.data.idempotencyKey });
    if (existing) return existing;
    const [payment] = await models.Payment.create([{
      invoiceId: invoice._id, patientId: invoice.patientId, branchId: invoice.branchId,
      items: [{ name: invoice.receiptNo ?? 'Thanh toán hóa đơn', amount: invoice.total ?? 0 }],
      total: invoice.total ?? 0, status: 'succeeded', idempotencyKey: parsed.data.idempotencyKey
    }]);
    invoice.status = 'paid';
    invoice.paymentMethod = parsed.data.paymentMethod;
    invoice.paidAt = new Date();
    await invoice.save();
    return reply.code(201).send({ invoice, payment });
  });

  app.post('/payments', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('billing.manage')(request);
    requireBranchScope(request);
    const idempotencyKey = requireIdempotencyKey(request);
    const existing = await models.Payment.findOne({ idempotencyKey });
    if (existing) return existing;

    const schema = z.object({ invoiceId: z.string().optional(), patientId: z.string(), branchId: z.string(), items: z.array(z.object({ name: z.string(), amount: z.number().nonnegative() })).default([]), discountCode: z.string().optional(), total: z.number().nonnegative(), gatewayRef: z.string().optional() });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return models.Payment.create({ ...parsed.data, idempotencyKey, status: 'pending' });
  });

  app.patch('/payments/:id/status', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('billing.manage')(request);
    const parsed = z.object({ status: z.enum(['pending','succeeded','failed','refunded']), gatewayRef: z.string().optional() }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const payment = await models.Payment.findById((request.params as any).id);
    if (!payment) return reply.code(404).send({ error: { code: 'PAYMENT_NOT_FOUND' } });
    requireBranchScope({ ...request, body: { branchId: String(payment.branchId) } } as any);
    const saved = await models.Payment.findByIdAndUpdate(payment._id, { $set: parsed.data }, { new: true });
    if (parsed.data.status === 'refunded' && payment.invoiceId) {
      await models.Invoice.findByIdAndUpdate(payment.invoiceId, { $set: { status: 'refunded' } });
    }
    return saved;
  });

  app.post('/refunds', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('billing.manage')(request);
    const parsed = z.object({ paymentId: z.string(), branchId: z.string(), reason: z.string().min(3) }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    requireBranchScope(request);
    const payment = await models.Payment.findById(parsed.data.paymentId);
    if (!payment || String(payment.branchId) !== parsed.data.branchId) return reply.code(404).send({ error: { code: 'PAYMENT_NOT_FOUND' } });
    const refunded = await models.Payment.findByIdAndUpdate(payment._id, { $set: { status: 'refunded' } }, { new: true });
    if (payment.invoiceId) await models.Invoice.findByIdAndUpdate(payment.invoiceId, { $set: { status: 'refunded' } });
    return refunded;
  });
});
