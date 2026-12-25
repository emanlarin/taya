"use client";

import { useState, useTransition } from "react";
import { saveNotificationPrefs } from "@/app/actions";
import { useUi } from "@/components/feedback";
import { PushDeviceRow } from "@/components/push-card";
import type { NotificationPrefs } from "@/lib/types";

const OPTIONS: { key: keyof NotificationPrefs; label: string; help: string }[] = [
  { key: "expense_added", label: "New expenses", help: "Someone adds an expense in your group." },
  { key: "expense_changes", label: "Edits and deletions", help: "An expense is changed or removed." },
  { key: "settlements", label: "Payments", help: "Someone pays, confirms or rejects a payment." },
  { key: "reminders", label: "Paalala", help: "Someone reminds you to settle up." },
  { key: "only_involved", label: "Only when I'm included", help: "Skip expenses you're not part of." },
];

/** initial is null when the database doesn't have the preferences table yet (migration 0008). */
export function PreferencesForm({ initial }: { initial: NotificationPrefs | null }) {
  const [prefs, setPrefs] = useState(initial);
  const [pending, start] = useTransition();
  const ui = useUi();

  function flip(key: keyof NotificationPrefs) {
    if (!prefs) return;
    const before = prefs;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    start(async () => {
      const r = await saveNotificationPrefs(next).catch(() => ({ error: "Couldn't save your notification settings." }));
      if (r.error) {
        setPrefs(before);
        ui.toast(r.error, "error");
      }
    });
  }

  return (
    <details className="card mt-6 px-4">
      <summary className="flex min-h-[52px] cursor-pointer items-center font-bold text-forest">Notification settings</summary>
      <PushDeviceRow />
      {!prefs ? (
        <p className="pb-4 text-sm text-charcoal-400">Settings need a one-time database update. Ask the app owner to run migration 0008.</p>
      ) : (
        <ul className="divide-y divide-ivory-300 pb-2">
          {OPTIONS.map((o) => (
            <li key={o.key}>
              <label className="flex min-h-[56px] cursor-pointer items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{o.label}</span>
                  <span className="block text-xs text-charcoal-400">{o.help}</span>
                </span>
                <input type="checkbox" role="switch" className="h-6 w-6 shrink-0 accent-forest" checked={prefs[o.key]} disabled={pending} onChange={() => flip(o.key)} />
              </label>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
