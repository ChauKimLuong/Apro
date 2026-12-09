'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { TbArrowRight } from 'react-icons/tb';

// Motion adapted from Lucian UX/UI Prompt #002 · MIT License (c) 2026 Seokwoooo.
// https://lucianlabs.dev/uxui-prompt/#002
export default function MagneticLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  const link = useRef<HTMLAnchorElement>(null);
  const reset = () => {
    link.current?.style.setProperty('--mag-x', '0px');
    link.current?.style.setProperty('--mag-y', '0px');
  };
  return (
    <Link
      ref={link}
      href={href}
      className="lp-button lp-primary lp-magnetic"
      onPointerMove={(e) => {
        if (
          window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
          e.pointerType !== 'mouse'
        )
          return;
        const r = e.currentTarget.getBoundingClientRect(),
          dx = e.clientX - r.left - r.width / 2,
          dy = e.clientY - r.top - r.height / 2;
        e.currentTarget.style.setProperty('--mag-x', `${dx * 0.045}px`);
        e.currentTarget.style.setProperty('--mag-y', `${dy * 0.12}px`);
      }}
      onPointerLeave={reset}
      onBlur={reset}
    >
      <span className="lp-magnetic-fill" aria-hidden="true" />
      <span className="lp-magnetic-label">{children}</span>
      <span className="lp-magnetic-arrow" aria-hidden="true">
        <TbArrowRight />
        <TbArrowRight />
      </span>
    </Link>
  );
}
