"use client";

import { useFormState, useFormStatus } from "react-dom";
import { updateProfile, type ActionState } from "@/app/actions";
import { Alert, Avatar } from "@/components/ui";

function Btn() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-primary w-full sm:w-auto" disabled={pending}>
      {pending ? "Sine-save…" : "I-save"}
    </button>
  );
}

export function SettingsForm({
  profile,
}: {
  profile: { id: string; full_name: string; nickname: string | null; avatar_url: string | null; gcash_number: string };
}) {
  const [state, action] = useFormState<ActionState, FormData>(updateProfile, {});
  return (
    <form action={action} className="card space-y-5 p-5 sm:p-6">
      <div className="flex items-center gap-4">
        <Avatar profile={profile} size={72} />
        <div className="min-w-0">
          <label htmlFor="avatar" className="label">Larawan</label>
          <input id="avatar" name="avatar" type="file" accept="image/*" className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-forest-50 file:px-4 file:py-2.5 file:font-semibold file:text-forest" />
        </div>
      </div>
      <div>
        <label htmlFor="full_name" className="label">Buong pangalan</label>
        <input id="full_name" name="full_name" required defaultValue={profile.full_name} className="field" />
      </div>
      <div>
        <label htmlFor="nickname" className="label">Palayaw (ito ang makikita ng grupo)</label>
        <input id="nickname" name="nickname" maxLength={30} defaultValue={profile.nickname ?? ""} className="field" />
      </div>
      <div>
        <label htmlFor="gcash" className="label">GCash number (optional)</label>
        <input id="gcash" name="gcash_number" inputMode="tel" defaultValue={profile.gcash_number} className="field" placeholder="09XX XXX XXXX" />
        <p className="hint">Para sa susunod na bersyon: mas mabilis na bayaran. Hindi ito makikita ng iba ngayon.</p>
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="ok">{state.ok}</Alert>}
      <Btn />
    </form>
  );
}
