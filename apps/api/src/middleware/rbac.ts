import type { FastifyRequest } from 'fastify';

export type Permission =
  | 'appointments.manage' | 'patients.read' | 'patients.write' | 'emr.read' | 'emr.write'
  | 'prescriptions.write' | 'billing.manage' | 'inventory.manage' | 'equipment.manage' | 'cms.manage'
  | 'reports.read' | 'audit.read' | 'roles.manage';

const rolePermissions: Record<string, Permission[]> = {
  super_admin: ['roles.manage','audit.read','reports.read','cms.manage','inventory.manage','equipment.manage','appointments.manage','patients.read','patients.write','emr.read','emr.write','prescriptions.write','billing.manage'],
  branch_manager: ['appointments.manage','patients.read','patients.write','emr.read','billing.manage','inventory.manage','cms.manage','reports.read'],
  receptionist: ['appointments.manage','patients.read','patients.write','billing.manage'],
  nurse_tech: ['appointments.manage','patients.read','emr.read','emr.write','inventory.manage'],
  doctor: ['patients.read','emr.read','emr.write','prescriptions.write','cms.manage'],
  accountant: ['billing.manage','reports.read','inventory.manage'],
  patient: []
};

export function can(role: string, permission: Permission) {
  return rolePermissions[role]?.includes(permission) ?? false;
}

export function requirePermission(permission: Permission) {
  return async (request: FastifyRequest) => {
    const payload = (request as any).user as { roles?: string[] } | undefined;
    if (!payload?.roles?.some((role) => can(role, permission))) {
      throw Object.assign(new Error('Insufficient permission'), { statusCode: 403, code: 'FORBIDDEN' });
    }
  };
}

export function requireBranchScope(request: FastifyRequest) {
  const payload = (request as any).user as { roles?: string[]; branchIds?: string[] } | undefined;
  const branchId = (request.params as any)?.branchId ?? (request.query as any)?.branchId ?? (request.body as any)?.branchId;
  if (payload?.roles?.includes('super_admin')) return;
  if (!branchId) throw Object.assign(new Error('branchId is required'), { statusCode: 400, code: 'BRANCH_REQUIRED' });
  if (!payload?.branchIds?.includes(String(branchId))) throw Object.assign(new Error('Branch scope denied'), { statusCode: 403, code: 'BRANCH_FORBIDDEN' });
}
