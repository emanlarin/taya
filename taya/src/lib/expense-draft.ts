import {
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
  paidBy: string;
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
}

function parseOptional(v: string | undefined): number | null {
  if (v === undefined || v.trim() === "") return null;
  return toCentavos(v);
}

/** Throws SplitError with a friendly message if the draft is not valid. */
export function draftToSplit(d: ExpenseDraft): DraftResult {
  try {
    if (!d.amount.trim()) throw new SplitError("Ilagay ang halaga ng gastos.");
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
    paid_by: string;
    split_method: string;
    split_meta: Record<string, unknown>;
    notes: string | null;
    splits: { user_id: string; share_centavos: number }[];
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
  d.paidBy = e.paid_by;
  d.notes = e.notes ?? "";
  d.method = (e.split_method as DraftMethod) ?? "equal";
  d.participants = e.splits.map((s) => s.user_id);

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
  const today = new Date().toISOString().slice(0, 10);
  return {
    name: "",
    amount: "",
    categoryId: null,
    date: today,
    paidBy: me,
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
