"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { submitPayment } from "@/app/actions";
import { formatPHP } from "@/lib/engine";
import { useUi } from "@/components/feedback";
import { ProviderBadge } from "@/components/provider-badge";
import { IMAGE_TYPES, MAX_PROOF_BYTES, providerOf } from "@/lib/payment-providers";
import type { PaymentMethod } from "@/lib/payment-data";
import { Icon } from "@/components/icons";

/**
 * Pay flow: see who you owe → view their QR → pay in your app → "I've paid" (+ optional receipt).
 * Showing a QR never marks anything paid. The claim stays pending until the receiver confirms.
 */
export function PayFlow({
  groupId,
  to,
  toName,
  amountCentavos,
  methods,
}: {
  groupId: string;
  to: string;
  toName: string;
  amountCentavos: number;
  methods: PaymentMethod[];
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"pay" | "confirm">("pay");
  const [methodId, setMethodId] = useState<string | "cash">(methods[0]?.id ?? "cash");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const ui = useUi();

  const method = methods.find((m) => m.id === methodId) ?? null;
  useEffect(() => () => { if (receiptUrl) URL.revokeObjectURL(receiptUrl); }, [receiptUrl]);

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      ui.toast(`${what} copied`);
    } catch {
      ui.toast("Couldn't copy. Press and hold the text to copy it.", "error");
    }
  }

  async function saveQr(m: PaymentMethod) {
    if (!m.qrUrl) return;
    try {
      const blob = await (await fetch(m.qrUrl)).blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${providerOf(m.provider).label}-QR-${toName}.${blob.type.split("/")[1] || "png"}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch {
      window.open(m.qrUrl, "_blank", "noopener"); // fallback: press and hold the image to save
    }
  }

  function pickFile(f: File | undefined) {
    setFileErr(null);
    if (!f) return;
    if (!IMAGE_TYPES.includes(f.type)) return setFileErr("Please use a PNG, JPG or WebP image.");
    if (f.size > MAX_PROOF_BYTES) return setFileErr("Image must be 4MB or smaller.");
    setReceipt(f);
    setReceiptUrl(URL.createObjectURL(f));
  }

  function submit() {
    const fd = new FormData();
    fd.set("group_id", groupId);
    fd.set("to_user", to);
    fd.set("amount_centavos", String(amountCentavos));
    fd.set("method_label", method ? providerOf(method.provider).label : "Cash / other");
    if (method) fd.set("method_id", method.id);
    if (receipt) fd.set("receipt", receipt);
    // Optimistic: show "sent" right away, sync in the background, roll back if the server says no.
    setSent(true);
    setOpen(false);
    setStep("pay");
    ui.confetti("paid");
    ui.toast(`Nice! Waiting for ${toName} to confirm.`);
    submitPayment({}, fd).then((r) => {
      if (r.error) {
        setSent(false);
        setOpen(true);
        ui.toast(r.error, "error");
      } else {
        router.refresh();
      }
    });
  }

  if (sent) {
    return (
      <span className="anim-pop inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-gold-50 px-4 text-sm font-bold text-gold-700">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-gold" aria-hidden /> Sent · waiting for {toName}
      </span>
    );
  }
  if (!open) {
    return (
      <button className="btn btn-primary !py-2" onClick={() => setOpen(true)}>
        Pay now
      </button>
    );
  }

  return (
    <div className="anim-pop w-full rounded-2xl bg-ivory-200 p-4">
      <p className="text-sm">
        Pay <strong>{toName}</strong>
      </p>
      <p className="font-display text-3xl font-extrabold text-terracotta-600">{formatPHP(amountCentavos)}</p>

      {step === "pay" && (
        <>
          {methods.length === 0 ? (
            <p className="mt-3 rounded-2xl bg-white p-3 text-sm text-charcoal-400">
              {toName} hasn&apos;t added a payment method yet. Ask them for their GCash or bank details, pay, then tap &quot;I&apos;ve paid&quot;.
            </p>
          ) : (
            <>
              <div role="radiogroup" aria-label="How to pay" className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
                {methods.map((m) => (
                  <button key={m.id} type="button" role="radio" aria-checked={methodId === m.id} onClick={() => setMethodId(m.id)}
                    className={`chip shrink-0 ${methodId === m.id ? "chip-on" : "chip-off"}`}>
                    <ProviderBadge provider={m.provider} size={22} /> {providerOf(m.provider).label}
                  </button>
                ))}
                <button type="button" role="radio" aria-checked={methodId === "cash"} onClick={() => setMethodId("cash")}
                  className={`chip shrink-0 ${methodId === "cash" ? "chip-on" : "chip-off"}`}>
                  <Icon name="cash" size={18} /> Cash / other
                </button>
              </div>

              {method && (
                <div className="mt-3 rounded-2xl bg-[#ffffff] p-4 text-center text-[#26231f] force-light">
                  {method.qrUrl ? (
                    <>
                      {/* Shown as-is: no crop, no recolor. Large and on white for reliable scanning. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={method.qrUrl} alt={`${providerOf(method.provider).label} QR code of ${toName}`}
                        className="mx-auto aspect-square w-full max-w-[280px] bg-[#ffffff] object-contain" />
                      <button type="button" className="btn btn-outline mt-3 w-full" onClick={() => saveQr(method)}><Icon name="download" size={18} /> Save QR image</button>
                      <p className="hint">On the same phone? Save the image, then open your app and choose &quot;Upload QR&quot;. Or scan this from another device.</p>
                    </>
                  ) : (
                    <p className="text-sm text-charcoal-400">No QR uploaded. Use the details below.</p>
                  )}
                  <div className="mt-3 space-y-2 text-left text-sm">
                    {method.account_name && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate"><span className="text-xs text-charcoal-400">Name </span><strong>{method.account_name}</strong></span>
                        <button className="btn btn-outline !px-3" onClick={() => copy(method.account_name!, "Name")}>Copy</button>
                      </div>
                    )}
                    {method.account_identifier && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate"><span className="text-xs text-charcoal-400">{providerOf(method.provider).idLabel} </span><strong className="tabular-nums">{method.account_identifier}</strong></span>
                        <button className="btn btn-outline !px-3" onClick={() => copy(method.account_identifier!, "Number")}>Copy</button>
                      </div>
                    )}
                    {method.description && <p className="text-xs text-charcoal-400">{method.description}</p>}
                  </div>
                </div>
              )}
            </>
          )}

          <div className="mt-3 flex gap-2">
            <button className="btn btn-primary flex-1" onClick={() => setStep("confirm")}>I&apos;ve paid →</button>
            <button className="btn btn-outline" onClick={() => setOpen(false)}>Close</button>
          </div>
          <p className="hint">Opening a QR doesn&apos;t mark anything as paid. Come back and tap &quot;I&apos;ve paid&quot; after you send it.</p>
        </>
      )}

      {step === "confirm" && (
        <div className="mt-3">
          <p className="text-sm">
            Confirm you paid <strong>{formatPHP(amountCentavos)}</strong> to <strong>{toName}</strong>{method ? ` via ${providerOf(method.provider).label}` : ""}. It counts once they confirm.
          </p>
          <label htmlFor={`rc-${to}`} className="label mt-3">Receipt or screenshot (optional)</label>
          <input ref={fileRef} id={`rc-${to}`} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pickFile(e.target.files?.[0])}
            className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-forest-50 file:px-4 file:py-2.5 file:font-semibold file:text-forest" />
          {fileErr && <p role="alert" className="mt-1 text-sm font-medium text-terracotta-600">{fileErr}</p>}
          {receiptUrl && !fileErr && (
            <div className="mt-2 flex items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={receiptUrl} alt="Receipt preview" className="h-28 w-auto rounded-xl border border-ivory-300 bg-[#ffffff] object-contain" />
              <button className="btn btn-outline !py-2" onClick={() => { setReceipt(null); setReceiptUrl(null); if (fileRef.current) fileRef.current.value = ""; }}>Remove</button>
            </div>
          )}
          <div className="mt-3 flex gap-2">
            <button className="btn btn-primary flex-1" onClick={submit}>{"Send to " + toName}</button>
            <button className="btn btn-outline" onClick={() => setStep("pay")}>Back</button>
          </div>
        </div>
      )}
    </div>
  );
}
