/**
 * Turns the text read off a receipt into fields a person can check. It is a best guess:
 * nothing here is ever saved without the review step. Money is integer centavos.
 */
import { allocateByWeights, sum } from "@/lib/engine";

export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export interface ReceiptItem {
  name: string;
  quantity: number;
  /** line total (not the unit price) */
  amountCentavos: number;
}

export interface Receipt {
  merchant: string;
  date: string | null; // YYYY-MM-DD
  items: ReceiptItem[];
  subtotalCentavos: number | null;
  taxCentavos: number | null;
  serviceCentavos: number | null;
  discountCentavos: number | null;
  totalCentavos: number | null;
}

// a money amount at the end of a line: 1,250.00 / 99,00 / -20.00, optionally followed by a tax letter
const PRICE = /(-?)\(?\s*(?:₱|PHP|P)?\s*(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d{1,7})\s?[.,]\s?(\d{2})\)?\s*[A-Z*]{0,2}\s*$/i;

const amountOf = (m: RegExpMatchArray) => (m[1] ? -1 : 1) * (Number(m[2].replace(/,/g, "")) * 100 + Number(m[3]));

/** Lines with money on them that are not things somebody ordered. */
const NOT_ITEM = /\b(cash|change|tender(ed)?|amount\s*(paid|received|due)|vat\w*|v\.a\.t|tax|zero[\s-]?rated|exempt|total|sub\s*-?\s*total|balance|g-?cash|maya|card|visa|master|points|service|discount|less|senior|pwd|rounding|tip)\b/i;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function isoDate(y: number, m: number, d: number, today: string): string | null {
  if (y < 100) y += 2000;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  const iso = t.toISOString().slice(0, 10);
  // a receipt is not from the future, and a very old one is more likely a misread
  return iso <= today && y >= Number(today.slice(0, 4)) - 2 ? iso : null;
}

export function findDate(text: string, today: string): string | null {
  let m = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) return isoDate(+m[1], +m[2], +m[3], today);
  m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/);
  if (m) {
    // Philippine receipts are usually month first; swap only when that is impossible
    const [a, b] = +m[1] > 12 ? [+m[2], +m[1]] : [+m[1], +m[2]];
    return isoDate(+m[3], a, b, today);
  }
  const word = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
  m = text.match(new RegExp(`\\b${word}\\s+(\\d{1,2}),?\\s+(\\d{4})\\b`, "i"));
  if (m) return isoDate(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2], today);
  m = text.match(new RegExp(`\\b(\\d{1,2})[\\s-]+${word}[\\s,-]+(\\d{4})\\b`, "i"));
  if (m) return isoDate(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1], today);
  return null;
}

function parseItem(label: string, amount: number): ReceiptItem | null {
  let name = label.trim();
  let quantity = 1;
  let m = name.match(/\s*(\d{1,2})\s*[x@]\s*(?:₱|P)?\s*[\d,]+[.,]\d{2}\s*$/i); // "Rice 2 @ 25.00"
  if (m) {
    quantity = +m[1];
    name = name.slice(0, m.index);
  }
  name = name.replace(/\s*(?:@\s*)?(?:₱|P)?\s*\d[\d,]*[.,]\d{2}\s*$/i, ""); // a unit price column
  if ((m = name.match(/^(\d{1,2})\s*(?:x|pcs?\b|×)?\s+(?=\S*[A-Za-z])/i))) {
    quantity = +m[1];
    name = name.slice(m[0].length);
  } else if ((m = name.match(/\s+(?:x\s*(\d{1,2})|(\d{1,2})\s*x)$/i))) {
    quantity = +(m[1] ?? m[2]);
    name = name.slice(0, m.index);
  }
  name = name.replace(/[^A-Za-z0-9)%]+$/, "").replace(/^[^A-Za-z0-9(]+/, "").trim();
  if ((name.match(/[A-Za-z]/g)?.length ?? 0) < 2 || amount <= 0 || quantity < 1) return null;
  return { name: name.slice(0, 80), quantity, amountCentavos: amount };
}

export function parseReceipt(text: string, today: string): Receipt {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const out: Receipt = {
    merchant: "", date: findDate(text, today), items: [],
    subtotalCentavos: null, taxCentavos: null, serviceCentavos: null, discountCentavos: null, totalCentavos: null,
  };
  out.merchant =
    lines.slice(0, 5).find((l) => (l.match(/[A-Za-z]/g)?.length ?? 0) >= 3 && !PRICE.test(l) &&
      !/\b(tin|vat|receipt|invoice|address|tel|date|cashier|branch|st\.|ave|city|official)\b/i.test(l))?.slice(0, 80) ?? "";

  let strongTotal: number | null = null;
  let weakTotal: number | null = null;
  let summaryStarted = false;
  for (const line of lines) {
    const m = line.match(PRICE);
    if (!m) continue;
    const amount = amountOf(m);
    const label = line.slice(0, m.index).trim();
    if (/sub\s*-?\s*total/i.test(label)) {
      out.subtotalCentavos = amount;
      summaryStarted = true;
    } else if (/\b(grand\s*total|total\s*(amount\s*)?due|amount\s*due|net\s*(amount|total))\b/i.test(label)) {
      strongTotal = amount;
      summaryStarted = true;
    } else if (/\btotal\b/i.test(label) && !/\b(items?|qty|vat|discount|sales)\b/i.test(label)) {
      weakTotal ??= amount;
      summaryStarted = true;
    } else if (/service\s*(charge|fee)|\btip\b/i.test(label)) {
      out.serviceCentavos = Math.abs(amount);
    } else if (/discount|senior|pwd|\bless\b/i.test(label)) {
      out.discountCentavos = (out.discountCentavos ?? 0) + Math.abs(amount);
    } else if (/\b(vat|tax)\b/i.test(label) && !/vatable|sales|exempt|zero/i.test(label)) {
      out.taxCentavos = amount;
    } else if (!summaryStarted && !NOT_ITEM.test(label)) {
      const item = parseItem(label, amount);
      if (item) out.items.push(item);
    }
  }
  out.totalCentavos = strongTotal ?? weakTotal;
  return out;
}

/** How the items compare with the receipt's total. */
export function reconcile(items: Pick<ReceiptItem, "amountCentavos">[], totalCentavos: number) {
  const itemsCentavos = sum(items.map((i) => i.amountCentavos));
  return { itemsCentavos, differenceCentavos: totalCentavos - itemsCentavos };
}

/**
 * Item amounts ready for an itemized split. If the total is below the items (a discount), every
 * item is reduced in proportion so they add up exactly. Money above the items (service charge,
 * tax) is left for the split engine to share the same way.
 */
export function fitItemsToTotal<T extends { amountCentavos: number }>(items: T[], totalCentavos: number): T[] {
  const { differenceCentavos } = reconcile(items, totalCentavos);
  if (differenceCentavos >= 0) return items;
  const parts = allocateByWeights(totalCentavos, items.map((i) => i.amountCentavos));
  return items.map((i, k) => ({ ...i, amountCentavos: parts[k] }));
}
