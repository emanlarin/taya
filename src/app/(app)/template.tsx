/** Re-mounts on every navigation, so each page slides in softly instead of snapping in. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="anim-slide">{children}</div>;
}
