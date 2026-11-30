import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, PageHeader } from "@/components/ui";
import type { Notification } from "@/lib/types";
import { markAllNotificationsRead } from "@/app/actions";

export const metadata = { title: "Alerts" };
export const dynamic = "force-dynamic";

const ICON: Record<string, string> = {
  group_invite: "💌",
  expense_added: "🧾",
  expense_updated: "✏️",
  settlement_reminder: "⏰",
  payment_marked: "💸",
  payment_confirmed: "✅",
  payment_rejected: "⚠️",
};

export default async function Notifications() {
  const sb = createClient();
  const { data } = await sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(50);
  const list = (data ?? []) as Notification[];
  const unread = list.filter((n) => !n.read_at).length;

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        title="Alerts"
        subtitle={unread ? `${unread} bago` : "Wala kang hindi pa nababasa."}
        action={
          unread > 0 ? (
            <form action={markAllNotificationsRead}>
              <button className="btn btn-outline">Markahan lahat</button>
            </form>
          ) : undefined
        }
      />
      {list.length === 0 ? (
        <EmptyState title="Tahimik pa dito" body="Makikita mo rito ang mga bagong gastos, paalala, at kumpirmasyon ng bayad." />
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
                  <span className="text-xl" aria-hidden>{ICON[n.type] ?? "🔔"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{n.title}</span>
                    {n.body && <span className="block text-sm text-charcoal-400">{n.body}</span>}
                    <span className="block text-xs text-charcoal-300">
                      {new Date(n.created_at).toLocaleString("fil-PH", { dateStyle: "medium", timeStyle: "short" })}
                    </span>
                  </span>
                  {!n.read_at && <span className="mt-1.5 h-2.5 w-2.5 rounded-full bg-terracotta" aria-label="Hindi pa nababasa" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
