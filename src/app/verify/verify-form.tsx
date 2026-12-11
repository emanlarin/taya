"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { resendEmailCode, verifyEmailCode, type ActionState } from "@/app/actions";
import { Alert } from "@/components/ui";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="btn btn-primary w-full">
      {pending ? "Checking…" : "Verify"}
    </button>
  );
}

const COOLDOWN = 60;

export function VerifyForm({ email, next }: { email: string; next: string }) {
  const [state, action] = useFormState<ActionState, FormData>(verifyEmailCode, {});
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(COOLDOWN); // the first email was just sent
  const [msg, setMsg] = useState<ActionState>({});
  const [sending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  function onChange(v: string) {
    const digits = v.replace(/\D/g, "").slice(0, 8);
    setCode(digits);
    if (digits.length === 6) setTimeout(() => form.current?.requestSubmit(), 120); // default code length
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold text-forest">Check your email</h1>
      <p className="mt-2 text-sm text-charcoal-400">
        We sent a 6-digit code to <strong className="break-all text-charcoal">{email}</strong>. Enter it below to verify your account.
      </p>

      <form ref={form} action={action} className="mt-6 space-y-4">
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="next" value={next} />
        <div>
          <label htmlFor="code" className="label">Verification code</label>
          <input
            id="code"
            name="code"
            value={code}
            onChange={(e) => onChange(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6,8}"
            maxLength={8}
            autoFocus
            required
            placeholder="······"
            className="field text-center font-display text-3xl font-extrabold tracking-[0.5em]"
            aria-describedby="code-hint"
          />
          <p id="code-hint" className="hint">The code expires after a while. Not in your inbox? Check spam.</p>
        </div>
        {state.error && <Alert tone="error">{state.error}</Alert>}
        {msg.error && <Alert tone="error">{msg.error}</Alert>}
        {msg.ok && <Alert tone="ok">{msg.ok}</Alert>}
        <Submit />
      </form>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-sm">
        <button
          type="button"
          disabled={wait > 0 || sending}
          className="inline-flex min-h-[44px] items-center font-bold text-forest underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:no-underline disabled:opacity-50"
          onClick={() =>
            start(async () => {
              const r = await resendEmailCode(email);
              setMsg(r);
              if (r.ok) setWait(COOLDOWN);
            })
          }
        >
          {sending ? "Sending…" : wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
        </button>
        <Link href="/login?mode=signup" className="inline-flex min-h-[44px] items-center text-charcoal-400 underline-offset-2 hover:underline">
          Wrong email?
        </Link>
      </div>
    </div>
  );
}
