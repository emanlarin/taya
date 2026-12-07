import { describe, expect, it } from "vitest";
import { computeNetBalances, computeSplit, planSettlements, sum, type ExpenseRecord, type SettlementRecord, type Transfer } from "./index";

const equal = (total: number, ids: string[]) => computeSplit({ method: "equal", totalCentavos: total, participants: ids });
const find = (t: Transfer[], from: string, to: string) => t.find((x) => x.from === from && x.to === to)?.amountCentavos;

/** Apply transfers on top of real balances: everyone must end at exactly 0. */
function settlesToZero(expenses: ExpenseRecord[], settlements: SettlementRecord[], plan: Transfer[]) {
  const bal = { ...computeNetBalances(expenses, settlements) };
  for (const t of plan) {
    bal[t.from] = (bal[t.from] ?? 0) + t.amountCentavos;
    bal[t.to] = (bal[t.to] ?? 0) - t.amountCentavos;
  }
  return Object.values(bal).every((v) => v === 0);
}

describe("pending bills", () => {
  it("do not affect balances or payments until someone pays", () => {
    const e: ExpenseRecord = { id: "1", status: "pending", payments: [], amountCentavos: 500000, splits: equal(500000, ["a", "b", "c", "d", "e"]) };
    expect(computeNetBalances([e])).toEqual({});
    expect(planSettlements([e])).toEqual([]);
  });
  it("count normally once marked paid", () => {
    const e: ExpenseRecord = { id: "1", status: "paid", payments: [{ userId: "a", amountCentavos: 500000 }], amountCentavos: 500000, splits: equal(500000, ["a", "b", "c", "d", "e"]) };
    const plan = planSettlements([e]);
    expect(plan).toHaveLength(4);
    expect(plan.every((t) => t.to === "a" && t.amountCentavos === 100000)).toBe(true);
  });
});

describe("several payers (5 people, 2 paid)", () => {
  const ids = ["a", "b", "c", "d", "e"];
  const splits = equal(500000, ids); // 1,000 each

  it("without 'covered by': debts are pooled (old behaviour still works)", () => {
    const e: ExpenseRecord = { id: "1", payments: [{ userId: "a", amountCentavos: 200000 }, { userId: "b", amountCentavos: 300000 }], amountCentavos: 500000, splits };
    const plan = planSettlements([e]);
    expect(settlesToZero([e], [], plan)).toBe(true);
    expect(plan.length).toBeLessThanOrEqual(4);
  });

  it("covered by: each debtor pays THE person who agreed to cover them", () => {
    // A paid 2,000 (own 1,000 + C), B paid 3,000 (own 1,000 + D + E)
    const e: ExpenseRecord = {
      id: "1",
      payments: [{ userId: "a", amountCentavos: 200000 }, { userId: "b", amountCentavos: 300000 }],
      amountCentavos: 500000,
      splits,
      coveredBy: { c: "a", d: "b", e: "b" },
    };
    const plan = planSettlements([e]);
    expect(plan).toHaveLength(3);
    expect(find(plan, "c", "a")).toBe(100000);
    expect(find(plan, "d", "b")).toBe(100000);
    expect(find(plan, "e", "b")).toBe(100000);
    expect(settlesToZero([e], [], plan)).toBe(true);
  });

  it("covered by with an imbalance: the leftover is settled between the payers", () => {
    // A paid 3,000 but only covers C; B paid 2,000 but covers D and E -> B owes A 1,000
    const e: ExpenseRecord = {
      id: "1",
      payments: [{ userId: "a", amountCentavos: 300000 }, { userId: "b", amountCentavos: 200000 }],
      amountCentavos: 500000,
      splits,
      coveredBy: { c: "a", d: "b", e: "b" },
    };
    const plan = planSettlements([e]);
    expect(find(plan, "c", "a")).toBe(100000);
    expect(find(plan, "d", "b")).toBe(100000);
    expect(find(plan, "e", "b")).toBe(100000);
    expect(find(plan, "b", "a")).toBe(100000);
    expect(settlesToZero([e], [], plan)).toBe(true);
  });

  it("a confirmed payment settles the direct debt first", () => {
    const e: ExpenseRecord = {
      id: "1",
      payments: [{ userId: "a", amountCentavos: 200000 }, { userId: "b", amountCentavos: 300000 }],
      amountCentavos: 500000,
      splits,
      coveredBy: { c: "a", d: "b", e: "b" },
    };
    const paid: SettlementRecord[] = [{ fromUser: "c", toUser: "a", amountCentavos: 100000, status: "confirmed" }];
    const plan = planSettlements([e], paid);
    expect(find(plan, "c", "a")).toBeUndefined();
    expect(plan).toHaveLength(2);
    expect(settlesToZero([e], paid, plan)).toBe(true);
    // a pending claim does NOT count
    const claimed: SettlementRecord[] = [{ ...paid[0], status: "pending" }];
    expect(find(planSettlements([e], claimed), "c", "a")).toBe(100000);
  });

  it("ignores 'covered by' someone who did not actually pay", () => {
    const e: ExpenseRecord = { id: "1", payments: [{ userId: "a", amountCentavos: 500000 }], amountCentavos: 500000, splits, coveredBy: { c: "b" } };
    const plan = planSettlements([e]);
    expect(find(plan, "c", "b")).toBeUndefined();
    expect(find(plan, "c", "a")).toBe(100000);
  });

  it("a payer who also owes more than they paid still owes only the gap", () => {
    // C paid 200 of their own 1,000 share and is covered by A for the rest
    const e: ExpenseRecord = {
      id: "1",
      payments: [{ userId: "a", amountCentavos: 400000 }, { userId: "c", amountCentavos: 100000 }],
      amountCentavos: 500000,
      splits,
      coveredBy: { c: "a" },
    };
    const plan = planSettlements([e]);
    expect(settlesToZero([e], [], plan)).toBe(true);
  });
});

describe("randomized: every plan settles everyone to exactly zero", () => {
  it("200 random groups with pending bills, multiple payers, covers and payments", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    for (let run = 0; run < 200; run++) {
      const n = 2 + Math.floor(rnd() * 6);
      const ids = Array.from({ length: n }, (_, i) => `u${i}`);
      const expenses: ExpenseRecord[] = [];
      for (let k = 0; k < 1 + Math.floor(rnd() * 6); k++) {
        const total = 100 + Math.floor(rnd() * 900000);
        const who = ids.filter(() => rnd() > 0.25);
        const part = who.length ? who : [ids[0]];
        const splits = equal(total, part);
        if (rnd() < 0.15) {
          expenses.push({ id: String(k), status: "pending", payments: [], amountCentavos: total, splits });
          continue;
        }
        const payers = ids.filter(() => rnd() > 0.6);
        const ps = payers.length ? payers : [ids[Math.floor(rnd() * n)]];
        const amounts = ps.length === 1 ? [total] : computeSplit({ method: "shares", totalCentavos: total, shares: Object.fromEntries(ps.map((p) => [p, 1 + Math.floor(rnd() * 5)])) }) && Object.values(computeSplit({ method: "shares", totalCentavos: total, shares: Object.fromEntries(ps.map((p) => [p, 1 + Math.floor(rnd() * 5)])) }));
        const payments = ps.map((u, i) => ({ userId: u, amountCentavos: amounts[i] })).filter((p) => p.amountCentavos > 0);
        if (sum(payments.map((p) => p.amountCentavos)) !== total) continue;
        const coveredBy: Record<string, string> = {};
        for (const p of part) if (rnd() < 0.5) coveredBy[p] = payments[Math.floor(rnd() * payments.length)].userId;
        expenses.push({ id: String(k), payments, amountCentavos: total, splits, coveredBy });
      }
      const settlements: SettlementRecord[] = [];
      let plan = planSettlements(expenses);
      for (const t of plan) if (rnd() < 0.4) settlements.push({ fromUser: t.from, toUser: t.to, amountCentavos: Math.max(1, Math.floor(t.amountCentavos * (rnd() < 0.5 ? 1 : rnd()))), status: rnd() < 0.8 ? "confirmed" : "pending" });
      plan = planSettlements(expenses, settlements);
      expect(plan.every((t) => t.amountCentavos > 0 && t.from !== t.to)).toBe(true);
      expect(settlesToZero(expenses, settlements, plan)).toBe(true);
    }
  });
});
