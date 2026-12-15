import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader } from "@/components/ui";
import type { Notification } from "@/lib/types";
import { markAllNotificationsRead } from "@/app/actions";
import { Icon } from "@/components/icons";

export const metadata = { title: "Alerts" };
export const dynamic = "force-dynamic";

const ICON: Record<string, string> = {
  group_invite: "mail",
  expense_added: "receipt",
  expense_updated: "pencil",
  settlement_reminder: "clock",
  payment_marked: "send",
  payment_confirmed: "check-circle",
  payment_rejected: "alert",
};

const TITLE: Record<string, string> = {
  group_invite: "You were invited to a group",
  expense_added: "New expense",
  expense_updated: "Expense updated",
  settlement_reminder: "Payment reminder",
  payment_marked: "Someone marked a payment — please confirm",
  payment_confirmed: "Your payment was confirmed",
  payment_rejected: "Your payment wasn't confirmed",
};

/** Titles are built from the type so old (Tagalog) rows and new rows look the same. */
function titleOf(n: Notification): string {
  const base = TITLE[n.type] ?? n.title;
  const name = n.title.includes(": ") ? n.title.split(": ").slice(1).join(": ") : "";
  return name && (n.type === "expense_added" || n.type === "expense_updated") ? `${base}: ${name}` : base;
}

export default async function Notifications() {
  const sb = createClient();
  const { data } = await sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(50);
  const list = (data ?? []) as Notification[];
  const unread = list.filter((n) => !n.read_at).length;

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        title="Alerts"
        subtitle={unread ? `${unread} new` : "You're all caught up."}
        action={
          unread > 0 ? (
            <form action={markAllNotificationsRead}>
              <button className="btn btn-outline">Mark all as read</button>
            </form>
          ) : undefined
        }
      />
      {list.length === 0 ? (
        <EmptyState title="Nothing here yet" body="New expenses, reminders and payment confirmations show up here." />
      ) : (
        <ul className="card divide-y divide-ivory-300">
          {list.map((n) => {
            const href = n.group_id
              ? n.type === "payment_marked" || n.type === "settlement_reminder"
                ? `/groups/${n.group_id}?tab=balances`
                : `/groups/${n.group_id}`
              : "/dashboard";
            return (
              <li key={n.id}>
                <Link href={href} className={`flex gap-3 p-4 hover:bg-forest-50/50 ${n.read_at ? "" : "bg-gold-50/60"}`}>
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-forest-50 text-forest"><Icon name={ICON[n.type] ?? "bell"} size={18} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{titleOf(n)}</span>
                    {n.body && <span className="block text-sm text-charcoal-400">{n.body}</span>}
                    <span className="block text-xs text-charcoal-300">
                      {new Date(n.created_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}
                    </span>
                  </span>
                  {!n.read_at && <span className="mt-1.5 h-2.5 w-2.5 rounded-full bg-terracotta" aria-label="Unread" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
