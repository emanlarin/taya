"use client";

import { useRouter } from "next/navigation";
import { removeExpense } from "@/app/actions";
import { useUi } from "@/components/feedback";

/** Optimistic: leaves the page right away; if the server refuses, you're brought back with an explanation. */
export function DeleteExpenseButton({ groupId, expenseId }: { groupId: string; expenseId: string }) {
  const router = useRouter();
  const ui = useUi();
  return (
    <button
      className="btn btn-danger flex-1"
      onClick={async () => {
        const ok = await ui.confirm({
          title: "Delete this expense?",
          body: "Everyone's balance will change and it can't be undone.",
          confirmLabel: "Delete",
          danger: true,
        });
        if (!ok) return;
        router.replace(`/groups/${groupId}`);
        ui.toast("Expense deleted.", "info");
        const r = await removeExpense(groupId, expenseId);
        if (r.error) {
          ui.toast(r.error, "error");
          router.replace(`/groups/${groupId}/expenses/${expenseId}`); // roll back
        } else {
          router.refresh();
        }
      }}
    >
      Delete
    </button>
  );
}
