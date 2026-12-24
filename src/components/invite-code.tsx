"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** "I have an invite code": opens /join/CODE (signed-out visitors are asked to log in first, then return). */
export function InviteCodeEntry() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  if (!open) {
    return <button type="button" className="btn btn-outline w-full" onClick={() => setOpen(true)}>I have an invite code</button>;
  }
  return (
    <form
      className="anim-pop flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) router.push(`/join/${encodeURIComponent(code.trim().toUpperCase())}`);
      }}
    >
      <label htmlFor="invite" className="sr-only">Invite code</label>
      <input id="invite" autoFocus required maxLength={16} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Invite code" autoCapitalize="characters" className="field min-w-0 tracking-widest" />
      <button className="btn btn-primary shrink-0">Join</button>
    </form>
  );
}
