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
      window.prompt("Copy:", text);
    }
  }

  return (
    <div className="card p-5">
      <h2 className="font-display text-lg font-extrabold text-forest">Invite your friends</h2>
      <p className="mt-1 text-sm text-charcoal-400">Anyone with the link or code can join, so only share it with people you know.</p>
      <div className="mt-4 rounded-2xl bg-ivory-200 p-4 text-center">
        <p className="text-xs font-semibold uppercase tracking-widest text-charcoal-400">Invite code</p>
        <p className="mt-1 font-display text-3xl font-extrabold tracking-[0.2em] text-forest">{code}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-primary flex-1" onClick={() => copy(link, "link")}>
          {copied === "link" ? "Copied!" : "Copy link"}
        </button>
        <button className="btn btn-outline" onClick={() => copy(code, "code")}>
          {copied === "code" ? "Copied!" : "Copy code"}
        </button>
        {canRotate && (
          <button
            className="btn btn-ghost"
            disabled={pending}
            onClick={() => {
              if (confirm("This creates a new code and the old one stops working. Continue?")) start(() => rotateInviteCode(groupId));
            }}
          >
            Change code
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
          if (confirm("Leave this group? Your past expenses stay in the history.")) start(() => leaveGroup(groupId));
        }}
      >
        Leave
      </button>
    );
  }
  if (!canRemove) return null;
  return (
    <button
      className="btn btn-danger !min-h-[36px] !px-3 !py-1.5"
      disabled={pending}
      onClick={() => {
        if (confirm("Remove this member from the group?")) start(() => removeMember(groupId, userId));
      }}
    >
      Remove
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
        I paid
      </button>
    );
  }
  return (
    <div className="w-full rounded-2xl bg-ivory-200 p-4">
      <p className="text-sm">
        Mark that you paid <strong>{formatPHP(amountCentavos)}</strong> to <strong>{toName}</strong>? It won&apos;t count until they confirm.
      </p>
      <label htmlFor={`m-${to}`} className="label mt-3">How did you pay?</label>
      <select id={`m-${to}`} className="field" value={method} onChange={(e) => setMethod(e.target.value)}>
        {["GCash", "Maya", "Cash", "Bank transfer", "Other"].map((m) => (
          <option key={m}>{m}</option>
        ))}
      </select>
      <div className="mt-3 flex gap-2">
        <button className="btn btn-primary flex-1" disabled={pending} onClick={() => start(async () => { await markPaid(groupId, to, amountCentavos, method); setOpen(false); })}>
          {pending ? "Please wait…" : "Yes, I paid"}
        </button>
        <button className="btn btn-outline" onClick={() => setOpen(false)}>Not yet</button>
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
          Got it
        </button>
        <button
          className="btn btn-danger !py-2"
          disabled={pending}
          onClick={() => {
            if (confirm("You haven't received this payment yet?")) start(() => respondSettlement(groupId, settlementId, false));
          }}
        >
          Not yet
        </button>
      </div>
    );
  }
  if (isCreator) {
    return (
      <button className="btn btn-outline !py-2" disabled={pending} onClick={() => start(() => cancelSettlement(groupId, settlementId))}>
        Cancel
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
        Remind
      </button>
      {msg && <p className="mt-1 text-xs text-charcoal-400" role="status">{msg}</p>}
    </div>
  );
}
