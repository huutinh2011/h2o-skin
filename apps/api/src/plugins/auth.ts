import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import fp from 'fastify-plugin';
import fastifyJwt from '@fastify/jwt';
import { z } from 'zod';
import { models } from '../models/index.js';
import { normalizePhone } from '../utils/phone.js';

const loginSchema = z.object({ email: z.string().email(), password: z.string().min(8), branchId: z.string().optional(), mfaCode: z.string().optional() });

function hashToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function isClinicOwner(roles: string[]) {
  return roles.includes('super_admin');
}

export default fp(async (app) => {
  const jwtSecret = process.env.JWT_ACCESS_SECRET ?? (process.env.NODE_ENV === 'production' ? '' : 'development-access-secret-change-me');
  if (!jwtSecret || (process.env.NODE_ENV === 'production' && jwtSecret.length < 32)) {
    throw new Error('Production requires JWT_ACCESS_SECRET with at least 32 characters.');
  }
  await app.register(fastifyJwt, {
    secret: jwtSecret,
    sign: { expiresIn: process.env.JWT_ACCESS_TTL ?? '15m' }
  });

  app.decorate('authenticate', async (request: any) => {
    await request.jwtVerify();
  });

  app.post('/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const { email, password, mfaCode } = parsed.data;
    const user = await models.User.findOne({ email: email.toLowerCase(), status: 'active' });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return reply.code(401).send({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
    }
    if (!isClinicOwner(user.roles)) {
      return reply.code(403).send({ error: { code: 'OWNER_LOGIN_ONLY', message: 'Only the clinic owner account can access the management console' } });
    }
    if (user.mfa?.enabled && !mfaCode) {
      return reply.code(403).send({ error: { code: 'MFA_REQUIRED', message: 'MFA code is required' } });
    }

    const accessToken = app.jwt.sign({ sub: String(user._id), roles: user.roles, branchIds: user.branchIds.map(String) });
    const refreshToken = crypto.randomBytes(48).toString('base64url');
    await models.RefreshSession.create({
      userId: user._id,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    });
    return { accessToken, refreshToken, expiresIn: 900, roles: user.roles, branchIds: user.branchIds };
  });

  app.post('/auth/patient/register', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request, reply) => {
    const parsed = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().max(254),
      phone: z.string().trim().min(8).max(30),
      password: z.string().min(8).max(128)
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const email = parsed.data.email.toLowerCase();
    const phone = normalizePhone(parsed.data.phone);
    if (phone.length < 8) return reply.code(400).send({ error: { code: 'INVALID_PHONE' } });
    if (await models.User.exists({ $or: [{ email }, { phone }] })) {
      return reply.code(409).send({ error: { code: 'ACCOUNT_ALREADY_EXISTS', message: 'Email hoặc số điện thoại đã được đăng ký.' } });
    }

    const user = await models.User.create({
      email, phone, displayName: parsed.data.fullName, passwordHash: await bcrypt.hash(parsed.data.password, 12),
      roles: ['patient'], branchIds: [], status: 'active'
    });
    const escapedName = parsed.data.fullName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matchingPatients = await models.Patient.find({
      'demographics.fullName': { $regex: `^${escapedName}$`, $options: 'i' },
      userId: { $exists: false }
    }).select('_id demographics.phone').limit(1000);
    const matchingPatient = matchingPatients.find(patient => normalizePhone(patient.demographics?.phone ?? '') === phone) ?? null;
    let patient = matchingPatient;
    if (!patient) {
      patient = await models.Patient.create({
        code: `H2O-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        userId: user._id,
        demographics: { fullName: parsed.data.fullName, email, phone },
        consentFlags: { medicalRecord: false, photography: false, marketing: false }
      });
    }
    if (matchingPatient) {
      return reply.code(201).send({
        accountCreated: true, linkedToExistingRecord: false,
        message: 'Tài khoản đã tạo. Vui lòng liên hệ H2O Skin để xác minh danh tính và liên kết hồ sơ điều trị cũ.'
      });
    }
    const accessToken = app.jwt.sign({ sub: String(user._id), roles: user.roles, branchIds: [] });
    const refreshToken = crypto.randomBytes(48).toString('base64url');
    await models.RefreshSession.create({
      userId: user._id, tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    });
    return reply.code(201).send({
      accountCreated: true, linkedToExistingRecord: true,
      accessToken, refreshToken, expiresIn: 900, roles: user.roles, branchIds: [],
      message: `Đăng ký thành công. Mã hồ sơ của bạn: ${patient.code}`
    });
  });

  app.post('/auth/patient/login', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const parsed = z.object({
      identifier: z.string().trim().min(1).max(254),
      password: z.string().min(8).max(128)
    }).safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    const identifier = parsed.data.identifier.toLowerCase();
    const user = await models.User.findOne({
      status: 'active', roles: 'patient',
      $or: [{ email: identifier }, { phone: normalizePhone(parsed.data.identifier) }]
    });
    if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      return reply.code(401).send({ error: { code: 'INVALID_CREDENTIALS', message: 'Thông tin đăng nhập không chính xác.' } });
    }
    const accessToken = app.jwt.sign({ sub: String(user._id), roles: user.roles, branchIds: [] });
    const refreshToken = crypto.randomBytes(48).toString('base64url');
    await models.RefreshSession.create({
      userId: user._id, tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    });
    return { accessToken, refreshToken, expiresIn: 900, roles: user.roles, branchIds: [] };
  });

  app.post('/auth/refresh', async (request, reply) => {
    const refreshToken = (request.body as any)?.refreshToken as string | undefined;
    if (!refreshToken) return reply.code(400).send({ error: { code: 'REFRESH_TOKEN_REQUIRED' } });
    const oldHash = hashToken(refreshToken);
    const session = await models.RefreshSession.findOne({ tokenHash: oldHash, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } });
    if (!session) return reply.code(401).send({ error: { code: 'REFRESH_TOKEN_INVALID' } });

    const user = await models.User.findById(session.userId);
    if (!user || user.status !== 'active' || (!isClinicOwner(user.roles) && !user.roles.includes('patient'))) {
      return reply.code(401).send({ error: { code: 'SESSION_INVALID' } });
    }

    const nextToken = crypto.randomBytes(48).toString('base64url');
    const nextHash = hashToken(nextToken);
    await models.RefreshSession.updateOne({ _id: session._id }, { $set: { revokedAt: new Date(), replacedByHash: nextHash } });
    await models.RefreshSession.create({ userId: user._id, tokenHash: nextHash, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) });
    const branchIds = user.branchIds.map(String);
    const accessToken = app.jwt.sign({ sub: String(user._id), roles: user.roles, branchIds });
    return { accessToken, refreshToken: nextToken, expiresIn: 900, roles: user.roles, branchIds };
  });

  app.post('/auth/logout', async (request, reply) => {
    const refreshToken = (request.body as any)?.refreshToken as string | undefined;
    if (refreshToken) await models.RefreshSession.updateOne({ tokenHash: hashToken(refreshToken) }, { $set: { revokedAt: new Date() } });
    return { success: true };
  });

  app.get('/auth/me', { onRequest: [(app as any).authenticate] }, async (request) => {
    const payload = (request as any).user;
    const user = await models.User.findById(payload.sub).select('-passwordHash');
    return user;
  });
});
