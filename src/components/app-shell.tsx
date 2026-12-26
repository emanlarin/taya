import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar, Logo } from "./ui";
import type { Profile } from "@/lib/types";
import { NavLinks } from "./nav-links";
import { ThemeMenu } from "./theme-controls";
import { Icon } from "./icons";

export function AppShell({
  profile,
  unread,
  children,
}: {
  profile: Profile | null;
  unread: number;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen md:grid md:grid-cols-[250px_1fr]">
      {/* Desktop / tablet sidebar */}
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-ivory-300 bg-ivory-50 md:flex">
        <div className="px-6 pt-6">
          <Link href="/dashboard" aria-label="Taya home">
            <Logo />
          </Link>
          <p className="mt-1 text-xs font-medium text-charcoal-400">Sino ang taya?</p>
        </div>
        <nav className="mt-8 flex-1 px-3" aria-label="Main">
          <NavLinks unread={unread} variant="side" />
        </nav>
        <div className="px-3"><ThemeMenu align="left" /></div>
        <Link href="/settings" className="m-3 flex items-center gap-3 rounded-2xl p-3 hover:bg-forest-50">
          <Avatar profile={profile} size={40} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold">{profile?.nickname || profile?.full_name}</span>
            <span className="block text-xs text-charcoal-400">Account settings</span>
          </span>
        </Link>
      </aside>

      <div className="min-w-0 pb-28 md:pb-28">
        {/* Mobile top bar */}
        <header className="capiz sticky top-0 z-30 flex items-center justify-between px-4 py-3 md:hidden">
          <Link href="/dashboard" aria-label="Taya home">
            <Logo />
          </Link>
          <div className="flex items-center gap-1">
            <Link href="/notifications" aria-label={unread ? `Alerts, ${unread} unread` : "Alerts"} className="relative flex h-11 w-11 items-center justify-center rounded-full text-charcoal-500 transition active:scale-95">
              <Icon name="bell" size={22} />
              {unread > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-terracotta px-1 text-[10px] font-bold text-ivory">{unread}</span>
              )}
            </Link>
            <ThemeMenu />
            <Link href="/settings" aria-label="Account settings" className="flex h-11 w-11 items-center justify-center">
              <Avatar profile={profile} size={34} />
            </Link>
          </div>
        </header>
        <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 md:py-10">{children}</main>
      </div>

      {/* Mobile bottom tab bar — app-like, thumb-reachable */}
      <nav className="capiz pb-safe fixed inset-x-0 bottom-0 z-40 border-t md:hidden" aria-label="Main">
        <NavLinks unread={unread} variant="tabs" />
      </nav>
    </div>
  );
}
