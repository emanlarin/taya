import { describe, expect, it } from "vitest";
import { computeNetBalances, computeSplit, planSettlements, sum, toCentavos, type ExpenseRecord } from "@/lib/engine";
import { draftFromExpense, draftToSplit, emptyDraft, toStoredSplit, type ExpenseDraft } from "@/lib/expense-draft";
import { fetchAll } from "@/lib/fetch-all";
import { buildLedger, positionOn } from "@/lib/ledger";
import type { Expense, Settlement } from "@/lib/types";

const IDS = ["a", "b", "c"];
const draft = (patch: Partial<ExpenseDraft>): ExpenseDraft => ({ ...emptyDraft(IDS, "a"), name: "x", amount: "100", ...patch });

/** What the database would hand back after saving a draft (splits in scrambled order, jsonb keys sorted). */
function save(d: ExpenseDraft, id = "e1"): Expense {
  const r = draftToSplit(d);
  return {
    id, group_id: "g", name: d.name, amount_centavos: r.totalCentavos, category_id: null, expense_date: d.date,
    paid_by: r.payments[0]?.userId ?? null, status: r.status,
    payments: r.payments.map((p) => ({ user_id: p.userId, amount_centavos: p.amountCentavos })),
    split_method: d.method, split_meta: JSON.parse(JSON.stringify(r.meta)), notes: null, receipt_path: null,
    created_by: "a", created_at: "2026-12-01T00:00:00Z",
    splits: Object.entries(r.splits).reverse().map(([user_id, share_centavos]) => ({ user_id, share_centavos, covered_by: r.coveredBy[user_id] ?? null })),
  };
}
const reedit = (e: Expense, patch: Partial<ExpenseDraft> = {}) =>
  draftToSplit({ ...draftFromExpense(e, IDS, "a"), ...patch }, toStoredSplit(e));
const pay = (from: string, to: string, amount: number, status: Settlement["status"] = "confirmed"): Settlement => ({
  id: `${from}${to}${amount}${status}`, group_id: "g", from_user: from, to_user: to, amount_centavos: amount, status,
  method: null, note: null, created_by: from, created_at: "2026-12-02T00:00:00Z", responded_at: null,
});

const METHODS: [string, Partial<ExpenseDraft>][] = [
  ["equal", {}],
  ["unequal", { method: "unequal", amounts: { a: "33.34", b: "33.33", c: "33.33" } }],
  ["percentage", { method: "percentage", percents: { a: "33.33", b: "33.33", c: "33.34" } }],
  ["shares", { method: "shares", shares: { a: "1", b: "1", c: "1" } }],
  ["custom", { method: "custom", fixed: { a: "0.01" } }],
  ["itemized", { method: "itemized", items: [{ name: "food", amount: "90.01", assignedTo: ["c", "b", "a"] }] }],
  ["accommodation", { method: "accommodation", stay: { checkIn: "2026-12-20", checkOut: "2026-12-23", fixed: {}, stays: ["c", "a", "b"].map((userId) => ({ userId, arrival: "2026-12-20", departure: "2026-12-23" })) } }],
];

describe.each(METHODS)("%s split", (_name, patch) => {
  it("adds up exactly and survives an unchanged edit", () => {
    const e = save(draft(patch));
    expect(sum(e.splits.map((s) => s.share_centavos))).toBe(10000);
    const again = reedit(e, { name: "renamed" });
    expect(again.splits).toEqual(toStoredSplit(e).splits);
  });
});

describe("order independence", () => {
  it("who was tapped first does not change anyone's share", () => {
    for (let total = 1; total < 300; total++) {
      const one = computeSplit({ method: "equal", totalCentavos: total, participants: ["a", "b", "c", "d"] });
      const two = computeSplit({ method: "equal", totalCentavos: total, participants: ["d", "b", "a", "c"] });
      expect(two).toEqual(one);
      expect(sum(Object.values(one))).toBe(total);
    }
  });
  it("the spare centavo does not always go to the same person", () => {
    const extra = new Set([100, 101, 103, 104].map((t) => Object.entries(computeSplit({ method: "equal", totalCentavos: t, participants: IDS })).sort((x, y) => y[1] - x[1])[0][0]));
    expect(extra.size).toBeGreaterThan(1);
  });
});

describe("editing", () => {
  it("keeps centavos that were saved with the old rounding", () => {
    const e = save(draft({}));
    e.splits = [{ user_id: "c", share_centavos: 3334 }, { user_id: "a", share_centavos: 3333 }, { user_id: "b", share_centavos: 3333 }];
    expect(reedit(e, { paidBy: "b" }).splits).toEqual({ a: 3333, b: 3333, c: 3334 });
  });
  it("recalculates when the amount or the people change", () => {
    const e = save(draft({}));
    expect(sum(Object.values(reedit(e, { amount: "200" }).splits))).toBe(20000);
    expect(reedit(e, { participants: ["a", "b"] }).splits).toEqual({ a: 5000, b: 5000 });
  });
  it("repairs a saved split that did not add up", () => {
    const e = save(draft({}));
    e.splits[0].share_centavos -= 5;
    expect(sum(Object.values(reedit(e).splits))).toBe(10000);
  });
  it("balances follow an edit and a delete, with nothing counted twice", () => {
    const before = buildLedger([save(draft({}))], []);
    expect(sum(Object.values(before.net))).toBe(0);
    const after = buildLedger([save(draft({ amount: "300", paidBy: "b" }))], []);
    expect(after.net).toEqual({ a: -10000, b: 20000, c: -10000 });
    expect(buildLedger([], []).plan).toEqual([]);
  });
  it("deleting a bill that was already paid back shows the money is owed back", () => {
    const l = buildLedger([], [pay("b", "a", 5000)]);
    expect(l.plan.map((t) => [t.from, t.to, t.amountCentavos])).toEqual([["a", "b", 5000]]);
  });
});

describe("participants and payers", () => {
  const stay = (ids: string[]) => ids.map((userId) => ({ userId, arrival: "2026-12-20", departure: "2026-12-22" }));
  it("a guest removed from a per-night bill is not still charged a fixed amount", () => {
    const r = draftToSplit(draft({ method: "accommodation", amount: "1000", stay: { checkIn: "2026-12-20", checkOut: "2026-12-22", stays: stay(["a", "b"]), fixed: { c: "500" } } }));
    expect(r.splits).toEqual({ a: 50000, b: 50000 });
  });
  it("reopening a per-night bill restores the guest list from the stays", () => {
    const e = save(draft({ method: "accommodation", stay: { checkIn: "2026-12-20", checkOut: "2026-12-22", stays: stay(["a", "b"]), fixed: {} } }));
    expect(draftFromExpense(e, IDS, "a").participants.sort()).toEqual(["a", "b"]);
  });
  it("rejects negative payments instead of ignoring them", () => {
    expect(() => draftToSplit(draft({ payerMode: "several", payers: { a: "100", b: "-10" } }))).toThrow(/negative/);
  });
  it("several payers must match the total", () => {
    expect(() => draftToSplit(draft({ payerMode: "several", payers: { a: "60", b: "30" } }))).toThrow(/short/);
    expect(save(draft({ payerMode: "several", payers: { a: "60", b: "40" } })).payments).toHaveLength(2);
  });
  it("a payer who is not in the split gets everything back", () => {
    const e = save(draft({ participants: ["b", "c"] }));
    expect(positionOn(e, "a")).toMatchObject({ paid: 10000, share: 0, net: 10000 });
  });
});

describe("money input", () => {
  it("only accepts commas as thousands separators", () => {
    expect(toCentavos("1,250.5")).toBe(125050);
    expect(toCentavos(".50")).toBe(50);
    for (const bad of ["12,50", "1,00,000", "99999999999"]) expect(() => toCentavos(bad)).toThrow();
  });
  it("messages show pesos, not centavos", () => {
    expect(() => draftToSplit(draft({ method: "unequal", amounts: { a: "50" } }))).toThrow("₱50.00 short");
  });
  it("rejects percentages with more than 2 decimals", () => {
    expect(() => draftToSplit(draft({ method: "percentage", percents: { a: "33.333", b: "33.333", c: "33.334" } }))).toThrow(/2 decimal/);
  });
});

describe("screens agree", () => {
  it("totals, balances and payments come from the same ledger", () => {
    const paid = save(draft({ amount: "900" }), "1");
    const pendingBill = save(draft({ amount: "500", payerMode: "nobody" }), "2");
    const l = buildLedger([paid, pendingBill], [pay("b", "a", 10000, "pending"), pay("c", "a", 30000)]);
    expect(l.spentCentavos).toBe(90000);
    expect(l.pendingBillsCentavos).toBe(50000);
    expect(l.plan).toEqual([{ from: "b", to: "a", amountCentavos: 30000, claimedCentavos: 10000, remainingCentavos: 20000 }]);
    for (const t of Object.values(l.totals)) expect(t.net).toBe(t.paid - t.share + t.sent - t.received);
    expect(l.broken).toEqual([]);
  });

  it("never asks two people to pay each other", () => {
    const ex: ExpenseRecord[] = [
      { id: "1", payments: [{ userId: "a", amountCentavos: 100000 }, { userId: "d", amountCentavos: 100000 }], amountCentavos: 200000, splits: { c: 100000, d: 100000 }, coveredBy: { c: "a" } },
      { id: "2", payments: [{ userId: "c", amountCentavos: 100000 }], amountCentavos: 100000, splits: { a: 100000 } },
    ];
    expect(Object.values(computeNetBalances(ex)).every((v) => v === 0)).toBe(true);
    expect(planSettlements(ex)).toEqual([]);
  });

  it("randomized: no payments when all are even, and never a loop", () => {
    let seed = 11;
    const rnd = (n: number) => ((seed = (seed * 1664525 + 1013904223) % 4294967296), Math.floor((seed / 4294967296) * n));
    const who = ["a", "b", "c", "d"];
    for (let run = 0; run < 1000; run++) {
      const ex: ExpenseRecord[] = Array.from({ length: 1 + rnd(5) }, (_, k) => {
        const payer = who[rnd(4)], other = who[rnd(4)], amt = 100 * (1 + rnd(3));
        return { id: String(k), payments: [{ userId: payer, amountCentavos: amt }], amountCentavos: amt, splits: { [other]: amt }, coveredBy: rnd(2) ? { [other]: payer } : {} };
      });
      const net = computeNetBalances(ex);
      const plan = planSettlements(ex);
      for (const t of plan) { net[t.from] += t.amountCentavos; net[t.to] -= t.amountCentavos; }
      expect(Object.values(net).every((v) => v === 0)).toBe(true);
      // acyclic: repeatedly remove people nobody still pays
      let edges = [...plan];
      for (;;) {
        const next = edges.filter((t) => edges.some((u) => u.to === t.from));
        if (next.length === edges.length) break;
        edges = next;
      }
      expect(edges).toEqual([]);
    }
  });
});

describe("loading every row", () => {
  it("reads past the server's row limit", async () => {
    const rows = Array.from({ length: 2500 }, (_, i) => i);
    const res = await fetchAll<number>(async (from, to) => ({ data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null, count: rows.length }));
    expect(res.data).toEqual(rows);
  });
});
