import { describe, expect, it } from "vitest";
import { addMonths, byCategory, byGroup, change, contributions, manilaDate, outstanding, patterns, paymentsIn, periodFor, totals, trend, weekStart } from "./analytics";
import { buildLedger } from "./ledger";
import type { Expense, Settlement } from "./types";

let n = 0;
function bill(amount: number, o: Partial<Expense> & { shares?: Record<string, number>; payer?: string } = {}): Expense {
  const { shares = { me: Math.ceil(amount / 2), ana: Math.floor(amount / 2) }, payer = "me", ...rest } = o;
  const status = rest.status ?? "paid";
  return {
    id: `e${++n}`, group_id: "g1", name: "x", amount_centavos: amount, category_id: 1, expense_date: "2026-12-10",
    paid_by: status === "paid" ? payer : null, status,
    payments: status === "paid" ? [{ user_id: payer, amount_centavos: amount }] : [],
    split_method: "equal", split_meta: {}, notes: null, receipt_path: null, created_by: payer, created_at: "2026-12-10T00:00:00Z",
    splits: Object.entries(shares).map(([user_id, share_centavos]) => ({ user_id, share_centavos })),
    ...rest,
  };
}
const pay = (from: string, to: string, amount: number, status: Settlement["status"] = "confirmed", at = "2026-12-12T03:00:00Z"): Settlement => ({
  id: `s${++n}`, group_id: "g1", from_user: from, to_user: to, amount_centavos: amount, status,
  method: null, note: null, created_by: from, created_at: at, responded_at: status === "pending" ? null : at,
});
const all = { from: null, to: null };

describe("periods", () => {
  it("compares this month with the same days of last month", () => {
    expect(periodFor("month", "2026-12-24")).toEqual({ current: { from: "2026-12-01", to: "2026-12-24" }, previous: { from: "2026-11-01", to: "2026-11-24" } });
  });
  it("clamps month ends and crosses years", () => {
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(periodFor("last-month", "2026-01-15").current).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(periodFor("3m", "2026-01-15").current.from).toBe("2025-11-01");
  });
  it("orders a backwards custom range and compares equal lengths", () => {
    expect(periodFor("custom", "2026-12-24", { from: "2026-12-10", to: "2026-12-01" }).previous).toEqual({ from: "2026-11-21", to: "2026-11-30" });
    expect(periodFor("all", "2026-12-24").previous).toBeNull();
  });
  it("uses the Philippine calendar", () => {
    expect(manilaDate("2026-11-30T17:00:00Z")).toBe("2026-12-01");
    expect(weekStart("2026-12-27")).toBe("2026-12-21");
  });
});

describe("spending", () => {
  const list = [
    bill(100_01),
    bill(300_00, { payer: "ana", category_id: 2, shares: { me: 100_00, ana: 200_00 } }),
    bill(999_00, { status: "pending" }),
    bill(50_00, { expense_date: "2026-10-01" }),
  ];
  const dec = periodFor("month", "2026-12-24").current;

  it("keeps group spend, share and paid apart and ignores unpaid bills", () => {
    expect(totals(list, "me", dec)).toEqual({ count: 2, group: 400_01, share: 150_01, paid: 100_01 });
  });
  it("breaks down by category without losing a centavo", () => {
    const rows = byCategory(list, "me", dec, "group");
    expect(rows.map((r) => [r.categoryId, r.amount])).toEqual([[2, 300_00], [1, 100_01]]);
    expect(byCategory(list, "me", dec, "share").reduce((a, r) => a + r.amount, 0)).toBe(totals(list, "me", dec).share);
  });
  it("trend buckets add up to the totals, including empty months", () => {
    const { buckets } = trend(list, "me", all, "month", "2026-12-24");
    expect(buckets.map((b) => b.group)).toEqual([50_00, 0, 400_01]);
    expect(trend(list, "me", { from: "2026-01-01", to: "2026-01-31" }, "week", "2026-12-24").buckets).toEqual([]);
  });
  it("group and member breakdowns add up", () => {
    expect(byGroup(list, "me", all)).toEqual([{ groupId: "g1", group: 450_01, share: 175_01, count: 3 }]);
    const c = contributions(list, all);
    expect(c.reduce((a, r) => a + r.paid, 0)).toBe(450_01);
    expect(c.reduce((a, r) => a + r.share, 0)).toBe(450_01);
  });
  it("only compares when there was something before", () => {
    expect(change(150, 100)).toEqual({ diff: 50, percent: 50 });
    expect(change(150, 0)).toBeNull();
  });
  it("needs three bills and a clear winner to call a pattern", () => {
    expect(patterns(list.slice(0, 2), all)).toBeNull();
    expect(patterns(list, all)).toMatchObject({ count: 3, category: { key: 1, count: 2 }, payer: { key: "me", count: 2 } });
  });
});

describe("balances and payments", () => {
  const expenses = [bill(1000_00), bill(200_00, { status: "pending" })];
  const settlements = [pay("ana", "me", 100_00), pay("ana", "me", 50_00, "pending"), pay("ana", "me", 25_00, "rejected")];

  it("matches the ledger and counts only confirmed payments", () => {
    const o = outstanding(expenses, settlements, "me", ["g1"]);
    expect(o.owedToMe).toBe(buildLedger(expenses, settlements).net.me);
    expect(o.owedToMe).toBe(400_00);
    expect(o.iOwe).toBe(0);
    expect(o.pendingBillsMyShare).toBe(100_00);
    expect(o.transfers).toEqual([{ groupId: "g1", from: "ana", to: "me", amount: 400_00, waiting: 50_00 }]);
    const p = paymentsIn(settlements, "me", all);
    expect([p.received, p.sent, p.history.length]).toEqual([100_00, 0, 3]);
  });
  it("ignores groups outside the chosen scope", () => {
    expect(outstanding(expenses, settlements, "me", []).owedToMe).toBe(0);
  });
});
