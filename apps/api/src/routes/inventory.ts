import fp from 'fastify-plugin';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { z } from 'zod';
import { models } from '../models/index.js';
import { requireBranchScope, requirePermission } from '../middleware/rbac.js';

function assertBranchScope(request: any) {
  const user = request.user as { roles?: string[] } | undefined;
  if (!user?.roles?.includes('super_admin')) requireBranchScope(request);
}

export default fp(async (app) => {
  app.get('/inventory/products', { onRequest: [(app as any).authenticate] }, async (request) => {
    await requirePermission('inventory.manage')(request);
    const branchId = (request.query as any)?.branchId as string | undefined;
    assertBranchScope(request);
    const filter = branchId ? { 'branches.branchId': new mongoose.Types.ObjectId(branchId) } : {};
    return models.Product.find(filter).sort({ name: 1 });
  });

  app.post('/inventory/products', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('inventory.manage')(request);
    if (!(request.user as any)?.roles?.includes('super_admin')) return reply.code(403).send({ error: { code: 'OWNER_ONLY_PRODUCT_MANAGEMENT' } });
    const parsed = z.object({
      branchId: z.string().regex(/^[a-f\d]{24}$/i),
      code: z.string().trim().min(2).max(60),
      name: z.string().trim().min(2).max(200),
      inventoryCategory: z.string().trim().min(2).max(100),
      unit: z.string().trim().min(1).max(40),
      volume: z.string().max(80).optional(),
      activeIngredients: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
      purchasePrice: z.number().nonnegative(),
      sellingPrice: z.number().nonnegative(),
      taxRatePct: z.number().min(0).max(100).default(0),
      reorderLevel: z.number().nonnegative().default(0)
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    requireBranchScope(request);
    const [branchExists, duplicate] = await Promise.all([
      models.Branch.exists({ _id: parsed.data.branchId }),
      models.Product.exists({ code: parsed.data.code })
    ]);
    if (!branchExists) return reply.code(404).send({ error: { code: 'BRANCH_NOT_FOUND' } });
    if (duplicate) return reply.code(409).send({ error: { code: 'PRODUCT_CODE_EXISTS' } });
    return reply.code(201).send(await models.Product.create({
      ...parsed.data, active: true, priceBasis: 'clinic_set',
      branches: [{ branchId: parsed.data.branchId, quantity: 0, reorderLevel: parsed.data.reorderLevel }]
    }));
  });

  app.patch('/inventory/products/:id/prices', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('inventory.manage')(request);
    if (!(request.user as any)?.roles?.includes('super_admin')) {
      return reply.code(403).send({ error: { code: 'OWNER_ONLY_PRICE_UPDATE' } });
    }
    requireBranchScope(request);
    const parsed = z.object({
      branchId: z.string().regex(/^[a-f\d]{24}$/i),
      purchasePrice: z.number().nonnegative(),
      sellingPrice: z.number().nonnegative(),
      taxRatePct: z.number().min(0).max(100).optional()
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const product = await models.Product.findByIdAndUpdate(
      (request.params as any).id,
      { $set: {
        purchasePrice: parsed.data.purchasePrice, sellingPrice: parsed.data.sellingPrice,
        ...(parsed.data.taxRatePct == null ? {} : { taxRatePct: parsed.data.taxRatePct }),
        priceBasis: 'clinic_set'
      } },
      { new: true, runValidators: true }
    );
    if (!product) return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND' } });
    return product;
  });

  app.get('/inventory/summary', { onRequest: [(app as any).authenticate] }, async (request) => {
    await requirePermission('inventory.manage')(request);
    const query = request.query as any;
    assertBranchScope(request);
    const branchObjectId = query.branchId ? new mongoose.Types.ObjectId(query.branchId) : undefined;
    const movementMatch = branchObjectId ? { branchId: branchObjectId } : {};
    const [stock, movementTotals] = await Promise.all([
      models.Product.aggregate([
        { $unwind: '$branches' },
        ...(branchObjectId ? [{ $match: { 'branches.branchId': branchObjectId } }] : []),
        { $group: {
          _id: null,
          quantity: { $sum: '$branches.quantity' },
          costValue: { $sum: { $multiply: ['$branches.quantity', { $ifNull: ['$purchasePrice', 0] }] } },
          retailValue: { $sum: { $multiply: ['$branches.quantity', { $ifNull: ['$sellingPrice', 0] }] } },
          lowStockCount: { $sum: { $cond: [{ $lte: ['$branches.quantity', { $ifNull: ['$branches.reorderLevel', 0] }] }, 1, 0] } }
        } }
      ]),
      models.InventoryMovement.aggregate([
        { $match: movementMatch },
        { $group: {
          _id: null,
          received: { $sum: { $cond: [{ $in: ['$type', ['in', 'return']] }, '$qty', 0] } },
          issued: { $sum: { $cond: [{ $in: ['$type', ['out', 'dispense']] }, '$qty', 0] } }
        } }
      ])
    ]);
    return {
      quantityOnHand: stock[0]?.quantity ?? 0,
      inventoryCostValue: stock[0]?.costValue ?? 0,
      retailValue: stock[0]?.retailValue ?? 0,
      lowStockCount: stock[0]?.lowStockCount ?? 0,
      receivedQuantity: movementTotals[0]?.received ?? 0,
      issuedQuantity: movementTotals[0]?.issued ?? 0
    };
  });

  app.get('/inventory/movements', { onRequest: [(app as any).authenticate] }, async (request) => {
    await requirePermission('inventory.manage')(request);
    const query = request.query as any;
    assertBranchScope(request);
    return models.InventoryMovement.find({
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.productId ? { productId: query.productId } : {})
    }).populate('productId', 'code name unit')
      .populate('branchId', 'code name')
      .populate('createdBy', 'email')
      .sort({ createdAt: -1 }).limit(100);
  });

  app.post('/inventory/movements', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('inventory.manage')(request);
    assertBranchScope(request);
    const parsed = z.object({
      productId: z.string().regex(/^[a-f\d]{24}$/i),
      branchId: z.string().regex(/^[a-f\d]{24}$/i),
      type: z.enum(['in', 'out', 'dispense', 'return']),
      qty: z.number().positive(),
      unitCost: z.number().nonnegative().optional(),
      unitPrice: z.number().nonnegative().optional(),
      taxRatePct: z.number().min(0).max(100).default(0),
      note: z.string().max(500).optional()
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });

    const { productId, branchId, type, qty, unitCost, unitPrice, taxRatePct, note } = parsed.data;
    const increase = type === 'in' || type === 'return';
    const branchObjectId = new mongoose.Types.ObjectId(branchId);
    let updated = false;

    if (increase) {
      const result = await models.Product.updateOne(
        { _id: productId, 'branches.branchId': branchObjectId },
        { $inc: { 'branches.$.quantity': qty } }
      );
      if (result.matchedCount) {
        updated = true;
      } else {
        const product = await models.Product.findById(productId).select('_id');
        if (!product) return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND' } });
        await models.Product.updateOne(
          { _id: productId, 'branches.branchId': { $ne: branchObjectId } },
          { $push: { branches: { branchId: branchObjectId, quantity: qty, reorderLevel: 0 } } }
        );
        updated = true;
      }
    } else {
      const result = await models.Product.updateOne(
        { _id: productId, branches: { $elemMatch: { branchId: branchObjectId, quantity: { $gte: qty } } } },
        { $inc: { 'branches.$.quantity': -qty } }
      );
      if (!result.matchedCount) {
        const product = await models.Product.findById(productId).select('_id');
        if (!product) return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND' } });
        return reply.code(409).send({ error: { code: 'INSUFFICIENT_STOCK', message: 'Tồn kho không đủ để xuất số lượng này' } });
      }
      updated = true;
    }

    try {
      const actorId = (request.user as any)?.sub;
      const taxableUnitAmount = unitPrice ?? unitCost ?? 0;
      const movement = await models.InventoryMovement.create({
        productId, branchId, type, qty, unitCost, unitPrice, taxRatePct,
        taxAmount: Math.round(taxableUnitAmount * qty * taxRatePct / 100),
        note, createdBy: actorId
      });
      return movement;
    } catch (error) {
      if (updated) {
        await models.Product.updateOne(
          { _id: productId, 'branches.branchId': branchObjectId },
          { $inc: { 'branches.$.quantity': increase ? -qty : qty } }
        );
      }
      throw error;
    }
  });

  app.post('/inventory/dispense', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('inventory.manage')(request);
    await requirePermission('billing.manage')(request);
    assertBranchScope(request);
    const parsed = z.object({
      branchId: z.string().regex(/^[a-f\d]{24}$/i),
      idempotencyKey: z.string().min(12).max(120),
      patient: z.object({ fullName: z.string().trim().min(2).max(120), phone: z.string().trim().min(8).max(30) }),
      paymentMethod: z.enum(['cash','bank_transfer','card','unpaid']),
      items: z.array(z.object({
        productId: z.string().regex(/^[a-f\d]{24}$/i),
        qty: z.number().positive(),
        unitPrice: z.number().nonnegative().optional(),
        taxRatePct: z.number().min(0).max(100).optional()
      })).min(1).max(50)
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    if (new Set(parsed.data.items.map(item => item.productId)).size !== parsed.data.items.length) {
      return reply.code(400).send({ error: { code: 'DUPLICATE_PRODUCTS', message: 'Mỗi mặt hàng chỉ xuất hiện một lần trong một phiếu' } });
    }

    const existing = await models.Invoice.findOne({ idempotencyKey: parsed.data.idempotencyKey });
    if (existing) return { invoice: existing, replayed: true };

    const branchObjectId = new mongoose.Types.ObjectId(parsed.data.branchId);
    const productIds = parsed.data.items.map(item => new mongoose.Types.ObjectId(item.productId));
    const products = await models.Product.find({ _id: { $in: productIds } });
    if (products.length !== parsed.data.items.length) return reply.code(404).send({ error: { code: 'PRODUCT_NOT_FOUND' } });
    const productById = new Map(products.map(product => [String(product._id), product]));
    const invoiceItems = parsed.data.items.map(item => {
      const product = productById.get(item.productId)!;
      const stock = product.branches.find((entry: any) => String(entry.branchId) === parsed.data.branchId);
      if (!stock) throw Object.assign(new Error(`Mặt hàng ${product.name} chưa được khai báo tại chi nhánh này`), { statusCode: 409, code: 'BRANCH_STOCK_NOT_FOUND' });
      if (Number(stock.quantity ?? 0) < item.qty) throw Object.assign(new Error(`Tồn kho ${product.name} không đủ`), { statusCode: 409, code: 'INSUFFICIENT_STOCK' });
      const unitPrice = item.unitPrice ?? product.sellingPrice ?? 0;
      const taxRatePct = item.taxRatePct ?? product.taxRatePct ?? 0;
      const amount = Math.round(unitPrice * item.qty);
      const taxAmount = Math.round(amount * taxRatePct / 100);
      return { product, item, unitPrice, taxRatePct, amount, taxAmount };
    });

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

    const adjusted: string[] = [];
    let invoice: any;
    try {
      for (const { product, item } of invoiceItems) {
        const result = await models.Product.updateOne(
          { _id: product._id, branches: { $elemMatch: { branchId: branchObjectId, quantity: { $gte: item.qty } } } },
          { $inc: { 'branches.$.quantity': -item.qty } }
        );
        if (!result.matchedCount) throw Object.assign(new Error(`Tồn kho ${product.name} vừa thay đổi; kiểm tra lại số lượng`), { statusCode: 409, code: 'INSUFFICIENT_STOCK' });
        adjusted.push(String(product._id));
      }

      const subtotal = invoiceItems.reduce((sum, row) => sum + row.amount, 0);
      const taxTotal = invoiceItems.reduce((sum, row) => sum + row.taxAmount, 0);
      const total = subtotal + taxTotal;
      const receiptNo = `H2O-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const [createdInvoice] = await models.Invoice.create([{
        patientId: patient._id, branchId: branchObjectId, idempotencyKey: parsed.data.idempotencyKey,
        receiptNo, kind: 'pharmacy',
        items: invoiceItems.map(({ product, item, unitPrice, taxRatePct, amount, taxAmount }) => ({
          productId: product._id, code: product.code, name: product.name,
          quantity: item.qty, unitPrice, amount, taxRatePct, taxAmount
        })),
        subtotal, taxTotal, total, paymentMethod: parsed.data.paymentMethod,
        status: parsed.data.paymentMethod === 'unpaid' ? 'issued' : 'paid',
        paidAt: parsed.data.paymentMethod === 'unpaid' ? undefined : new Date()
      }]);
      invoice = createdInvoice;
      await models.InventoryMovement.create(invoiceItems.map(({ product, item, unitPrice, taxRatePct, taxAmount }) => ({
        productId: product._id, branchId: branchObjectId, type: 'dispense', qty: item.qty,
        unitCost: product.purchasePrice ?? 0, unitPrice, taxRatePct, taxAmount,
        note: `Phiếu ${receiptNo}`, refId: createdInvoice._id, createdBy: (request as any).user.sub
      })));

      if (parsed.data.paymentMethod !== 'unpaid') {
        await models.Payment.create({
          invoiceId: createdInvoice._id, patientId: patient._id, branchId: branchObjectId,
          items: [{ name: `Phiếu thuốc ${receiptNo}`, amount: total }], total,
          status: 'succeeded', idempotencyKey: parsed.data.idempotencyKey
        });
      }
      const invoiceForResponse: any = createdInvoice.toObject();
      invoiceForResponse.patientId = {
        _id: patient._id, code: patient.code, demographics: patient.demographics
      };
      return reply.code(201).send({ invoice: invoiceForResponse, replayed: false });
    } catch (error: any) {
      for (const productId of adjusted) {
        await models.Product.updateOne(
          { _id: productId, 'branches.branchId': branchObjectId },
          { $inc: { 'branches.$.quantity': invoiceItems.find(row => String(row.product._id) === productId)!.item.qty } }
        );
      }
      if (invoice) {
        await models.InventoryMovement.deleteMany({ refId: invoice._id });
        await models.Payment.deleteMany({ invoiceId: invoice._id });
        await models.Invoice.deleteOne({ _id: invoice._id });
      }
      if (error?.code === 11000) {
        const replay = await models.Invoice.findOne({ idempotencyKey: parsed.data.idempotencyKey });
        if (replay) return { invoice: replay, replayed: true };
      }
      throw error;
    }
  });
});
