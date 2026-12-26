"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { createGroup, type ActionState } from "@/app/actions";
import { Alert } from "@/components/ui";
import type { Category } from "@/lib/types";
import { CategoryIcon } from "@/components/icons";

function Btn() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-primary w-full sm:w-auto sm:self-start" disabled={pending}>
      {pending ? "Creating…" : "Create a group"}
    </button>
  );
}

export function NewGroupForm({ categories }: { categories: Category[] }) {
  const [state, action] = useFormState<ActionState, FormData>(createGroup, {});
  const [cat, setCat] = useState<number | null>(categories[0]?.id ?? null);

  return (
    <form action={action} className="card flex flex-col gap-5 p-5 sm:p-6">
      <div>
        <label htmlFor="name" className="label">Group name</label>
        <input id="name" name="name" required maxLength={80} className="field" placeholder="e.g. Baguio Trip 2026" />
      </div>
      <div>
        <label htmlFor="description" className="label">Description (optional)</label>
        <textarea id="description" name="description" maxLength={500} rows={2} className="field" placeholder="e.g. Barkada Christmas getaway" />
      </div>
      <fieldset>
        <legend className="label">Type</legend>
        <input type="hidden" name="category_id" value={cat ?? ""} />
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <button
              type="button"
              key={c.id}
              aria-pressed={cat === c.id}
              onClick={() => setCat(c.id)}
              className={`chip ${cat === c.id ? "chip-on" : "chip-off"}`}
            >
              <CategoryIcon slug={c.slug} size={18} /> {c.label}
            </button>
          ))}
        </div>
      </fieldset>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Btn />
    </form>
  );
}
