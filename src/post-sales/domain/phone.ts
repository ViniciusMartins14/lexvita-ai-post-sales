export function isCanonicalPhone(phone: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(phone);
}

export function normalizePhone(phone: string): string | null {
  if (phone.length > 40 || !phone.startsWith('+') || /[^+0-9 ()-]/.test(phone)) return null;
  const canonical = phone.replace(/[ ()-]/g, '');
  return isCanonicalPhone(canonical) ? canonical : null;
}
