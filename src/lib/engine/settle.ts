export interface Payment {
  userId: string;
  amountCentavos: number;
}

export interface ExpenseRecord {
  id: string;
  /** Single payer shortcut (old style). Prefer `payments`. */
  paidBy?: string;
  /** Who fronted the money. Several people may pay parts of one bill. Empty for pending bills. */
  payments?: Payment[];
  amountCentavos: number;
  /** userId -> share in centavos (must sum to amountCentavos) */
  splits: Record<string, number>;
  /**
   * Optional: participant -> the payer who agreed to cover them.
   * Their debt is then owed to THAT person directly instead of going into the shared pool.
   */
  coveredBy?: Record<string, string>;
  /** "pending" = bill logged but nobody has paid it yet; it does not affect balances. */
  status?: "pending" | "paid";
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
function paymentsOf(e: ExpenseRecord): Payment[] {
  if (e.payments && e.payments.length > 0) return e.payments;
  if (e.paidBy) return [{ userId: e.paidBy, amountCentavos: e.amountCentavos }];
  return [];
}

export function computeNetBalances(
  expenses: ExpenseRecord[],
  settlements: SettlementRecord[] = []
): Record<string, number> {
  const net: Record<string, number> = {};
  const add = (id: string, v: number) => (net[id] = (net[id] ?? 0) + v);

  for (const e of expenses) {
    if (e.status === "pending") continue; // nobody has paid yet: nothing owed between members
    for (const p of paymentsOf(e)) add(p.userId, p.amountCentavos);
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
 * Who should pay whom, honouring "covered by" arrangements.
 *
 *  1. Anyone with a `coveredBy` owes THEIR OWN payer directly:
 *       amount = their share - what they paid themselves (never negative).
 *  2. Those direct debts are taken out of the shared pool.
 *  3. Confirmed payments settle a direct debt between the same two people first;
 *     any extra goes to the pool.
 *  4. What remains in the pool is simplified into the fewest payments (simplifyDebts).
 *
 * Invariant (tested): applying every returned transfer brings every member's
 * balance to exactly zero.
 */
export function planSettlements(expenses: ExpenseRecord[], settlements: SettlementRecord[] = []): Transfer[] {
  const pool: Record<string, number> = {};
  const addPool = (id: string, v: number) => (pool[id] = (pool[id] ?? 0) + v);
  const direct = new Map<string, number>(); // "from|to" -> centavos
  const key = (f: string, t: string) => `${f}|${t}`;

  for (const e of expenses) {
    if (e.status === "pending") continue;
    const pays = paymentsOf(e);
    const paid: Record<string, number> = {};
    for (const p of pays) {
      paid[p.userId] = (paid[p.userId] ?? 0) + p.amountCentavos;
      addPool(p.userId, p.amountCentavos);
    }
    for (const [id, share] of Object.entries(e.splits)) addPool(id, -share);

    for (const [debtor, payer] of Object.entries(e.coveredBy ?? {})) {
      if (debtor === payer || !(paid[payer] > 0)) continue; // can only be covered by someone who actually paid
      const owed = Math.max(0, (e.splits[debtor] ?? 0) - (paid[debtor] ?? 0));
      if (owed === 0) continue;
      direct.set(key(debtor, payer), (direct.get(key(debtor, payer)) ?? 0) + owed);
      addPool(debtor, owed); // their debt is handled directly, not via the pool
      addPool(payer, -owed);
    }
  }

  // Cancel opposite direct debts between the same two people.
  for (const k of [...direct.keys()]) {
    const [f, t] = k.split("|");
    const back = direct.get(key(t, f));
    const fwd = direct.get(k);
    if (back === undefined || fwd === undefined) continue;
    const m = Math.min(fwd, back);
    direct.set(k, fwd - m);
    direct.set(key(t, f), back - m);
  }

  for (const s of settlements) {
    if (s.status !== "confirmed") continue;
    const k = key(s.fromUser, s.toUser);
    const x = Math.min(s.amountCentavos, direct.get(k) ?? 0);
    if (x > 0) direct.set(k, (direct.get(k) ?? 0) - x);
    const rest = s.amountCentavos - x;
    if (rest > 0) {
      addPool(s.fromUser, rest);
      addPool(s.toUser, -rest);
    }
  }

  const merged = new Map<string, Transfer>();
  const push = (t: Transfer) => {
    if (t.amountCentavos <= 0) return;
    const k = key(t.from, t.to);
    const cur = merged.get(k);
    if (cur) cur.amountCentavos += t.amountCentavos;
    else merged.set(k, { ...t });
  };
  for (const [k, v] of direct) {
    const [from, to] = k.split("|");
    push({ from, to, amountCentavos: v });
  }
  for (const t of simplifyDebts(pool)) push(t);
  return cancelCycles([...merged.values()]);
}

/**
 * Removes money that would only travel in a circle (A pays B while B pays A, or longer loops).
 * Nobody's net balance changes. Afterwards, if every balance is zero there are no payments left,
 * so "All settled" and "you still have to pay" can never both be shown.
 */
function cancelCycles(transfers: Transfer[]): Transfer[] {
  const live = transfers.map((t) => ({ ...t })).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));

  const findCycle = (): Transfer[] | null => {
    const done = new Set<string>();
    const path: Transfer[] = [];
    const visit = (node: string): Transfer[] | null => {
      const seen = path.findIndex((t) => t.from === node);
      if (seen !== -1) return path.slice(seen);
      if (done.has(node)) return null;
      for (const t of live) {
        if (t.from !== node || t.amountCentavos === 0) continue;
        path.push(t);
        const found = visit(t.to);
        if (found) return found;
        path.pop();
      }
      done.add(node);
      return null;
    };
    for (const t of live) {
      const found = visit(t.from);
      if (found) return found;
    }
    return null;
  };

  for (let cycle = findCycle(); cycle; cycle = findCycle()) {
    const m = Math.min(...cycle.map((t) => t.amountCentavos));
    for (const t of cycle) t.amountCentavos -= m;
  }
  return live.filter((t) => t.amountCentavos > 0);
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
  // sorted so the same balances always give the same plan, on every screen
  for (const [id, v] of Object.entries(net).sort(([a], [b]) => a.localeCompare(b))) {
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
