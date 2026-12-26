export function normalizePhone(value: string) {
  const trimmed = value.trim();
  const normalized = trimmed.replace(/[^\d+]/g, '');
  return normalized.startsWith('00') ? `+${normalized.slice(2)}` : normalized;
}
