// Drafts belong to the current tab and assignment, and never contain session credentials.
export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function readEditorDraft<T>(key: string, valid: (value: unknown) => value is T): T | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    return valid(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeEditorDraft(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Editing remains available when browser storage is disabled or full.
  }
}

export function removeEditorDraft(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {}
}
