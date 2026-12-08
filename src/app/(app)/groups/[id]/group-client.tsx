"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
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
import { useUi } from "@/components/feedback";

export function InvitePanel({ groupId, code, canRotate }: { groupId: string; code: string; canRotate: boolean }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ui = useUi();
  const link = typeof window !== "undefined" ? `${window.location.origin}/join/${code}` : `/join/${code}`;

  async function copy(text: string, which: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      ui.toast(which === "link" ? "Invite link copied!" : "Invite code copied!");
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
            onClick={async () => {
              const ok = await ui.confirm({
                title: "Change the invite code?",
                body: "This creates a new code and the old one stops working.",
                confirmLabel: "Change code",
              });
              if (ok) start(async () => { await rotateInviteCode(groupId); ui.toast("New invite code created."); });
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
  const ui = useUi();
  if (isMe) {
    return (
      <button
        className="btn btn-danger !px-3"
        disabled={pending}
        onClick={async () => {
          const ok = await ui.confirm({
            title: "Leave this group?",
            body: "Your past expenses stay in the history.",
            confirmLabel: "Leave",
            danger: true,
          });
          if (ok) start(() => leaveGroup(groupId));
        }}
      >
        Leave
      </button>
    );
  }
  if (!canRemove) return null;
  return (
    <button
      className="btn btn-danger !px-3"
      disabled={pending}
      onClick={async () => {
        const ok = await ui.confirm({ title: "Remove this member?", body: "They'll lose access to this group.", confirmLabel: "Remove", danger: true });
        if (ok) start(async () => { await removeMember(groupId, userId); ui.toast("Member removed.", "info"); });
      }}
    >
      Remove
    </button>
  );
}

/** Payer taps "I paid" → creates a PENDING claim. Confetti, but nothing counts until the receiver confirms. */
export function PayButton({ groupId, to, toName, amountCentavos }: { groupId: string; to: string; toName: string; amountCentavos: number }) {
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState("GCash");
  const [pending, start] = useTransition();
  const ui = useUi();

  if (!open) {
    return (
      <button className="btn btn-primary !py-2" onClick={() => setOpen(true)}>
        I paid
      </button>
    );
  }
  return (
    <div className="anim-pop w-full rounded-2xl bg-ivory-200 p-4">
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
        <button
          className="btn btn-primary flex-1"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await markPaid(groupId, to, amountCentavos, method);
              if (r.error) return ui.toast(r.error, "error");
              setOpen(false);
              ui.confetti("paid");
              ui.toast(`Nice! Waiting for ${toName} to confirm.`);
            })
          }
        >
          {pending ? "Please wait…" : "Yes, I paid"}
        </button>
        <button className="btn btn-outline" onClick={() => setOpen(false)}>Not yet</button>
      </div>
    </div>
  );
}

/** Receiver: "Got it" (confirm) or "Not yet". Payer: "Cancel" their claim. Instant feedback, background sync, rollback on error. */
export function PendingActions({ groupId, settlementId, isReceiver, isCreator }: { groupId: string; settlementId: string; isReceiver: boolean; isCreator: boolean }) {
  const [done, setDone] = useState<null | "confirmed" | "rejected" | "cancelled">(null);
  const ui = useUi();
  const router = useRouter();

  function run(kind: "confirmed" | "rejected" | "cancelled", call: () => Promise<{ error?: string }>, okMsg: () => void) {
    setDone(kind); // optimistic
    okMsg();
    call().then((r) => {
      if (r.error) {
        setDone(null); // roll back
        ui.toast(r.error, "error");
      } else {
        router.refresh();
      }
    });
  }

  if (done === "confirmed") return <span className="anim-pop inline-flex min-h-[44px] items-center rounded-full bg-forest-50 px-4 text-sm font-bold text-forest">Paid ✓</span>;
  if (done === "rejected") return <span className="anim-pop inline-flex min-h-[44px] items-center rounded-full bg-terracotta-50 px-4 text-sm font-bold text-terracotta-600">Marked not received</span>;
  if (done === "cancelled") return <span className="anim-pop inline-flex min-h-[44px] items-center px-2 text-sm text-charcoal-400">Cancelled</span>;

  if (isReceiver) {
    return (
      <div className="flex gap-2">
        <button
          className="btn btn-primary !py-2"
          onClick={() =>
            run("confirmed", () => respondSettlement(groupId, settlementId, true), () => {
              ui.confetti("celebrate");
              ui.toast("Payment confirmed! 🎉");
            })
          }
        >
          Got it ✓
        </button>
        <button
          className="btn btn-danger !py-2"
          onClick={async () => {
            const ok = await ui.confirm({
              title: "Haven't received it yet?",
              body: "We'll let them know the payment wasn't received.",
              confirmLabel: "Not received",
              danger: true,
            });
            if (!ok) return;
            run("rejected", () => respondSettlement(groupId, settlementId, false), () => ui.toast("Marked as not received.", "info"));
          }}
        >
          Not yet
        </button>
      </div>
    );
  }
  if (isCreator) {
    return (
      <button className="btn btn-outline !py-2" onClick={() => run("cancelled", () => cancelSettlement(groupId, settlementId), () => ui.toast("Payment claim cancelled.", "info"))}>
        Cancel
      </button>
    );
  }
  return null;
}

export function ReminderButton({ groupId, to, toName, amountCentavos }: { groupId: string; to: string; toName: string; amountCentavos: number }) {
  const [pending, start] = useTransition();
  const ui = useUi();
  return (
    <button
      className="btn btn-outline !py-2"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await sendReminder(groupId, to, amountCentavos);
          if (r.error) ui.toast(r.error, "error");
          else ui.toast(`Reminder sent to ${toName}.`);
        })
      }
    >
      {pending ? "Sending…" : "🔔 Remind"}
    </button>
  );
}

export interface ClaimInfo {
  id: string;
  status: "pending" | "confirmed" | "rejected";
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  amountCentavos: number;
}

/**
 * Watches payment claims as the page auto-refreshes and reacts to changes:
 *  - your payment got confirmed → confetti
 *  - someone says they paid YOU → heads-up toast
 * (Runs silently on first load, so old events never replay.)
 */
export function PaymentWatcher({ claims, me }: { claims: ClaimInfo[]; me: string }) {
  const ui = useUi();
  const prev = useRef<Record<string, string> | null>(null);

  useEffect(() => {
    const now = Object.fromEntries(claims.map((c) => [c.id, c.status]));
    if (prev.current) {
      for (const c of claims) {
        const before = prev.current[c.id];
        if (c.fromId === me && before === "pending" && c.status === "confirmed") {
          ui.confetti("celebrate");
          ui.toast(`${c.toName} confirmed your ${formatPHP(c.amountCentavos)} payment! 🎉`);
        } else if (c.fromId === me && before === "pending" && c.status === "rejected") {
          ui.toast(`${c.toName} says they haven't received it yet.`, "info");
        } else if (c.toId === me && before === undefined && c.status === "pending") {
          ui.toast(`${c.fromName} says they paid you ${formatPHP(c.amountCentavos)}. Please confirm.`, "info");
        }
      }
    }
    prev.current = now;
  }, [claims, me, ui]);

  return null;
}

/** Fires the big celebration once when a group reaches "all settled". */
export function SettledCelebration({ groupId, settledCount }: { groupId: string; settledCount: number }) {
  const ui = useUi();
  useEffect(() => {
    if (settledCount < 1) return;
    const key = `taya-celebrated:${groupId}:${settledCount}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "1");
    } catch {
      /* storage unavailable: just celebrate */
    }
    const t = setTimeout(() => ui.confetti("celebrate"), 350);
    return () => clearTimeout(t);
  }, [groupId, settledCount, ui]);
  return null;
}
