import { describe, expect, it } from "vitest";
import {
  allocateByWeights,
  computeNetBalances,
  computeSplit,
  formatPHP,
  simplifyDebts,
  splitAccommodation,
  sum,
  toCentavos,
  SplitError,
} from "./index";

describe("money", () => {
  it("parses pesos to centavos without float error", () => {
    expect(toCentavos("1,250.50")).toBe(125050);
    expect(toCentavos("₱300")).toBe(30000);
    expect(toCentavos("0.1")).toBe(10);
    expect(toCentavos(19.99)).toBe(1999);
    expect(toCentavos("500.5")).toBe(50050);
  });
  it("rejects junk", () => {
    expect(() => toCentavos("abc")).toThrow();
    expect(() => toCentavos("1.234")).toThrow();
  });
  it("formats PHP", () => {
    expect(formatPHP(125050)).toBe("₱1,250.50");
    expect(formatPHP(-5)).toBe("-₱0.05");
  });
  it("allocation always sums to total", () => {
    for (let total = 1; total < 400; total += 7) {
      for (let n = 1; n <= 9; n++) {
        const parts = allocateByWeights(total, Array(n).fill(1));
        expect(sum(parts)).toBe(total);
        expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("equal split", () => {
  it("₱100 among 3 = 34 / 33 / 33 centavos-exact", () => {
    const r = computeSplit({ method: "equal", totalCentavos: 10000, participants: ["a", "b", "c"] });
    expect(sum(Object.values(r))).toBe(10000);
    expect(Object.values(r).sort()).toEqual([3333, 3333, 3334]);
  });
  it("dedupes participants", () => {
    const r = computeSplit({ method: "equal", totalCentavos: 1000, participants: ["a", "a", "b"] });
    expect(r).toEqual({ a: 500, b: 500 });
  });
  it("rejects empty and zero", () => {
    expect(() => computeSplit({ method: "equal", totalCentavos: 1000, participants: [] })).toThrow(SplitError);
    expect(() => computeSplit({ method: "equal", totalCentavos: 0, participants: ["a"] })).toThrow(SplitError);
  });
});

describe("unequal / custom split", () => {
  it("unequal must match total exactly", () => {
    expect(computeSplit({ method: "unequal", totalCentavos: 1000, amounts: { a: 700, b: 300 } })).toEqual({ a: 700, b: 300 });
    expect(() => computeSplit({ method: "unequal", totalCentavos: 1000, amounts: { a: 700, b: 200 } })).toThrow(/kulang/);
    expect(() => computeSplit({ method: "unequal", totalCentavos: 1000, amounts: { a: 700, b: 400 } })).toThrow(/Sobra/);
  });
  it("custom: fixed amounts + the rest split equally", () => {
    const r = computeSplit({ method: "custom", totalCentavos: 10000, fixed: { a: 4000 }, rest: ["b", "c", "d"] });
    expect(r.a).toBe(4000);
    expect(sum(Object.values(r))).toBe(10000);
    expect([r.b, r.c, r.d].sort()).toEqual([2000, 2000, 2000]);
  });
  it("custom rejects fixed above total", () => {
    expect(() => computeSplit({ method: "custom", totalCentavos: 1000, fixed: { a: 2000 }, rest: ["b"] })).toThrow();
  });
});

describe("percentage split", () => {
  it("50/30/20", () => {
    const r = computeSplit({ method: "percentage", totalCentavos: 100000, percents: { a: 50, b: 30, c: 20 } });
    expect(r).toEqual({ a: 50000, b: 30000, c: 20000 });
  });
  it("33.33/33.33/33.34 rounds exactly", () => {
    const r = computeSplit({ method: "percentage", totalCentavos: 10001, percents: { a: 33.33, b: 33.33, c: 33.34 } });
    expect(sum(Object.values(r))).toBe(10001);
  });
  it("rejects when not 100%", () => {
    expect(() => computeSplit({ method: "percentage", totalCentavos: 1000, percents: { a: 50, b: 40 } })).toThrow(/100%/);
  });
});

describe("share-based split", () => {
  it("2:1:1 shares", () => {
    const r = computeSplit({ method: "shares", totalCentavos: 40000, shares: { a: 2, b: 1, c: 1 } });
    expect(r).toEqual({ a: 20000, b: 10000, c: 10000 });
  });
  it("odd totals still exact", () => {
    const r = computeSplit({ method: "shares", totalCentavos: 10001, shares: { a: 3, b: 2, c: 2 } });
    expect(sum(Object.values(r))).toBe(10001);
  });
});

describe("itemized split", () => {
  it("assigns items; shared items split; tax proportional", () => {
    // Items: pizza 600 (a,b), pasta 400 (c), total with 10% service = 1100
    const r = computeSplit({
      method: "itemized",
      totalCentavos: 110000,
      items: [
        { name: "Pizza", amountCentavos: 60000, assignedTo: ["a", "b"] },
        { name: "Pasta", amountCentavos: 40000, assignedTo: ["c"] },
      ],
    });
    expect(sum(Object.values(r))).toBe(110000);
    expect(r.a).toBe(33000);
    expect(r.b).toBe(33000);
    expect(r.c).toBe(44000);
  });
  it("odd centavo item still sums", () => {
    const r = computeSplit({
      method: "itemized",
      totalCentavos: 1001,
      items: [{ name: "x", amountCentavos: 1001, assignedTo: ["a", "b"] }],
    });
    expect(sum(Object.values(r))).toBe(1001);
  });
  it("rejects unassigned item and mismatched totals", () => {
    expect(() =>
      computeSplit({ method: "itemized", totalCentavos: 1000, items: [{ name: "x", amountCentavos: 1000, assignedTo: [] }] })
    ).toThrow(/Walang naka-assign/);
    expect(() =>
      computeSplit({ method: "itemized", totalCentavos: 500, items: [{ name: "x", amountCentavos: 1000, assignedTo: ["a"] }] })
    ).toThrow();
  });
});

describe("accommodation", () => {
  it("everyone full stay = equal split", () => {
    const r = splitAccommodation({
      totalCentavos: 900000,
      checkIn: "2026-12-20",
      checkOut: "2026-12-23",
      stays: ["a", "b", "c"].map((u) => ({ userId: u, arrival: "2026-12-20", departure: "2026-12-23" })),
    });
    expect(r.nights).toBe(3);
    expect(r.amounts).toEqual({ a: 300000, b: 300000, c: 300000 });
  });
  it("late arrival pays fewer nights", () => {
    // 3 nights × ₱1,000/night. A,B all 3 nights. C only last night.
    const r = splitAccommodation({
      totalCentavos: 300000,
      checkIn: "2026-12-20",
      checkOut: "2026-12-23",
      stays: [
        { userId: "a", arrival: "2026-12-20", departure: "2026-12-23" },
        { userId: "b", arrival: "2026-12-20", departure: "2026-12-23" },
        { userId: "c", arrival: "2026-12-22", departure: "2026-12-23" },
      ],
    });
    // night1: a,b 500 each; night2: a,b 500 each; night3: a,b,c 333.33 each
    expect(sum(Object.values(r.amounts))).toBe(300000);
    expect(r.amounts.c).toBeLessThan(r.amounts.a);
    expect(r.nightsStayed.c).toBe(1);
    // night 3 is ₱1,000 across 3 guests = 33,333.33 each; the spare centavo rotates
    expect([33333, 33334]).toContain(r.amounts.c);
  });
  it("fixed contribution comes off the top", () => {
    const r = splitAccommodation({
      totalCentavos: 1000000,
      checkIn: "2026-12-20",
      checkOut: "2026-12-22",
      stays: ["a", "b"].map((u) => ({ userId: u, arrival: "2026-12-20", departure: "2026-12-22" })),
      fixedContributions: { a: 400000 },
    });
    expect(r.amounts.a).toBe(400000 + 300000);
    expect(r.amounts.b).toBe(300000);
    expect(sum(Object.values(r.amounts))).toBe(1000000);
  });
  it("rejects empty nights and out-of-range stays", () => {
    expect(() =>
      splitAccommodation({
        totalCentavos: 100000,
        checkIn: "2026-12-20",
        checkOut: "2026-12-23",
        stays: [{ userId: "a", arrival: "2026-12-20", departure: "2026-12-21" }],
      })
    ).toThrow(/gabing walang bisita/);
    expect(() =>
      splitAccommodation({
        totalCentavos: 100000,
        checkIn: "2026-12-20",
        checkOut: "2026-12-22",
        stays: [{ userId: "a", arrival: "2026-12-19", departure: "2026-12-22" }],
      })
    ).toThrow();
  });
  it("odd totals remain exact", () => {
    const r = splitAccommodation({
      totalCentavos: 1000001,
      checkIn: "2026-12-20",
      checkOut: "2026-12-24",
      stays: ["a", "b", "c"].map((u) => ({ userId: u, arrival: "2026-12-20", departure: "2026-12-24" })),
    });
    expect(sum(Object.values(r.amounts))).toBe(1000001);
  });
});

describe("balances & settlements", () => {
  const expenses = [
    { id: "1", paidBy: "a", amountCentavos: 30000, splits: { a: 10000, b: 10000, c: 10000 } },
    { id: "2", paidBy: "b", amountCentavos: 9000, splits: { a: 3000, b: 3000, c: 3000 } },
  ];
  it("net balances sum to zero", () => {
    const net = computeNetBalances(expenses);
    expect(sum(Object.values(net))).toBe(0);
    expect(net).toEqual({ a: 30000 - 10000 - 3000, b: 9000 - 10000 - 3000, c: -13000 });
  });
  it("only confirmed settlements count", () => {
    const pending = computeNetBalances(expenses, [{ fromUser: "c", toUser: "a", amountCentavos: 13000, status: "pending" }]);
    expect(pending.c).toBe(-13000);
    const confirmed = computeNetBalances(expenses, [{ fromUser: "c", toUser: "a", amountCentavos: 13000, status: "confirmed" }]);
    expect(confirmed.c).toBe(0);
    expect(confirmed.a).toBe(17000 - 13000);
  });
  it("simplifies and zeroes every balance", () => {
    const net = { a: 5000, b: -3000, c: -2000, d: 7000, e: -7000 };
    const t = simplifyDebts(net);
    const check: Record<string, number> = { ...net };
    t.forEach((x) => {
      check[x.from] += x.amountCentavos;
      check[x.to] -= x.amountCentavos;
    });
    expect(Object.values(check).every((v) => v === 0)).toBe(true);
    expect(t.length).toBeLessThanOrEqual(4);
    // d/e cancel exactly in one payment
    expect(t.some((x) => x.from === "e" && x.to === "d" && x.amountCentavos === 7000)).toBe(true);
  });
  it("randomized: always settles to zero within n-1 payments", () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    for (let run = 0; run < 200; run++) {
      const n = 2 + Math.floor(rnd() * 8);
      const ids = Array.from({ length: n }, (_, i) => `u${i}`);
      const exps = Array.from({ length: 1 + Math.floor(rnd() * 10) }, (_, k) => {
        const total = 100 + Math.floor(rnd() * 500000);
        const part = ids.filter(() => rnd() > 0.3);
        const who = part.length ? part : [ids[0]];
        return {
          id: String(k),
          paidBy: ids[Math.floor(rnd() * n)],
          amountCentavos: total,
          splits: computeSplit({ method: "equal", totalCentavos: total, participants: who }),
        };
      });
      const net = computeNetBalances(exps);
      expect(sum(Object.values(net))).toBe(0);
      const t = simplifyDebts(net);
      const nonZero = Object.values(net).filter((v) => v !== 0).length;
      expect(t.length).toBeLessThanOrEqual(Math.max(0, nonZero - 1));
      const check = { ...net };
      t.forEach((x) => {
        check[x.from] += x.amountCentavos;
        check[x.to] -= x.amountCentavos;
      });
      expect(Object.values(check).every((v) => v === 0)).toBe(true);
    }
  });
});
