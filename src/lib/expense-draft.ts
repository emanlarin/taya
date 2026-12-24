import {
  formatPHP,
  computeSplit,
  splitAccommodation,
  toCentavos,
  SplitError,
  MoneyError,
  type ItemizedItem,
} from "@/lib/engine";

export type DraftMethod =
  | "equal"
  | "unequal"
  | "percentage"
  | "shares"
  | "itemized"
  | "custom"
  | "accommodation";

/**
 * Raw form state. Peso fields are strings exactly as typed; they are parsed
 * to centavos in ONE place (draftToSplit), on both the client preview and
 * the server action, so both always agree.
 */
export interface ExpenseDraft {
  name: string;
  amount: string; // pesos as typed
  categoryId: number | null;
  date: string; // YYYY-MM-DD
  /** Who paid: one person, several people (with amounts), or nobody yet (pending bill). */
  payerMode: "one" | "several" | "nobody";
  paidBy: string; // payerMode "one"
  payers: Record<string, string>; // payerMode "several": userId -> pesos as typed
  /** participant -> payer who agreed to cover them (only meaningful with 2+ payers) */
  coveredBy: Record<string, string>;
  notes: string;
  method: DraftMethod;
  participants: string[];
  amounts: Record<string, string>;
  percents: Record<string, string>;
  shares: Record<string, string>;
  fixed: Record<string, string>; // custom: fixed pesos for some; others split the rest
  items: { name: string; amount: string; assignedTo: string[] }[];
  extra: string; // itemized: tax/service/tip pesos (blank = derive from total)
  stay: {
    checkIn: string;
    checkOut: string;
    stays: { userId: string; arrival: string; departure: string }[];
    fixed: Record<string, string>;
  };
}

export interface DraftResult {
  totalCentavos: number;
  splits: Record<string, number>;
  meta: Record<string, unknown>;
  status: "pending" | "paid";
  payments: { userId: string; amountCentavos: number }[];
  /** only entries that are valid (covered person is a participant, coverer is a payer) */
  coveredBy: Record<string, string>;
}

function parseOptional(v: string | undefined): number | null {
  if (v === undefined || v.trim() === "") return null;
  return toCentavos(v);
}

/** The split as it is currently saved, when editing. */
export interface StoredSplit {
  method: string;
  totalCentavos: number;
  meta: Record<string, unknown>;
  splits: Record<string, number>;
}

export function toStoredSplit(e: {
  split_method: string;
  amount_centavos: number;
  split_meta: Record<string, unknown>;
  splits: { user_id: string; share_centavos: number }[];
}): StoredSplit {
  return {
    method: e.split_method,
    totalCentavos: e.amount_centavos,
    meta: e.split_meta,
    splits: Object.fromEntries(e.splits.map((s) => [s.user_id, s.share_centavos])),
  };
}

/** Order-independent form of split_meta (the database reorders object keys). */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).sort().join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

/**
 * Editing a name, date or payer must not move anyone's centavos. If the split inputs are exactly
 * what was saved (and the saved shares are sound), keep the saved shares.
 */
function keepSaved(
  method: DraftMethod,
  part: Pick<DraftResult, "totalCentavos" | "splits" | "meta">,
  stored?: StoredSplit
): Record<string, number> {
  if (!stored || stored.method !== method || stored.totalCentavos !== part.totalCentavos) return part.splits;
  const saved = Object.values(stored.splits).reduce((a, b) => a + b, 0);
  const samePeople = canonical(Object.keys(stored.splits)) === canonical(Object.keys(part.splits));
  return saved === part.totalCentavos && samePeople && canonical(stored.meta) === canonical(part.meta)
    ? stored.splits
    : part.splits;
}

/** Throws SplitError with a friendly message if the draft is not valid. */
function splitPart(d: ExpenseDraft): Pick<DraftResult, "totalCentavos" | "splits" | "meta"> {
  try {
    if (!d.amount.trim()) throw new SplitError("Enter the expense amount.");
    const total = toCentavos(d.amount);
    const ids = [...new Set(d.participants)];

    switch (d.method) {
      case "equal":
        return {
          totalCentavos: total,
          splits: computeSplit({ method: "equal", totalCentavos: total, participants: ids }),
          meta: { participants: ids },
        };

      case "unequal": {
        const amounts: Record<string, number> = {};
        for (const id of ids) amounts[id] = parseOptional(d.amounts[id]) ?? 0;
        return {
          totalCentavos: total,
          splits: computeSplit({ method: "unequal", totalCentavos: total, amounts }),
          meta: { amounts },
        };
      }

      case "percentage": {
        const percents: Record<string, number> = {};
        for (const id of ids) percents[id] = Number(d.percents[id] || 0);
        return {
          totalCentavos: total,
          splits: computeSplit({ method: "percentage", totalCentavos: total, percents }),
          meta: { percents },
        };
      }

      case "shares": {
        const shares: Record<string, number> = {};
        for (const id of ids) shares[id] = Number(d.shares[id] || 1);
        return {
          totalCentavos: total,
          splits: computeSplit({ method: "shares", totalCentavos: total, shares }),
          meta: { shares },
        };
      }

      case "custom": {
        const fixed: Record<string, number> = {};
        const rest: string[] = [];
        for (const id of ids) {
          const v = parseOptional(d.fixed[id]);
          if (v === null) rest.push(id);
          else fixed[id] = v;
        }
        return {
          totalCentavos: total,
          splits: computeSplit({ method: "custom", totalCentavos: total, fixed, rest }),
          meta: { fixed, rest },
        };
      }

      case "itemized": {
        const items: ItemizedItem[] = d.items
          .filter((i) => i.name.trim() || i.amount.trim())
          .map((i) => ({
            name: i.name.trim() || "Item",
            amountCentavos: toCentavos(i.amount || "0"),
            assignedTo: i.assignedTo,
          }));
        const extra = parseOptional(d.extra);
        return {
          totalCentavos: total,
          splits: computeSplit({
            method: "itemized",
            totalCentavos: total,
            items,
            extraCentavos: extra ?? undefined,
            participants: ids,
          }),
          meta: { items, extraCentavos: extra },
        };
      }

      case "accommodation": {
        const fixed: Record<string, number> = {};
        for (const [id, v] of Object.entries(d.stay.fixed)) {
          // someone removed from the stay must not still be charged their old fixed amount
          if (!d.stay.stays.some((s) => s.userId === id)) continue;
          const c = parseOptional(v);
          if (c !== null && c > 0) fixed[id] = c;
        }
        const res = splitAccommodation({
          totalCentavos: total,
          checkIn: d.stay.checkIn,
          checkOut: d.stay.checkOut,
          stays: d.stay.stays,
          fixedContributions: fixed,
        });
        return {
          totalCentavos: total,
          splits: res.amounts,
          meta: {
            checkIn: d.stay.checkIn,
            checkOut: d.stay.checkOut,
            nights: res.nights,
            stays: d.stay.stays,
            fixed,
            nightsStayed: res.nightsStayed,
          },
        };
      }
    }
  } catch (e) {
    if (e instanceof MoneyError) throw new SplitError(e.message);
    throw e;
  }
}

const pesos = (c: number) => (c / 100).toFixed(2);

/** Rebuild an editable draft from a saved expense (uses the split_meta we stored). */
export function draftFromExpense(
  e: {
    name: string;
    amount_centavos: number;
    category_id: number | null;
    expense_date: string;
    paid_by: string | null;
    status: string;
    payments: { user_id: string; amount_centavos: number }[];
    split_method: string;
    split_meta: Record<string, unknown>;
    notes: string | null;
    splits: { user_id: string; share_centavos: number; covered_by?: string | null }[];
  },
  memberIds: string[],
  me: string
): ExpenseDraft {
  const d = emptyDraft(memberIds, me);
  const meta = e.split_meta as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  d.name = e.name;
  d.amount = pesos(e.amount_centavos);
  d.categoryId = e.category_id;
  d.date = e.expense_date;
  d.payerMode = guessPayerMode(e);
  d.paidBy = e.payments[0]?.user_id ?? e.paid_by ?? me;
  d.payers = Object.fromEntries(e.payments.map((p) => [p.user_id, pesos(p.amount_centavos)]));
  d.coveredBy = Object.fromEntries(e.splits.filter((s) => s.covered_by).map((s) => [s.user_id, s.covered_by as string]));
  d.notes = e.notes ?? "";
  d.method = (e.split_method as DraftMethod) ?? "equal";
  // for per-night bills the guest list is the saved stays, not everyone who has a share
  const guests = d.method === "accommodation" ? (meta.stays as { userId: string }[] | undefined) : undefined;
  d.participants = guests?.map((s) => s.userId) ?? e.splits.map((s) => s.user_id);

  const mapPesos = (o: Record<string, number> | undefined) =>
    Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, pesos(v)]));

  switch (d.method) {
    case "unequal":
      d.amounts = mapPesos(meta.amounts);
      break;
    case "percentage":
      d.percents = Object.fromEntries(Object.entries(meta.percents ?? {}).map(([k, v]) => [k, String(v)]));
      break;
    case "shares":
      d.shares = Object.fromEntries(Object.entries(meta.shares ?? {}).map(([k, v]) => [k, String(v)]));
      break;
    case "custom":
      d.fixed = mapPesos(meta.fixed);
      break;
    case "itemized":
      d.items = (meta.items ?? []).map((i: { name: string; amountCentavos: number; assignedTo: string[] }) => ({
        name: i.name,
        amount: pesos(i.amountCentavos),
        assignedTo: i.assignedTo,
      }));
      d.extra = typeof meta.extraCentavos === "number" ? pesos(meta.extraCentavos) : "";
      break;
    case "accommodation":
      d.stay = {
        checkIn: meta.checkIn ?? d.date,
        checkOut: meta.checkOut ?? d.date,
        stays: meta.stays ?? [],
        fixed: mapPesos(meta.fixed),
      };
      break;
  }
  return d;
}

export function emptyDraft(memberIds: string[], me: string): ExpenseDraft {
  // Philippine calendar date (the server runs in UTC, which is "yesterday" before 8 AM here)
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  return {
    name: "",
    amount: "",
    categoryId: null,
    date: today,
    payerMode: "one",
    paidBy: me,
    payers: {},
    coveredBy: {},
    notes: "",
    method: "equal",
    participants: memberIds,
    amounts: {},
    percents: {},
    shares: {},
    fixed: {},
    items: [{ name: "", amount: "", assignedTo: [] }],
    extra: "",
    stay: { checkIn: today, checkOut: today, stays: [], fixed: {} },
  };
}

/** Work out who paid what. Throws a friendly SplitError when it doesn't add up. */
function paymentsPart(d: ExpenseDraft, total: number): { status: "pending" | "paid"; payments: DraftResult["payments"] } {
  if (d.payerMode === "nobody") return { status: "pending", payments: [] };
  if (d.payerMode === "one") {
    if (!d.paidBy) throw new SplitError("Pick who paid.");
    return { status: "paid", payments: [{ userId: d.paidBy, amountCentavos: total }] };
  }
  const payments: DraftResult["payments"] = [];
  try {
    for (const [userId, v] of Object.entries(d.payers)) {
      const c = parseOptional(v);
      if (c !== null && c < 0) throw new SplitError("A payment can't be negative.");
      if (c !== null && c > 0) payments.push({ userId, amountCentavos: c });
    }
  } catch (e) {
    if (e instanceof MoneyError) throw new SplitError(e.message);
    throw e;
  }
  if (payments.length === 0) throw new SplitError("Enter how much each payer paid.");
  const paid = payments.reduce((a, p) => a + p.amountCentavos, 0);
  const diff = total - paid;
  if (diff > 0) throw new SplitError(`Payments are ${formatPHP(diff)} short of the total.`);
  if (diff < 0) throw new SplitError(`Payments are ${formatPHP(-diff)} over the total.`);
  return { status: "paid", payments };
}

/** Throws a SplitError with a friendly message if the draft is not valid. */
export function draftToSplit(d: ExpenseDraft, stored?: StoredSplit): DraftResult {
  const computed = splitPart(d);
  const part = { ...computed, splits: keepSaved(d.method, computed, stored) };
  const { status, payments } = paymentsPart(d, part.totalCentavos);
  const payerIds = new Set(payments.map((p) => p.userId));
  const coveredBy: Record<string, string> = {};
  if (status === "paid" && payerIds.size > 1) {
    for (const [debtor, payer] of Object.entries(d.coveredBy)) {
      if (debtor !== payer && debtor in part.splits && payerIds.has(payer)) coveredBy[debtor] = payer;
    }
  }
  return { ...part, status, payments, coveredBy };
}

export function guessPayerMode(e: { status: string; payments: { user_id: string }[] }): ExpenseDraft["payerMode"] {
  if (e.status === "pending" || e.payments.length === 0) return "nobody";
  return e.payments.length > 1 ? "several" : "one";
}

/** The split alone (ignoring who paid). null if the split itself isn't valid yet. */
export function splitOnly(d: ExpenseDraft, stored?: StoredSplit): Record<string, number> | null {
  try {
    return keepSaved(d.method, splitPart(d), stored);
  } catch {
    return null;
  }
}
