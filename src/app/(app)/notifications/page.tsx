import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui";
import type { Notification, NotificationPrefs } from "@/lib/types";
import { markAllNotificationsRead } from "@/app/actions";
import { PushCard } from "@/components/push-card";
import { NotificationList, type Alert } from "./notification-list";
import { PreferencesForm } from "./preferences-form";

export const metadata = { title: "Alerts" };
export const dynamic = "force-dynamic";

const ICON: Record<string, string> = {
  group_invite: "mail",
  expense_added: "receipt",
  expense_updated: "pencil",
  expense_deleted: "alert",
  settlement_reminder: "clock",
  payment_marked: "send",
  payment_confirmed: "check-circle",
  payment_rejected: "alert",
};

const TITLE: Record<string, string> = {
  group_invite: "You were invited to a group",
  expense_added: "New expense",
  expense_updated: "Expense updated",
  expense_deleted: "Expense deleted",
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

const DEFAULT_PREFS: NotificationPrefs = { expense_added: true, expense_changes: true, settlements: true, reminders: true, only_involved: false };

function hrefOf(n: Notification): string {
  if (!n.group_id) return "/dashboard";
  if (n.type === "payment_marked" || n.type === "settlement_reminder") return `/groups/${n.group_id}?tab=balances`;
  const expense = n.data?.expense_id;
  return (n.type === "expense_added" || n.type === "expense_updated") && typeof expense === "string"
    ? `/groups/${n.group_id}/expenses/${expense}`
    : `/groups/${n.group_id}`;
}

export default async function Notifications() {
  const sb = createClient();
  const [{ data }, prefs] = await Promise.all([
    sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(50),
    sb.from("notification_preferences").select("expense_added, expense_changes, settlements, reminders, only_involved").maybeSingle(),
  ]);
  const list: Alert[] = ((data ?? []) as Notification[]).map((n) => ({
    id: n.id,
    // rows written since migration 0008 already carry their own wording
    title: n.data?.v === 2 ? n.title : titleOf(n),
    body: n.body,
    icon: ICON[n.type] ?? "bell",
    href: hrefOf(n),
    when: new Date(n.created_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" }),
    read: !!n.read_at,
  }));
  const unread = list.filter((n) => !n.read).length;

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
      <PushCard />
      <NotificationList list={list} />
      <PreferencesForm initial={prefs.error ? null : ((prefs.data as NotificationPrefs | null) ?? DEFAULT_PREFS)} />
    </div>
  );
}
