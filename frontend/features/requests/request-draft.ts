import type { FormData } from './types';

export function isFormData(value: unknown): value is FormData {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function formDataSignature(value: FormData) {
  return JSON.stringify(value, (_key, item: unknown) =>
    isFormData(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  );
}

export function readRequestDraft(key: string): FormData | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return isFormData(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function writeRequestDraft(key: string, values: FormData) {
  try {
    localStorage.setItem(key, JSON.stringify(values));
    return true;
  } catch {
    return false;
  }
}

export function reconcileRequestDraft(key: string, current: FormData, saved: FormData) {
  const stored = readRequestDraft(key);
  const currentSignature = formDataSignature(current);
  const savedSignature = formDataSignature(saved);
  const storedSignature = stored && formDataSignature(stored);

  // A newer draft in another tab owns the shared storage slot.
  if (storedSignature !== null && storedSignature !== savedSignature)
    return storedSignature === currentSignature;
  if (currentSignature !== savedSignature) return writeRequestDraft(key, current);

  try {
    localStorage.removeItem(key);
  } catch {}
  return false;
}
