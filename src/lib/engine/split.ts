import { allocateByWeights, formatPHP, MoneyError, sum } from "./money";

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

/**
 * Allocate by weights with a result that depends only on WHO is in the split, never on the order
 * they were tapped or the order the database returned them. Ids are sorted, and the spare centavos
 * start at a position derived from the total so the same person doesn't always get them.
 */
function allocate(total: number, weightOf: Record<string, number>): SplitResult {
  const ids = Object.keys(weightOf).sort();
  if (ids.length === 0) throw new SplitError("Pick at least one person.");
  const parts = allocateByWeights(total, ids.map((id) => weightOf[id]), total % ids.length);
  return finish(total, ids, parts);
}

const evenly = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, 1]));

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
      case "equal":
        return allocate(total, evenly(input.participants));

      case "unequal": {
        const ids = Object.keys(input.amounts);
        if (ids.length === 0) throw new SplitError("Pick at least one person.");
        const vals = ids.map((id) => input.amounts[id]);
        assertInt(vals, "Amounts");
        const diff = total - sum(vals);
        if (diff !== 0) {
          throw new SplitError(
            diff > 0
              ? `Still ${formatPHP(diff)} short of the total.`
              : `${formatPHP(-diff)} over the total.`
          );
        }
        return finish(total, ids, vals);
      }

      case "percentage": {
        const ids = Object.keys(input.percents);
        if (ids.length === 0) throw new SplitError("Pick at least one person.");
        const raw = ids.map((id) => input.percents[id]);
        if (raw.some((v) => !Number.isFinite(v))) throw new SplitError("Enter percentages as numbers, like 33.34.");
        if (raw.some((v) => v < 0)) throw new SplitError("Percentages can't be negative.");
        // percent -> basis points (integers) to avoid float error: 33.33 -> 3333
        const bps = raw.map((v) => Math.round(v * 100));
        if (raw.some((v, i) => Math.abs(v * 100 - bps[i]) > 1e-6)) {
          throw new SplitError("Use at most 2 decimal places for percentages.");
        }
        if (sum(bps) !== 10000) {
          throw new SplitError(
            `Must add up to 100%. Now: ${(sum(bps) / 100).toFixed(2)}%.`
          );
        }
        return allocate(total, Object.fromEntries(ids.map((id, i) => [id, bps[i]])));
      }

      case "shares": {
        const w = Object.values(input.shares);
        if (w.length === 0) throw new SplitError("Pick at least one person.");
        if (w.some((x) => !Number.isFinite(x) || x < 0)) throw new SplitError("Invalid share count.");
        return allocate(total, input.shares);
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
          throw new SplitError(`${formatPHP(remainder)} left over with nobody to split it.`);
        }
        const out: SplitResult = {};
        fixedIds.forEach((id, i) => (out[id] = fixedVals[i]));
        if (rest.length > 0) Object.assign(out, allocate(remainder, evenly(rest)));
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
    const ids = [...new Set(item.assignedTo)].sort();
    if (ids.length === 0) {
      throw new SplitError(`Nobody is assigned to "${item.name}".`);
    }
    // rotate tie-break by item index so leftover centavos don't always hit the same person
    const parts = allocateByWeights(item.amountCentavos, ids.map(() => 1), idx);
    ids.forEach((id, i) => (subtotal[id] = (subtotal[id] ?? 0) + parts[i]));
  });

  const ids = Object.keys(subtotal).sort();
  const result: SplitResult = { ...subtotal };

  if (extra > 0) {
    // Tax / service charge / tip are shared in proportion to each person's items.
    let weights = ids.map((id) => subtotal[id]);
    let targets = ids;
    if (sum(weights) === 0) {
      targets = [...new Set(input.participants ?? ids)].sort();
      weights = targets.map(() => 1);
    }
    const parts = allocateByWeights(extra, weights, total % targets.length);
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
