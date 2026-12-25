"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { markNotificationRead } from "@/app/actions";
import { Icon, type IconName } from "@/components/icons";
import { EmptyState } from "@/components/ui";

export interface Alert { id: string; title: string; body: string | null; icon: string; href: string; when: string; read: boolean }

export function NotificationList({ list }: { list: Alert[] }) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [readNow, setReadNow] = useState<Set<string>>(new Set());
  const [, start] = useTransition();
  const isRead = (n: Alert) => n.read || readNow.has(n.id);
  const shown = unreadOnly ? list.filter((n) => !isRead(n)) : list;

  function markRead(n: Alert) {
    if (isRead(n)) return;
    setReadNow((p) => new Set(p).add(n.id));
    start(() => markNotificationRead(n.id));
  }

  return (
    <>
      {list.length > 0 && (
        <div className="mb-3 flex gap-2" role="group" aria-label="Filter alerts">
          {[false, true].map((v) => (
            <button key={String(v)} type="button" aria-pressed={unreadOnly === v} onClick={() => setUnreadOnly(v)} className={`chip ${unreadOnly === v ? "chip-on" : "chip-off"}`}>
              {v ? "Unread" : "All"}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <EmptyState art="settle" title="You're all caught up." body="Walang bagong balita!" />
      ) : (
        <ul className="card divide-y divide-ivory-300 overflow-hidden">
          {shown.map((n) => (
            <li key={n.id} className={`flex items-start ${isRead(n) ? "" : "bg-gold-50/60"}`}>
              <Link href={n.href} onClick={() => markRead(n)} className="flex min-w-0 flex-1 gap-3 p-4 hover:bg-forest-50/50">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-forest-50 text-forest"><Icon name={n.icon as IconName} size={18} /></span>
                <span className="min-w-0 flex-1">
                  <span className={`block break-words text-sm ${isRead(n) ? "font-semibold" : "font-extrabold"}`}>{n.title}</span>
                  {n.body && <span className="block break-words text-sm text-charcoal-400">{n.body}</span>}
                  <span className="block text-xs text-charcoal-300">{n.when}</span>
                </span>
              </Link>
              {!isRead(n) && (
                <button type="button" aria-label={`Mark as read: ${n.title}`} title="Mark as read" onClick={() => markRead(n)} className="mr-1 mt-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-forest-50">
                  <span className="h-2.5 w-2.5 rounded-full bg-terracotta" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
