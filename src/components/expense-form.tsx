"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveExpense } from "@/app/actions";
import { createClient } from "@/lib/supabase/client";
import { draftToSplit, type DraftMethod, type ExpenseDraft } from "@/lib/expense-draft";
import { formatPHP, nightsBetween, SplitError } from "@/lib/engine";
import { Alert, Avatar, Money } from "@/components/ui";
import { displayName, type Category, type Member } from "@/lib/types";

const METHODS: { id: DraftMethod; label: string; help: string }[] = [
  { id: "equal", label: "Pantay", help: "Hahatiin nang pantay sa mga kasali." },
  { id: "unequal", label: "Hindi pantay", help: "Ilagay ang eksaktong halaga ng bawat isa. Dapat tumugma sa total." },
  { id: "percentage", label: "Porsyento", help: "Ilagay ang % ng bawat isa. Dapat 100% ang kabuuan." },
  { id: "shares", label: "Shares", help: "Hal. 2 shares ang may-ari ng sasakyan, 1 ang iba." },
  { id: "itemized", label: "Per item", help: "I-assign ang bawat item sa resibo. Hahatiin ang tax/service ayon sa kinain." },
  { id: "custom", label: "Custom", help: "May ilang nakatakda ang halaga; ang natitira ay hahatiin nang pantay sa iba." },
  { id: "accommodation", label: "Per gabi", help: "Para sa Airbnb/hotel: ayon sa bilang ng gabing nanatili ang bawat isa." },
];

interface Props {
  groupId: string;
  expenseId: string | null;
  members: Member[];
  categories: Category[];
  me: string;
  initial: ExpenseDraft;
  existingReceipt: string | null;
}

export function ExpenseForm({ groupId, expenseId, members, categories, me, initial, existingReceipt }: Props) {
  const router = useRouter();
  const [d, setD] = useState<ExpenseDraft>(initial);
  const [overrides, setOverrides] = useState<Record<string, { arrival: string; departure: string }>>(
    Object.fromEntries(initial.stay.stays.map((s) => [s.userId, { arrival: s.arrival, departure: s.departure }]))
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
      const r = draftToSplit(effective);
      return { ok: true as const, ...r };
    } catch (e) {
      return { ok: false as const, error: e instanceof SplitError ? e.message : "Hindi makalkula ang hatian." };
    }
  }, [effective]);

  const toggleParticipant = (id: string) =>
    set("participants", d.participants.includes(id) ? d.participants.filter((x) => x !== id) : [...d.participants, id]);

  const needsParticipants = d.method !== "itemized";
  const nights =
    d.method === "accommodation" && d.stay.checkOut > d.stay.checkIn ? nightsBetween(d.stay.checkIn, d.stay.checkOut) : 0;

  function submit() {
    setServerError(null);
    start(async () => {
      let receiptPath = existingReceipt;
      if (file) {
        if (file.size > 5 * 1024 * 1024) return setServerError("Hanggang 5MB lang ang resibo.");
        const sb = createClient();
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${groupId}/${crypto.randomUUID()}/${safe}`;
        const up = await sb.storage.from("receipts").upload(path, file, { contentType: file.type });
        if (up.error) return setServerError("Hindi na-upload ang resibo. Subukan ulit.");
        receiptPath = path;
      }
      const res = await saveExpense(groupId, expenseId, effective, receiptPath);
      if (res.error) return setServerError(res.error);
      router.push(`/groups/${groupId}`);
      router.refresh();
    });
  }

  const canSave = preview.ok && d.name.trim().length > 0 && !pending;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) submit();
      }}
      className="space-y-6 pb-24"
    >
      {/* Basics */}
      <div className="card space-y-4 p-5">
        <div>
          <label htmlFor="name" className="label">Ano ang gastos?</label>
          <input id="name" className="field" value={d.name} maxLength={120} required placeholder="Hal. Dinner sa Jollibee" onChange={(e) => set("name", e.target.value)} />
        </div>
        <div>
          <label htmlFor="amount" className="label">Halaga (₱)</label>
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-bold text-charcoal-400" aria-hidden>₱</span>
            <input id="amount" inputMode="decimal" className="field pl-9 text-xl font-bold" value={d.amount} placeholder="0.00" onChange={(e) => set("amount", e.target.value)} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="date" className="label">Petsa</label>
            <input id="date" type="date" className="field" value={d.date} onChange={(e) => set("date", e.target.value)} />
          </div>
          <div>
            <label htmlFor="paidBy" className="label">Sino ang nagbayad?</label>
            <select id="paidBy" className="field" value={d.paidBy} onChange={(e) => set("paidBy", e.target.value)}>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {displayName(m.profile)}{m.user_id === me ? " (ikaw)" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>
        <fieldset>
          <legend className="label">Uri</legend>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button type="button" key={c.id} aria-pressed={d.categoryId === c.id} onClick={() => set("categoryId", c.id)} className={`chip ${d.categoryId === c.id ? "chip-on" : "chip-off"}`}>
                <span aria-hidden>{c.emoji}</span> {c.label}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      {/* Split method */}
      <div className="card space-y-4 p-5">
        <div>
          <h2 className="font-display text-lg font-extrabold text-forest">Paano hahatiin?</h2>
          <div role="radiogroup" aria-label="Paraan ng paghahati" className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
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
              <legend className="label !mb-0">Sino ang kasali?</legend>
              <div className="flex gap-1 text-xs font-bold text-forest">
                <button type="button" className="rounded-full px-2 py-1 hover:bg-forest-50" onClick={() => set("participants", members.map((m) => m.user_id))}>Lahat</button>
                <button type="button" className="rounded-full px-2 py-1 hover:bg-forest-50" onClick={() => set("participants", [])}>Wala</button>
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
            <PerPerson ids={d.participants} nameOf={nameOf} values={d.fixed} onChange={(v) => set("fixed", v)} prefix="₱" placeholder="Hati sa natira" inputMode="decimal" />
            <p className="hint">Iwanang blangko ang halaga ng sinumang kasali para hahatiin ang natira.</p>
          </div>
        )}

        {d.method === "itemized" && (
          <div className="space-y-3">
            {d.items.map((it, idx) => (
              <div key={idx} className="rounded-2xl border border-ivory-300 bg-white p-3">
                <div className="flex gap-2">
                  <input aria-label={`Pangalan ng item ${idx + 1}`} className="field" placeholder="Item (hal. Chickenjoy)" value={it.name} onChange={(e) => set("items", d.items.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))} />
                  <input aria-label={`Halaga ng item ${idx + 1}`} inputMode="decimal" className="field !w-28 shrink-0" placeholder="₱0.00" value={it.amount} onChange={(e) => set("items", d.items.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))} />
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {members.map((m) => {
                    const on = it.assignedTo.includes(m.user_id);
                    return (
                      <button
                        type="button"
                        key={m.user_id}
                        aria-pressed={on}
                        className={`chip !min-h-[32px] !py-1 text-xs ${on ? "chip-on" : "chip-off"}`}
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
                      Alisin
                    </button>
                  )}
                </div>
              </div>
            ))}
            <button type="button" className="btn btn-outline w-full" onClick={() => set("items", [...d.items, { name: "", amount: "", assignedTo: [] }])}>
              + Dagdag na item
            </button>
            <div>
              <label htmlFor="extra" className="label">Tax / service charge / tip (₱, optional)</label>
              <input id="extra" inputMode="decimal" className="field" placeholder="Blangko = total minus items" value={d.extra} onChange={(e) => set("extra", e.target.value)} />
              <p className="hint">Hahatiin ayon sa halaga ng kinain ng bawat isa.</p>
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
            <p className="text-sm font-semibold text-forest">{nights > 0 ? `${nights} gabi` : "Piliin ang tamang petsa"}</p>

            <fieldset>
              <legend className="label">Sino ang tutuloy?</legend>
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
                <p className="label !mb-0">Dating at alis ng bawat isa</p>
                {d.participants.map((id) => (
                  <div key={id} className="rounded-2xl border border-ivory-300 bg-white p-3">
                    <p className="mb-2 text-sm font-bold">{nameOf(id)}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <input aria-label={`Dating ni ${nameOf(id)}`} type="date" className="field" min={d.stay.checkIn} max={d.stay.checkOut} value={overrides[id]?.arrival || d.stay.checkIn} onChange={(e) => setOverrides({ ...overrides, [id]: { arrival: e.target.value, departure: overrides[id]?.departure || d.stay.checkOut } })} />
                      <input aria-label={`Alis ni ${nameOf(id)}`} type="date" className="field" min={d.stay.checkIn} max={d.stay.checkOut} value={overrides[id]?.departure || d.stay.checkOut} onChange={(e) => setOverrides({ ...overrides, [id]: { arrival: overrides[id]?.arrival || d.stay.checkIn, departure: e.target.value } })} />
                    </div>
                    <div className="mt-2">
                      <input aria-label={`Nakatakdang kontribusyon ni ${nameOf(id)}`} inputMode="decimal" className="field" placeholder="Nakatakdang bayad (₱, optional — hal. master bedroom)" value={d.stay.fixed[id] ?? ""} onChange={(e) => set("stay", { ...d.stay, fixed: { ...d.stay.fixed, [id]: e.target.value } })} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Live preview */}
      <div className="banig-light rounded-xl2 border border-forest-200 p-5" aria-live="polite">
        <h2 className="font-display text-lg font-extrabold text-forest">Bahagi ng bawat isa</h2>
        {preview.ok ? (
          <>
            <ul className="mt-3 divide-y divide-ivory-300 rounded-2xl bg-ivory-50">
              {Object.entries(preview.splits).map(([id, c]) => (
                <li key={id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar profile={members.find((m) => m.user_id === id)?.profile} size={28} />
                  <span className="flex-1 text-sm font-semibold">{nameOf(id)}</span>
                  <Money centavos={c} className="font-bold" />
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-charcoal-400">Kabuuan: <strong>{formatPHP(preview.totalCentavos)}</strong> ✓ tugma sa total</p>
          </>
        ) : (
          <p className="mt-2 text-sm text-charcoal-400">{d.amount ? preview.error : "Ilagay ang halaga para makita ang hatian."}</p>
        )}
      </div>

      {/* Notes + receipt */}
      <div className="card space-y-4 p-5">
        <div>
          <label htmlFor="notes" className="label">Tala (optional)</label>
          <textarea id="notes" rows={2} maxLength={1000} className="field" value={d.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>
        <div>
          <label htmlFor="receipt" className="label">Resibo (optional)</label>
          <input id="receipt" type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-forest-50 file:px-4 file:py-2.5 file:font-semibold file:text-forest" />
          {existingReceipt && !file && <p className="hint">May naka-attach nang resibo. Pumili ng bago para palitan.</p>}
        </div>
      </div>

      {serverError && <Alert tone="error">{serverError}</Alert>}

      <div className="capiz pb-safe fixed inset-x-0 bottom-[68px] z-30 border-t px-4 py-3 md:static md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
        <button type="submit" disabled={!canSave} className="btn btn-primary w-full md:w-auto">
          {pending ? "Sine-save…" : expenseId ? "I-save ang pagbabago" : "I-save ang gastos"}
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
  if (ids.length === 0) return <p className="text-sm text-charcoal-400">Pumili muna ng kasali.</p>;
  return (
    <ul className="space-y-2">
      {ids.map((id) => (
        <li key={id} className="flex items-center gap-3">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{nameOf(id)}</span>
          <div className="relative w-40 shrink-0">
            {prefix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-charcoal-400" aria-hidden>{prefix}</span>}
            <input
              aria-label={`Bahagi ni ${nameOf(id)}`}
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
