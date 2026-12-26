import crypto from 'node:crypto';
import fp from 'fastify-plugin';
import mongoose from 'mongoose';
import { z } from 'zod';
import { models } from '../models/index.js';
import { activeBookingLocks } from '../services/booking-lock.js';
import { normalizePhone } from '../utils/phone.js';

const requestSchema = z.object({
  branchId: z.string().regex(/^[a-f\d]{24}$/i),
  serviceId: z.string().regex(/^[a-f\d]{24}$/i),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(8).max(30)
});

function vietnamWeekday(date: string) {
  return new Date(`${date}T12:00:00+07:00`).getUTCDay();
}

function vietnamDateTime(date: string, time: string) {
  return new Date(`${date}T${time}:00+07:00`);
}

async function findAllocation(branchId: string, startAt: Date, endAt: Date) {
  const branch = await models.Branch.findById(branchId);
  if (!branch) return undefined;
  const roomIds = (branch.rooms ?? []).filter((room: any) => room.active !== false).map((room: any) => room.code);
  if (!roomIds.length) return undefined;

  const clinicLocalStart = new Date(startAt.getTime() + 7 * 60 * 60 * 1000);
  const clinicLocalEnd = new Date(endAt.getTime() + 7 * 60 * 60 * 1000);
  const day = clinicLocalStart.toISOString().slice(0, 10);
  const localStartTime = clinicLocalStart.toISOString().slice(11, 16);
  const localEndTime = clinicLocalEnd.toISOString().slice(11, 16);
  const weekday = vietnamWeekday(day);
  const profiles = await models.StaffProfile.find({ 'schedules.branchId': new mongoose.Types.ObjectId(branchId) }).populate('userId');
  const doctors = profiles.flatMap((profile: any) => {
    const user = profile.userId;
    if (!user || user.status !== 'active' || !user.roles?.includes('doctor')) return [];
    const schedule = (profile.schedules ?? []).find((item: any) =>
      String(item.branchId) === branchId &&
      item.weekday === weekday &&
      item.startTime <= localStartTime &&
      item.endTime >= localEndTime
    );
    return schedule ? [{ doctorId: String(user._id), schedule }] : [];
  });
  if (!doctors.length) return undefined;

  const overlaps = await models.Appointment.find({
    branchId,
    status: { $nin: ['cancelled', 'no_show'] },
    startAt: { $lt: endAt },
    endAt: { $gt: startAt }
  }).select('doctorId roomId deviceId startAt endAt status');

  for (const doctor of doctors) {
    for (const roomId of roomIds) {
      const conflict = overlaps.some((appointment: any) =>
        (String(appointment.doctorId ?? '') === doctor.doctorId || appointment.roomId === roomId) &&
        appointment.status !== 'cancelled' &&
        appointment.status !== 'no_show'
      );
      if (!conflict) return { doctorId: doctor.doctorId, roomId };
    }
  }
  return undefined;
}

async function getAvailability(branchId: string, serviceId: string, date: string) {
  const branch = await models.Branch.findById(branchId);
  const service = await models.Service.findOne({ _id: serviceId, active: true });
  if (!branch || !service || !service.branchIds.some((id: any) => String(id) === branchId)) return undefined;

  const durationMin = service.durationMin ?? 30;
  const slots: Array<{ startAt: string; endAt: string; time: string }> = [];
  for (let minute = 9 * 60; minute + durationMin <= 17 * 60; minute += 30) {
    const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
    const startAt = vietnamDateTime(date, time);
    const endAt = new Date(startAt.getTime() + durationMin * 60_000);
    if (startAt <= new Date()) continue;
    if (await findAllocation(branchId, startAt, endAt)) slots.push({ startAt: startAt.toISOString(), endAt: endAt.toISOString(), time });
  }
  return slots;
}

export default fp(async (app) => {
  app.get('/appointments/availability', async (request, reply) => {
    const parsed = z.object({
      branchId: z.string().regex(/^[a-f\d]{24}$/i),
      serviceId: z.string().regex(/^[a-f\d]{24}$/i),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
    }).safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const { branchId, serviceId, date } = parsed.data;
    if (Number.isNaN(Date.parse(`${date}T12:00:00+07:00`))) return reply.code(400).send({ error: { code: 'INVALID_DATE' } });
    const slots = await getAvailability(branchId, serviceId, date);
    if (!slots) return reply.code(404).send({ error: { code: 'SERVICE_NOT_AVAILABLE_AT_BRANCH' } });
    return slots;
  });

  app.post('/appointments/public-booking', {
    onRequest: [async (request: any) => {
      if (request.headers.authorization) await request.jwtVerify();
    }]
  }, async (request, reply) => {
    const parsed = requestSchema.extend({ startAt: z.coerce.date() }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const { branchId, serviceId, date, fullName, startAt } = parsed.data;
    const phone = normalizePhone(parsed.data.phone);
    if (phone.length < 8) return reply.code(400).send({ error: { code: 'INVALID_PHONE' } });
    if (startAt <= new Date() || startAt.toISOString().slice(0, 10) !== date) {
      return reply.code(400).send({ error: { code: 'INVALID_APPOINTMENT_TIME' } });
    }

    const branch = await models.Branch.findById(branchId);
    const service = await models.Service.findOne({ _id: serviceId, active: true });
    if (!branch || !service || !service.branchIds.some((id: any) => String(id) === branchId)) {
      return reply.code(400).send({ error: { code: 'SERVICE_NOT_AVAILABLE_AT_BRANCH' } });
    }
    const endAt = new Date(startAt.getTime() + (service.durationMin ?? 30) * 60_000);
    const allocation = await findAllocation(branchId, startAt, endAt);
    if (!allocation) return reply.code(409).send({ error: { code: 'SLOT_NO_LONGER_AVAILABLE' } });

    const key = [branchId, allocation.doctorId, allocation.roomId, startAt.toISOString()].join('|');
    if (activeBookingLocks.has(key)) return reply.code(409).send({ error: { code: 'SLOT_NO_LONGER_AVAILABLE' } });
    const booking = (async () => {
      const currentAllocation = await findAllocation(branchId, startAt, endAt);
      if (!currentAllocation || currentAllocation.doctorId !== allocation.doctorId || currentAllocation.roomId !== allocation.roomId) {
        throw Object.assign(new Error('This appointment slot has just been taken'), { statusCode: 409, code: 'SLOT_NO_LONGER_AVAILABLE' });
      }

      let patient;
      const claims = (request as any).user as { sub?: string; roles?: string[] } | undefined;
      if (claims?.roles?.includes('patient')) {
        patient = await models.Patient.findOne({ userId: claims.sub });
        if (!patient) throw Object.assign(new Error('Tài khoản đang chờ H2O Skin xác minh và liên kết hồ sơ.'), { statusCode: 409, code: 'PATIENT_PROFILE_NOT_LINKED' });
        if (normalizePhone(patient.demographics?.phone ?? '') !== phone) {
          throw Object.assign(new Error('Số điện thoại đặt lịch phải trùng với tài khoản bệnh nhân.'), { statusCode: 400, code: 'PATIENT_PHONE_MISMATCH' });
        }
      } else {
        patient = await models.Patient.findOneAndUpdate(
          { 'demographics.phone': phone },
          { $setOnInsert: {
            code: `H2O-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
            demographics: { fullName, phone },
            consentFlags: { medicalRecord: false, photography: false, marketing: false }
          } },
          { upsert: true, new: true, runValidators: true }
        );
        if (patient.userId) {
          throw Object.assign(new Error('Khách hàng này đã có tài khoản. Vui lòng đăng nhập để đặt lịch.'), {
            statusCode: 409, code: 'PATIENT_LOGIN_REQUIRED'
          });
        }
        if (patient.demographics?.fullName !== fullName) {
          patient.set('demographics.fullName', fullName);
          await patient.save();
        }
      }
      const [appointment] = await models.Appointment.create([{
        branchId, patientId: patient._id, serviceId, doctorId: allocation.doctorId,
        roomId: allocation.roomId, startAt, endAt, status: 'pending', sourceUtm: { source: 'h2o-skin-website' }
      }]);
      return { appointmentId: appointment._id, status: appointment.status, startAt: appointment.startAt, message: 'Đã nhận yêu cầu đặt lịch. Phòng khám sẽ liên hệ xác nhận.' };
    })();
    activeBookingLocks.set(key, booking);
    try {
      return reply.code(201).send(await booking);
    } finally {
      activeBookingLocks.delete(key);
    }
  });
});
