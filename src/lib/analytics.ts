/**
 * Analytics over the same records every other screen uses. Pure functions, integer centavos.
 *
 * Four different things, never mixed:
 *  - group spending: the amount of PAID bills (dated by expense_date)
 *  - your share:     your part of those bills
 *  - you paid:       what you put in for those bills (payments to friends are counted separately)
 *  - outstanding:    who still owes whom RIGHT NOW, from the ledger; date filters never change it
 */
import { buildLedger } from "@/lib/ledger";
import { sum } from "@/lib/engine";
import type { Expense, Settlement } from "@/lib/types";

export type RangeId = "month" | "last-month" | "3m" | "6m" | "year" | "all" | "custom";
export interface Period {
  /** inclusive YYYY-MM-DD; null = no limit */
  from: string | null;
  to: string | null;
}

const manila = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" });
/** Philippine calendar date of a timestamp (or of now). */
export const manilaDate = (at: string | number | Date = new Date()) => manila.format(new Date(at));

const utc = (d: string) => new Date(d + "T00:00:00Z");
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => iso(new Date(utc(d).getTime() + n * 86_400_000));
/** Same day N months away, clamped to the month's length (31 Mar - 1 month = 28/29 Feb). */
export function addMonths(d: string, n: number): string {
  const x = utc(d);
  const first = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(x.getUTCDate(), last));
  return iso(first);
}
const monthStart = (d: string) => d.slice(0, 7) + "-01";
const monthEnd = (d: string) => addDays(addMonths(monthStart(d), 1), -1);
/** Monday of that week. */
export const weekStart = (d: string) => addDays(d, -((utc(d).getUTCDay() + 6) % 7));

/** The chosen period, plus the comparable one right before it (null when there's nothing fair to compare). */
export function periodFor(id: RangeId, today: string, custom: Period = { from: null, to: null }): { current: Period; previous: Period | null } {
  if (id === "all") return { current: { from: null, to: null }, previous: null };
  if (id === "custom") {
    let { from, to } = custom;
    if (from && to && from > to) [from, to] = [to, from];
    if (!from || !to) return { current: { from, to }, previous: null };
    const days = Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000) + 1;
    return { current: { from, to }, previous: { from: addDays(from, -days), to: addDays(from, -1) } };
  }
  if (id === "last-month") {
    const m = addMonths(monthStart(today), -1);
    const before = addMonths(m, -1);
    return { current: { from: m, to: monthEnd(m) }, previous: { from: before, to: monthEnd(before) } };
  }
  if (id === "year") {
    return {
      current: { from: today.slice(0, 4) + "-01-01", to: today },
      previous: { from: `${Number(today.slice(0, 4)) - 1}-01-01`, to: addMonths(today, -12) },
    };
  }
  // this month / last N months, including the current one up to today
  const months = id === "month" ? 1 : id === "3m" ? 3 : 6;
  const from = addMonths(monthStart(today), -(months - 1));
  return { current: { from, to: today }, previous: { from: addMonths(from, -months), to: addMonths(today, -months) } };
}

export const inPeriod = (d: string, p: Period) => (!p.from || d >= p.from) && (!p.to || d <= p.to);

const shareOf = (e: Expense, user: string) => e.splits.find((s) => s.user_id === user)?.share_centavos ?? 0;
const paidOf = (e: Expense, user: string) => sum(e.payments.filter((p) => p.user_id === user).map((p) => p.amount_centavos));
const paidBillsIn = (expenses: Expense[], p: Period) => expenses.filter((e) => e.status !== "pending" && inPeriod(e.expense_date, p));

export function totals(expenses: Expense[], me: string, p: Period) {
  const bills = paidBillsIn(expenses, p);
  return {
    count: bills.length,
    group: sum(bills.map((e) => e.amount_centavos)),
    share: sum(bills.map((e) => shareOf(e, me))),
    paid: sum(bills.map((e) => paidOf(e, me))),
  };
}

/** Change against the previous period, or null when there is nothing to compare with. */
export function change(now: number, before: number): { diff: number; percent: number } | null {
  if (before <= 0) return null;
  return { diff: now - before, percent: Math.round(((now - before) / before) * 100) };
}

export function byCategory(expenses: Expense[], me: string, p: Period, measure: "group" | "share") {
  const map = new Map<number | null, { categoryId: number | null; amount: number; count: number }>();
  for (const e of paidBillsIn(expenses, p)) {
    const amount = measure === "group" ? e.amount_centavos : shareOf(e, me);
    if (measure === "share" && amount === 0) continue;
    const row = map.get(e.category_id) ?? { categoryId: e.category_id, amount: 0, count: 0 };
    row.amount += amount;
    row.count += 1;
    map.set(e.category_id, row);
  }
  const rows = [...map.values()].sort((a, b) => b.amount - a.amount);
  const total = sum(rows.map((r) => r.amount));
  return rows.map((r) => ({ ...r, percent: total ? Math.round((r.amount / total) * 100) : 0 }));
}

export interface Bucket {
  start: string;
  group: number;
  share: number;
}
export const MAX_BUCKETS = { week: 26, month: 24 } as const;

/** Spending over time. Empty weeks/months are kept so gaps are visible; only the latest MAX_BUCKETS are returned. */
export function trend(expenses: Expense[], me: string, p: Period, unit: "week" | "month", today: string) {
  const bills = paidBillsIn(expenses, p);
  const dates = bills.map((e) => e.expense_date).sort();
  if (dates.length === 0) return { buckets: [] as Bucket[], clipped: false };
  const align = unit === "week" ? weekStart : monthStart;
  const next = (d: string) => (unit === "week" ? addDays(d, 7) : addMonths(d, 1));
  const last = p.to ?? (dates[dates.length - 1] > today ? dates[dates.length - 1] : today);
  const buckets: Bucket[] = [];
  const at = new Map<string, Bucket>();
  for (let d = align(p.from ?? dates[0]); d <= last; d = next(d)) {
    const b = { start: d, group: 0, share: 0 };
    buckets.push(b);
    at.set(d, b);
  }
  for (const e of bills) {
    const b = at.get(align(e.expense_date));
    if (!b) continue;
    b.group += e.amount_centavos;
    b.share += shareOf(e, me);
  }
  const max = MAX_BUCKETS[unit];
  return { buckets: buckets.slice(-max), clipped: buckets.length > max };
}

export function byGroup(expenses: Expense[], me: string, p: Period) {
  const map = new Map<string, { groupId: string; group: number; share: number; count: number }>();
  for (const e of paidBillsIn(expenses, p)) {
    const row = map.get(e.group_id) ?? { groupId: e.group_id, group: 0, share: 0, count: 0 };
    row.group += e.amount_centavos;
    row.share += shareOf(e, me);
    row.count += 1;
    map.set(e.group_id, row);
  }
  return [...map.values()].sort((a, b) => b.group - a.group);
}

/** Per person, for paid bills in the period: what they put in and what their share came to. */
export function contributions(expenses: Expense[], p: Period) {
  const map = new Map<string, { userId: string; paid: number; share: number }>();
  const of = (id: string) => {
    let row = map.get(id);
    if (!row) map.set(id, (row = { userId: id, paid: 0, share: 0 }));
    return row;
  };
  for (const e of paidBillsIn(expenses, p)) {
    for (const x of e.payments) of(x.user_id).paid += x.amount_centavos;
    for (const s of e.splits) of(s.user_id).share += s.share_centavos;
  }
  return [...map.values()].sort((a, b) => b.paid - a.paid || b.share - a.share);
}

/**
 * Balances right now, computed group by group with the same ledger the dashboard and group pages use
 * (so these numbers always match them).
 */
export function outstanding(expenses: Expense[], settlements: Settlement[], me: string, groupIds: string[]) {
  let owedToMe = 0;
  let iOwe = 0;
  let pendingBills = 0;
  let pendingBillsMyShare = 0;
  const transfers: { groupId: string; from: string; to: string; amount: number; waiting: number }[] = [];
  for (const groupId of groupIds) {
    const l = buildLedger(
      expenses.filter((e) => e.group_id === groupId),
      settlements.filter((s) => s.group_id === groupId)
    );
    const net = l.net[me] ?? 0;
    if (net > 0) owedToMe += net;
    else iOwe -= net;
    pendingBills += l.pendingBillsCentavos;
    pendingBillsMyShare += sum(l.pendingBills.map((e) => shareOf(e, me)));
    for (const t of l.plan) {
      if (t.from === me || t.to === me) transfers.push({ groupId, from: t.from, to: t.to, amount: t.amountCentavos, waiting: t.claimedCentavos });
    }
  }
  transfers.sort((a, b) => b.amount - a.amount);
  return { owedToMe, iOwe, pendingBills, pendingBillsMyShare, transfers };
}

/** The date a payment counts on: when it was answered, else when it was marked. */
export const settlementDate = (s: Settlement) => manilaDate(s.responded_at ?? s.created_at);

export function paymentsIn(settlements: Settlement[], me: string, p: Period) {
  const history = settlements
    .filter((s) => (s.from_user === me || s.to_user === me) && inPeriod(settlementDate(s), p))
    .sort((a, b) => (b.responded_at ?? b.created_at).localeCompare(a.responded_at ?? a.created_at));
  const confirmed = history.filter((s) => s.status === "confirmed");
  return {
    history,
    sent: sum(confirmed.filter((s) => s.from_user === me).map((s) => s.amount_centavos)),
    received: sum(confirmed.filter((s) => s.to_user === me).map((s) => s.amount_centavos)),
  };
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Habits worth saying out loud. Returns null below 3 bills: too little to call anything a pattern. */
export function patterns(expenses: Expense[], p: Period) {
  const bills = paidBillsIn(expenses, p);
  if (bills.length < 3) return null;
  const top = <K,>(keys: K[]) => {
    const n = new Map<K, number>();
    for (const k of keys) n.set(k, (n.get(k) ?? 0) + 1);
    const [first, second] = [...n].sort((a, b) => b[1] - a[1]);
    // a tie isn't a pattern
    return first && (!second || second[1] < first[1]) ? { key: first[0], count: first[1] } : null;
  };
  return {
    count: bills.length,
    average: Math.round(sum(bills.map((e) => e.amount_centavos)) / bills.length),
    biggest: bills.reduce((a, b) => (b.amount_centavos > a.amount_centavos ? b : a)),
    category: top(bills.map((e) => e.category_id)),
    weekday: top(bills.map((e) => utc(e.expense_date).getUTCDay())),
    payer: top(bills.flatMap((e) => e.payments.map((x) => x.user_id))),
  };
}
