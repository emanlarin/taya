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

/** Point on a circle, in degrees clockwise from 12 o'clock. */
function point(cx: number, cy: number, deg: number, r: number) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)].map((v) => +v.toFixed(2));
}

/** Equal pie slices with the same width of gap between them, however many there are. */
function Slices({ cx, cy, r, n, gap, fills }: { cx: number; cy: number; r: number; n: number; gap: number; fills: string[] }) {
  if (n === 1) return <circle cx={cx} cy={cy} r={r} fill={fills[0]} />;
  const step = 360 / n;
  // wider slices need less of a push to open the same gap
  const push = gap / 2 / Math.sin(Math.PI / n);
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const [x, y] = point(cx, cy, step * (i + 0.5), push);
        const from = point(x, y, step * i, r).join(" ");
        const to = point(x, y, step * (i + 1), r).join(" ");
        return <path key={i} d={`M${x} ${y} L${from} A${r} ${r} 0 0 1 ${to} Z`} fill={fills[i % fills.length]} />;
      })}
    </>
  );
}

/** A coin cut into n shares, the pieces pulled slightly apart. */
export function HatiCoin({ parts = 4, size = 120, className = "" }: { parts?: number; size?: number; className?: string }) {
  const n = Math.max(1, Math.min(8, parts));
  const colours = ["#eab43c", "#c4553a", "#3f7a5f", "#f2cd72"];
  // pick how many colours to cycle so the pattern is even and no neighbours match
  const fills = colours.slice(0, n % 3 === 0 || n % 4 === 1 ? 3 : 4);
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={className} aria-hidden>
      <Slices cx={60} cy={60} r={50} n={n} gap={4} fills={fills} />
      <circle cx="60" cy="60" r="17" fill="#fdfbf6" />
      <g stroke="#1f4d3a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M54 70V50h4.5a5.5 5.5 0 0 1 0 11H54M50 54h16M50 58h16" />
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
      {name === "split" && <Slices cx={100} cy={75} r={60} n={3} gap={6} fills={["#eab43c", "#3f7a5f", "#c4553a"]} />}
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
