import mongoose, { Schema } from 'mongoose';

const { ObjectId } = Schema.Types;
const timestamps = { timestamps: true };

const UserSchema = new Schema({
  email: { type: String, lowercase: true, trim: true },
  phone: { type: String },
  displayName: { type: String, trim: true },
  passwordHash: { type: String, required: true },
  roles: [{ type: String, enum: ['guest','patient','receptionist','nurse_tech','doctor','accountant','branch_manager','super_admin'], required: true }],
  branchIds: [{ type: ObjectId, ref: 'Branch', index: true }],
  mfa: { enabled: { type: Boolean, default: false }, secret: String, lastVerifiedAt: Date },
  status: { type: String, enum: ['active','locked','disabled'], default: 'active' }
}, timestamps);
UserSchema.index({ email: 1 }, { unique: true, sparse: true });
UserSchema.index({ phone: 1 }, { unique: true, sparse: true });
UserSchema.index({ roles: 1 });
UserSchema.index({ branchIds: 1, status: 1 });

const BranchSchema = new Schema({
  code: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true },
  address: { line1: String, district: String, city: String, country: { type: String, default: 'VN' } },
  rooms: [{ code: String, name: String, active: { type: Boolean, default: true } }],
  devices: [{ code: String, name: String, category: String, active: { type: Boolean, default: true } }]
}, timestamps);

const StaffProfileSchema = new Schema({
  userId: { type: ObjectId, ref: 'User', required: true, unique: true },
  licenseNo: { type: String, index: true },
  specialties: [{ type: String }],
  schedules: [{ branchId: ObjectId, weekday: Number, startTime: String, endTime: String }],
  roomAssignments: [{ branchId: ObjectId, roomId: String }]
}, timestamps);
StaffProfileSchema.index({ userId: 1, specialties: 1 });

const ServiceCategorySchema = new Schema({ name: String, slug: { type: String, unique: true }, description: String }, timestamps);
const ServiceSchema = new Schema({
  categoryId: { type: ObjectId, ref: 'ServiceCategory', required: true, index: true },
  code: { type: String, unique: true }, name: { type: String, required: true }, description: String,
  durationMin: Number, referencePrice: Number, priceIsEstimate: { type: Boolean, default: true },
  branchIds: [{ type: ObjectId, ref: 'Branch' }], active: { type: Boolean, default: true }
}, timestamps);
ServiceSchema.index({ name: 'text', description: 'text', code: 'text' });
ServiceSchema.index({ categoryId: 1, active: 1, branchIds: 1 });

const TreatmentPlanSchema = new Schema({
  name: String, serviceIds: [{ type: ObjectId, ref: 'Service' }], totalSessions: Number,
  cycleDays: Number, stages: [{ name: String, fromSession: Number, toSession: Number, instructions: String }],
  beforeInstructions: [String], afterInstructions: [String], active: { type: Boolean, default: true }
}, timestamps);
TreatmentPlanSchema.index({ name: 'text' });
TreatmentPlanSchema.index({ active: 1, cycleDays: 1 });

const ProductSchema = new Schema({
  code: { type: String, unique: true }, name: String, inventoryCategory: String,
  activeIngredients: [String], skinTypes: [String], volume: String,
  unit: { type: String, default: 'hộp' }, purchasePrice: { type: Number, default: 0 }, sellingPrice: { type: Number, default: 0 },
  taxRatePct: { type: Number, min: 0, max: 100, default: 0 },
  priceBasis: { type: String, enum: ['estimate','supplier_invoice','clinic_set'], default: 'estimate' },
  branches: [{ branchId: ObjectId, quantity: Number, reorderLevel: Number }], irritationWarnings: [String]
}, timestamps);
ProductSchema.index({ name: 'text', code: 'text', activeIngredients: 'text' });
ProductSchema.index({ 'branches.branchId': 1, 'branches.quantity': 1 });

const PatientSchema = new Schema({
  code: { type: String, required: true, unique: true }, userId: { type: ObjectId, ref: 'User', unique: true, sparse: true },
  demographics: { fullName: String, dob: Date, sex: String, phone: String, email: String },
  guardian: { fullName: String, relationship: String, phone: String },
  allergies: [{ type: { type: String, enum: ['drug','cosmetic','food','other'] }, name: String, severity: String, reaction: String }],
  medicalHistory: [{ condition: String, status: String, notes: String, pregnancyOrLactation: Boolean }],
  consentFlags: { medicalRecord: Boolean, photography: Boolean, marketing: Boolean, signedAt: Date }
}, timestamps);
PatientSchema.index({ 'demographics.phone': 1, 'demographics.fullName': 1 });
PatientSchema.index({ code: 1, userId: 1 });

const AppointmentSchema = new Schema({
  branchId: { type: ObjectId, ref: 'Branch', required: true, index: true }, patientId: { type: ObjectId, ref: 'Patient', required: true, index: true },
  doctorId: { type: ObjectId, ref: 'User', index: true }, serviceId: { type: ObjectId, ref: 'Service', required: true },
  roomId: String, deviceId: String, startAt: { type: Date, required: true }, endAt: { type: Date, required: true },
  status: { type: String, enum: ['pending','confirmed','checked_in','in_progress','completed','no_show','cancelled','rescheduled'], default: 'pending' },
  sourceUtm: { source: String, medium: String, campaign: String }, idempotencyKey: { type: String, unique: true, sparse: true }
}, timestamps);
AppointmentSchema.index({ branchId: 1, doctorId: 1, startAt: 1, endAt: 1, status: 1 });
AppointmentSchema.index({ branchId: 1, roomId: 1, startAt: 1, endAt: 1 });
AppointmentSchema.index({ patientId: 1, startAt: -1 });

const EncounterSchema = new Schema({
  appointmentId: { type: ObjectId, ref: 'Appointment', index: true }, patientId: { type: ObjectId, ref: 'Patient', required: true },
  doctorId: { type: ObjectId, ref: 'User', required: true }, chiefComplaint: String,
  lesions: [{ location: String, morphology: String, severity: String, notes: String }], diagnosis: [String],
  photos: [{ objectKey: String, capturedAt: Date, consentId: ObjectId, caption: String }],
  vitals: { bloodPressure: String, pulse: Number, temperatureC: Number, weightKg: Number, heightCm: Number },
  skinType: String, fitzpatrickType: String, allergiesReviewed: { type: Boolean, default: false },
  relevantHistory: String, examination: String, assessment: String, treatmentPlan: String,
  patientInstructions: String, followUpAt: Date, adverseReactions: String,
  signedAt: Date, signedBy: { type: ObjectId, ref: 'User' }
}, timestamps);
EncounterSchema.index({ patientId: 1, createdAt: -1 });
EncounterSchema.index({ doctorId: 1, signedAt: 1 });

const PrescriptionSchema = new Schema({
  encounterId: { type: ObjectId, ref: 'Encounter', required: true }, patientId: { type: ObjectId, ref: 'Patient', required: true },
  doctorId: { type: ObjectId, ref: 'User', required: true }, items: [{ productId: ObjectId, name: String, instructions: String, quantity: Number }],
  status: { type: String, enum: ['draft','signed','dispensed','archived'], default: 'draft' }, dispensedAt: Date
}, timestamps);
PrescriptionSchema.index({ patientId: 1, status: 1, createdAt: -1 });
PrescriptionSchema.index({ encounterId: 1, doctorId: 1 });

const PackageSubscriptionSchema = new Schema({
  patientId: { type: ObjectId, ref: 'Patient', required: true }, planId: { type: ObjectId, ref: 'TreatmentPlan', required: true },
  totalSessions: Number, remainingSessions: Number, expiresAt: Date,
  history: [{ appointmentId: ObjectId, sessionDate: Date, remainingAfter: Number, action: String }]
}, timestamps);
PackageSubscriptionSchema.index({ patientId: 1, expiresAt: 1 });
PackageSubscriptionSchema.index({ planId: 1, remainingSessions: 1 });

const InvoiceSchema = new Schema({
  patientId: { type: ObjectId, ref: 'Patient', required: true, index: true }, branchId: { type: ObjectId, ref: 'Branch', required: true },
  receiptNo: { type: String, unique: true, sparse: true }, idempotencyKey: { type: String, unique: true, sparse: true },
  kind: { type: String, enum: ['service','pharmacy','mixed'], default: 'service' },
  items: [{ productId: ObjectId, name: String, code: String, quantity: Number, unitPrice: Number, amount: Number, taxRatePct: Number, taxAmount: Number }],
  subtotal: Number, taxTotal: Number, discountCode: String, total: Number,
  paymentMethod: { type: String, enum: ['cash','bank_transfer','card','unpaid'] }, paidAt: Date,
  status: { type: String, enum: ['draft','issued','paid','partially_paid','void','refunded'], default: 'draft' }
}, timestamps);
InvoiceSchema.index({ branchId: 1, status: 1, createdAt: -1 });

const PaymentSchema = new Schema({
  invoiceId: { type: ObjectId, ref: 'Invoice' }, patientId: { type: ObjectId, ref: 'Patient', required: true }, branchId: { type: ObjectId, ref: 'Branch', required: true },
  items: [{ name: String, amount: Number }], discountCode: String, total: Number,
  status: { type: String, enum: ['pending','succeeded','failed','refunded'], default: 'pending' },
  idempotencyKey: { type: String, required: true, unique: true }, gatewayRef: String
}, timestamps);
PaymentSchema.index({ branchId: 1, status: 1, createdAt: -1 });

const InventoryMovementSchema = new Schema({
  productId: { type: ObjectId, ref: 'Product', required: true, index: true }, branchId: { type: ObjectId, ref: 'Branch', required: true, index: true },
  type: { type: String, enum: ['in','out','adjust','dispense','return','transfer'], required: true }, qty: Number,
  unitCost: { type: Number, min: 0 }, unitPrice: { type: Number, min: 0 },
  taxRatePct: { type: Number, min: 0, max: 100, default: 0 }, taxAmount: { type: Number, min: 0, default: 0 },
  note: String, createdBy: { type: ObjectId, ref: 'User' }, refId: ObjectId
}, { timestamps: { createdAt: true, updatedAt: false } });
InventoryMovementSchema.index({ productId: 1, branchId: 1, createdAt: -1 });
InventoryMovementSchema.index({ refId: 1, type: 1 });

const AppointmentReminderSchema = new Schema({
  appointmentId: { type: ObjectId, ref: 'Appointment', required: true, index: true },
  branchId: { type: ObjectId, ref: 'Branch', required: true, index: true },
  patientId: { type: ObjectId, ref: 'Patient', required: true },
  channel: { type: String, enum: ['sms','zalo','phone','other'], required: true },
  sentBy: { type: ObjectId, ref: 'User', required: true },
  sentAt: { type: Date, default: Date.now },
  note: String
}, timestamps);
AppointmentReminderSchema.index({ appointmentId: 1, sentAt: -1 });

const EquipmentSchema = new Schema({
  branchId: { type: ObjectId, ref: 'Branch', required: true, index: true },
  code: { type: String, required: true }, name: { type: String, required: true },
  category: String, origin: String, indications: [String], contraindications: [String],
  status: { type: String, enum: ['operational','maintenance','inactive'], default: 'operational' },
  lastMaintenanceAt: Date, nextMaintenanceAt: Date, notes: String
}, timestamps);
EquipmentSchema.index({ branchId: 1, code: 1 }, { unique: true });
EquipmentSchema.index({ branchId: 1, status: 1, nextMaintenanceAt: 1 });

const ArticleSchema = new Schema({ title: String, slug: { type: String, unique: true }, body: String, status: { type: String, enum: ['draft','review','published','archived'], default: 'draft' }, authorId: ObjectId }, timestamps);
ArticleSchema.index({ title: 'text', body: 'text' });
ArticleSchema.index({ status: 1, publishedAt: -1 });

const BeforeAfterCaseSchema = new Schema({
  patientId: ObjectId, title: String, beforeObjectKeys: [String], afterObjectKeys: [String],
  consentApproved: { type: Boolean, default: false }, medicalApproved: { type: Boolean, default: false }, legalFlags: [String]
}, timestamps);
BeforeAfterCaseSchema.index({ consentApproved: 1, medicalApproved: 1, createdAt: -1 });

const VoucherSchema = new Schema({ code: { type: String, unique: true }, type: { type: String, enum: ['percent','fixed'] }, value: Number, minSpend: Number, branchIds: [ObjectId], startsAt: Date, endsAt: Date, active: { type: Boolean, default: true } }, timestamps);
VoucherSchema.index({ active: 1, startsAt: 1, endsAt: 1, branchIds: 1 });

const ReviewSchema = new Schema({ patientId: ObjectId, branchId: ObjectId, appointmentId: ObjectId, rating: { type: Number, min: 1, max: 5 }, comment: String, status: { type: String, enum: ['pending','approved','rejected'], default: 'pending' } }, timestamps);
ReviewSchema.index({ branchId: 1, status: 1, rating: -1, createdAt: -1 });

const AuditLogSchema = new Schema({
  actorId: { type: ObjectId, ref: 'User', required: true }, roles: [String], action: { type: String, required: true },
  resourceType: { type: String, required: true }, resourceId: ObjectId, branchId: ObjectId, diff: Schema.Types.Mixed,
  ip: String, userAgent: String
}, { timestamps: { createdAt: true, updatedAt: false } });
AuditLogSchema.index({ actorId: 1, createdAt: -1 });
AuditLogSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });
AuditLogSchema.index({ branchId: 1, action: 1, createdAt: -1 });
for (const method of ['updateOne','updateMany','replaceOne','deleteOne','deleteMany','findOneAndUpdate','findOneAndDelete','findOneAndReplace']) {
  (AuditLogSchema as any).pre(method, function () { throw new Error('Audit logs are append-only'); });
}

const RefreshSessionSchema = new Schema({
  userId: { type: ObjectId, ref: 'User', required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
  replacedByHash: String,
  revokedAt: Date
}, { timestamps: true });
RefreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const models = {
  User: mongoose.model('User', UserSchema), Branch: mongoose.model('Branch', BranchSchema), StaffProfile: mongoose.model('StaffProfile', StaffProfileSchema),
  ServiceCategory: mongoose.model('ServiceCategory', ServiceCategorySchema), Service: mongoose.model('Service', ServiceSchema), TreatmentPlan: mongoose.model('TreatmentPlan', TreatmentPlanSchema),
  Product: mongoose.model('Product', ProductSchema), Patient: mongoose.model('Patient', PatientSchema), Appointment: mongoose.model('Appointment', AppointmentSchema),
  Encounter: mongoose.model('Encounter', EncounterSchema), Prescription: mongoose.model('Prescription', PrescriptionSchema), PackageSubscription: mongoose.model('PackageSubscription', PackageSubscriptionSchema),
  Invoice: mongoose.model('Invoice', InvoiceSchema), Payment: mongoose.model('Payment', PaymentSchema), InventoryMovement: mongoose.model('InventoryMovement', InventoryMovementSchema),
  AppointmentReminder: mongoose.model('AppointmentReminder', AppointmentReminderSchema),
  Equipment: mongoose.model('Equipment', EquipmentSchema),
  Article: mongoose.model('Article', ArticleSchema), BeforeAfterCase: mongoose.model('BeforeAfterCase', BeforeAfterCaseSchema), Voucher: mongoose.model('Voucher', VoucherSchema),
  Review: mongoose.model('Review', ReviewSchema), AuditLog: mongoose.model('AuditLog', AuditLogSchema),
  RefreshSession: mongoose.model('RefreshSession', RefreshSessionSchema)
};
