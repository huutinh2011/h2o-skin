export type BookingSlot = {
  doctorId?: string;
  roomId?: string;
  deviceId?: string;
  startAt: Date;
  endAt: Date;
  status?: string;
};

export function intervalsOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date) {
  return aStart < bEnd && bStart < aEnd;
}

export function hasBookingConflict(candidate: BookingSlot, existing: BookingSlot) {
  if (['cancelled', 'no_show'].includes(existing.status ?? '')) return false;
  if (!intervalsOverlap(candidate.startAt, candidate.endAt, existing.startAt, existing.endAt)) return false;
  return Boolean(
    (candidate.doctorId && existing.doctorId && candidate.doctorId === existing.doctorId) ||
    (candidate.roomId && existing.roomId && candidate.roomId === existing.roomId) ||
    (candidate.deviceId && existing.deviceId && candidate.deviceId === existing.deviceId)
  );
}
