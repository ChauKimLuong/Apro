import { useEffect, useEffectEvent, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

type DragSource =
  | { type: 'palette'; fieldType: string; label: string }
  | { type: 'field'; key: string; label: string };
type DropTarget = { index: number; fieldIndex?: number; edge?: 'top' | 'bottom' | 'left' | 'right' };
type Gesture = { source: DragSource; pointerId: number; x: number; y: number; started: boolean; touch: boolean };

function dropTarget(sheet: HTMLElement, x: number, y: number): DropTarget | null {
  if (!sheet.contains(document.elementFromPoint(x, y))) return null;
  const fields = [...sheet.querySelectorAll<HTMLElement>('[data-field-index]')];
  if (!fields.length) return { index: 0 };
  const gridWidth = fields[0].parentElement!.getBoundingClientRect().width;
  const areas = fields.map((field) => field.getBoundingClientRect());
  if (y < areas[0].top - 6) return { index: 0, fieldIndex: 0, edge: 'top' };
  if (y > Math.max(...areas.map((area) => area.bottom)) + 6) {
    return { index: fields.length, fieldIndex: fields.length - 1, edge: 'bottom' };
  }
  let best: { area: DOMRect; index: number; distance: number } | undefined;
  for (const [index, area] of areas.entries()) {
    const dx = Math.max(area.left - x, x - area.right, 0);
    const dy = Math.max(area.top - y, y - area.bottom, 0);
    const distance = dx * dx + dy * dy;
    if (!best || distance < best.distance) best = { area, index, distance };
  }
  if (!best) return null;
  const { area, index } = best;
  const horizontal = area.width < gridWidth * 0.75 && y >= area.top - 6 && y <= area.bottom + 6;
  const after = horizontal ? x >= area.left + area.width / 2 : y >= area.top + area.height / 2;
  return {
    index: index + Number(after),
    fieldIndex: index,
    edge: horizontal ? (after ? 'right' : 'left') : (after ? 'bottom' : 'top'),
  };
}

function scrollNearEdge(x: number, y: number) {
  const from = document.elementFromPoint(x, y);
  const viewport = document.scrollingElement;
  if (!from || !viewport) return;
  const speed = (point: number, start: number, end: number) => {
    const zone = Math.min(48, (end - start) / 3);
    if (point < start + zone) return -Math.ceil((start + zone - point) / 3);
    if (point > end - zone) return Math.ceil((point - end + zone) / 3);
    return 0;
  };
  function scrollVertical(element: Element, rect: DOMRect) {
    const before = element.scrollTop;
    const top = element === viewport ? 0 : Math.max(0, rect.top);
    const bottom = element === viewport ? innerHeight : Math.min(innerHeight, rect.bottom);
    element.scrollTop += speed(y, top, bottom);
    return before !== element.scrollTop;
  }
  let scrolledY = false;
  let scrolledX = false;
  for (let element: Element | null = from; element; element = element.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    if (!scrolledY && element.scrollHeight > element.clientHeight && (element === viewport || /auto|scroll/.test(overflowY))) {
      scrolledY = scrollVertical(element, rect);
    }
    if (!scrolledX && element.scrollWidth > element.clientWidth && /auto|scroll/.test(overflowX)) {
      const before = element.scrollLeft;
      element.scrollLeft += speed(x, Math.max(0, rect.left), Math.min(innerWidth, rect.right));
      scrolledX = before !== element.scrollLeft;
    }
    if (scrolledY && scrolledX) break;
  }
}

export function useFormBuilderDrag(onDrop: (source: DragSource, index: number) => void) {
  const [source, setSource] = useState<DragSource | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const point = useRef({ x: 0, y: 0 });
  const preview = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const suppressClick = useRef(false);
  const resolvedDrop = useEffectEvent(onDrop);

  useEffect(() => {
    let previous: DropTarget | null = null;
    let hold = 0;
    function updateTarget(x: number, y: number) {
      const next = sheet.current ? dropTarget(sheet.current, x, y) : null;
      if (next?.index !== previous?.index || next?.edge !== previous?.edge) {
        previous = next;
        setTarget(next);
      }
    }
    function draw() {
      const { x, y } = point.current;
      if (preview.current) {
        const left = Math.max(4, Math.min(x + 14, innerWidth - preview.current.offsetWidth - 4));
        const top = Math.max(4, Math.min(y + 16, innerHeight - preview.current.offsetHeight - 4));
        preview.current.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      }
      const active = gesture.current;
      if (active && (!active.touch || Math.hypot(x - active.x, y - active.y) >= 6)) {
        scrollNearEdge(x, y);
      }
      updateTarget(x, y);
      frame.current = requestAnimationFrame(draw);
    }
    function begin(current: Gesture) {
      current.started = true;
      setSource(current.source);
      updateTarget(point.current.x, point.current.y);
      frame.current = requestAnimationFrame(draw);
    }
    function armTouch(event: PointerEvent) {
      const current = gesture.current;
      if (!current?.touch || current.pointerId !== event.pointerId) return;
      point.current = { x: current.x, y: current.y };
      hold = window.setTimeout(() => begin(current), 220);
    }
    function move(event: PointerEvent) {
      const current = gesture.current;
      if (!current || current.touch || event.pointerId !== current.pointerId) return;
      point.current = { x: event.clientX, y: event.clientY };
      if (!current.started && Math.hypot(event.clientX - current.x, event.clientY - current.y) >= 6) {
        begin(current);
      }
      if (current.started && event.cancelable) event.preventDefault();
    }
    function touchMove(event: TouchEvent) {
      const current = gesture.current;
      if (!current?.touch) return;
      if (event.touches.length !== 1) {
        finish();
        return;
      }
      const { clientX: x, clientY: y } = event.touches[0];
      if (!current.started) {
        if (Math.hypot(x - current.x, y - current.y) >= 6) finish();
        return;
      }
      if (event.cancelable) event.preventDefault();
      point.current = { x, y };
    }
    function finish(at?: { x: number; y: number }) {
      const current = gesture.current;
      if (!current) return;
      gesture.current = null;
      window.clearTimeout(hold);
      if (!current.started) return;
      cancelAnimationFrame(frame.current);
      previous = null;
      setSource(null);
      setTarget(null);
      if (at) {
        suppressClick.current = true;
        const drop = sheet.current && dropTarget(sheet.current, at.x, at.y);
        if (drop) resolvedDrop(current.source, drop.index);
      }
    }
    function endPointer(event: PointerEvent) {
      const current = gesture.current;
      if (!current || current.touch || current.pointerId !== event.pointerId) return;
      finish(event.type === 'pointerup' ? { x: event.clientX, y: event.clientY } : undefined);
    }
    function endTouch(event: TouchEvent) {
      if (!gesture.current?.touch) return;
      const touch = event.changedTouches[0];
      finish(event.type === 'touchend' && touch ? { x: touch.clientX, y: touch.clientY } : undefined);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !gesture.current?.started) return;
      event.preventDefault();
      suppressClick.current = true;
      finish();
    }
    const blur = () => finish();
    window.addEventListener('pointerdown', armTouch);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
    window.addEventListener('touchmove', touchMove, { passive: false });
    window.addEventListener('touchend', endTouch);
    window.addEventListener('touchcancel', endTouch);
    window.addEventListener('keydown', escape, true);
    window.addEventListener('blur', blur);
    return () => {
      cancelAnimationFrame(frame.current);
      window.clearTimeout(hold);
      window.removeEventListener('pointerdown', armTouch);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', endPointer);
      window.removeEventListener('pointercancel', endPointer);
      window.removeEventListener('touchmove', touchMove);
      window.removeEventListener('touchend', endTouch);
      window.removeEventListener('touchcancel', endTouch);
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('blur', blur);
    };
  }, []);

  function start(event: ReactPointerEvent, next: DragSource) {
    if (!event.isPrimary || event.button !== 0 || gesture.current) return;
    suppressClick.current = false;
    gesture.current = {
      source: next, pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      started: false, touch: event.pointerType === 'touch',
    };
  }

  return { source, target, start, preview, sheet, suppressClick };
}
