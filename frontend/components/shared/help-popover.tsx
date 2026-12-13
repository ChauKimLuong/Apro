'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { TbHelpCircle } from 'react-icons/tb';
import './help-popover.css';

export function HelpPopover({ label, children }: { label: string; children: string }) {
  const path=usePathname() || '';
  const topic=['/forms/new','/requests/new'].includes(path) ? path : '/'+path.split('/')[1];
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const contentId = useId();

  useEffect(() => {
    if (!open) return;

    function dismissOutside(event: PointerEvent) {
      if (root.current && !event.composedPath().includes(root.current)) setOpen(false);
    }

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      setOpen(false);
      if (root.current?.contains(document.activeElement)) trigger.current?.focus();
    }

    document.addEventListener('pointerdown', dismissOutside, true);
    document.addEventListener('keydown', dismissOnEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true);
      document.removeEventListener('keydown', dismissOnEscape);
    };
  }, [open]);

  return (
    <span className="help-popover" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="help-popover-trigger"
        aria-label={label}
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((current) => !current)}
      >
        <TbHelpCircle size={17} aria-hidden="true" />
      </button>
      <span id={contentId} className="help-popover-content" hidden={!open}>
        {children}
        {open && <a target="_blank" rel="noopener noreferrer" className="text-link" style={{display:'block',marginTop:10}}
          href={'/help?topic='+encodeURIComponent(topic)+'#guide-'+topic.slice(1).replaceAll('/','-')}>Mở hướng dẫn ↗</a>}
      </span>
    </span>
  );
}
