import fp from 'fastify-plugin';
import { z } from 'zod';
import { models } from '../models/index.js';
import { requirePermission } from '../middleware/rbac.js';

export default fp(async (app) => {
  const encounterSchema = z.object({
    appointmentId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    patientId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
    chiefComplaint: z.string().max(4000).optional(),
    vitals: z.object({
      bloodPressure: z.string().max(30).optional(),
      pulse: z.number().nonnegative().optional(),
      temperatureC: z.number().nonnegative().optional(),
      weightKg: z.number().nonnegative().optional(),
      heightCm: z.number().nonnegative().optional()
    }).optional(),
    skinType: z.string().max(120).optional(),
    fitzpatrickType: z.string().max(40).optional(),
    allergiesReviewed: z.boolean().default(false),
    relevantHistory: z.string().max(6000).optional(),
    examination: z.string().max(6000).optional(),
    lesions: z.array(z.object({ location: z.string().max(200), morphology: z.string().max(300).optional(), severity: z.string().max(100).optional(), notes: z.string().max(1000).optional() })).default([]),
    diagnosis: z.array(z.string().trim().min(1).max(300)).default([]),
    assessment: z.string().max(6000).optional(),
    treatmentPlan: z.string().max(6000).optional(),
    patientInstructions: z.string().max(6000).optional(),
    followUpAt: z.coerce.date().optional(),
    adverseReactions: z.string().max(3000).optional(),
    photos: z.array(z.object({ objectKey: z.string().min(1).max(1000), capturedAt: z.coerce.date().optional(), consentId: z.string().optional(), caption: z.string().max(300).optional() })).max(20).default([])
  });

  app.get('/encounters', { onRequest: [(app as any).authenticate] }, async (request) => {
    await requirePermission('emr.read')(request);
    const query = request.query as any;
    return models.Encounter.find({
      ...(query.patientId ? { patientId: query.patientId } : {}),
      ...(query.appointmentId ? { appointmentId: query.appointmentId } : {})
    }).populate('patientId', 'code demographics allergies medicalHistory')
      .populate('doctorId', 'email')
      .sort({ createdAt: -1 }).limit(200);
  });

  app.post('/encounters', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('emr.write')(request);
    const parsed = encounterSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    let patientId = parsed.data.patientId;
    if (parsed.data.appointmentId) {
      const appointment = await models.Appointment.findById(parsed.data.appointmentId).select('patientId');
      if (!appointment) return reply.code(404).send({ error: { code: 'APPOINTMENT_NOT_FOUND' } });
      if (patientId && patientId !== String(appointment.patientId)) return reply.code(400).send({ error: { code: 'PATIENT_APPOINTMENT_MISMATCH' } });
      patientId = String(appointment.patientId);
    }
    if (!patientId) return reply.code(400).send({ error: { code: 'PATIENT_OR_APPOINTMENT_REQUIRED' } });
    const actorId = (request as any).user.sub;
    const encounter = await models.Encounter.create({ ...parsed.data, patientId, doctorId: actorId });
    return encounter;
  });

  app.patch('/encounters/:id', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('emr.write')(request);
    const parsed = encounterSchema.partial().safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const encounter = await models.Encounter.findById((request.params as any).id);
    if (!encounter) return reply.code(404).send({ error: { code: 'ENCOUNTER_NOT_FOUND' } });
    if (encounter.signedAt) return reply.code(409).send({ error: { code: 'ENCOUNTER_ALREADY_SIGNED' } });
    if (parsed.data.appointmentId && String(encounter.appointmentId) !== parsed.data.appointmentId) return reply.code(400).send({ error: { code: 'APPOINTMENT_IMMUTABLE' } });
    if (parsed.data.patientId && String(encounter.patientId) !== parsed.data.patientId) return reply.code(400).send({ error: { code: 'PATIENT_IMMUTABLE' } });
    Object.assign(encounter, parsed.data);
    await encounter.save();
    return encounter;
  });

  app.post('/encounters/:id/sign', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('emr.write')(request);
    const encounter = await models.Encounter.findById((request.params as any).id);
    if (!encounter) return reply.code(404).send({ error: { code: 'ENCOUNTER_NOT_FOUND' } });
    if (encounter.signedAt) return reply.code(409).send({ error: { code: 'ENCOUNTER_ALREADY_SIGNED' } });
    encounter.signedAt = new Date();
    encounter.signedBy = (request as any).user.sub;
    await encounter.save();
    return encounter;
  });

  app.get('/prescriptions', { onRequest: [(app as any).authenticate] }, async (request) => {
    await requirePermission('prescriptions.write')(request);
    const query = request.query as any;
    return models.Prescription.find({
      ...(query.patientId ? { patientId: query.patientId } : {}),
      ...(query.encounterId ? { encounterId: query.encounterId } : {})
    }).sort({ createdAt: -1 }).limit(200);
  });

  app.post('/prescriptions', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('prescriptions.write')(request);
    const schema = z.object({ encounterId: z.string(), patientId: z.string(), doctorId: z.string(), items: z.array(z.object({ productId: z.string().optional(), name: z.string(), instructions: z.string(), quantity: z.number().positive() })).min(1) });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const encounter = await models.Encounter.findById(parsed.data.encounterId);
    if (!encounter || String(encounter.patientId) !== parsed.data.patientId) return reply.code(400).send({ error: { code: 'ENCOUNTER_PATIENT_MISMATCH' } });
    return models.Prescription.create({ ...parsed.data, doctorId: (request as any).user.sub });
  });

  app.post('/treatment-subscriptions', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('emr.write')(request);
    const schema = z.object({ patientId: z.string(), planId: z.string(), totalSessions: z.number().int().positive(), remainingSessions: z.number().int().nonnegative(), expiresAt: z.coerce.date() });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return models.PackageSubscription.create(parsed.data);
  });
});
