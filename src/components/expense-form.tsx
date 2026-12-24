"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveExpense } from "@/app/actions";
import { createClient } from "@/lib/supabase/client";
import { draftToSplit, splitOnly, type DraftMethod, type ExpenseDraft, type StoredSplit } from "@/lib/expense-draft";
import { formatPHP, nightsBetween, planSettlements, toCentavos, SplitError } from "@/lib/engine";
import { Alert, Avatar, Money } from "@/components/ui";
import { displayName, type Category, type Member } from "@/lib/types";
import { ExpenseBreakdown } from "@/components/expense-views";
import { CategoryIcon } from "@/components/icons";

const METHODS: { id: DraftMethod; label: string; help: string }[] = [
  { id: "equal", label: "Equal", help: "Split evenly among everyone included." },
  { id: "unequal", label: "Unequal", help: "Enter each person's exact amount. Must match the total." },
  { id: "percentage", label: "Percentage", help: "Enter each person's %. Must add up to 100%." },
  { id: "shares", label: "Shares", help: "e.g. the car owner gets 2 shares, everyone else 1." },
  { id: "itemized", label: "By item", help: "Assign each receipt item. Tax and service charge are split by what each person ordered." },
  { id: "custom", label: "Custom", help: "Fix some amounts; the rest is split evenly among the others." },
  { id: "accommodation", label: "Per night", help: "For Airbnb/hotel: split by how many nights each person stayed." },
];

interface Props {
  groupId: string;
  expenseId: string | null;
  members: Member[];
  categories: Category[];
  me: string;
  initial: ExpenseDraft;
  existingReceipt: string | null;
  /** when editing: the saved split, so untouched shares don't move */
  stored?: StoredSplit;
}

export function ExpenseForm({ groupId, expenseId, members, categories, me, initial, existingReceipt, stored }: Props) {
  const router = useRouter();
  const [d, setD] = useState<ExpenseDraft>(initial);
  const [overrides, setOverrides] = useState<Record<string, { arrival: string; departure: string }>>(
    // only real exceptions, so changing the booking dates still moves everyone else along
    Object.fromEntries(
      initial.stay.stays
        .filter((s) => s.arrival !== initial.stay.checkIn || s.departure !== initial.stay.checkOut)
        .map((s) => [s.userId, { arrival: s.arrival, departure: s.departure }])
    )
  );
  const [file, setFile] = useState<File | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const set = <K extends keyof ExpenseDraft>(k: K, v: ExpenseDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const nameOf = (id: string) => displayName(members.find((m) => m.user_id === id)?.profile);

  // Draft with accommodation stays filled in from participants + per-person overrides.
  const effective: ExpenseDraft = useMemo(() => {
    if (d.method !== "accommodation") return d;
    return {
      ...d,
      stay: {
        ...d.stay,
        stays: d.participants.map((id) => ({
          userId: id,
          arrival: overrides[id]?.arrival || d.stay.checkIn,
          departure: overrides[id]?.departure || d.stay.checkOut,
        })),
      },
    };
  }, [d, overrides]);

  // Live preview uses the SAME engine as the server. The server recomputes on save regardless.
  const preview = useMemo(() => {
    try {
      const r = draftToSplit(effective, stored);
      return { ok: true as const, ...r };
    } catch (e) {
      return { ok: false as const, error: e instanceof SplitError ? e.message : "Can't compute the split." };
    }
  }, [effective, stored]);

  const split = useMemo(() => splitOnly(effective, stored), [effective, stored]);

  // "After saving" preview: who will pay whom for THIS bill (uses the same engine as the balances page)
  const afterPlan = useMemo(() => {
    if (!preview.ok || preview.status !== "paid") return [];
    return planSettlements([
      { id: "preview", status: "paid", payments: preview.payments, amountCentavos: preview.totalCentavos, splits: preview.splits, coveredBy: preview.coveredBy },
    ]);
  }, [preview]);

  const toggleParticipant = (id: string) =>
    set("participants", d.participants.includes(id) ? d.participants.filter((x) => x !== id) : [...d.participants, id]);

  const needsParticipants = d.method !== "itemized";
  const nights =
    d.method === "accommodation" && d.stay.checkOut > d.stay.checkIn ? nightsBetween(d.stay.checkIn, d.stay.checkOut) : 0;

  function submit() {
    setServerError(null);
    saved.current = true;
    const fail = (message: string) => {
      saved.current = false;
      setServerError(message);
    };
    start(async () => {
      let receiptPath = existingReceipt;
      if (file) {
        if (file.size > 5 * 1024 * 1024) return fail("Receipt must be 5MB or smaller.");
        const sb = createClient();
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${groupId}/${crypto.randomUUID()}/${safe}`;
        const up = await sb.storage.from("receipts").upload(path, file, { contentType: file.type });
        if (up.error) return fail("Couldn't upload the receipt. Try again.");
        receiptPath = path;
      }
      const res = await saveExpense(groupId, expenseId, effective, receiptPath);
      if (res.error) return fail(res.error);
      router.push(`/groups/${groupId}`);
      router.refresh();
    });
  }

  const saved = useRef(false); // blocks a second submit while the page is navigating away
  const canSave = preview.ok && d.name.trim().length > 0 && !pending;
  /** why the button is disabled, or what is about to be saved */
  const status = !d.name.trim()
    ? "Enter a name for the expense."
    : preview.ok
    ? `${formatPHP(preview.totalCentavos)} · ${Object.keys(preview.splits).length} ${Object.keys(preview.splits).length === 1 ? "person" : "people"}`
    : d.amount.trim()
    ? preview.error
    : "Enter the amount.";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave && !saved.current) submit();
      }}
      className="space-y-6 pb-24"
    >
      {/* Basics */}
      <div className="card space-y-4 p-5">
        <div>
          <label htmlFor="name" className="label">What's the expense?</label>
          <input id="name" className="field" value={d.name} maxLength={120} required placeholder="e.g. Dinner at Jollibee" onChange={(e) => set("name", e.target.value)} />
        </div>
        <div>
          <label htmlFor="amount" className="label">Amount (₱)</label>
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-bold text-charcoal-400" aria-hidden>₱</span>
            <input id="amount" inputMode="decimal" className="field pl-9 text-xl font-bold" value={d.amount} placeholder="0.00" onChange={(e) => set("amount", e.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor="date" className="label">Date</label>
          <input id="date" type="date" className="field" value={d.date} onChange={(e) => set("date", e.target.value)} />
        </div>
        <fieldset>
          <legend className="label">Type</legend>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button type="button" key={c.id} aria-pressed={d.categoryId === c.id} onClick={() => set("categoryId", c.id)} className={`chip ${d.categoryId === c.id ? "chip-on" : "chip-off"}`}>
                <CategoryIcon slug={c.slug} size={18} /> {c.label}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      {/* Split method */}
      <div className="card space-y-4 p-5">
        <div>
          <h2 className="font-display text-lg font-extrabold text-forest">How to split?</h2>
          <div role="radiogroup" aria-label="Split method" className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
            {METHODS.map((m) => (
              <button
                type="button"
                role="radio"
                aria-checked={d.method === m.id}
                key={m.id}
                onClick={() => set("method", m.id)}
                className={`chip shrink-0 ${d.method === m.id ? "chip-on" : "chip-off"}`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <p className="hint">{METHODS.find((m) => m.id === d.method)?.help}</p>
        </div>

        {needsParticipants && (
          <fieldset>
            <div className="mb-2 flex items-center justify-between">
              <legend className="label !mb-0">Who's included?</legend>
              <div className="flex gap-1 text-xs font-bold text-forest">
                <button type="button" className="inline-flex min-h-[44px] items-center rounded-full px-3 hover:bg-forest-50" onClick={() => set("participants", members.map((m) => m.user_id))}>All</button>
                <button type="button" className="inline-flex min-h-[44px] items-center rounded-full px-3 hover:bg-forest-50" onClick={() => set("participants", [])}>None</button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {members.map((m) => {
                const on = d.participants.includes(m.user_id);
                return (
                  <button type="button" key={m.user_id} aria-pressed={on} onClick={() => toggleParticipant(m.user_id)} className={`chip ${on ? "chip-on" : "chip-off"}`}>
                    <Avatar profile={m.profile} size={20} /> {nameOf(m.user_id)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        {/* Per-method inputs */}
        {d.method === "unequal" && (
          <PerPerson ids={d.participants} nameOf={nameOf} values={d.amounts} onChange={(v) => set("amounts", v)} prefix="₱" placeholder="0.00" inputMode="decimal" />
        )}
        {d.method === "percentage" && (
          <PerPerson ids={d.participants} nameOf={nameOf} values={d.percents} onChange={(v) => set("percents", v)} suffix="%" placeholder="0" inputMode="decimal" />
        )}
        {d.method === "shares" && (
          <PerPerson ids={d.participants} nameOf={nameOf} values={d.shares} onChange={(v) => set("shares", v)} suffix="shares" placeholder="1" inputMode="decimal" />
        )}
        {d.method === "custom" && (
          <div>
            <PerPerson ids={d.participants} nameOf={nameOf} values={d.fixed} onChange={(v) => set("fixed", v)} prefix="₱" placeholder="Splits the rest" inputMode="decimal" />
            <p className="hint">Leave blank for anyone who should share whatever is left.</p>
          </div>
        )}

        {d.method === "itemized" && (
          <div className="space-y-3">
            {d.items.map((it, idx) => (
              <div key={idx} className="rounded-2xl border border-ivory-300 bg-white p-3">
                <div className="flex gap-2">
                  <input aria-label={`Item ${idx + 1} name`} className="field" placeholder="Item (e.g. Chickenjoy)" value={it.name} onChange={(e) => set("items", d.items.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))} />
                  <input aria-label={`Item ${idx + 1} amount`} inputMode="decimal" className="field !w-28 shrink-0" placeholder="₱0.00" value={it.amount} onChange={(e) => set("items", d.items.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))} />
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {members.map((m) => {
                    const on = it.assignedTo.includes(m.user_id);
                    return (
                      <button
                        type="button"
                        key={m.user_id}
                        aria-pressed={on}
                        className={`chip text-xs ${on ? "chip-on" : "chip-off"}`}
                        onClick={() =>
                          set("items", d.items.map((x, i) => i === idx ? { ...x, assignedTo: on ? x.assignedTo.filter((u) => u !== m.user_id) : [...x.assignedTo, m.user_id] } : x))
                        }
                      >
                        {nameOf(m.user_id)}
                      </button>
                    );
                  })}
                  {d.items.length > 1 && (
                    <button type="button" className="ml-auto text-xs font-bold text-terracotta-600" onClick={() => set("items", d.items.filter((_, i) => i !== idx))}>
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
            <button type="button" className="btn btn-outline w-full" onClick={() => set("items", [...d.items, { name: "", amount: "", assignedTo: [] }])}>
              + Add item
            </button>
            <div>
              <label htmlFor="extra" className="label">Tax / service charge / tip (₱, optional)</label>
              <input id="extra" inputMode="decimal" className="field" placeholder="Leave blank = total minus items" value={d.extra} onChange={(e) => set("extra", e.target.value)} />
              <p className="hint">Split in proportion to what each person ordered.</p>
            </div>
          </div>
        )}

        {d.method === "accommodation" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="checkin" className="label">Check-in</label>
                <input id="checkin" type="date" className="field" value={d.stay.checkIn} onChange={(e) => set("stay", { ...d.stay, checkIn: e.target.value })} />
              </div>
              <div>
                <label htmlFor="checkout" className="label">Check-out</label>
                <input id="checkout" type="date" className="field" min={d.stay.checkIn} value={d.stay.checkOut} onChange={(e) => set("stay", { ...d.stay, checkOut: e.target.value })} />
              </div>
            </div>
            <p className="text-sm font-semibold text-forest">{nights > 0 ? `${nights} night${nights > 1 ? "s" : ""}` : "Pick valid dates"}</p>

            <fieldset>
              <legend className="label">Who's staying?</legend>
              <div className="flex flex-wrap gap-2">
                {members.map((m) => {
                  const on = d.participants.includes(m.user_id);
                  return (
                    <button type="button" key={m.user_id} aria-pressed={on} onClick={() => toggleParticipant(m.user_id)} className={`chip ${on ? "chip-on" : "chip-off"}`}>
                      <Avatar profile={m.profile} size={20} /> {nameOf(m.user_id)}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {nights > 0 && d.participants.length > 0 && (
              <div className="space-y-2">
                <p className="label !mb-0">Arrival and departure per person</p>
                {d.participants.map((id) => (
                  <div key={id} className="rounded-2xl border border-ivory-300 bg-white p-3">
                    <p className="mb-2 text-sm font-bold">{nameOf(id)}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <input aria-label={`${nameOf(id)} arrival`} type="date" className="field" min={d.stay.checkIn} max={d.stay.checkOut} value={overrides[id]?.arrival || d.stay.checkIn} onChange={(e) => setOverrides({ ...overrides, [id]: { arrival: e.target.value, departure: overrides[id]?.departure || d.stay.checkOut } })} />
                      <input aria-label={`${nameOf(id)} departure`} type="date" className="field" min={d.stay.checkIn} max={d.stay.checkOut} value={overrides[id]?.departure || d.stay.checkOut} onChange={(e) => setOverrides({ ...overrides, [id]: { arrival: overrides[id]?.arrival || d.stay.checkIn, departure: e.target.value } })} />
                    </div>
                    <div className="mt-2">
                      <input aria-label={`${nameOf(id)} fixed contribution`} inputMode="decimal" className="field" placeholder="Fixed amount (₱, optional — e.g. master bedroom)" value={d.stay.fixed[id] ?? ""} onChange={(e) => set("stay", { ...d.stay, fixed: { ...d.stay.fixed, [id]: e.target.value } })} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Who paid? One person, several people, or nobody yet (pending bill) */}
      <PayerCard d={d} set={set} members={members} me={me} nameOf={nameOf} split={split} />

      {/* Live preview: the same breakdown the expense page will show */}
      <div className="banig-light rounded-xl2 border border-forest-200 p-4 sm:p-5" aria-live="polite">
        <h2 className="mb-3 font-display text-lg font-extrabold text-forest">Preview</h2>
        {preview.ok ? (
          <>
            <ExpenseBreakdown
              me={me}
              profileOf={(id) => members.find((m) => m.user_id === id)?.profile}
              expense={{
                status: preview.status,
                amount_centavos: preview.totalCentavos,
                split_method: d.method,
                split_meta: preview.meta,
                payments: preview.payments.map((p) => ({ user_id: p.userId, amount_centavos: p.amountCentavos })),
                splits: Object.entries(preview.splits).map(([user_id, share_centavos]) => ({ user_id, share_centavos, covered_by: preview.coveredBy[user_id] })),
              }}
            />
            {preview.status === "pending" ? (
              <p className="mt-3 rounded-2xl bg-gold-50 p-3 text-sm text-gold-700">
                <strong>Bill not paid yet.</strong> We&apos;ll save the split now. It won&apos;t change anyone&apos;s balance until someone marks it paid.
              </p>
            ) : afterPlan.length > 0 ? (
              <div className="mt-3 rounded-2xl bg-ivory-50 p-3">
                <p className="text-xs font-bold uppercase tracking-wider text-charcoal-400">Who pays whom for this bill</p>
                <ul className="mt-1 space-y-1 text-sm">
                  {afterPlan.map((t) => (
                    <li key={`${t.from}-${t.to}`} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate"><strong>{nameOf(t.from)}</strong> → <strong>{nameOf(t.to)}</strong></span>
                      <span className="shrink-0 font-bold text-terracotta-600">{formatPHP(t.amountCentavos)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-charcoal-400">{d.amount ? preview.error : "Enter an amount to see the split."}</p>
        )}
      </div>

      {/* Notes + receipt */}
      <div className="card space-y-4 p-5">
        <div>
          <label htmlFor="notes" className="label">Notes (optional)</label>
          <textarea id="notes" rows={2} maxLength={1000} className="field" value={d.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>
        <div>
          <label htmlFor="receipt" className="label">Receipt (optional)</label>
          <input id="receipt" type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-forest-50 file:px-4 file:py-2.5 file:font-semibold file:text-forest" />
          {existingReceipt && !file && <p className="hint">A receipt is already attached. Pick a new one to replace it.</p>}
        </div>
      </div>

      {serverError && <Alert tone="error">{serverError}</Alert>}

      <div className="capiz pb-safe fixed inset-x-0 bottom-[68px] z-30 border-t px-4 py-3 md:static md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
        <p className={`mb-2 text-xs font-semibold ${preview.ok && d.name.trim() ? "text-forest" : "text-terracotta-600"}`}>{status}</p>
        <button type="submit" disabled={!canSave} className="btn btn-primary w-full md:w-auto">
          {pending ? "Saving…" : expenseId ? "Save changes" : "Save expense"}
        </button>
      </div>
    </form>
  );
}

function PerPerson({
  ids,
  nameOf,
  values,
  onChange,
  prefix,
  suffix,
  placeholder,
  inputMode,
}: {
  ids: string[];
  nameOf: (id: string) => string;
  values: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
  prefix?: string;
  suffix?: string;
  placeholder?: string;
  inputMode?: "decimal" | "numeric";
}) {
  if (ids.length === 0) return <p className="text-sm text-charcoal-400">Pick who's included first.</p>;
  return (
    <ul className="space-y-2">
      {ids.map((id) => (
        <li key={id} className="flex items-center gap-3">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{nameOf(id)}</span>
          <div className="relative w-40 shrink-0">
            {prefix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-charcoal-400" aria-hidden>{prefix}</span>}
            <input
              aria-label={`Share for ${nameOf(id)}`}
              inputMode={inputMode}
              className={`field ${prefix ? "pl-8" : ""} ${suffix ? "pr-16" : ""}`}
              placeholder={placeholder}
              value={values[id] ?? ""}
              onChange={(e) => onChange({ ...values, [id]: e.target.value })}
            />
            {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-charcoal-400" aria-hidden>{suffix}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}

function PayerCard({
  d,
  set,
  members,
  me,
  nameOf,
  split,
}: {
  d: ExpenseDraft;
  set: <K extends keyof ExpenseDraft>(k: K, v: ExpenseDraft[K]) => void;
  members: Member[];
  me: string;
  nameOf: (id: string) => string;
  split: Record<string, number> | null;
}) {
  const MODES: { id: ExpenseDraft["payerMode"]; label: string }[] = [
    { id: "one", label: "One person paid" },
    { id: "several", label: "Several people paid" },
    { id: "nobody", label: "Not paid yet" },
  ];
  const payerIds = Object.keys(d.payers);
  const total = (() => {
    try {
      return d.amount.trim() ? toCentavos(d.amount) : 0;
    } catch {
      return 0;
    }
  })();
  const paidSoFar = payerIds.reduce((a, id) => {
    try {
      return a + (d.payers[id]?.trim() ? toCentavos(d.payers[id]) : 0);
    } catch {
      return a;
    }
  }, 0);
  const left = total - paidSoFar;
  const realPayers = payerIds.filter((id) => (d.payers[id] ?? "").trim() !== "");
  const coverCandidates = Object.keys(split ?? {}).filter((id) => !realPayers.includes(id));

  function ownShares() {
    if (!split) return;
    set("payers", Object.fromEntries(Object.entries(split).map(([id, c]) => [id, (c / 100).toFixed(2)])));
    set("coveredBy", {});
  }

  return (
    <div className="card space-y-4 p-5">
      <div>
        <h2 className="font-display text-lg font-extrabold text-forest">Who paid?</h2>
        <div role="radiogroup" aria-label="Who paid" className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
          {MODES.map((m) => (
            <button
              type="button"
              role="radio"
              aria-checked={d.payerMode === m.id}
              key={m.id}
              onClick={() => set("payerMode", m.id)}
              className={`chip shrink-0 ${d.payerMode === m.id ? "chip-on" : "chip-off"}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {d.payerMode === "one" && (
        <div>
          <label htmlFor="paidBy" className="label">Paid by</label>
          <select id="paidBy" className="field" value={d.paidBy} onChange={(e) => set("paidBy", e.target.value)}>
            {members.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {displayName(m.profile)}{m.user_id === me ? " (you)" : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      {d.payerMode === "nobody" && (
        <p className="rounded-2xl bg-gold-50 p-3 text-sm text-gold-700">
          <strong>Pending bill.</strong> Use this when the bill is split but nobody has paid it yet. It stays in &quot;Bills to pay&quot; and won&apos;t change anyone&apos;s balance until someone marks it paid.
        </p>
      )}

      {d.payerMode === "several" && (
        <div className="space-y-4">
          <fieldset>
            <legend className="label">Who fronted money?</legend>
            <div className="flex flex-wrap gap-2">
              {members.map((m) => {
                const on = m.user_id in d.payers;
                return (
                  <button
                    type="button"
                    key={m.user_id}
                    aria-pressed={on}
                    className={`chip ${on ? "chip-on" : "chip-off"}`}
                    onClick={() => {
                      const next = { ...d.payers };
                      if (on) delete next[m.user_id];
                      else next[m.user_id] = "";
                      set("payers", next);
                    }}
                  >
                    <Avatar profile={m.profile} size={20} /> {nameOf(m.user_id)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {payerIds.length > 0 && (
            <ul className="space-y-2">
              {payerIds.map((id) => (
                <li key={id} className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{nameOf(id)} paid</span>
                  <div className="relative w-40 shrink-0">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-charcoal-400" aria-hidden>₱</span>
                    <input aria-label={`Amount paid by ${nameOf(id)}`} inputMode="decimal" className="field pl-8" placeholder="0.00" value={d.payers[id] ?? ""} onChange={(e) => set("payers", { ...d.payers, [id]: e.target.value })} />
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className={left === 0 && total > 0 ? "font-bold text-forest" : "text-charcoal-400"}>
              {total === 0 ? "Enter the amount first." : left === 0 ? "✓ Payments match the total" : left > 0 ? `${formatPHP(left)} still to be paid` : `${formatPHP(-left)} over the total`}
            </span>
            <button type="button" className="inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-bold text-forest hover:bg-forest-50" onClick={ownShares}>
              Everyone paid their own share
            </button>
          </div>

          {realPayers.length >= 2 && coverCandidates.length > 0 && (
            <div className="rounded-2xl border border-ivory-300 bg-white p-3">
              <p className="text-sm font-bold text-forest">Who covered for whom? <span className="font-medium text-charcoal-400">(optional)</span></p>
              <p className="hint">Pick which payer agreed to pay for each person. They&apos;ll owe that person directly. Leave on Auto and Taya picks the fewest payments.</p>
              <ul className="mt-3 space-y-2">
                {coverCandidates.map((id) => (
                  <li key={id} className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{nameOf(id)}</span>
                    <select
                      aria-label={`Who covered ${nameOf(id)}`}
                      className="field !min-h-[44px] !w-44 shrink-0 !py-2"
                      value={d.coveredBy[id] ?? ""}
                      onChange={(e) => {
                        const next = { ...d.coveredBy };
                        if (e.target.value) next[id] = e.target.value;
                        else delete next[id];
                        set("coveredBy", next);
                      }}
                    >
                      <option value="">Auto</option>
                      {realPayers.map((pid) => (
                        <option key={pid} value={pid}>{nameOf(pid)}</option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
