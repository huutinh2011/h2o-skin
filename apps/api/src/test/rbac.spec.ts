import { describe, expect, it } from 'vitest';
import { can, requireBranchScope } from '../middleware/rbac.js';

describe('RBAC + branch scope', () => {
  it('allows doctor to read and write EMR but not billing', () => {
    expect(can('doctor', 'emr.read')).toBe(true);
    expect(can('doctor', 'emr.write')).toBe(true);
    expect(can('doctor', 'billing.manage')).toBe(false);
  });

  it('allows super admin to manage roles', () => {
    expect(can('super_admin', 'roles.manage')).toBe(true);
  });

  it('allows clinic owner to operate the owner-only management console', () => {
    expect(can('super_admin', 'appointments.manage')).toBe(true);
    expect(can('super_admin', 'emr.read')).toBe(true);
    expect(can('super_admin', 'emr.write')).toBe(true);
    expect(can('super_admin', 'billing.manage')).toBe(true);
    expect(can('super_admin', 'inventory.manage')).toBe(true);
  });

  it('keeps patient access limited to the patient portal, not staff endpoints', () => {
    expect(can('patient', 'appointments.manage')).toBe(false);
    expect(can('patient', 'patients.read')).toBe(false);
    expect(can('patient', 'billing.manage')).toBe(false);
  });

  it('denies another branch', () => {
    const request = { user: { roles: ['receptionist'], branchIds: ['branch-a'] }, params: { branchId: 'branch-b' } } as any;
    expect(() => requireBranchScope(request)).toThrow('Branch scope denied');
  });

  it('allows the assigned branch', () => {
    const request = { user: { roles: ['receptionist'], branchIds: ['branch-a'] }, params: { branchId: 'branch-a' } } as any;
    expect(() => requireBranchScope(request)).not.toThrow();
  });
});
