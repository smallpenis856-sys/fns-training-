export function BrandMark({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="Online Internship Program"
    >
      <defs>
        <linearGradient id="brandGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#14b8a6" />
          <stop offset="100%" stopColor="#0f766e" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#brandGrad)" />
      <path d="M32 14 52 23 32 32 12 23z" fill="#ffffff" />
      <path
        d="M20 28v10c0 4 5.5 7 12 7s12-3 12-7V28l-12 5.5z"
        fill="#ffffff"
        opacity="0.88"
      />
      <circle cx="50" cy="42" r="8" fill="#f59e0b" />
      <path
        d="m46.2 42.2 2.6 2.6 5-5.2"
        fill="none"
        stroke="#0f172a"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
