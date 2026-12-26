import { describe, expect, it } from 'vitest';
import { hasBookingConflict, intervalsOverlap } from '../services/appointment.js';

const at = (hour: number) => new Date(`2026-12-26T${String(hour).padStart(2, '0')}:00:00.000Z`);

describe('appointment slot conflict', () => {
  it('rejects overlapping appointments for the same doctor', () => {
    expect(hasBookingConflict(
      { doctorId: 'doctor-1', roomId: 'room-1', startAt: at(9), endAt: at(10) },
      { doctorId: 'doctor-1', roomId: 'room-2', startAt: at(9), endAt: at(10), status: 'confirmed' }
    )).toBe(true);
  });

  it('rejects overlapping appointments for the same room', () => {
    expect(hasBookingConflict(
      { doctorId: 'doctor-1', roomId: 'room-1', startAt: at(9), endAt: at(10) },
      { doctorId: 'doctor-2', roomId: 'room-1', startAt: at(9), endAt: at(10) }
    )).toBe(true);
  });

  it('allows adjacent time ranges', () => {
    expect(intervalsOverlap(at(9), at(10), at(10), at(11))).toBe(false);
  });

  it('ignores cancelled appointments', () => {
    expect(hasBookingConflict(
      { doctorId: 'doctor-1', startAt: at(9), endAt: at(10) },
      { doctorId: 'doctor-1', startAt: at(9), endAt: at(10), status: 'cancelled' }
    )).toBe(false);
  });
});
