export default function TrackerIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 2h6" />
      <path d="M12 2v3" />
      <circle cx="12" cy="14" r="8" />
      <polygon points="11 11, 11 17, 15 14" fill="currentColor" />
    </svg>
  );
}
