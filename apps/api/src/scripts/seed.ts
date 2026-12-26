import crypto from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { models } from '../models/index.js';

const uri = process.env.MONGO_URI ?? 'mongodb://root:rootpassword@localhost:27017/dermacare?authSource=admin&replicaSet=rs0';

async function main() {
  if (process.env.SEED_DEMO !== 'YES') {
    throw new Error('Set SEED_DEMO=YES only for a new, empty demo database.');
  }
  const ownerEmail = (process.env.SEED_OWNER_EMAIL ?? 'owner@h2oskin.local').trim().toLowerCase();
  const ownerPassword = process.env.SEED_OWNER_PASSWORD;
  if (!ownerPassword || ownerPassword.length < 12) {
    throw new Error('Set SEED_OWNER_PASSWORD to a unique password with at least 12 characters.');
  }
  await mongoose.connect(uri);

  const seedableModels: Array<{ modelName: string; countDocuments: () => Promise<number> }> =
    Object.values(models).filter(model => model.modelName !== 'AuditLog');
  const existingData = await Promise.all(seedableModels
    .map(async model => [model.modelName, await model.countDocuments()] as const));
  const populated = existingData.filter(([, count]) => count > 0);
  if (populated.length) {
    throw new Error(`Demo seed only accepts an empty database. Existing records: ${populated.map(([name, count]) => `${name}=${count}`).join(', ')}`);
  }
  await mongoose.syncIndexes();

  const [branch] = await models.Branch.create([
    { code: 'QN-BTX', name: 'H2O Skin', address: { line1: 'Bùi Thị Xuân', city: 'Quy Nhơn' }, rooms: [{ code: 'R1', name: 'Phòng khám 1' }], devices: [{ code: 'LASER-A', name: 'Laser sắc tố', category: 'Laser' }] }
  ]);

  const categories = await models.ServiceCategory.create([
    { name: 'Da liễu bệnh lý', slug: 'benh-ly' },
    { name: 'Da liễu thẩm mỹ', slug: 'tham-my' },
    { name: 'Thủ thuật / tiểu phẫu', slug: 'thu-thuat' }
  ]);
  await models.Service.create([
    { code: 'DI-001', categoryId: categories[0]._id, name: 'Khám & điều trị mụn', durationMin: 45, referencePrice: 350000, branchIds: [branch._id] },
    { code: 'BE-001', categoryId: categories[1]._id, name: 'Laser sắc tố', durationMin: 60, referencePrice: 1800000, branchIds: [branch._id] },
    { code: 'PROC-001', categoryId: categories[2]._id, name: 'Sinh thiết da', durationMin: 30, referencePrice: 900000, branchIds: [branch._id] }
  ]);

  const ownerPasswordHash = await bcrypt.hash(ownerPassword, 12);
  const doctorPasswordHash = await bcrypt.hash(crypto.randomBytes(48).toString('base64url'), 12);
  const users = await models.User.create([
    { email: ownerEmail, displayName: 'Chủ cơ sở demo', passwordHash: ownerPasswordHash, roles: ['super_admin'], branchIds: [branch._id] },
    { email: 'doctor@h2oskin.local', displayName: 'Bác sĩ demo', passwordHash: doctorPasswordHash, roles: ['doctor'], branchIds: [branch._id] }
  ]);

  const doctorUser = users.find((u) => u.email === 'doctor@h2oskin.local')!;
  await models.StaffProfile.create({ userId: doctorUser._id, licenseNo: 'DEMO-DO-NOT-USE', specialties: ['mụn','laser sắc tố'], schedules: Array.from({ length: 5 }, (_, weekday) => ({ branchId: branch._id, weekday, startTime: '09:00', endTime: '17:00' })) });

  await models.TreatmentPlan.create({ name: 'Liệu trình Laser 4 buổi', totalSessions: 4, cycleDays: 30, stages: [{ name: 'Giai đoạn điều trị', fromSession: 1, toSession: 4, instructions: 'Cách 30 ngày/buổi' }], beforeInstructions: ['Tránh nắng 7 ngày'], afterInstructions: ['Dưỡng ẩm và chống nắng SPF50+'] });
  const products = await models.Product.create([
    { code: 'SPF50', name: 'Kem chống nắng phổ rộng SPF50', activeIngredients: ['Zinc Oxide'], skinTypes: ['mọi loại da'], volume: '50ml', unit: 'tuýp', purchasePrice: 220000, sellingPrice: 350000, branches: [{ branchId: branch._id, quantity: 45, reorderLevel: 10 }], irritationWarnings: ['Ngừng dùng nếu kích ứng'] },
    { code: 'RETINOL-30', name: 'Serum Retinol 0.3%', activeIngredients: ['Retinol'], skinTypes: ['da dầu','da hỗn hợp'], volume: '30ml', unit: 'lọ', purchasePrice: 310000, sellingPrice: 490000, branches: [{ branchId: branch._id, quantity: 18, reorderLevel: 5 }], irritationWarnings: ['Có thể gây khô/rát; hướng dẫn bác sĩ'] },
    { code: 'CLEAN-200', name: 'Sữa rửa mặt dịu nhẹ', activeIngredients: ['Ceramide'], skinTypes: ['da nhạy cảm','mọi loại da'], volume: '200ml', unit: 'chai', purchasePrice: 145000, sellingPrice: 230000, branches: [{ branchId: branch._id, quantity: 3, reorderLevel: 8 }], irritationWarnings: [] }
  ]);
  const inventorySeedActor = users.find((u) => u.email === ownerEmail)!._id;
  await models.InventoryMovement.create([
    { productId: products[0]._id, branchId: branch._id, type: 'in', qty: 50, unitCost: 220000, note: 'Tồn đầu kỳ demo', createdBy: inventorySeedActor },
    { productId: products[0]._id, branchId: branch._id, type: 'dispense', qty: 5, unitCost: 220000, note: 'Xuất mẫu demo', createdBy: inventorySeedActor },
    { productId: products[1]._id, branchId: branch._id, type: 'in', qty: 18, unitCost: 310000, note: 'Tồn đầu kỳ demo', createdBy: inventorySeedActor },
    { productId: products[2]._id, branchId: branch._id, type: 'in', qty: 10, unitCost: 145000, note: 'Tồn đầu kỳ demo', createdBy: inventorySeedActor },
    { productId: products[2]._id, branchId: branch._id, type: 'dispense', qty: 7, unitCost: 145000, note: 'Xuất mẫu demo', createdBy: inventorySeedActor }
  ]);
  await models.Equipment.create([
    { branchId: branch._id, code: 'LASER-A', name: 'Máy laser sắc tố demo', category: 'Laser', origin: 'Dữ liệu giả lập', indications: ['Sắc tố da'], contraindications: ['Theo chỉ định bác sĩ'], status: 'operational', nextMaintenanceAt: new Date('2027-03-01'), notes: 'Thông tin minh họa, không đại diện thiết bị thật.' }
  ]);

  console.log('Demo seed completed:', { branch: branch.code, ownerEmail, passwordSuppliedViaEnvironment: true, users: users.length });
  await mongoose.disconnect();
}

main().catch((error) => { console.error(error); process.exit(1); });
