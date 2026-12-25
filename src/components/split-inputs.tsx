"use client";

/** Split inputs shared by the full expense form and quick add. */
import type { ExpenseDraft } from "@/lib/expense-draft";
import type { Member } from "@/lib/types";

export function ItemsEditor({
  items,
  extra,
  members,
  nameOf,
  onItems,
  onExtra,
}: {
  items: ExpenseDraft["items"];
  extra: string;
  members: Member[];
  nameOf: (id: string) => string;
  onItems: (v: ExpenseDraft["items"]) => void;
  onExtra: (v: string) => void;
}) {
  return (
    <div className="space-y-3">
            {items.map((it, idx) => (
              <div key={idx} className="rounded-2xl border border-ivory-300 bg-white p-3">
                <div className="flex gap-2">
                  <input aria-label={`Item ${idx + 1} name`} className="field" placeholder="Item (e.g. Chickenjoy)" value={it.name} onChange={(e) => onItems(items.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)))} />
                  <input aria-label={`Item ${idx + 1} amount`} inputMode="decimal" className="field !w-28 shrink-0" placeholder="₱0.00" value={it.amount} onChange={(e) => onItems(items.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))} />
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
                          onItems(items.map((x, i) => i === idx ? { ...x, assignedTo: on ? x.assignedTo.filter((u) => u !== m.user_id) : [...x.assignedTo, m.user_id] } : x))
                        }
                      >
                        {nameOf(m.user_id)}
                      </button>
                    );
                  })}
                  {items.length > 1 && (
                    <button type="button" className="ml-auto text-xs font-bold text-terracotta-600" onClick={() => onItems(items.filter((_, i) => i !== idx))}>
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}
            <button type="button" className="btn btn-outline w-full" onClick={() => onItems([...items, { name: "", amount: "", assignedTo: [] }])}>
              + Add item
            </button>
            <div>
              <label htmlFor="extra" className="label">Tax / service charge / tip (₱, optional)</label>
              <input id="extra" inputMode="decimal" className="field" placeholder="Leave blank = total minus items" value={extra} onChange={(e) => onExtra(e.target.value)} />
              <p className="hint">Split in proportion to what each person ordered.</p>
            </div>
          </div>
  );
}

export function PerPerson({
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
