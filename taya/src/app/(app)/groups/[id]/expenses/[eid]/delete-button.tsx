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
        if (confirm("Burahin ang gastos na ito? Maaapektuhan ang balanse ng lahat at hindi na ito mababawi.")) {
          start(() => deleteExpense(groupId, expenseId));
        }
      }}
    >
      {pending ? "Binubura…" : "Burahin"}
    </button>
  );
}
