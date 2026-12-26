export const roles = [
  'guest', 'patient', 'receptionist', 'nurse_tech', 'doctor',
  'accountant', 'branch_manager', 'super_admin'
] as const;

export type Role = (typeof roles)[number];

export const appointmentStatuses = [
  'pending', 'confirmed', 'checked_in', 'in_progress', 'completed',
  'no_show', 'cancelled', 'rescheduled'
] as const;

export type AppointmentStatus = (typeof appointmentStatuses)[number];

export type BranchScope = { branchId: string };
