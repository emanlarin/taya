"use client";

import { useState } from "react";
import { signOut } from "@/app/actions";
import { disablePush } from "@/lib/push";

/** Logging out also stops this device's push notifications, so the next person doesn't get yours. */
export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <form
      action={async () => {
        setBusy(true);
        // never let a slow push service keep someone signed in
        await Promise.race([disablePush().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
        await signOut();
      }}
      className="mt-6"
    >
      <button className="btn btn-danger w-full" disabled={busy}>Log out</button>
    </form>
  );
}
