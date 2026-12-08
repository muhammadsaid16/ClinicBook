/**
 * ClinicBook brand mark: an ECG pulse line inside a rounded tile.
 * The peak of the pulse — the heartbeat moment — is the cyan accent.
 */
export function LogoMark({ className = 'size-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} role="img" aria-label="ClinicBook logo">
      <rect width="40" height="40" rx="10" fill="#ffffff" />
      <path
        d="M7 20h8l3.2-7.5 5 15L26.4 20H33"
        fill="none"
        stroke="#000000"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="26.4" cy="20" r="2.4" fill="#22d3ee" />
    </svg>
  );
}
