"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { deletePaymentMethod, savePaymentMethod, setDefaultPaymentMethod, type ActionState } from "@/app/actions";
import { Alert, EmptyState } from "@/components/ui";
import { ProviderBadge } from "@/components/provider-badge";
import { useUi } from "@/components/feedback";
import { IMAGE_TYPES, MAX_QR_BYTES, PROVIDERS, providerOf } from "@/lib/payment-providers";
import type { PaymentMethod } from "@/lib/payment-data";

function SaveBtn({ editing }: { editing: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-primary flex-1" disabled={pending}>
      {pending ? "Saving…" : editing ? "Save changes" : "Add payment method"}
    </button>
  );
}

function MethodForm({ method, onDone }: { method: PaymentMethod | null; onDone: () => void }) {
  const [state, action] = useFormState<ActionState, FormData>(savePaymentMethod, {});
  const ui = useUi();
  const [provider, setProvider] = useState(method?.provider ?? "gcash");
  const [preview, setPreview] = useState<string | null>(method?.qrUrl ?? null);
  const [removed, setRemoved] = useState(false);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const objUrl = useRef<string | null>(null);
  const p = providerOf(provider);

  useEffect(() => {
    if (state.ok) {
      ui.toast(state.ok);
      onDone();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.ok]);
  useEffect(() => () => { if (objUrl.current) URL.revokeObjectURL(objUrl.current); }, []);

  function onFile(f: File | undefined) {
    setFileErr(null);
    if (!f) return;
    if (!IMAGE_TYPES.includes(f.type)) {
      setFileErr("Please use a PNG, JPG or WebP image.");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (f.size > MAX_QR_BYTES) {
      setFileErr("Image must be 2MB or smaller.");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (objUrl.current) URL.revokeObjectURL(objUrl.current);
    objUrl.current = URL.createObjectURL(f);
    setPreview(objUrl.current);
    setRemoved(false);
  }

  return (
    <form action={action} className="card anim-pop flex flex-col gap-4 p-5">
      <h2 className="font-display text-lg font-extrabold text-forest">{method ? "Edit payment method" : "Add a payment method"}</h2>
      {method && <input type="hidden" name="id" value={method.id} />}
      {removed && <input type="hidden" name="remove_qr" value="1" />}

      <div>
        <label htmlFor="provider" className="label">Payment app or bank</label>
        <select id="provider" name="provider" className="field" value={provider} onChange={(e) => setProvider(e.target.value)}>
          {PROVIDERS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      </div>

      <div>
        <label htmlFor="qr" className="label">QR code image</label>
        <input ref={fileRef} id="qr" name="qr" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => onFile(e.target.files?.[0])}
          className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-forest-50 file:px-4 file:py-2.5 file:font-semibold file:text-forest" />
        <p className="hint">PNG, JPG or WebP, up to 2MB. Save the QR from your app first. We never crop or edit it.</p>
        {fileErr && <p role="alert" className="mt-1 text-sm font-medium text-terracotta-600">{fileErr}</p>}
        {preview && !removed && (
          <div className="mt-3 flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="QR code preview" className="h-36 w-36 rounded-2xl border border-ivory-300 bg-[#ffffff] object-contain p-1" />
            <button type="button" className="btn btn-outline !py-2" onClick={() => { setRemoved(true); setPreview(null); if (fileRef.current) fileRef.current.value = ""; }}>
              Remove QR
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="account_name" className="label">Account name (optional)</label>
          <input id="account_name" name="account_name" className="field" maxLength={100} defaultValue={method?.account_name ?? ""} placeholder="Juan Dela Cruz" />
        </div>
        <div>
          <label htmlFor="account_identifier" className="label">{p.idLabel} (optional)</label>
          <input id="account_identifier" name="account_identifier" className="field" maxLength={60} inputMode="text" defaultValue={method?.account_identifier ?? ""} placeholder={p.id === "gcash" || p.id === "maya" ? "09XX XXX XXXX" : "0000 0000 00"} />
        </div>
      </div>
      <div>
        <label htmlFor="description" className="label">Note (optional)</label>
        <input id="description" name="description" className="field" maxLength={200} defaultValue={method?.description ?? ""} placeholder="e.g. Please add your name in the message" />
      </div>
      <label className="flex min-h-[44px] items-center gap-3 text-sm font-semibold">
        <input type="checkbox" name="is_default" defaultChecked={method?.is_default ?? false} className="h-5 w-5 accent-forest" />
        Make this my default
      </label>

      {state.error && <Alert tone="error">{state.error}</Alert>}
      <div className="flex gap-2">
        <SaveBtn editing={!!method} />
        <button type="button" className="btn btn-outline" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

export function PaymentMethodsManager({ methods }: { methods: PaymentMethod[] }) {
  const [editing, setEditing] = useState<PaymentMethod | "new" | null>(null);
  const [pending, start] = useTransition();
  const ui = useUi();

  if (editing) return <MethodForm key={editing === "new" ? "new" : editing.id} method={editing === "new" ? null : editing} onDone={() => setEditing(null)} />;

  return (
    <div className="space-y-4">
      {methods.length === 0 ? (
        <EmptyState
          title="No payment methods yet"
          body="Add a QR code or account number. When someone owes you, they can see how to pay you."
          action={<button className="btn btn-primary" onClick={() => setEditing("new")}>+ Add payment method</button>}
        />
      ) : (
        <>
          <ul className="space-y-3">
            {methods.map((m) => (
              <li key={m.id} className="card p-4">
                <div className="flex items-start gap-3">
                  <ProviderBadge provider={m.provider} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-bold">
                      {providerOf(m.provider).label}
                      {m.is_default && <span className="rounded-full bg-forest-50 px-2 py-0.5 text-[11px] font-bold text-forest">Default</span>}
                    </p>
                    {m.account_name && <p className="truncate text-sm">{m.account_name}</p>}
                    {m.account_identifier && <p className="truncate text-sm tabular-nums text-charcoal-400">{m.account_identifier}</p>}
                    {m.description && <p className="mt-1 text-xs text-charcoal-400">{m.description}</p>}
                  </div>
                  {m.qrUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.qrUrl} alt={`${providerOf(m.provider).label} QR`} className="h-16 w-16 shrink-0 rounded-xl border border-ivory-300 bg-[#ffffff] object-contain p-0.5" />
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className="btn btn-outline !py-2" onClick={() => setEditing(m)}>Edit</button>
                  {!m.is_default && (
                    <button className="btn btn-outline !py-2" disabled={pending} onClick={() => start(async () => {
                      const r = await setDefaultPaymentMethod(m.id);
                      r.error ? ui.toast(r.error, "error") : ui.toast("Default updated.");
                    })}>Set as default</button>
                  )}
                  <button className="btn btn-danger !py-2" disabled={pending} onClick={async () => {
                    const ok = await ui.confirm({ title: `Delete ${providerOf(m.provider).label}?`, body: "People won't be able to see this QR or account anymore.", confirmLabel: "Delete", danger: true });
                    if (!ok) return;
                    start(async () => {
                      const r = await deletePaymentMethod(m.id);
                      r.error ? ui.toast(r.error, "error") : ui.toast("Deleted.", "info");
                    });
                  }}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
          <button className="btn btn-primary w-full" onClick={() => setEditing("new")}>+ Add another</button>
        </>
      )}
      <p className="hint">QR codes are private. Only people in your groups can see them, and only when they need to pay you.</p>
    </div>
  );
}
