/** Re-mounts on every navigation, so each page fades up softly instead of snapping in. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="anim-fade-up">{children}</div>;
}
