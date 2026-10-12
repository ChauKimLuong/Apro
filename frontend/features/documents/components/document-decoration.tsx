import type { PrintConfig } from '../types';

/** The first letterhead owns the artwork; continued pages and appendices stay plain. */
export function DocumentDecoration({ variant }: { variant: PrintConfig['decoration'] }) {
  if (variant === 'none') return null;
  return (
    <svg
      className="document-decoration"
      viewBox="0 0 680 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      {variant === 'band' && (
        <>
          <path d="M0 0H680V8H0Z" fill="currentColor" />
          <path d="M0 8H160L150 13H0Z" fill="currentColor" opacity=".16" />
        </>
      )}
      {variant === 'geometric' && (
        <>
          <path d="M0 0H180L154 10H0Z" fill="currentColor" />
          <path d="M540 0H680V100H640Z" fill="currentColor" opacity=".07" />
          <path d="M594 0H680V57Z" fill="currentColor" opacity=".08" />
        </>
      )}
      {variant === 'frame' && (
        <rect
          x="1"
          y="1"
          width="678"
          height="98"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}
