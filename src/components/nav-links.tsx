"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/dashboard", label: "Home", icon: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { href: "/groups", label: "Mga Grupo", icon: "M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM4 21a8 8 0 0 1 16 0" },
  { href: "/notifications", label: "Alerts", icon: "M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8zM13.7 21a2 2 0 0 1-3.4 0" },
  { href: "/settings", label: "Ako", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" },
];

export function NavLinks({ unread, variant }: { unread: number; variant: "side" | "tabs" }) {
  const path = usePathname();
  const active = (href: string) => path === href || (href !== "/dashboard" && path.startsWith(href));

  if (variant === "side") {
    return (
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              aria-current={active(i.href) ? "page" : undefined}
              className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition ${
                active(i.href) ? "bg-forest text-ivory" : "text-charcoal-500 hover:bg-forest-50 hover:text-forest"
              }`}
            >
              <Icon d={i.icon} />
              {i.label}
              {i.href === "/notifications" && unread > 0 && (
                <span className="ml-auto rounded-full bg-terracotta px-2 py-0.5 text-xs text-ivory">{unread}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className="mx-auto grid max-w-md grid-cols-4 px-2 pt-1.5">
      {items.map((i) => (
        <li key={i.href}>
          <Link
            href={i.href}
            aria-current={active(i.href) ? "page" : undefined}
            className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold ${
              active(i.href) ? "text-forest" : "text-charcoal-400"
            }`}
          >
            <span className={`flex h-7 w-12 items-center justify-center rounded-full transition ${active(i.href) ? "bg-forest-100" : ""}`}>
              <Icon d={i.icon} />
            </span>
            {i.label}
            {i.href === "/notifications" && unread > 0 && (
              <span className="absolute right-4 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-terracotta px-1 text-[10px] text-ivory">
                {unread}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
