import { allocateByWeights, MoneyError, sum } from "./money";

export type SplitMethod =
  | "equal"
  | "unequal"
  | "percentage"
  | "shares"
  | "itemized"
  | "custom";

export interface ItemizedItem {
  name: string;
  amountCentavos: number;
  /** user ids who share this item equally */
  assignedTo: string[];
}

export type SplitInput =
  | { method: "equal"; totalCentavos: number; participants: string[] }
  | { method: "unequal"; totalCentavos: number; amounts: Record<string, number> }
  | { method: "percentage"; totalCentavos: number; percents: Record<string, number> }
  | { method: "shares"; totalCentavos: number; shares: Record<string, number> }
  | {
      method: "itemized";
      totalCentavos: number;
      items: ItemizedItem[];
      /** tax / service charge / tip. If omitted, derived as total - items. */
      extraCentavos?: number;
      /** people who split the extras equally if nobody has items (rare) */
      participants?: string[];
    }
  | {
      method: "custom";
      totalCentavos: number;
      /** fixed amounts for some people */
      fixed: Record<string, number>;
      /** everyone else splits whatever remains equally */
      rest: string[];
    };

export type SplitResult = Record<string, number>;

export class SplitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SplitError";
  }
}

function assertTotal(total: number) {
  if (!Number.isInteger(total) || total <= 0) {
    throw new SplitError("The amount must be more than ₱0.");
  }
}

function assertInt(values: number[], label: string) {
  if (values.some((v) => !Number.isInteger(v) || v < 0)) {
    throw new SplitError(`${label} must be whole, non-negative centavos.`);
  }
}

/**
 * Compute each person's share. Always returns amounts whose sum equals
 * `totalCentavos` exactly, or throws a SplitError with a friendly message.
 */
export function computeSplit(input: SplitInput): SplitResult {
  assertTotal(input.totalCentavos);
  const total = input.totalCentavos;

  try {
    switch (input.method) {
      case "equal": {
        const ids = [...new Set(input.participants)];
        if (ids.length === 0) throw new SplitError("Pick at least one person.");
        const parts = allocateByWeights(total, ids.map(() => 1));
        return finish(total, ids, parts);
      }

      case "unequal": {
        const ids = Object.keys(input.amounts);
        if (ids.length === 0) throw new SplitError("Pick at least one person.");
        const vals = ids.map((id) => input.amounts[id]);
        assertInt(vals, "Amounts");
        const diff = total - sum(vals);
        if (diff !== 0) {
          throw new SplitError(
            diff > 0
              ? `Still ${diff} centavos short of the total.`
              : `${-diff} centavos over the total.`
          );
        }
        return finish(total, ids, vals);
      }

      case "percentage": {
        const ids = Object.keys(input.percents);
        if (ids.length === 0) throw new SplitError("Pick at least one person.");
        // percent -> basis points (integers) to avoid float error: 33.33 -> 3333
        const bps = ids.map((id) => Math.round(input.percents[id] * 100));
        if (bps.some((b) => b < 0)) throw new SplitError("Percentages can't be negative.");
        if (sum(bps) !== 10000) {
          throw new SplitError(
            `Must add up to 100%. Now: ${(sum(bps) / 100).toFixed(2)}%.`
          );
        }
        return finish(total, ids, allocateByWeights(total, bps));
      }

      case "shares": {
        const ids = Object.keys(input.shares);
        if (ids.length === 0) throw new SplitError("Pick at least one person.");
        const w = ids.map((id) => input.shares[id]);
        if (w.some((x) => !(x >= 0))) throw new SplitError("Invalid share count.");
        return finish(total, ids, allocateByWeights(total, w));
      }

      case "itemized": {
        return computeItemized(input);
      }

      case "custom": {
        const fixedIds = Object.keys(input.fixed);
        const fixedVals = fixedIds.map((id) => input.fixed[id]);
        assertInt(fixedVals, "Fixed amounts");
        const remainder = total - sum(fixedVals);
        const rest = [...new Set(input.rest)].filter((id) => !(id in input.fixed));
        if (remainder < 0) throw new SplitError("The fixed amounts already exceed the total.");
        if (rest.length === 0 && remainder !== 0) {
          throw new SplitError(`${remainder} centavos left over with nobody to split it.`);
        }
        const out: SplitResult = {};
        fixedIds.forEach((id, i) => (out[id] = fixedVals[i]));
        if (rest.length > 0) {
          const parts = allocateByWeights(remainder, rest.map(() => 1));
          rest.forEach((id, i) => (out[id] = parts[i]));
        }
        return finish(total, Object.keys(out), Object.values(out));
      }
    }
  } catch (e) {
    if (e instanceof MoneyError) throw new SplitError(e.message);
    throw e;
  }
}

function computeItemized(input: Extract<SplitInput, { method: "itemized" }>): SplitResult {
  const total = input.totalCentavos;
  if (input.items.length === 0) throw new SplitError("Add at least one item.");
  assertInt(input.items.map((i) => i.amountCentavos), "Item amounts");

  const itemsTotal = sum(input.items.map((i) => i.amountCentavos));
  const extra = input.extraCentavos ?? total - itemsTotal;
  if (extra < 0) throw new SplitError("Items add up to more than the total.");
  if (itemsTotal + extra !== total) {
    throw new SplitError("Items and extras don't match the receipt total.");
  }

  const subtotal: Record<string, number> = {};
  input.items.forEach((item, idx) => {
    const ids = [...new Set(item.assignedTo)];
    if (ids.length === 0) {
      throw new SplitError(`Nobody is assigned to "${item.name}".`);
    }
    // rotate tie-break by item index so leftover centavos don't always hit the same person
    const parts = allocateByWeights(item.amountCentavos, ids.map(() => 1), idx);
    ids.forEach((id, i) => (subtotal[id] = (subtotal[id] ?? 0) + parts[i]));
  });

  const ids = Object.keys(subtotal);
  const result: SplitResult = { ...subtotal };

  if (extra > 0) {
    // Tax / service charge / tip are shared in proportion to each person's items.
    let weights = ids.map((id) => subtotal[id]);
    let targets = ids;
    if (sum(weights) === 0) {
      targets = [...new Set(input.participants ?? ids)];
      weights = targets.map(() => 1);
    }
    const parts = allocateByWeights(extra, weights);
    targets.forEach((id, i) => (result[id] = (result[id] ?? 0) + parts[i]));
  }
  return finish(total, Object.keys(result), Object.values(result));
}

function finish(total: number, ids: string[], parts: number[]): SplitResult {
  const out: SplitResult = {};
  ids.forEach((id, i) => (out[id] = parts[i]));
  const check = sum(Object.values(out));
  if (check !== total) {
    // Should be unreachable; protects the invariant that money never appears or vanishes.
    throw new SplitError(`Internal error: allocated ${check} but total is ${total}.`);
  }
  return out;
}
