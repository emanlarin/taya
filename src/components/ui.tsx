import Link from "next/link";
import type { ReactNode } from "react";
import { formatPHP } from "@/lib/engine";
import { displayName, type Profile } from "@/lib/types";
import { site } from "@/lib/site";

/** Taya mark: a tiny woven square (hatian = shared weave) + wordmark. */
export function Logo({ size = "md", light = false }: { size?: "md" | "lg"; light?: boolean }) {
  const s = size === "lg" ? 40 : 30;
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="9" fill={light ? "#FAF6EC" : "#1F4D3A"} />
        <g fill={light ? "#1F4D3A" : "#FAF6EC"}>
          <rect x="6" y="6" width="8" height="8" rx="2" />
          <rect x="18" y="18" width="8" height="8" rx="2" />
        </g>
        <rect x="18" y="6" width="8" height="8" rx="2" fill="#E3B341" />
        <rect x="6" y="18" width="8" height="8" rx="2" fill="#C4553A" />
      </svg>
      <span className={`font-display font-extrabold tracking-tight ${size === "lg" ? "text-3xl" : "text-2xl"} ${light ? "text-ivory" : "text-forest"}`}>
        taya
      </span>
    </span>
  );
}

export function Avatar({ profile, size = 36 }: { profile?: Profile | null; size?: number }) {
  const name = displayName(profile);
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const palette = ["bg-forest-100 text-forest", "bg-terracotta-100 text-terracotta-600", "bg-gold-100 text-gold-700", "bg-forest-50 text-forest-400"];
  const idx = (profile?.id?.charCodeAt(0) ?? 0) % palette.length;
  if (profile?.avatar_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={profile.avatar_url} alt={name} width={size} height={size} className="rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span
      aria-label={name}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${palette[idx]}`}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials || "?"}
    </span>
  );
}

export function Money({ centavos, tone, className = "" }: { centavos: number; tone?: "auto" | "none"; className?: string }) {
  const color =
    tone === "auto" ? (centavos > 0 ? "text-forest" : centavos < 0 ? "text-terracotta-600" : "text-charcoal-400") : "";
  return <span className={`tabular-nums ${color} ${className}`}>{formatPHP(centavos)}</span>;
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="banig-light rounded-xl2 border border-dashed border-forest-200 px-6 py-10 text-center">
      <p className="font-display text-lg font-bold text-forest">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-charcoal-400">{body}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function Alert({ tone, children }: { tone: "error" | "ok"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-2xl px-4 py-3 text-sm font-medium ${
        tone === "error" ? "bg-terracotta-50 text-terracotta-700" : "bg-forest-50 text-forest-600"
      }`}
    >
      {children}
    </p>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-forest sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-charcoal-400">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-forest hover:underline">
      <span aria-hidden>←</span> {children}
    </Link>
  );
}

/** "Ginawa ni <name>" credit line. Edit the name in src/lib/site.ts or via Vercel env vars. */
export function Credit({ className = "" }: { className?: string }) {
  const name = site.creatorUrl ? (
    <a href={site.creatorUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-forest underline-offset-2 hover:underline">
      {site.creatorName}
    </a>
  ) : (
    <strong className="font-bold text-forest">{site.creatorName}</strong>
  );
  return (
    <p className={`text-sm text-charcoal-400 ${className}`}>
      Ginawa ni {name} sa Pilipinas 🇵🇭
    </p>
  );
}
