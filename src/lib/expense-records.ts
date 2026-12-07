import type { ExpenseRecord } from "@/lib/engine";
import { displayName, type Expense, type Profile } from "@/lib/types";

/** Converts a stored expense into what the settlement engine understands. */
export function toRecord(e: Expense): ExpenseRecord {
  const coveredBy: Record<string, string> = {};
  for (const s of e.splits) if (s.covered_by) coveredBy[s.user_id] = s.covered_by;
  return {
    id: e.id,
    status: e.status,
    payments: e.payments.map((p) => ({ userId: p.user_id, amountCentavos: p.amount_centavos })),
    amountCentavos: e.amount_centavos,
    splits: Object.fromEntries(e.splits.map((s) => [s.user_id, s.share_centavos])),
    coveredBy,
  };
}

/** "you", "Maria", "Maria & Jun", "Maria, Jun +1", or "not paid yet". */
export function payerLabel(e: Expense, me: string, profileOf: (id: string) => Profile | undefined): string {
  if (e.status === "pending" || e.payments.length === 0) return "not paid yet";
  const names = [...e.payments]
    .sort((a, b) => b.amount_centavos - a.amount_centavos)
    .map((p) => (p.user_id === me ? "you" : displayName(profileOf(p.user_id))));
  if (names.length <= 2) return names.join(" & ");
  return `${names[0]}, ${names[1]} +${names.length - 2}`;
}
