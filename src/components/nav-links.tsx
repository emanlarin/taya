"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isExpenseForm, Spinner, useQuickAdd } from "@/components/quick-add";

const items = [
  { href: "/dashboard", label: "Home", icon: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { href: "/groups", label: "Groups", icon: "M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM7 20v-1a5 5 0 0 1 10 0v1M4.5 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19.5 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM2 18v-.5A3.5 3.5 0 0 1 5.5 14M22 18v-.5a3.5 3.5 0 0 0-3.5-3.5" },
  { href: "/analytics", label: "Analytics", icon: "M4 20V10M10 20V4M16 20v-7M2 20h20" },
  { href: "/notifications", label: "Alerts", icon: "M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8zM13.7 21a2 2 0 0 1-3.4 0" },
  { href: "/settings", label: "Me", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" },
];

export function NavLinks({ unread, variant }: { unread: number; variant: "side" | "tabs" }) {
  const path = usePathname();
  const { open, pending } = useQuickAdd();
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

  const tabs = items.filter((i) => i.href !== "/notifications");
  const idx = tabs.findIndex((i) => active(i.href));
  // the middle column is the add button, so tabs after it sit one column further along
  const slot = (i: number) => (i < 2 ? i : i + 1);
  const raised = !isExpenseForm(path);
  return (
    <ul className="relative mx-auto grid max-w-md grid-cols-5 px-2 pt-1.5">
      {/* One pill that slides between tabs. A CSS transition, so tapping another tab mid-slide just redirects it. */}
      {idx >= 0 && (
        <span aria-hidden className="pointer-events-none absolute inset-x-2 top-1.5 flex h-7 transition-transform duration-300 ease-out" style={{ transform: `translateX(${slot(idx) * 100}%)`, width: "calc((100% - 1rem) / 5)", right: "auto" }}>
          <span className="mx-auto h-7 w-12 rounded-full bg-forest-100" />
        </span>
      )}
      {tabs.map((i, n) => (
        <li key={i.href} style={{ gridColumnStart: slot(n) + 1, gridRowStart: 1 }}>
          <Link
            href={i.href}
            aria-current={active(i.href) ? "page" : undefined}
            className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold transition-colors active:scale-95 ${
              active(i.href) ? "text-forest" : "text-charcoal-400"
            }`}
          >
            <span className="relative flex h-7 w-12 items-center justify-center rounded-full">
              <Icon d={i.icon} />
            </span>
            {i.label}
          </Link>
        </li>
      ))}
      <li style={{ gridColumnStart: 3, gridRowStart: 1 }} className="flex justify-center">
        <button type="button" onClick={() => open()} disabled={!!pending} className="flex min-h-[52px] w-full flex-col items-center justify-end gap-0.5 text-[11px] font-bold text-terracotta-600 active:scale-95">
          <span className={`flex items-center justify-center rounded-full bg-terracotta text-white transition-all duration-300 ${raised ? "-mt-7 h-14 w-14 shadow-lift ring-4 ring-ivory-50" : "h-7 w-12"}`}>
            {pending ? <Spinner /> : <Icon d="M12 5v14M5 12h14" />}
          </span>
          {pending ? "Saving…" : "Add expense"}
        </button>
      </li>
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
