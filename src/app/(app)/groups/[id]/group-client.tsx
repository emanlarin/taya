"use client";

import { useState, useTransition } from "react";
import {
  cancelSettlement,
  leaveGroup,
  markPaid,
  removeMember,
  respondSettlement,
  rotateInviteCode,
  sendReminder,
} from "@/app/actions";
import { formatPHP } from "@/lib/engine";

export function InvitePanel({ groupId, code, canRotate }: { groupId: string; code: string; canRotate: boolean }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const link = typeof window !== "undefined" ? `${window.location.origin}/join/${code}` : `/join/${code}`;

  async function copy(text: string, which: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      window.prompt("Kopyahin:", text);
    }
  }

  return (
    <div className="card p-5">
      <h2 className="font-display text-lg font-extrabold text-forest">I-invite ang mga kasama</h2>
      <p className="mt-1 text-sm text-charcoal-400">Ang sinumang may link o code ay makakasali, kaya ibahagi lang sa mga kakilala.</p>
      <div className="mt-4 rounded-2xl bg-ivory-200 p-4 text-center">
        <p className="text-xs font-semibold uppercase tracking-widest text-charcoal-400">Invite code</p>
        <p className="mt-1 font-display text-3xl font-extrabold tracking-[0.2em] text-forest">{code}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-primary flex-1" onClick={() => copy(link, "link")}>
          {copied === "link" ? "Nakopya na!" : "Kopyahin ang link"}
        </button>
        <button className="btn btn-outline" onClick={() => copy(code, "code")}>
          {copied === "code" ? "Nakopya!" : "Kopyahin ang code"}
        </button>
        {canRotate && (
          <button
            className="btn btn-ghost"
            disabled={pending}
            onClick={() => {
              if (confirm("Gagawa ng bagong code at hindi na gagana ang luma. Tuloy?")) start(() => rotateInviteCode(groupId));
            }}
          >
            Palitan ang code
          </button>
        )}
      </div>
    </div>
  );
}

export function MemberActions({ groupId, userId, isMe, canRemove }: { groupId: string; userId: string; isMe: boolean; canRemove: boolean }) {
  const [pending, start] = useTransition();
  if (isMe) {
    return (
      <button
        className="btn btn-danger !min-h-[36px] !px-3 !py-1.5"
        disabled={pending}
        onClick={() => {
          if (confirm("Aalis ka ba sa grupong ito? Mananatili ang mga nakaraang gastos mo sa kasaysayan.")) start(() => leaveGroup(groupId));
        }}
      >
        Umalis
      </button>
    );
  }
  if (!canRemove) return null;
  return (
    <button
      className="btn btn-danger !min-h-[36px] !px-3 !py-1.5"
      disabled={pending}
      onClick={() => {
        if (confirm("Tanggalin ang miyembrong ito sa grupo?")) start(() => removeMember(groupId, userId));
      }}
    >
      Tanggalin
    </button>
  );
}

export function PayButton({ groupId, to, toName, amountCentavos }: { groupId: string; to: string; toName: string; amountCentavos: number }) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState("GCash");
  const [pending, start] = useTransition();

  if (!open) {
    return (
      <button className="btn btn-primary !py-2" onClick={() => setOpen(true)}>
        Nabayaran ko na
      </button>
    );
  }
  return (
    <div className="w-full rounded-2xl bg-ivory-200 p-4">
      <p className="text-sm">
        I-mark na nagbayad ka ng <strong>{formatPHP(amountCentavos)}</strong> kay <strong>{toName}</strong>? Hindi ito mabibilang hangga&apos;t hindi nila kinukumpirma.
      </p>
      <label htmlFor={`m-${to}`} className="label mt-3">Paano ka nagbayad?</label>
      <select id={`m-${to}`} className="field" value={method} onChange={(e) => setMethod(e.target.value)}>
        {["GCash", "Maya", "Cash", "Bank transfer", "Iba pa"].map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
      <div className="mt-3 flex gap-2">
        <button className="btn btn-primary flex-1" disabled={pending} onClick={() => start(async () => { await markPaid(groupId, to, amountCentavos, method); setOpen(false); })}>
          {pending ? "Sandali…" : "Oo, nagbayad na ako"}
        </button>
        <button className="btn btn-outline" onClick={() => setOpen(false)}>Hindi pa</button>
      </div>
    </div>
  );
}

export function PendingActions({ groupId, settlementId, isReceiver, isCreator }: { groupId: string; settlementId: string; isReceiver: boolean; isCreator: boolean }) {
  const [pending, start] = useTransition();
  if (isReceiver) {
    return (
      <div className="flex gap-2">
        <button className="btn btn-primary !py-2" disabled={pending} onClick={() => start(() => respondSettlement(groupId, settlementId, true))}>
          Natanggap ko
        </button>
        <button
          className="btn btn-danger !py-2"
          disabled={pending}
          onClick={() => {
            if (confirm("Hindi mo pa natatanggap ang bayad na ito?")) start(() => respondSettlement(groupId, settlementId, false));
          }}
        >
          Hindi pa
        </button>
      </div>
    );
  }
  if (isCreator) {
    return (
      <button className="btn btn-outline !py-2" disabled={pending} onClick={() => start(() => cancelSettlement(groupId, settlementId))}>
        Kanselahin
      </button>
    );
  }
  return null;
}

export function ReminderButton({ groupId, to, amountCentavos }: { groupId: string; to: string; amountCentavos: number }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="text-right">
      <button
        className="btn btn-outline !py-2"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await sendReminder(groupId, to, amountCentavos);
            setMsg(r.ok ?? r.error ?? null);
          })
        }
      >
        Paalalahanan
      </button>
      {msg && <p className="mt-1 text-xs text-charcoal-400" role="status">{msg}</p>}
    </div>
  );
}
