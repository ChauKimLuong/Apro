export type WorkflowLayout = Record<string, { x: number; y: number }>;

export function readWorkflowLayout(key: string): WorkflowLayout {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (!stored || typeof stored !== 'object') return {};
    return Object.fromEntries(
      Object.entries(stored).filter(([, position]) =>
        Number.isFinite(position?.x) &&
        Number.isFinite(position?.y) &&
        Math.abs(position.x) < 100000 &&
        Math.abs(position.y) < 100000,
      ),
    );
  } catch {
    return {};
  }
}

export function writeWorkflowLayout(key: string, layout: WorkflowLayout) {
  try {
    localStorage.setItem(key, JSON.stringify(layout));
  } catch {}
}
