export default function Logo({ size = 40, subtitle = true }: { size?: number; subtitle?: boolean }) {
  return (
    <div className="logo">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
        <defs>
          <linearGradient id="qasa-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#3b82f6" />
            <stop offset="1" stopColor="#1d4ed8" />
          </linearGradient>
        </defs>
        <path d="M32 3 57 17.5v29L32 61 7 46.5v-29z" fill="url(#qasa-g)" />
        <circle cx="31" cy="31" r="11" fill="none" stroke="#fff" strokeWidth="6" />
        <path d="m37 37 9 9" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      </svg>
      <div>
        <div className="logo-nama" style={{ fontSize: size * 0.55 }}>
          Qasa<span>POS</span>
        </div>
        {subtitle && <div className="logo-sub">Smart Point of Sale</div>}
      </div>
    </div>
  )
}
