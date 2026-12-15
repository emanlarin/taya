"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { archiveGroup, deleteGroup, leaveGroup, restoreGroup, transferOwnership } from "@/app/actions";
import { formatPHP } from "@/lib/engine";
import { useUi } from "@/components/feedback";
import { Icon } from "@/components/icons";

export interface BalanceInfo {
  owed_centavos: number;
  unsettled: boolean;
  pending_claims: number;
  pending_bills: number;
  has_records: boolean;
}

/** Plain-language list of what is still open. Empty = everything is clear. */
function openItems(i: BalanceInfo | null): string[] {
  if (!i) return [];
  const out: string[] = [];
  if (i.unsettled) out.push(`${formatPHP(i.owed_centavos)} is still owed between members`);
  if (i.pending_claims > 0) out.push(`${i.pending_claims} payment${i.pending_claims > 1 ? "s are" : " is"} waiting for confirmation`);
  if (i.pending_bills > 0) out.push(`${i.pending_bills} bill${i.pending_bills > 1 ? "s are" : " is"} not paid yet`);
  return out;
}

function Section({ title, children, tone = "plain" }: { title: string; children: React.ReactNode; tone?: "plain" | "danger" }) {
  return (
    <section className={`card p-5 ${tone === "danger" ? "border-terracotta-200" : ""}`}>
      <h2 className={`font-display text-lg font-extrabold ${tone === "danger" ? "text-terracotta-600" : "text-forest"}`}>{title}</h2>
      <div className="mt-2 space-y-3 text-sm">{children}</div>
    </section>
  );
}

export function GroupSettings({
  groupId,
  groupName,
  role,
  archived: archivedProp,
  info,
  myNetCentavos,
  myPendingClaims,
  otherMembers,
  csv,
}: {
  groupId: string;
  groupName: string;
  role: "owner" | "admin" | "member";
  archived: boolean;
  info: BalanceInfo | null;
  myNetCentavos: number;
  myPendingClaims: number;
  otherMembers: { id: string; name: string }[];
  csv: string;
}) {
  const router = useRouter();
  const ui = useUi();
  const [archived, setArchived] = useState(archivedProp);
  const [isOwner, setIsOwner] = useState(role === "owner");
  const [heir, setHeir] = useState(otherMembers[0]?.id ?? "");
  const [delOpen, setDelOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [ack, setAck] = useState(false);
  useEffect(() => setArchived(archivedProp), [archivedProp]);
  useEffect(() => setIsOwner(role === "owner"), [role]);

  const open = openItems(info);
  const needsForce = !!info && (info.unsettled || info.pending_bills > 0);

  async function doArchive() {
    const ok = await ui.confirm({
      title: "Archive this group?",
      body: (open.length ? `Heads up:\n• ${open.join("\n• ")}\n\n` : "") + "Everything is kept, including expenses and payment history. Expenses become read-only. You can still settle payments, and you can restore the group anytime.",
      confirmLabel: open.length ? "Archive anyway" : "Archive",
    });
    if (!ok) return;
    setArchived(true); // optimistic
    ui.toast("Group archived.", "info");
    const r = await archiveGroup(groupId, open.length > 0);
    if (r.error) {
      setArchived(false);
      ui.toast(r.error, "error");
    } else router.refresh();
  }

  async function doRestore() {
    setArchived(false); // optimistic
    ui.toast("Group restored.");
    const r = await restoreGroup(groupId);
    if (r.error) {
      setArchived(true);
      ui.toast(r.error, "error");
    } else router.refresh();
  }

  async function doLeave() {
    const ok = await ui.confirm({
      title: "Leave this group?",
      body: "You'll lose access to it. Your past expenses stay in the group's history. To come back, you'll need a new invite.",
      confirmLabel: "Leave group",
      danger: true,
    });
    if (!ok) return;
    router.replace("/groups"); // optimistic: you're out right away
    ui.toast("You left the group.", "info");
    const r = await leaveGroup(groupId);
    if (r.error) {
      ui.toast(r.error, "error");
      router.replace(`/groups/${groupId}?tab=settings`); // roll back
    } else router.refresh();
  }

  async function doTransfer() {
    const who = otherMembers.find((m) => m.id === heir);
    if (!who) return;
    const ok = await ui.confirm({
      title: `Make ${who.name} the owner?`,
      body: "They'll be able to archive or delete this group. You'll become an admin.",
      confirmLabel: "Transfer ownership",
    });
    if (!ok) return;
    setIsOwner(false); // optimistic
    ui.toast(`${who.name} is now the owner.`);
    const r = await transferOwnership(groupId, heir);
    if (r.error) {
      setIsOwner(true);
      ui.toast(r.error, "error");
    } else router.refresh();
  }

  async function doDelete() {
    router.replace("/groups"); // optimistic
    ui.toast("Group deleted.", "info");
    const r = await deleteGroup(groupId, typed, needsForce);
    if (r.error) {
      ui.toast(r.error, "error");
      router.replace(`/groups/${groupId}?tab=settings`); // roll back
    } else router.refresh();
  }

  function download() {
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${groupName.replace(/[^\w-]+/g, "_")}-records.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  const nameOk = typed.trim().toLowerCase() === groupName.trim().toLowerCase();
  const blockedByClaims = !!info && info.pending_claims > 0;
  const needArchiveFirst = !!info && info.has_records && !archived;
  const canDelete = nameOk && !blockedByClaims && !needArchiveFirst && (!needsForce || ack);

  const myBlocker = isOwner
    ? "The owner can't leave. Transfer ownership first."
    : myNetCentavos !== 0
    ? `You still have an unsettled balance (${formatPHP(Math.abs(myNetCentavos))}). Settle up first.`
    : myPendingClaims > 0
    ? "One of your payments is waiting for confirmation."
    : null;

  return (
    <div className="space-y-5">
      {open.length > 0 && (
        <div className="rounded-xl2 border border-gold-300 bg-gold-50 p-4 text-sm">
          <strong className="text-gold-700">Still open in this group</strong>
          <ul className="mt-1 list-disc pl-5 text-charcoal-500">{open.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}

      {isOwner && (
        <Section title={archived ? "Archived" : "Archive group"}>
          {archived ? (
            <>
              <p className="text-charcoal-400">This group is archived. Expenses are read-only; payments can still be settled.</p>
              <button className="btn btn-primary" onClick={doRestore}>Restore group</button>
            </>
          ) : (
            <>
              <p className="text-charcoal-400">Done with this trip or house? Archive it to tidy up. Nothing is deleted: expenses and payment history stay safe, and you can restore it anytime.</p>
              <button className="btn btn-outline" onClick={doArchive}>Archive group</button>
            </>
          )}
        </Section>
      )}

      {isOwner && otherMembers.length > 0 && (
        <Section title="Transfer ownership">
          <p className="text-charcoal-400">Give the group to someone else. You&apos;ll become an admin.</p>
          <div className="flex flex-wrap gap-2">
            <select aria-label="New owner" className="field !w-auto min-w-[12rem] flex-1" value={heir} onChange={(e) => setHeir(e.target.value)}>
              {otherMembers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <button className="btn btn-outline" onClick={doTransfer}>Transfer</button>
          </div>
        </Section>
      )}

      {!isOwner && (
        <Section title="Leave group">
          <p className="text-charcoal-400">You can leave once your balance is settled. Your past expenses stay in the history.</p>
          {myBlocker && <p className="rounded-2xl bg-gold-50 p-3 text-gold-700">{myBlocker}</p>}
          <button className="btn btn-danger" disabled={!!myBlocker} onClick={doLeave}>Leave group</button>
        </Section>
      )}

      {isOwner && (
        <Section title="Delete group" tone="danger">
          <p className="text-charcoal-400">
            Permanently removes the group with all its expenses and payments. A short record that it existed (when, how many expenses, totals) is kept for audit.
          </p>
          {!delOpen ? (
            <button className="btn btn-danger" onClick={() => setDelOpen(true)}>Delete this group…</button>
          ) : (
            <div className="anim-pop space-y-3 rounded-2xl bg-terracotta-50 p-4">
              {needArchiveFirst && <p className="font-semibold text-terracotta-700">This group has expenses or payments, so archive it first. That gives everyone a safe step before it&apos;s gone.</p>}
              {blockedByClaims && <p className="font-semibold text-terracotta-700">{info!.pending_claims} payment{info!.pending_claims > 1 ? "s are" : " is"} still waiting for confirmation. Confirm or cancel them first.</p>}
              {info?.has_records && (
                <button type="button" className="btn btn-outline w-full" onClick={download}><Icon name="download" size={18} /> Download records (CSV) first</button>
              )}
              {needsForce && (
                <label className="flex min-h-[44px] items-start gap-3 font-semibold text-terracotta-700">
                  <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-terracotta" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                  <span>I understand: {open.join(", ")}. These will be lost.</span>
                </label>
              )}
              <div>
                <label htmlFor="del-name" className="label">Type <strong>{groupName}</strong> to confirm</label>
                <input id="del-name" className="field" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
              </div>
              <div className="flex gap-2">
                <button className="btn btn-danger flex-1 !bg-terracotta !text-ivory disabled:!opacity-40" disabled={!canDelete} onClick={doDelete}>Delete permanently</button>
                <button className="btn btn-outline" onClick={() => { setDelOpen(false); setTyped(""); setAck(false); }}>Cancel</button>
              </div>
            </div>
          )}
        </Section>
      )}
    </div>
  );
}
