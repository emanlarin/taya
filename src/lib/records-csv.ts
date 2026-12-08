import type { Expense, Settlement } from "@/lib/types";

const q = (v: string | number | null | undefined) => {
  const s = String(v ?? "");
  // quote, and neutralise spreadsheet formulas (=, +, -, @)
  const safe = /^[=+\-@]/.test(s) ? "'" + s : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const peso = (c: number) => (c / 100).toFixed(2);

/** One CSV with expenses, who paid / owes what, and payments. For keeping an audit copy before deleting a group. */
export function recordsCsv(expenses: Expense[], settlements: Settlement[], nameOf: (id: string) => string): string {
  const rows: string[] = ["Type,Date,Name,Total (PHP),Status,Paid by,Split between"];
  for (const e of expenses) {
    rows.push(
      [
        "Expense", e.expense_date, e.name, peso(e.amount_centavos), e.status === "pending" ? "not paid yet" : "paid",
        e.payments.map((p) => `${nameOf(p.user_id)} ${peso(p.amount_centavos)}`).join("; "),
        e.splits.map((s) => `${nameOf(s.user_id)} ${peso(s.share_centavos)}`).join("; "),
      ].map(q).join(",")
    );
  }
  for (const s of settlements) {
    rows.push(["Payment", s.created_at.slice(0, 10), `${nameOf(s.from_user)} → ${nameOf(s.to_user)}`, peso(s.amount_centavos), s.status, nameOf(s.from_user), nameOf(s.to_user)].map(q).join(","));
  }
  return rows.join("\n");
}
