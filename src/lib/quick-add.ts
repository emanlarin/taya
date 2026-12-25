/** Small pure helpers behind the quick-add sheet. */
import { emptyDraft, type DraftMethod, type ExpenseDraft } from "@/lib/expense-draft";
import type { ScanResult } from "@/components/receipt-scanner";

/** What we remember per group. People are remembered as who was LEFT OUT, so new members are included. */
export interface Remembered {
  payerMode?: "one" | "nobody";
  paidBy?: string;
  excluded?: string[];
  method?: DraftMethod;
}

export const QUICK_METHODS: DraftMethod[] = ["equal", "unequal", "percentage", "shares", "itemized"];

export function defaultDraft(memberIds: string[], me: string, saved: Remembered = {}): ExpenseDraft {
  const d = emptyDraft(memberIds, me);
  const participants = memberIds.filter((id) => !saved.excluded?.includes(id));
  if (participants.length) d.participants = participants;
  if (saved.paidBy && memberIds.includes(saved.paidBy)) d.paidBy = saved.paidBy;
  if (saved.payerMode === "nobody") d.payerMode = "nobody";
  if (saved.method && QUICK_METHODS.includes(saved.method)) d.method = saved.method;
  return d;
}

export function remember(d: ExpenseDraft, memberIds: string[]): Remembered {
  return {
    payerMode: d.payerMode === "nobody" ? "nobody" : "one",
    paidBy: d.paidBy,
    excluded: d.method === "itemized" ? undefined : memberIds.filter((id) => !d.participants.includes(id)),
    // one itemized receipt shouldn't make every next expense itemized
    method: d.method === "itemized" ? undefined : d.method,
  };
}

const pesos = (c: number) => (c / 100).toFixed(2);

/** Put reviewed receipt details into a draft. Item assignments start empty on purpose. */
export function applyScan(d: ExpenseDraft, r: ScanResult): ExpenseDraft {
  return {
    ...d,
    name: d.name || r.merchant,
    date: r.date ?? d.date,
    amount: pesos(r.totalCentavos),
    ...(r.items.length
      ? { method: "itemized" as const, items: r.items.map((i) => ({ name: i.name, amount: pesos(i.amountCentavos), assignedTo: [] })), extra: "" }
      : {}),
  };
}
