import mongoose from 'mongoose';
import { models } from '../models/index.js';

const uri = process.env.MONGO_URI ?? 'mongodb://127.0.0.1:27017/dermacare';
const targetCode = process.env.TARGET_BRANCH_CODE ?? 'QN-BTX';

function remapIds(ids: mongoose.Types.ObjectId[], sourceIds: Set<string>, targetId: mongoose.Types.ObjectId) {
  return [...new Map(ids.map(id => {
    const mapped = sourceIds.has(String(id)) ? targetId : id;
    return [String(mapped), mapped] as const;
  })).values()];
}

function mergeBranchResources(targetItems: any[], sourceItems: any[], sourceCode: string) {
  const result = targetItems.map(item => ({ ...item.toObject?.() ?? item }));
  for (const sourceItem of sourceItems) {
    const source = sourceItem.toObject?.() ?? sourceItem;
    const same = result.find(item => item.code === source.code && item.name === source.name);
    if (same) continue;
    let code = source.code;
    if (result.some(item => item.code === code)) code = `${source.code}-${sourceCode}`;
    if (result.some(item => item.code === code && item.name === source.name)) continue;
    result.push({ ...source, _id: undefined, code });
  }
  return result;
}

async function main() {
  if (process.env.CONFIRM_BRANCH_MERGE !== 'YES') {
    throw new Error('Set CONFIRM_BRANCH_MERGE=YES after selecting the clinic branch to keep.');
  }
  await mongoose.connect(uri);
  const target = await models.Branch.findOne({ code: targetCode });
  if (!target) throw new Error(`Target branch ${targetCode} was not found.`);
  const sources = await models.Branch.find({ _id: { $ne: target._id } });
  if (!sources.length) {
    console.log(`Only branch ${target.code} remains; no merge was necessary.`);
    return;
  }
  const sourceIds = new Set(sources.map(branch => String(branch._id)));
  const sourceObjectIds = sources.map(branch => branch._id);
  const auditCount = await models.AuditLog.countDocuments({ branchId: { $in: sourceObjectIds } });
  if (auditCount) throw new Error(`Cannot merge branches while ${auditCount} append-only audit log(s) reference a source branch.`);

  target.rooms = mergeBranchResources(target.rooms, sources.flatMap(branch => branch.rooms), 'MERGED') as any;
  target.devices = mergeBranchResources(target.devices, sources.flatMap(branch => branch.devices), 'MERGED') as any;
  await target.save();

  let mergedStockRows = 0;
  for (const product of await models.Product.find({ 'branches.branchId': { $in: [target._id, ...sourceObjectIds] } })) {
    const locations = new Map<string, { branchId: mongoose.Types.ObjectId; quantity: number; reorderLevel: number }>();
    for (const stock of product.branches as any[]) {
      const branchId = sourceIds.has(String(stock.branchId)) ? target._id : stock.branchId as mongoose.Types.ObjectId;
      const key = String(branchId);
      const current = locations.get(key) ?? { branchId, quantity: 0, reorderLevel: 0 };
      current.quantity += Number(stock.quantity ?? 0);
      current.reorderLevel = Math.max(current.reorderLevel, Number(stock.reorderLevel ?? 0));
      locations.set(key, current);
    }
    product.branches = [...locations.values()] as any;
    await product.save();
    mergedStockRows++;
  }

  for (const user of await models.User.find({ branchIds: { $in: sourceObjectIds } })) {
    user.branchIds = remapIds(user.branchIds, sourceIds, target._id) as any;
    await user.save();
  }

  for (const service of await models.Service.find({ branchIds: { $in: sourceObjectIds } })) {
    service.branchIds = remapIds(service.branchIds, sourceIds, target._id) as any;
    await service.save();
  }

  for (const profile of await models.StaffProfile.find({
    $or: [{ 'schedules.branchId': { $in: sourceObjectIds } }, { 'roomAssignments.branchId': { $in: sourceObjectIds } }]
  })) {
    const schedules = (profile.schedules as any[]).map(schedule => ({
      ...schedule.toObject(), branchId: sourceIds.has(String(schedule.branchId)) ? target._id : schedule.branchId
    }));
    profile.schedules = [...new Map(schedules.map(schedule => [
      [String(schedule.branchId), schedule.weekday, schedule.startTime, schedule.endTime].join('|'), schedule
    ])).values()] as any;
    const roomAssignments = (profile.roomAssignments as any[]).map(assignment => ({
      ...assignment.toObject(), branchId: sourceIds.has(String(assignment.branchId)) ? target._id : assignment.branchId
    }));
    profile.roomAssignments = [...new Map(roomAssignments.map(assignment => [
      [String(assignment.branchId), assignment.roomId].join('|'), assignment
    ])).values()] as any;
    await profile.save();
  }

  const equipment = await models.Equipment.find({ branchId: { $in: sourceObjectIds } });
  for (const item of equipment) {
    let code = item.code;
    if (await models.Equipment.exists({ branchId: target._id, code })) {
      code = `${item.code}-${sources.find(branch => String(branch._id) === String(item.branchId))?.code ?? 'MERGED'}`;
      let suffix = 2;
      while (await models.Equipment.exists({ branchId: target._id, code })) {
        code = `${item.code}-${suffix++}`;
      }
    }
    item.branchId = target._id;
    item.code = code;
    await item.save();
  }

  const branchScopedModels = [
    models.Appointment, models.Invoice, models.Payment, models.InventoryMovement,
    models.AppointmentReminder, models.Review
  ];
  for (const model of branchScopedModels) {
    await model.updateMany({ branchId: { $in: sourceObjectIds } }, { $set: { branchId: target._id } });
  }

  for (const voucher of await models.Voucher.find({ branchIds: { $in: sourceObjectIds } })) {
    voucher.branchIds = remapIds(voucher.branchIds, sourceIds, target._id) as any;
    await voucher.save();
  }

  const remainingReferences = await Promise.all([
    models.User.countDocuments({ branchIds: { $in: sourceObjectIds } }),
    models.Product.countDocuments({ 'branches.branchId': { $in: sourceObjectIds } }),
    models.Service.countDocuments({ branchIds: { $in: sourceObjectIds } }),
    models.StaffProfile.countDocuments({ $or: [{ 'schedules.branchId': { $in: sourceObjectIds } }, { 'roomAssignments.branchId': { $in: sourceObjectIds } }] }),
    ...branchScopedModels.map(model => model.countDocuments({ branchId: { $in: sourceObjectIds } })),
    models.Voucher.countDocuments({ branchIds: { $in: sourceObjectIds } })
  ]);
  if (remainingReferences.some(count => count > 0)) throw new Error(`Branch references remain after merge: ${remainingReferences.join(', ')}`);

  const result = await models.Branch.deleteMany({ _id: { $in: sourceObjectIds } });
  console.log(JSON.stringify({
    keptBranch: { code: target.code, name: target.name },
    removedBranches: sources.map(branch => ({ code: branch.code, name: branch.name })),
    migratedEquipment: equipment.length,
    mergedProducts: mergedStockRows,
    deletedBranchDocuments: result.deletedCount
  }, null, 2));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => {
  await mongoose.disconnect();
});
