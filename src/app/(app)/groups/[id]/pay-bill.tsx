"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { markExpensePaid } from "@/app/actions";
import { formatPHP } from "@/lib/engine";
import { useUi } from "@/components/feedback";

export interface PayerOption {
  id: string;
  name: string;
}

/** Marks a pending bill as paid by one person (default: you). For several payers, use Edit. */
export function PayBillButton({
  groupId,
  expenseId,
  amountCentavos,
  me,
  members,
  compact = false,
}: {
  groupId: string;
  expenseId: string;
  amountCentavos: number;
  me: string;
  members: PayerOption[];
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [payer, setPayer] = useState(me);
  const [paid, setPaid] = useState(false);
  const router = useRouter();
  const ui = useUi();

  if (paid) {
    return <span className="anim-pop inline-flex min-h-[44px] items-center rounded-full bg-forest-50 px-4 text-sm font-bold text-forest">Paid ✓</span>;
  }
  if (!open) {
    return (
      <button className={`btn btn-primary ${compact ? "!py-2" : ""}`} onClick={() => setOpen(true)}>
        {compact ? "I paid" : "Mark this bill as paid"}
      </button>
    );
  }
  return (
    <div className="anim-pop w-full rounded-2xl bg-ivory-200 p-4">
      <p className="text-sm">
        Who paid the full <strong>{formatPHP(amountCentavos)}</strong>?
      </p>
      <select aria-label="Who paid" className="field mt-2" value={payer} onChange={(e) => setPayer(e.target.value)}>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
            {m.id === me ? " (you)" : ""}
          </option>
        ))}
      </select>
      <p className="hint">Paid by more than one person? Use Edit on the expense instead.</p>
      <div className="mt-3 flex gap-2">
        <button
          className="btn btn-primary flex-1"
          onClick={() => {
            setPaid(true); // optimistic
            setOpen(false);
            ui.confetti("paid");
            ui.toast("Bill marked as paid. Balances updated.");
            markExpensePaid(groupId, expenseId, [{ userId: payer, amountCentavos }]).then((r) => {
              if (r.error) {
                setPaid(false); // roll back
                ui.toast(r.error, "error");
              } else {
                router.refresh();
              }
            });
          }}
        >
          Confirm
        </button>
        <button className="btn btn-outline" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}
