"use client";

import { useTransition } from "react";
import { deleteExpense } from "@/app/actions";

export function DeleteExpenseButton({ groupId, expenseId }: { groupId: string; expenseId: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      className="btn btn-danger flex-1"
      disabled={pending}
      onClick={() => {
        if (confirm("Delete this expense? Everyone's balance will change and it can't be undone.")) {
          start(() => deleteExpense(groupId, expenseId));
        }
      }}
    >
      {pending ? "Deleting…" : "Burahin"}
    </button>
  );
}
