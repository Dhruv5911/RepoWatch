export function LogoMark({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#101012" stroke="rgba(255,255,255,0.12)" />
      <path
        d="M16 5.5l8.5 3.3v6.5c0 5.3-3.6 9.5-8.5 11.2-4.9-1.7-8.5-5.9-8.5-11.2V8.8L16 5.5z"
        fill="none"
        stroke="#F5BB6C"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M12.2 16l2.8 2.8 4.8-5.6" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function Logo({ className = '' }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-tight">RepoWatch</span>
    </span>
  )
}
