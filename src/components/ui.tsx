import Link from "next/link";
import type { ReactNode } from "react";
import { formatPHP } from "@/lib/engine";
import { displayName, type Profile } from "@/lib/types";
import { site } from "@/lib/site";
import { Art, Coin } from "./brand";

/** Taya logo: the coin-flip hand with no tile behind it + wordmark. Dark backgrounds get the ivory hand. */
export function Logo({ size = "md", light = false }: { size?: "md" | "lg"; light?: boolean }) {
  const s = size === "lg" ? 60 : 46;
  const mark = (file: string, show: string) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/${file}.png`} alt="" width={s} height={s} className={show} style={{ width: s, height: s }} />
  );
  return (
    <span className="inline-flex items-center gap-2.5">
      {light ? (
        mark("logo-mark-light", "")
      ) : (
        <>
          {mark("logo-mark", "dark:hidden")}
          {mark("logo-mark-light", "hidden dark:block")}
        </>
      )}
      <span className={`font-display font-extrabold tracking-tight ${size === "lg" ? "text-3xl" : "text-2xl"} ${light ? "text-ivory" : "text-forest"}`}>
        taya
      </span>
    </span>
  );
}

/** Name and tagline without the icon, used in the signed-in app's header and sidebar. */
export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex flex-col">
      <span className={`font-display font-extrabold leading-none tracking-tight text-forest ${compact ? "text-3xl" : "text-[2.5rem]"}`}>taya</span>
      <span className={`font-medium text-charcoal-400 ${compact ? "mt-1 text-[13px] leading-none" : "mt-1.5 text-[15px] leading-tight"}`}>Sino ang taya?</span>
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

/** Group photo, or the group's initials when it has none. */
export function GroupAvatar({ name, photoUrl, size = 48, className = "" }: { name: string; photoUrl?: string | null; size?: number; className?: string }) {
  const box = `shrink-0 rounded-2xl ${className}`;
  if (photoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photoUrl} alt="" width={size} height={size} className={`${box} object-cover`} style={{ width: size, height: size }} />;
  }
  // first letter or number of the first two words, ignoring emojis and punctuation
  const initials = name.split(/\s+/).map((w) => w.match(/[\p{L}\p{N}]/u)?.[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  const palette = ["bg-forest-100 text-forest", "bg-terracotta-100 text-terracotta-600", "bg-gold-100 text-gold-700"];
  const idx = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length;
  return (
    <span aria-hidden className={`${box} inline-flex items-center justify-center font-display font-extrabold ${palette[idx]}`} style={{ width: size, height: size, fontSize: size * 0.36 }}>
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
  art,
}: {
  title: string;
  body: string;
  action?: ReactNode;
  art?: "flip" | "group" | "split" | "settle";
}) {
  return (
    <div className="surface-soft rounded-xl2 border border-dashed border-forest-200 px-6 py-10 text-center">
      {art ? <Art name={art} className="mx-auto mb-3 w-32 text-forest" /> : <Coin size={40} className="mx-auto mb-3" />}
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
      Made by {name} in the Philippines
    </p>
  );
}

export type PayStatus = "unpaid" | "waiting" | "paid";

/** Unpaid → Waiting for confirmation → Paid. Colour is never the only signal (dot + text). */
export function StatusChip({ status }: { status: PayStatus }) {
  const map = {
    unpaid: { label: "Unpaid", cls: "bg-terracotta-50 text-terracotta-600", dot: "bg-terracotta" },
    waiting: { label: "Waiting for confirmation", cls: "bg-gold-50 text-gold-700", dot: "bg-gold animate-pulse" },
    paid: { label: "Paid ✓", cls: "bg-forest-50 text-forest", dot: "bg-forest" },
  }[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${map.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${map.dot}`} aria-hidden />
      {map.label}
    </span>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label} className="h-2.5 w-full overflow-hidden rounded-full bg-ivory-300">
      <div className="h-full rounded-full bg-forest transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  const d = Math.floor(s / 86400);
  return `${d} day${d > 1 ? "s" : ""} ago`;
}
