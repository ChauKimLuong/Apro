export function AproMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="12" fill="#173453" />
      <path d="M12 34 22 13h4l10 21M16 28h16" stroke="white" strokeWidth="4"
        strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="36" cy="35" r="4.5" fill="#75CCD3" />
    </svg>
  );
}
