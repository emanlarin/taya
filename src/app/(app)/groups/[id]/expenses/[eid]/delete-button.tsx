"use client";

import { useTransition } from "react";
import { deleteExpense } from "@/app/actions";
import { useUi } from "@/components/feedback";

export function DeleteExpenseButton({ groupId, expenseId }: { groupId: string; expenseId: string }) {
  const [pending, start] = useTransition();
  const ui = useUi();
  return (
    <button
      className="btn btn-danger flex-1"
      disabled={pending}
      onClick={async () => {
        const ok = await ui.confirm({
          title: "Delete this expense?",
          body: "Everyone's balance will change and it can't be undone.",
          confirmLabel: "Delete",
          danger: true,
        });
        if (ok) start(() => deleteExpense(groupId, expenseId));
      }}
    >
      {pending ? "Deleting…" : "Delete"}
    </button>
  );
}
