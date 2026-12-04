export function normalizeProfileName(value: string) {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ');
}
