import mongoose from 'mongoose';
import { models } from '../models/index.js';

const uri = process.env.MONGO_URI ?? 'mongodb://127.0.0.1:27017/dermacare';

async function main() {
  await mongoose.connect(uri);
  const branches = await models.Branch.find({});
  const hcm = branches.find((branch) => branch.code === 'HCM-Q1') ?? branches[0];
  if (!hcm) throw new Error('No branches found. Run the base seed first.');

  const sunscreen = await models.Product.findOne({ code: 'SPF50' });
  if (sunscreen) {
    if (!sunscreen.purchasePrice) sunscreen.purchasePrice = 220000;
    if (!sunscreen.sellingPrice) sunscreen.sellingPrice = 350000;
    if (!sunscreen.unit) sunscreen.unit = 'tuýp';
    await sunscreen.save();
  }

  const demoProducts = [
    { code: 'RETINOL-30', name: 'Serum Retinol 0.3%', activeIngredients: ['Retinol'], skinTypes: ['da dầu','da hỗn hợp'], volume: '30ml', unit: 'lọ', purchasePrice: 310000, sellingPrice: 490000, branches: [{ branchId: hcm._id, quantity: 18, reorderLevel: 5 }], irritationWarnings: ['Dữ liệu minh họa; cần bác sĩ hướng dẫn'] },
    { code: 'CLEAN-200', name: 'Sữa rửa mặt dịu nhẹ', activeIngredients: ['Ceramide'], skinTypes: ['da nhạy cảm','mọi loại da'], volume: '200ml', unit: 'chai', purchasePrice: 145000, sellingPrice: 230000, branches: [{ branchId: hcm._id, quantity: 3, reorderLevel: 8 }], irritationWarnings: [] }
  ];
  for (const demo of demoProducts) {
    let product = await models.Product.findOne({ code: demo.code });
    if (!product) product = await models.Product.create(demo);
  }

  for (const product of await models.Product.find({ branches: { $exists: true, $ne: [] } })) {
    for (const stock of product.branches) {
      const exists = await models.InventoryMovement.exists({ productId: product._id, branchId: stock.branchId });
      if (!exists && (stock.quantity ?? 0) > 0) {
        await models.InventoryMovement.create({
          productId: product._id,
          branchId: stock.branchId,
          type: 'adjust',
          qty: stock.quantity ?? 0,
          unitCost: product.purchasePrice,
          note: 'Số dư tồn đầu kỳ đã ghi nhận; không phải lịch sử mua hàng.',
        });
      }
    }
  }

  for (const branch of branches) {
    for (const device of branch.devices) {
      await models.Equipment.updateOne(
        { branchId: branch._id, code: device.code },
        { $setOnInsert: {
          branchId: branch._id,
          code: device.code,
          name: device.name,
          category: device.category,
          origin: 'Chưa cập nhật',
          status: device.active === false ? 'inactive' : 'operational',
          notes: 'Thông tin cần được phòng khám xác nhận/cập nhật.'
        } },
        { upsert: true }
      );
    }
  }

  console.log('Inventory demo data added without deleting existing clinic records.');
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exitCode = 1;
});
