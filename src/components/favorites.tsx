"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { setFavorite } from "@/app/actions";
import { useUi } from "@/components/feedback";
import { Money, GroupAvatar } from "@/components/ui";
import { CategoryBadge, Icon } from "@/components/icons";
import { Art } from "@/components/brand";

export type FavKind = "group" | "expense";
const key = (k: FavKind, id: string) => `${k}:${id}`;

interface Ctx {
  has: (k: FavKind, id: string) => boolean;
  toggle: (k: FavKind, id: string) => void;
}
const FavCtx = createContext<Ctx | null>(null);

/**
 * Optimistic favorites. The star flips instantly; the server call runs in the background.
 * If it fails, the star flips back and a toast explains. On success the server data is refreshed quietly.
 */
export function FavoritesProvider({ initial, children }: { initial: string[]; children: ReactNode }) {
  const [set, setSet] = useState<Set<string>>(() => new Set(initial));
  const ui = useUi();
  const router = useRouter();
  const [, start] = useTransition();
  const inflight = useRef(new Set<string>());

  const toggle = useCallback(
    (k: FavKind, id: string) => {
      const kk = key(k, id);
      const on = !set.has(kk);
      setSet((prev) => {
        const next = new Set(prev);
        on ? next.add(kk) : next.delete(kk);
        return next;
      });
      inflight.current.add(kk);
      start(async () => {
        const r = await setFavorite(k, id, on);
        inflight.current.delete(kk);
        if (r.error) {
          setSet((prev) => {
            const next = new Set(prev);
            on ? next.delete(kk) : next.add(kk); // roll back
            return next;
          });
          ui.toast(r.error, "error");
        } else if (inflight.current.size === 0) {
          router.refresh(); // background sync of lists/summaries
        }
      });
    },
    [set, ui, router]
  );

  const value = useMemo<Ctx>(() => ({ has: (k, id) => set.has(key(k, id)), toggle }), [set, toggle]);
  return <FavCtx.Provider value={value}>{children}</FavCtx.Provider>;
}

export function useFavorites(): Ctx {
  const v = useContext(FavCtx);
  if (!v) throw new Error("useFavorites must be used inside <FavoritesProvider>");
  return v;
}

export function FavoriteButton({ kind, id, label, className = "" }: { kind: FavKind; id: string; label: string; className?: string }) {
  const { has, toggle } = useFavorites();
  const on = has(kind, id);
  const group = kind === "group";
  const action = group ? (on ? `Unpin ${label}` : `Pin ${label}`) : on ? `Remove ${label} from favorites` : `Add ${label} to favorites`;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={action}
      title={group ? (on ? "Unpin" : "Pin") : undefined}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(kind, id);
      }}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition active:scale-90 hover:bg-gold-50 ${className}`}
    >
      {group ? (
        <span className={`flex h-8 w-8 items-center justify-center rounded-full transition ${on ? "bg-gold text-[#26231f]" : "opacity-50"}`}>
          <Icon name="pin" size={18} className={`transition-transform duration-300 ${on ? "rotate-0" : "rotate-45"}`} />
        </span>
      ) : (
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden className={`transition-transform duration-300 ${on ? "scale-110" : "scale-100"}`}>
          <path
            d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z"
            fill={on ? "rgb(var(--gold-500))" : "none"}
            stroke={on ? "rgb(var(--gold-500))" : "rgb(var(--charcoal-300))"}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </button>
  );
}

export interface FavGroup { id: string; name: string; photoUrl?: string | null; sub: string }
export interface FavExpense { id: string; groupId: string; name: string; slug: string; groupName: string; amountCentavos: number }

/** Lists favorites. Filters by the live (optimistic) set, so un-starring removes the row immediately. */
export function FavoritesSection({ groups, expenses, compact = false }: { groups: FavGroup[]; expenses: FavExpense[]; compact?: boolean }) {
  const { has } = useFavorites();
  const g = groups.filter((x) => has("group", x.id));
  const e = expenses.filter((x) => has("expense", x.id));
  if (g.length + e.length === 0) {
    return compact ? null : (
      <div className="surface-soft rounded-xl2 border border-dashed border-forest-200 px-6 py-10 text-center">
        <Art name="group" className="mx-auto mb-3 w-32 text-forest" />
        <p className="font-display text-lg font-bold text-forest">Wala ka pang naka-pin</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-charcoal-400">Pin a group or star an expense to keep it close.</p>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      {g.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {g.map((x) => (
            <li key={x.id} className="card anim-pop flex min-w-0 items-center pr-1 transition hover:shadow-lift">
              <Link href={`/groups/${x.id}`} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 p-4">
                <GroupAvatar name={x.name} photoUrl={x.photoUrl} size={44} />
                <span className="min-w-0">
                  <span className="block truncate font-bold">{x.name}</span>
                  <span className="block truncate text-xs text-charcoal-400">{x.sub}</span>
                </span>
              </Link>
              <FavoriteButton kind="group" id={x.id} label={x.name} />
            </li>
          ))}
        </ul>
      )}
      {e.length > 0 && (
        <ul className="card divide-y divide-ivory-300">
          {e.map((x) => (
            <li key={x.id} className="anim-pop flex items-center pr-1">
              <Link href={`/groups/${x.groupId}/expenses/${x.id}`} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 p-4 hover:bg-forest-50/50">
                <CategoryBadge slug={x.slug} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{x.name}</span>
                  <span className="block truncate text-xs text-charcoal-400">{x.groupName}</span>
                </span>
                <Money centavos={x.amountCentavos} className="text-sm font-bold" />
              </Link>
              <FavoriteButton kind="expense" id={x.id} label={x.name} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export interface GroupCard {
  id: string;
  name: string;
  photoUrl?: string | null;
  sub: string;
  /** my balance in the group: positive = owed to me. Leave out to hide it. */
  net?: number;
}

/**
 * Group cards that move between "Pinned" and the rest the moment the pin is tapped.
 * show="pinned" | "others" splits them (Home); "all" lists everything with pinned first.
 */
export function GroupCards({ groups, show, heading }: { groups: GroupCard[]; show: "pinned" | "others" | "all"; heading?: boolean }) {
  const { has } = useFavorites();
  const pinned = groups.filter((g) => has("group", g.id));
  const others = groups.filter((g) => !has("group", g.id));
  const list = show === "pinned" ? pinned : show === "others" ? others : [...pinned, ...others];
  if (list.length === 0) return null;
  return (
    <section>
      {heading && (
        <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-extrabold text-forest">
          {show === "pinned" && <Icon name="pin" size={20} className="text-gold" />}
          {show === "pinned" ? "Pinned groups" : pinned.length ? "Other groups" : "Active groups"}
        </h2>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {list.map((g) => (
          <li key={g.id} className={`card anim-pop flex min-w-0 items-center pr-1 transition hover:shadow-lift ${has("group", g.id) ? "!border-gold-300" : ""}`}>
            <Link href={`/groups/${g.id}`} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 p-4">
              <GroupAvatar name={g.name} photoUrl={g.photoUrl} />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 break-words font-bold">{g.name}</span>
                <span className="block truncate text-xs text-charcoal-400">{g.sub}</span>
              </span>
              {g.net !== undefined && (
                <span className="text-right text-sm">
                  {g.net === 0 ? (
                    <span className="text-charcoal-400">All settled</span>
                  ) : (
                    <>
                      <span className="block text-[11px] text-charcoal-400">{g.net > 0 ? "Owed to you" : "You owe"}</span>
                      <Money centavos={Math.abs(g.net)} className={`font-bold ${g.net > 0 ? "text-forest" : "text-terracotta-600"}`} />
                    </>
                  )}
                </span>
              )}
            </Link>
            <FavoriteButton kind="group" id={g.id} label={g.name} />
          </li>
        ))}
      </ul>
    </section>
  );
}
