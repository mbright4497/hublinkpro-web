// The HubLink Video lockup: play mark + wordmark. size is the height of the mark in px.
export default function VideoLogo({ size = 44, word = "VIDEO" }: { size?: number; word?: string }) {
  return (
    <span role="img" aria-label={`HubLink ${word[0]}${word.slice(1).toLowerCase()}`} style={{ display: "inline-flex", alignItems: "center", gap: size * 0.28, color: "#fff", lineHeight: 1 }}>
      <svg aria-hidden width={size} height={size} viewBox="0 0 48 48">
        <defs>
          <linearGradient id="hlv" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fb923c" /><stop offset="1" stopColor="#d85a30" />
          </linearGradient>
        </defs>
        <rect width="48" height="48" rx="13" fill="url(#hlv)" />
        <circle cx="24" cy="24" r="15" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="2" />
        <path d="M20 16.5v15l12-7.5z" fill="#fff" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" />
      </svg>
      <span aria-hidden style={{ display: "grid", gap: size * 0.1, textAlign: "left" }}>
        <span style={{ fontSize: size * 0.6, fontWeight: 800, letterSpacing: "-.025em" }}>
          HubLink<sup style={{ fontSize: size * 0.2, fontWeight: 600, marginLeft: 2, verticalAlign: "top" }}>™</sup>
        </span>
        <span style={{ fontSize: size * 0.27, fontWeight: 700, letterSpacing: ".42em", color: "#fb923c" }}>{word}</span>
      </span>
    </span>
  );
}
