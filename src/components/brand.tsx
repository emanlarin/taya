/**
 * Taya's brand graphics. Two ideas carry the identity:
 *  - the ₱ coin being flipped: "sino ang taya?"
 *  - one coin cut into shares: hati, paying together
 * Drawn with theme colours so they work in light and dark.
 */

/** The ₱ coin. */
export function Coin({ size = 64, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} aria-hidden>
      <ellipse cx="32" cy="35" rx="28" ry="27" fill="#c4852a" />
      <circle cx="32" cy="31" r="28" fill="#eab43c" />
      <circle cx="32" cy="31" r="22" fill="none" stroke="#fdf0c4" strokeWidth="2" />
      <g stroke="#1f4d3a" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M27 45V18h7a8 8 0 0 1 0 16h-7" />
        <path d="M22 23.500h22M22 29.500h22" strokeWidth="3" />
      </g>
    </svg>
  );
}

/** A coin cut into n shares, the pieces pulled slightly apart. */
export function HatiCoin({ parts = 4, size = 120, className = "" }: { parts?: number; size?: number; className?: string }) {
  const n = Math.max(1, Math.min(8, parts));
  const fills = ["#eab43c", "#c4553a", "#3f7a5f", "#f2cd72"];
  const point = (deg: number, r: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(60 + r * Math.cos(a)).toFixed(2)} ${(60 + r * Math.sin(a)).toFixed(2)}`;
  };
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={className} aria-hidden>
      {n === 1 ? (
        <circle cx="60" cy="60" r="48" fill={fills[0]} />
      ) : (
        Array.from({ length: n }, (_, i) => {
          const from = (360 / n) * i;
          const to = from + 360 / n;
          return (
            <path
              key={i}
              d={`M60 60 L${point(from, 48)} A48 48 0 0 1 ${point(to, 48)} Z`}
              fill={fills[i % (n % fills.length === 1 ? fills.length - 1 : fills.length)]}
              transform={`translate(${point((from + to) / 2, 5).split(" ").map((v) => (Number(v) - 60).toFixed(2)).join(" ")})`}
            />
          );
        })
      )}
      <circle cx="60" cy="60" r="17" fill="#fdfbf6" />
      <g stroke="#1f4d3a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M57 70V50h4.500a5.500 5.500 0 0 1 0 11H57M53 54h14M53 58h14" />
      </g>
    </svg>
  );
}

/** Spot illustrations for empty states and onboarding. */
export function Art({ name, className = "" }: { name: "flip" | "group" | "split" | "settle"; className?: string }) {
  const coin = (x: number, y: number, r: number) => (
    <g transform={`translate(${x} ${y}) scale(${r / 28}) translate(-32 -31)`}>
      <ellipse cx="32" cy="35" rx="28" ry="27" fill="#c4852a" />
      <circle cx="32" cy="31" r="28" fill="#eab43c" />
      <path d="M27 45V18h7a8 8 0 0 1 0 16h-7M22 23.500h22M22 29.500h22" stroke="#1f4d3a" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
  const person = (x: number, y: number, fill: string) => (
    <g transform={`translate(${x} ${y})`} fill={fill}>
      <circle cx="0" cy="-15" r="11" />
      <path d="M-18 20a18 18 0 0 1 36 0z" />
    </g>
  );
  return (
    <svg viewBox="0 0 200 150" className={className} aria-hidden>
      {name === "flip" && (
        <>
          <path d="M45 128C30 70 70 24 100 24s70 46 55 104" fill="none" stroke="currentColor" strokeOpacity=".3" strokeWidth="2" strokeDasharray="2 8" strokeLinecap="round" />
          <g className="anim-flip">{coin(100, 58, 32)}</g>
          {person(45, 122, "#c4553a")}
          {person(155, 122, "#6fa086")}
        </>
      )}
      {name === "group" && (
        <>
          <ellipse cx="100" cy="82" rx="78" ry="46" fill="none" stroke="currentColor" strokeOpacity=".3" strokeWidth="2" strokeDasharray="2 8" strokeLinecap="round" />
          {person(100, 40, "#c4553a")}
          {person(30, 92, "#6fa086")}
          {person(170, 92, "#eab43c")}
          {person(100, 126, "#3f7a5f")}
          {coin(100, 82, 17)}
        </>
      )}
      {name === "split" && (
        <>
          <path d="M97 70V18a55 55 0 0 1 48 82z" fill="#eab43c" />
          <path d="M103 79l48 27a55 55 0 0 1-96 0z" fill="#3f7a5f" />
          <path d="M91 72L43 99a55 55 0 0 1 48-82z" fill="#c4553a" />
        </>
      )}
      {name === "settle" && (
        <>
          {person(36, 100, "#c4553a")}
          {person(164, 100, "#3f7a5f")}
          <path d="M50 62C75 22 125 22 150 62" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="2" strokeDasharray="2 8" strokeLinecap="round" />
          {coin(100, 36, 20)}
          <circle cx="164" cy="52" r="13" fill="currentColor" />
          <path d="M158 52l4.500 4.500L171 48" fill="none" stroke="#faf6ec" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}
