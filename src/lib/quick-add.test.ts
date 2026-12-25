import { describe, expect, it } from "vitest";
import { applyScan, defaultDraft, remember } from "./quick-add";
import { draftToSplit } from "./expense-draft";

describe("quick add defaults", () => {
  const ids = ["me", "ana", "ben"];
  it("starts with everyone, split equally, paid by you", () => {
    expect(defaultDraft(ids, "me")).toMatchObject({ participants: ids, paidBy: "me", method: "equal" });
  });
  it("repeats the last choices and includes members who joined since", () => {
    const d = defaultDraft(ids, "me", { paidBy: "ana", excluded: ["ben"], method: "shares" });
    expect(d).toMatchObject({ participants: ["me", "ana"], paidBy: "ana", method: "shares" });
    expect(defaultDraft([...ids, "carlo"], "me", remember(d, ids)).participants).toEqual(["me", "ana", "carlo"]);
  });
  it("drops people who left", () => {
    expect(defaultDraft(ids, "me", { paidBy: "gone", excluded: ids }).paidBy).toBe("me");
    expect(defaultDraft(ids, "me", { excluded: ids }).participants).toEqual(ids);
  });
  it("turns a reviewed receipt into an itemized split that adds up", () => {
    const d = applyScan(defaultDraft(ids, "me"), {
      merchant: "Inasal", date: "2026-12-20", totalCentavos: 33000,
      items: [{ name: "Chicken", amountCentavos: 20000 }, { name: "Rice", amountCentavos: 10000 }],
    });
    expect(() => draftToSplit(d)).toThrow(/Nobody is assigned/);
    d.items[0].assignedTo = ["me"];
    d.items[1].assignedTo = ["ana", "ben"];
    const r = draftToSplit(d);
    expect(r.splits).toEqual({ me: 22000, ana: 5500, ben: 5500 });
    expect(d.name).toBe("Inasal");
  });
});
