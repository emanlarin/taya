export interface ExpenseRecord {
  id: string;
  paidBy: string;
  amountCentavos: number;
  /** userId -> share in centavos (must sum to amountCentavos) */
  splits: Record<string, number>;
}

export interface SettlementRecord {
  fromUser: string;
  toUser: string;
  amountCentavos: number;
  /**
   * Only "confirmed" settlements change balances. A payment someone
   * claims to have made ("pending") is NOT treated as paid until the
   * receiver confirms it.
   */
  status: "pending" | "confirmed" | "rejected";
}

export interface Transfer {
  from: string;
  to: string;
  amountCentavos: number;
}

/**
 * Net balance per user in centavos.
 *   positive  => the group owes this person (they should receive money)
 *   negative  => this person owes the group
 * Always sums to 0.
 */
export function computeNetBalances(
  expenses: ExpenseRecord[],
  settlements: SettlementRecord[] = []
): Record<string, number> {
  const net: Record<string, number> = {};
  const add = (id: string, v: number) => (net[id] = (net[id] ?? 0) + v);

  for (const e of expenses) {
    add(e.paidBy, e.amountCentavos);
    for (const [id, share] of Object.entries(e.splits)) add(id, -share);
  }
  for (const s of settlements) {
    if (s.status !== "confirmed") continue;
    // payer handed money over: their debt shrinks, receiver's credit shrinks
    add(s.fromUser, s.amountCentavos);
    add(s.toUser, -s.amountCentavos);
  }
  return net;
}

/**
 * Debt simplification.
 *
 * Step 1 – cancel exact matches (a debtor whose debt equals a creditor's
 *          credit pays them directly, one payment, both gone).
 * Step 2 – greedy: the biggest debtor pays the biggest creditor until
 *          one side is zero. Repeat.
 *
 * Guarantees at most (n - 1) payments for n people with non-zero balances,
 * and every balance ends at exactly zero. Finding the absolute minimum is
 * NP-hard (it reduces to partitioning into zero-sum subsets); this greedy
 * approach is the standard practical answer and is optimal in the common
 * cases (one payer, or exact matches).
 */
export function simplifyDebts(net: Record<string, number>): Transfer[] {
  const debtors: { id: string; amt: number }[] = [];
  const creditors: { id: string; amt: number }[] = [];
  for (const [id, v] of Object.entries(net)) {
    if (v < 0) debtors.push({ id, amt: -v });
    else if (v > 0) creditors.push({ id, amt: v });
  }
  const transfers: Transfer[] = [];

  // Step 1: exact matches
  for (const d of [...debtors]) {
    const ci = creditors.findIndex((c) => c.amt === d.amt);
    if (ci !== -1) {
      transfers.push({ from: d.id, to: creditors[ci].id, amountCentavos: d.amt });
      creditors.splice(ci, 1);
      debtors.splice(debtors.indexOf(d), 1);
    }
  }

  // Step 2: greedy
  const byAmtThenId = (a: { id: string; amt: number }, b: { id: string; amt: number }) =>
    b.amt - a.amt || a.id.localeCompare(b.id);
  while (debtors.length && creditors.length) {
    debtors.sort(byAmtThenId);
    creditors.sort(byAmtThenId);
    const d = debtors[0];
    const c = creditors[0];
    const pay = Math.min(d.amt, c.amt);
    transfers.push({ from: d.id, to: c.id, amountCentavos: pay });
    d.amt -= pay;
    c.amt -= pay;
    if (d.amt === 0) debtors.shift();
    if (c.amt === 0) creditors.shift();
  }
  return transfers;
}
