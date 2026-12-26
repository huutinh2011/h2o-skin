import fp from 'fastify-plugin';
import { z } from 'zod';
import { models } from '../models/index.js';
import { requireBranchScope, requirePermission } from '../middleware/rbac.js';
import { normalizePhone } from '../utils/phone.js';

function actorId(request: any) {
  return request.user.sub as string;
}

function isPatient(request: any) {
  return request.user.roles?.includes('patient') === true;
}

export default fp(async (app) => {
  app.get('/patients', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('patients.read')(request);
    const query = z.object({
      branchId: z.string().regex(/^[a-f\d]{24}$/i),
      search: z.string().trim().max(120).optional()
    }).safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: query.error.flatten() } });
    requireBranchScope(request);

    const appointments = await models.Appointment.find({ branchId: query.data.branchId }).select('patientId startAt status');
    const appointmentCounts = new Map<string, { count: number; lastVisitAt: Date | null }>();
    for (const appointment of appointments) {
      const key = String(appointment.patientId);
      const current = appointmentCounts.get(key) ?? { count: 0, lastVisitAt: null };
      current.count++;
      if (appointment.status === 'completed' && (!current.lastVisitAt || appointment.startAt > current.lastVisitAt)) {
        current.lastVisitAt = appointment.startAt;
      }
      appointmentCounts.set(key, current);
    }

    const accountPatients = await models.Patient.find({ userId: { $exists: true } }).select('_id');
    const patientIds = [...new Set([...appointmentCounts.keys(), ...accountPatients.map(patient => String(patient._id))])];
    const filter: Record<string, unknown> = { _id: { $in: patientIds } };
    if (query.data.search) {
      const escaped = query.data.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = new RegExp(escaped, 'i');
      filter.$or = [
        { code: match }, { 'demographics.fullName': match },
        { 'demographics.phone': match }, { 'demographics.email': match }
      ];
    }
    const patients = await models.Patient.find(filter)
      .select('code demographics userId createdAt')
      .populate('userId', 'email status displayName')
      .sort({ updatedAt: -1 }).limit(500);
    const unlinkedPhones = patients.filter(patient => !patient.userId).map(patient => normalizePhone(patient.demographics?.phone ?? '')).filter(Boolean);
    const possibleAccounts = unlinkedPhones.length
      ? await models.User.find({ roles: 'patient', phone: { $exists: true } }).select('phone displayName').limit(2000)
      : [];
    const matchingAccounts = new Map(possibleAccounts
      .filter(user => user.displayName)
      .map(user => [
        `${normalizePhone(user.phone ?? '')}|${user.displayName!.trim().toLocaleLowerCase('vi')}`,
        String(user._id)
      ]));

    return patients.map(patient => {
      const counts = appointmentCounts.get(String(patient._id)) ?? { count: 0, lastVisitAt: null };
      const identity = `${normalizePhone(patient.demographics?.phone ?? '')}|${patient.demographics?.fullName?.trim().toLocaleLowerCase('vi') ?? ''}`;
      return {
        _id: patient._id, code: patient.code, demographics: patient.demographics,
        account: patient.userId ? { email: (patient.userId as any).email, status: (patient.userId as any).status } : null,
        matchingAccountId: !patient.userId ? matchingAccounts.get(identity) ?? null : null,
        appointmentCount: counts.count, lastVisitAt: counts.lastVisitAt
      };
    });
  });

  app.post('/patients/:id/link-account', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    await requirePermission('patients.write')(request);
    const parsed = z.object({
      branchId: z.string().regex(/^[a-f\d]{24}$/i),
      userId: z.string().regex(/^[a-f\d]{24}$/i)
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    requireBranchScope(request);
    const patient = await models.Patient.findById((request.params as any).id);
    if (!patient) return reply.code(404).send({ error: { code: 'PATIENT_NOT_FOUND' } });
    if (patient.userId) return reply.code(409).send({ error: { code: 'PATIENT_ALREADY_LINKED' } });
    const user = await models.User.findOne({ _id: parsed.data.userId, roles: 'patient', status: 'active' });
    if (!user) return reply.code(404).send({ error: { code: 'PATIENT_ACCOUNT_NOT_FOUND' } });
    const samePhone = normalizePhone(patient.demographics?.phone ?? '') === normalizePhone(user.phone ?? '');
    const sameName = patient.demographics?.fullName?.trim().toLocaleLowerCase('vi') === user.displayName?.trim().toLocaleLowerCase('vi');
    if (!samePhone || !sameName) {
      return reply.code(409).send({ error: { code: 'IDENTITY_MISMATCH', message: 'Tên và số điện thoại hồ sơ không khớp tài khoản.' } });
    }
    patient.userId = user._id;
    if (!patient.demographics?.email && user.email) patient.set('demographics.email', user.email);
    await patient.save();
    await models.AuditLog.create({
      actorId: actorId(request), roles: (request as any).user.roles,
      action: 'patient.account_linked', resourceType: 'Patient', resourceId: patient._id,
      branchId: parsed.data.branchId, diff: { userId: String(user._id) },
      ip: request.ip, userAgent: request.headers['user-agent']
    });
    return { success: true };
  });

  app.get('/portal/records', { onRequest: [(app as any).authenticate] }, async (request, reply) => {
    if (!isPatient(request)) return reply.code(403).send({ error: { code: 'PATIENT_ACCOUNT_REQUIRED' } });
    const user = await models.User.findById(actorId(request)).select('displayName email phone');
    if (!user) return reply.code(401).send({ error: { code: 'ACCOUNT_NOT_FOUND' } });
    const patient = await models.Patient.findOne({ userId: user._id }).select('code demographics allergies medicalHistory consentFlags');
    if (!patient) return {
      linked: false, account: { displayName: user.displayName, email: user.email },
      message: 'Tài khoản đã đăng nhập nhưng hồ sơ điều trị cũ chưa được xác minh/liên kết bởi H2O Skin.'
    };

    const [appointments, encounters, prescriptions, invoices, subscriptions] = await Promise.all([
      models.Appointment.find({ patientId: patient._id }).populate('serviceId', 'name').populate('branchId', 'name')
        .sort({ startAt: -1 }).limit(100),
      models.Encounter.find({ patientId: patient._id, signedAt: { $exists: true } })
        .select('appointmentId chiefComplaint diagnosis assessment treatmentPlan patientInstructions followUpAt signedAt createdAt')
        .populate('appointmentId', 'startAt serviceId').sort({ signedAt: -1 }).limit(100),
      models.Prescription.find({ patientId: patient._id, status: { $in: ['signed', 'dispensed'] } })
        .select('items status dispensedAt createdAt').sort({ createdAt: -1 }).limit(100),
      models.Invoice.find({ patientId: patient._id })
        .select('receiptNo items subtotal taxTotal total status createdAt').sort({ createdAt: -1 }).limit(100),
      models.PackageSubscription.find({ patientId: patient._id }).populate('planId', 'name')
        .sort({ createdAt: -1 }).limit(100)
    ]);

    await models.AuditLog.create({
      actorId: user._id, roles: ['patient'], action: 'patient.portal.records_viewed',
      resourceType: 'Patient', resourceId: patient._id, ip: request.ip,
      userAgent: request.headers['user-agent']
    });
    if (encounters.length) {
      const appointmentIds = encounters.map(encounter => encounter.appointmentId).filter(Boolean);
      const encounterAppointments = await models.Appointment.find({ _id: { $in: appointmentIds } }).select('_id branchId');
      const branchByAppointment = new Map(encounterAppointments.map(item => [String(item._id), item.branchId]));
      await models.AuditLog.insertMany(encounters.map(encounter => ({
        actorId: user._id, roles: ['patient'], action: 'patient.portal.encounter_viewed',
        resourceType: 'Encounter', resourceId: encounter._id,
        branchId: encounter.appointmentId ? branchByAppointment.get(String(encounter.appointmentId)) : undefined,
        ip: request.ip, userAgent: request.headers['user-agent']
      })));
    }
    return {
      linked: true, patient, appointments, encounters, prescriptions, invoices, subscriptions
    };
  });
});
