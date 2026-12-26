import fp from 'fastify-plugin';
import mongoose from 'mongoose';
import { z } from 'zod';
import { models } from '../models/index.js';
import { requireBranchScope, requirePermission } from '../middleware/rbac.js';
import { hasBookingConflict } from '../services/appointment.js';
import { activeBookingLocks } from '../services/booking-lock.js';

export default fp(async (app) => {
  app.get('/staff/doctors', { onRequest: [(app as any).authenticate] }, async (request) => {
    await requirePermission('appointments.manage')(request);
    requireBranchScope(request);
    const branchId = (request.query as any)?.branchId;
    if (!branchId) throw Object.assign(new Error('branchId is required'), { statusCode: 400, code: 'BRANCH_REQUIRED' });
    const profiles = await models.StaffProfile.find({ 'schedules.branchId': branchId }).populate({
      path: 'userId', match: { status: 'active', roles: 'doctor' }, select: 'email phone roles'
    });
    return profiles.filter((profile: any) => profile.userId).map((profile: any) => ({
      _id: profile.userId._id, email: profile.userId.email, phone: profile.userId.phone,
      specialties: profile.specialties, schedules: profile.schedules.filter((schedule: any) => String(schedule.branchId) === branchId)
    }));
  });

  app.get('/appointments', { onRequest: [(app as any).authenticate] }, async (request) => {
    const query = request.query as any;
    await requirePermission('appointments.manage')(request);
    requireBranchScope(request);
    const appointments = await models.Appointment.find({ ...(query.branchId ? { branchId: query.branchId } : {}), ...(query.patientId ? { patientId: query.patientId } : {}), ...(query.status ? { status: query.status } : {}), ...(query.from || query.to ? { startAt: { ...(query.from ? { $gte: new Date(query.from) } : {}), ...(query.to ? { $lt: new Date(query.to) } : {}) } } : {}) })
      .populate('patientId', 'code demographics allergies')
      .populate('serviceId', 'code name durationMin referencePrice')
      .populate('doctorId', 'email phone')
      .populate('branchId', 'code name rooms devices')
      .sort({ startAt: 1 }).limit(500);
    const reminders = await models.AppointmentReminder.find({ appointmentId: { $in: appointments.map(item => item._id) } }).sort({ sentAt: -1 });
    const latestByAppointment = new Map<string, any>();
    for (const reminder of reminders) {
      const key = String(reminder.appointmentId);
      if (!latestByAppointment.has(key)) latestByAppointment.set(key, reminder);
    }
    return appointments.map(item => ({ ...item.toObject(), lastReminder: latestByAppointment.get(String(item._id)) ?? null }));
  });

  app.post('/appointments', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    const schema = z.object({ branchId: z.string(), patientId: z.string(), doctorId: z.string().optional(), serviceId: z.string(), roomId: z.string().optional(), deviceId: z.string().optional(), startAt: z.coerce.date(), endAt: z.coerce.date(), sourceUtm: z.object({ source: z.string().optional(), medium: z.string().optional(), campaign: z.string().optional() }).optional() });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    requireBranchScope(request);
    await requirePermission('appointments.manage')(request);

    const data = parsed.data;
    if (data.endAt <= data.startAt) return reply.code(400).send({ error: { code: 'INVALID_TIME_RANGE' } });
    const key = [data.branchId, data.doctorId ?? 'any', data.roomId ?? 'none', data.startAt.toISOString()].join('|');
    if (activeBookingLocks.has(key)) return reply.code(409).send({ error: { code: 'APPOINTMENT_CONFLICT', message: 'Slot is being booked' } });

    const task = (async () => {
      const overlap = await models.Appointment.findOne({ branchId: data.branchId, status: { $nin: ['cancelled','no_show'] }, startAt: { $lt: data.endAt }, endAt: { $gt: data.startAt }, $or: [{ doctorId: data.doctorId }, ...(data.roomId ? [{ roomId: data.roomId }] : []), ...(data.deviceId ? [{ deviceId: data.deviceId }] : [])] });
      if (overlap && hasBookingConflict(data, {
        doctorId: overlap.doctorId ? String(overlap.doctorId) : undefined,
        roomId: overlap.roomId ?? undefined,
        deviceId: overlap.deviceId ?? undefined,
        startAt: overlap.startAt,
        endAt: overlap.endAt,
        status: overlap.status
      })) throw Object.assign(new Error('Doctor, room or device conflicts with another appointment'), { statusCode: 409, code: 'APPOINTMENT_CONFLICT' });

      const session = await mongoose.startSession();
      let created: any;
      try {
        await session.withTransaction(async () => { [created] = await models.Appointment.create([data], { session }); });
        return created;
      } catch (error: any) {
        if (error?.codeName === 'NoSuchTransaction' || error?.message?.includes('Transaction numbers')) {
          [created] = await models.Appointment.create([data]);
          return created;
        }
        throw error;
      } finally {
        await session.endSession();
      }
    })();
    activeBookingLocks.set(key, task);
    try { return await task; } finally { activeBookingLocks.delete(key); }
  });

  app.patch('/appointments/:id/status', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    const schema = z.object({ status: z.enum(['pending','confirmed','checked_in','in_progress','completed','no_show','cancelled','rescheduled']), branchId: z.string().optional() });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    await requirePermission('appointments.manage')(request);
    const appointment = await models.Appointment.findById((request.params as any).id);
    if (!appointment) return reply.code(404).send({ error: { code: 'APPOINTMENT_NOT_FOUND' } });
    requireBranchScope({ ...request, body: { branchId: String(appointment.branchId) } } as any);
    if (parsed.data.branchId && parsed.data.branchId !== String(appointment.branchId)) return reply.code(400).send({ error: { code: 'BRANCH_MISMATCH' } });
    const previousStatus = appointment.status;
    appointment.status = parsed.data.status;
    await appointment.save();
    if (previousStatus !== appointment.status) {
      await models.AuditLog.create({
        actorId: (request as any).user.sub, roles: (request as any).user.roles,
        action: 'appointment.status_changed', resourceType: 'Appointment', resourceId: appointment._id,
        branchId: appointment.branchId, diff: { from: previousStatus, to: appointment.status },
        ip: request.ip, userAgent: request.headers['user-agent']
      });
    }
    return models.Appointment.findById(appointment._id)
      .populate('patientId', 'code demographics').populate('serviceId', 'code name').populate('doctorId', 'email');
  });

  app.patch('/appointments/:id/coordination', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('appointments.manage')(request);
    const parsed = z.object({
      branchId: z.string().regex(/^[a-f\d]{24}$/i),
      startAt: z.coerce.date(),
      endAt: z.coerce.date(),
      doctorId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
      roomId: z.string().max(80).optional(),
      deviceId: z.string().max(80).optional()
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    requireBranchScope(request);
    const current = await models.Appointment.findOne({ _id: (request.params as any).id, branchId: parsed.data.branchId });
    if (!current) return reply.code(404).send({ error: { code: 'APPOINTMENT_NOT_FOUND' } });
    if (parsed.data.endAt <= parsed.data.startAt) return reply.code(400).send({ error: { code: 'INVALID_TIME_RANGE' } });
    if (['cancelled','no_show'].includes(current.status)) return reply.code(409).send({ error: { code: 'APPOINTMENT_NOT_ACTIVE' } });

    const next = {
      doctorId: parsed.data.doctorId ?? (current.doctorId ? String(current.doctorId) : undefined),
      roomId: parsed.data.roomId ?? current.roomId ?? undefined,
      deviceId: parsed.data.deviceId ?? current.deviceId ?? undefined,
      startAt: parsed.data.startAt,
      endAt: parsed.data.endAt
    };
    const overlaps = await models.Appointment.find({
      _id: { $ne: current._id }, branchId: current.branchId, status: { $nin: ['cancelled','no_show'] },
      startAt: { $lt: next.endAt }, endAt: { $gt: next.startAt }
    }).select('doctorId roomId deviceId startAt endAt status');
    const conflict = overlaps.find((other: any) => hasBookingConflict(next, {
      doctorId: other.doctorId ? String(other.doctorId) : undefined,
      roomId: other.roomId ?? undefined, deviceId: other.deviceId ?? undefined,
      startAt: other.startAt, endAt: other.endAt, status: other.status
    }));
    if (conflict) return reply.code(409).send({ error: { code: 'APPOINTMENT_CONFLICT', message: 'Bác sĩ, phòng hoặc thiết bị đã có lịch trong khung giờ này' } });

    return models.Appointment.findByIdAndUpdate(current._id, { $set: next }, { new: true })
      .populate('patientId', 'code demographics').populate('serviceId', 'code name').populate('doctorId', 'email');
  });

  app.get('/appointments/:id/reminders', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('appointments.manage')(request);
    const appointment = await models.Appointment.findById((request.params as any).id).select('branchId');
    if (!appointment) return reply.code(404).send({ error: { code: 'APPOINTMENT_NOT_FOUND' } });
    requireBranchScope({ ...request, query: { branchId: String(appointment.branchId) } } as any);
    return models.AppointmentReminder.find({ appointmentId: appointment._id }).populate('sentBy', 'email').sort({ sentAt: -1 });
  });

  app.post('/appointments/:id/reminders', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('appointments.manage')(request);
    const parsed = z.object({ channel: z.enum(['sms','zalo','phone','other']), note: z.string().max(300).optional() }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const appointment = await models.Appointment.findById((request.params as any).id);
    if (!appointment) return reply.code(404).send({ error: { code: 'APPOINTMENT_NOT_FOUND' } });
    requireBranchScope({ ...request, body: { branchId: String(appointment.branchId) } } as any);
    const reminder = await models.AppointmentReminder.create({
      appointmentId: appointment._id, branchId: appointment.branchId, patientId: appointment.patientId,
      channel: parsed.data.channel, note: parsed.data.note,
      sentBy: (request as any).user.sub, sentAt: new Date()
    });
    return reply.code(201).send(reminder);
  });
});
