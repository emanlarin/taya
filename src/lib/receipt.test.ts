import { describe, expect, it } from "vitest";
import { findDate, fitItemsToTotal, parseReceipt, reconcile } from "./receipt";

const today = "2026-12-24";

describe("parseReceipt", () => {
  it("reads a typical restaurant receipt", () => {
    const r = parseReceipt(
      `MANG INASAL
       Katipunan Ave, Quezon City
       TIN 123-456-789-000 VAT
       Date: 12/20/2026 7:41 PM
       2 Chicken Inasal PM1      298.00 V
       1 x Extra Rice             25.00
       Iced Tea 3 @ 45.00        135.00
       Halo-halo x2              1,150.00
       Subtotal                1,608.00
       VATable Sales           1,435.71
       VAT 12%                   172.29
       Service Charge 5%          80.40
       TOTAL DUE             P 1,688.40
       CASH                    2,000.00
       CHANGE                    311.60`,
      today
    );
    expect(r.merchant).toBe("MANG INASAL");
    expect(r.date).toBe("2026-12-20");
    expect(r.items).toEqual([
      { name: "Chicken Inasal PM1", quantity: 2, amountCentavos: 29800 },
      { name: "Extra Rice", quantity: 1, amountCentavos: 2500 },
      { name: "Iced Tea", quantity: 3, amountCentavos: 13500 },
      { name: "Halo-halo", quantity: 2, amountCentavos: 115000 },
    ]);
    expect([r.subtotalCentavos, r.taxCentavos, r.serviceCentavos, r.totalCentavos]).toEqual([160800, 17229, 8040, 168840]);
    expect(reconcile(r.items, r.totalCentavos!).differenceCentavos).toBe(8040);
  });
  it("prefers the amount due over an earlier total, and ignores item counts", () => {
    const r = parseReceipt("SHOP\nSoap 50.00\nTotal Items 1.00\nTotal 50.00\nLess SC Discount -10.00\nAmount Due 40.00", today);
    expect([r.totalCentavos, r.discountCentavos, r.items.length]).toEqual([4000, 1000, 1]);
  });
  it("returns nothing rather than guessing on unreadable text", () => {
    const r = parseReceipt("~~ ||| 3k\n....", today);
    expect([r.items.length, r.totalCentavos, r.date]).toEqual([0, null, null]);
  });
  it("handles date styles and rejects impossible or future dates", () => {
    expect(findDate("Dec 3, 2026", today)).toBe("2026-12-03");
    expect(findDate("3 December 2026", today)).toBe("2026-12-03");
    expect(findDate("25/11/2026", today)).toBe("2026-11-25");
    expect(findDate("12/31/2026", today)).toBeNull();
    expect(findDate("02/30/2026", today)).toBeNull();
  });
  it("spreads a discount so items add up to the total exactly", () => {
    const fitted = fitItemsToTotal([{ amountCentavos: 10000 }, { amountCentavos: 3333 }, { amountCentavos: 1 }], 10000);
    expect(fitted.reduce((a, i) => a + i.amountCentavos, 0)).toBe(10000);
    const same = [{ amountCentavos: 100 }];
    expect(fitItemsToTotal(same, 150)).toBe(same);
  });
});
