import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { connectDatabase } from './database.js';
import { errorHandler } from './middleware/error-handler.js';
import authPlugin from './plugins/auth.js';
import catalogRoutes from './routes/catalog.js';
import appointmentRoutes from './routes/appointments.js';
import clinicalRoutes from './routes/clinical.js';
import billingRoutes from './routes/billing.js';
import adminRoutes from './routes/admin.js';
import inventoryRoutes from './routes/inventory.js';
import equipmentRoutes from './routes/equipment.js';
import publicBookingRoutes from './routes/public-bookings.js';
import patientRoutes from './routes/patients.js';
import { createSignedGetUrl, createSignedUploadUrl } from './utils/signed-url.js';
import { z } from 'zod';
import { models } from './models/index.js';
import { requirePermission } from './middleware/rbac.js';

const app = Fastify({ logger: true, requestIdHeader: 'x-request-id' });
app.setErrorHandler(errorHandler);

app.get('/health', async () => ({ status: 'ok', service: 'dermacare-api' }));

const port = Number(process.env.PORT ?? 4000);
const mongoUri = process.env.MONGO_URI;

async function start() {
  if (process.env.NODE_ENV === 'production' && !mongoUri) {
    throw new Error('Production requires MONGO_URI.');
  }
  await app.register(helmet, { crossOriginResourcePolicy: { policy: 'same-origin' } });
  await app.register(cors, {
    origin: (process.env.CORS_ORIGINS ?? 'http://localhost:5173').split(',').map((value) => value.trim()),
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID', 'Idempotency-Key'],
    credentials: true
  });
  await app.register(rateLimit, { global: true, max: 100, timeWindow: '1 minute' });
  await app.register(authPlugin);
  await app.register(catalogRoutes);
  await app.register(appointmentRoutes);
  await app.register(clinicalRoutes);
  await app.register(billingRoutes);
  await app.register(adminRoutes);
  await app.register(inventoryRoutes);
  await app.register(equipmentRoutes);
  await app.register(publicBookingRoutes);
  await app.register(patientRoutes);
  app.post('/storage/upload-url', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('emr.write')(request);
    const parsed = z.object({
      patientId: z.string().regex(/^[a-f\d]{24}$/i),
      fileName: z.string().trim().min(1).max(200),
      contentType: z.enum(['image/jpeg','image/png','image/webp'])
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const patient = await models.Patient.findById(parsed.data.patientId).select('_id');
    if (!patient) return reply.code(404).send({ error: { code: 'PATIENT_NOT_FOUND' } });
    const safeFileName = parsed.data.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const objectKey = `clinical/${patient._id}/${Date.now()}-${safeFileName}`;
    const uploadUrl = await createSignedUploadUrl(objectKey, parsed.data.contentType);
    await models.AuditLog.create({
      actorId: (request as any).user.sub, roles: (request as any).user.roles,
      action: 'clinical_photo.upload_url_issued', resourceType: 'Patient',
      resourceId: patient._id, ip: request.ip, userAgent: request.headers['user-agent']
    });
    return { objectKey, uploadUrl };
  });
  app.post('/storage/read-url', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('emr.read')(request);
    const parsed = z.object({ objectKey: z.string().min(1).max(1000) }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const encounter = await models.Encounter.findOne({ 'photos.objectKey': parsed.data.objectKey }).select('_id patientId appointmentId');
    if (!encounter) return reply.code(404).send({ error: { code: 'CLINICAL_PHOTO_NOT_FOUND' } });
    const appointment = encounter.appointmentId ? await models.Appointment.findById(encounter.appointmentId).select('branchId') : null;
    const url = await createSignedGetUrl(parsed.data.objectKey);
    await models.AuditLog.create({
      actorId: (request as any).user.sub, roles: (request as any).user.roles,
      action: 'clinical_photo.read_url_issued', resourceType: 'Encounter',
      resourceId: encounter._id, branchId: appointment?.branchId,
      diff: { objectKey: parsed.data.objectKey }, ip: request.ip,
      userAgent: request.headers['user-agent']
    });
    return { url };
  });
  if (mongoUri) await connectDatabase(mongoUri);
  await app.listen({ port, host: '0.0.0.0' });
}

start().catch((error) => {
  app.log.error(error);
  process.exit(1);
});
