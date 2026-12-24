/**
 * THE single source of truth for balances. Every screen (dashboard, group, expense) and the
 * server-side payment check read their numbers from here, so they cannot disagree.
 * Nothing is stored: it is all derived from expenses, splits, payments and settlements.
 */
import { computeNetBalances, planSettlements, sum, type Transfer } from "@/lib/engine";
import { toRecord } from "@/lib/expense-records";
import type { Expense, Settlement } from "@/lib/types";

export interface MemberTotals {
  /** fronted for paid bills */
  paid: number;
  /** own share of paid bills */
  share: number;
  /** confirmed payments sent / received */
  sent: number;
  received: number;
  /** paid - share + sent - received. Positive = gets money back. */
  net: number;
}

export interface PlannedPayment extends Transfer {
  /** total of the unconfirmed claims for this pair */
  claimedCentavos: number;
  /** still to be paid if those claims are confirmed */
  remainingCentavos: number;
}

export function buildLedger(expenses: Expense[], settlements: Settlement[]) {
  const records = expenses.map(toRecord);
  const settle = settlements.map((s) => ({
    fromUser: s.from_user,
    toUser: s.to_user,
    amountCentavos: s.amount_centavos,
    status: s.status,
  }));
  const net = computeNetBalances(records, settle);

  const totals: Record<string, MemberTotals> = {};
  const of = (id: string) => (totals[id] ??= { paid: 0, share: 0, sent: 0, received: 0, net: net[id] ?? 0 });
  const paidBills = expenses.filter((e) => e.status !== "pending");
  for (const e of paidBills) {
    for (const p of e.payments) of(p.user_id).paid += p.amount_centavos;
    for (const s of e.splits) of(s.user_id).share += s.share_centavos;
  }
  const confirmed = settlements.filter((s) => s.status === "confirmed");
  for (const s of confirmed) {
    of(s.from_user).sent += s.amount_centavos;
    of(s.to_user).received += s.amount_centavos;
  }

  const pending = settlements.filter((s) => s.status === "pending");
  const plan: PlannedPayment[] = planSettlements(records, settle).map((t) => {
    const claimed = sum(pending.filter((s) => s.from_user === t.from && s.to_user === t.to).map((s) => s.amount_centavos));
    return { ...t, claimedCentavos: claimed, remainingCentavos: Math.max(0, t.amountCentavos - claimed) };
  });

  const pendingBills = expenses.filter((e) => e.status === "pending");
  return {
    net,
    totals,
    plan,
    pendingClaims: pending,
    confirmed,
    pendingBills,
    spentCentavos: sum(paidBills.map((e) => e.amount_centavos)),
    pendingBillsCentavos: sum(pendingBills.map((e) => e.amount_centavos)),
    /** saved rows that don't add up (only possible for records written before migration 0007) */
    broken: expenses.filter((e) => !addsUp(e)),
  };
}

export function addsUp(e: Expense): boolean {
  if (sum(e.splits.map((s) => s.share_centavos)) !== e.amount_centavos) return false;
  return e.status === "pending" || sum(e.payments.map((p) => p.amount_centavos)) === e.amount_centavos;
}

/** What one bill means for one person: what they fronted, their share, and the difference. */
export function positionOn(e: Pick<Expense, "status" | "payments" | "splits">, userId: string) {
  const share = e.splits.find((s) => s.user_id === userId)?.share_centavos;
  const paid = e.status === "pending" ? 0 : sum(e.payments.filter((p) => p.user_id === userId).map((p) => p.amount_centavos));
  return { involved: share !== undefined || paid > 0, share: share ?? 0, paid, net: paid - (share ?? 0) };
}
