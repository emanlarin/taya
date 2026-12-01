"use client";

import { useFormState, useFormStatus } from "react-dom";
import { joinGroup, type ActionState } from "@/app/actions";
import { Alert } from "@/components/ui";

function Btn() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-primary shrink-0" disabled={pending}>
      {pending ? "Please wait…" : "Join"}
    </button>
  );
}

export function JoinForm({ defaultCode = "" }: { defaultCode?: string }) {
  const [state, action] = useFormState<ActionState, FormData>(joinGroup, {});
  return (
    <form action={action} className="mt-3 space-y-3">
      <div className="flex gap-2">
        <label htmlFor="code" className="sr-only">Invite code</label>
        <input id="code" name="code" defaultValue={defaultCode} placeholder="e.g. 7F3A9C21" autoCapitalize="characters" className="field uppercase tracking-widest" required />
        <Btn />
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
    </form>
  );
}
