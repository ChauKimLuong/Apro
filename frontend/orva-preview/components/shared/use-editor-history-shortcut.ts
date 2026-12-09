'use client';

import { useEffect, useEffectEvent, type RefObject } from 'react';

type HistoryDirection = 'undo' | 'redo';

export function useEditorHistoryShortcut(
  editor: RefObject<HTMLElement | null>,
  enabled: boolean,
  travel: (direction: HistoryDirection) => boolean,
) {
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target;
    if (
      !enabled ||
      !editor.current ||
      event.defaultPrevented ||
      event.altKey ||
      !(event.ctrlKey || event.metaKey) ||
      !(target instanceof HTMLElement) ||
      (target !== document.body && !editor.current.contains(target)) ||
      target.isContentEditable ||
      target.closest('input, textarea, select') ||
      document.querySelector('dialog[open]')
    ) return;

    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    if (travel(key === 'y' || event.shiftKey ? 'redo' : 'undo')) event.preventDefault();
  });

  useEffect(() => {
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);
}
