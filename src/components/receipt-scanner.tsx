"use client";

import { useState } from "react";
import { formatPHP, toCentavos } from "@/lib/engine";
import { readReceiptText } from "@/lib/ocr";
import { fitItemsToTotal, MAX_RECEIPT_BYTES, parseReceipt, reconcile } from "@/lib/receipt";
import { manilaDate } from "@/lib/analytics";
import { Icon } from "@/components/icons";

export interface ScanResult {
  merchant: string;
  date: string | null;
  totalCentavos: number;
  /** already fitted to the total; empty when only the total should be used */
  items: { name: string; amountCentavos: number }[];
}

interface Row { qty: string; name: string; amount: string }
interface Review { merchant: string; date: string; total: string; rows: Row[]; tax: number | null; service: number | null; subtotal: number | null }

const cents = (v: string) => {
  try {
    return v.trim() ? toCentavos(v) : 0;
  } catch {
    return 0;
  }
};
const pesos = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2));

/**
 * Photo or file -> read on this device -> the person checks and edits -> hands the details to
 * the expense form. It never saves anything by itself.
 */
export function ReceiptScanner({ onFile, onUse, onCancel }: { onFile: (f: File) => void; onUse: (r: ScanResult) => void; onCancel: () => void }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setMessage(null);
    if (file.size > MAX_RECEIPT_BYTES) return setMessage("That file is over 5MB. Try a smaller photo.");
    onFile(file); // kept as the attachment even if reading fails
    if (!file.type.startsWith("image/")) return setMessage("Attached. PDFs can't be scanned, so type the details in.");
    setProgress(0);
    try {
      const r = parseReceipt(await readReceiptText(file, setProgress), manilaDate());
      if (r.totalCentavos === null && r.items.length === 0) {
        setMessage("Couldn't read this one. The photo is attached: type the details, or try a flatter, brighter shot.");
      } else {
        setReview({
          merchant: r.merchant, date: r.date ?? "", total: pesos(r.totalCentavos), tax: r.taxCentavos, service: r.serviceCentavos, subtotal: r.subtotalCentavos,
          rows: r.items.map((i) => ({ qty: String(i.quantity), name: i.name, amount: pesos(i.amountCentavos) })),
        });
      }
    } catch {
      setMessage("Couldn't open or read that image. The photo is attached: type the details instead.");
    } finally {
      setProgress(null);
    }
  }

  if (review) {
    const total = cents(review.total);
    const rows = review.rows.filter((r) => r.name.trim() || r.amount.trim());
    const items = rows.map((r) => ({ name: `${Number(r.qty) > 1 ? `${Number(r.qty)}x ` : ""}${r.name.trim() || "Item"}`, amountCentavos: cents(r.amount) }));
    const { itemsCentavos, differenceCentavos: diff } = reconcile(items, total);
    const badRow = items.some((i) => i.amountCentavos <= 0);
    const setRow = (k: number, patch: Partial<Row>) => setReview({ ...review, rows: review.rows.map((r, i) => (i === k ? { ...r, ...patch } : r)) });
    const use = (withItems: boolean) =>
      onUse({ merchant: review.merchant.trim(), date: review.date || null, totalCentavos: total, items: withItems ? fitItemsToTotal(items, total) : [] });

    // Enter in a review field must not submit the expense form around it
    return (
      <div onKeyDown={(e) => e.key === "Enter" && e.target instanceof HTMLInputElement && e.preventDefault()} className="anim-pop space-y-3 rounded-2xl border border-gold-300 p-3">
        <p className="text-sm font-bold">Check what was read. Nothing is saved yet.</p>
        <label className="label !mb-0">Merchant<input className="field mt-1" value={review.merchant} onChange={(e) => setReview({ ...review, merchant: e.target.value })} /></label>
        <div className="grid grid-cols-[3fr_2fr] gap-2">
          <label className="label !mb-0 min-w-0">Date<input type="date" className="field mt-1 min-w-0" value={review.date} onChange={(e) => setReview({ ...review, date: e.target.value })} /></label>
          <label className="label !mb-0 min-w-0">Total (₱)<input inputMode="decimal" className="field mt-1" value={review.total} onChange={(e) => setReview({ ...review, total: e.target.value })} /></label>
        </div>
        <ul className="space-y-2">
          {review.rows.map((r, k) => (
            <li key={k} className="grid grid-cols-[3rem_1fr] gap-1.5">
              <input aria-label={`Item ${k + 1} quantity`} inputMode="numeric" className="field !px-2 text-center" value={r.qty} onChange={(e) => setRow(k, { qty: e.target.value })} />
              <input aria-label={`Item ${k + 1} name`} className="field min-w-0" value={r.name} onChange={(e) => setRow(k, { name: e.target.value })} />
              <button type="button" className="min-h-[44px] text-lg text-terracotta-600" aria-label={`Remove item ${k + 1}`} onClick={() => setReview({ ...review, rows: review.rows.filter((_, i) => i !== k) })}>×</button>
              <input aria-label={`Item ${k + 1} price for this line`} inputMode="decimal" className="field" placeholder="Line total" value={r.amount} onChange={(e) => setRow(k, { amount: e.target.value })} />
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-ghost w-full" onClick={() => setReview({ ...review, rows: [...review.rows, { qty: "1", name: "", amount: "" }] })}>+ Add a missed item</button>
        <dl className="space-y-0.5 text-sm tabular-nums">
          <Line label="Items add up to" value={formatPHP(itemsCentavos)} />
          {review.subtotal !== null && <Line label="Subtotal on receipt" value={formatPHP(review.subtotal)} />}
          {review.service !== null && <Line label="Service charge on receipt" value={formatPHP(review.service)} />}
          {review.tax !== null && <Line label="VAT on receipt (often already in prices)" value={formatPHP(review.tax)} />}
        </dl>
        {total > 0 && items.length > 0 && (
          <p role="status" className={`rounded-2xl p-3 text-sm ${diff === 0 ? "bg-forest-50 text-forest-600" : "bg-gold-50 text-gold-700"}`}>
            {diff === 0
              ? "Items match the total."
              : diff > 0
              ? `${formatPHP(diff)} more than the items. It will be shared as tax or service, in proportion. If an item is missing, add it.`
              : `Items are ${formatPHP(-diff)} over the total. If that's a discount, each item is reduced in proportion. Otherwise fix the amounts.`}
          </p>
        )}
        {badRow && items.length > 0 && <p className="hint !text-terracotta-600">Give every item a price, or remove it.</p>}
        <div className="flex flex-col gap-2">
          {items.length > 0 && <button type="button" className="btn btn-primary w-full" disabled={total <= 0 || badRow} onClick={() => use(true)}>Split by item</button>}
          <button type="button" className={`btn w-full ${items.length ? "btn-outline" : "btn-primary"}`} disabled={total <= 0} onClick={() => use(false)}>Use total only</button>
          <button type="button" className="btn btn-ghost w-full" onClick={onCancel}>Discard and type it myself</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {progress !== null ? (
        <div role="status" className="rounded-2xl bg-ivory-200 p-3 text-sm font-semibold">
          Reading your receipt…
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-ivory-300"><div className="h-full rounded-full bg-forest transition-[width]" style={{ width: `${Math.max(5, progress * 100)}%` }} /></div>
          <p className="hint">The first scan takes longer while the reader downloads.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <label className="btn btn-outline cursor-pointer focus-within:ring-2 focus-within:ring-forest">
            <Icon name="camera" size={18} /> Take photo
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          <label className="btn btn-outline cursor-pointer focus-within:ring-2 focus-within:ring-forest">
            <Icon name="receipt" size={18} /> Upload
            <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
        </div>
      )}
      {message && <p role="status" className="rounded-2xl bg-gold-50 p-3 text-sm text-gold-700">{message}</p>}
    </div>
  );
}

const Line = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between gap-3"><dt className="text-charcoal-400">{label}</dt><dd className="font-semibold">{value}</dd></div>
);
