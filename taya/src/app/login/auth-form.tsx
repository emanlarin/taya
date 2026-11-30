"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { signIn, signUp, type ActionState } from "@/app/actions";
import { Alert } from "@/components/ui";

function Submit({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="btn btn-primary w-full">
      {pending ? "Sandali lang…" : children}
    </button>
  );
}

export function AuthForm({ initialMode, next }: { initialMode: "login" | "signup"; next: string }) {
  const [mode, setMode] = useState(initialMode);
  const [loginState, loginAction] = useFormState<ActionState, FormData>(signIn, {});
  const [signupState, signupAction] = useFormState<ActionState, FormData>(signUp, {});
  const state = mode === "login" ? loginState : signupState;

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold text-forest">
        {mode === "login" ? "Kumusta!" : "Sumali sa Taya"}
      </h1>
      <p className="mt-1 text-sm text-charcoal-400">
        {mode === "login" ? "Mag-login para makita ang mga grupo mo." : "Libre. Ilang segundo lang."}
      </p>

      <form action={mode === "login" ? loginAction : signupAction} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        {mode === "signup" && (
          <div>
            <label htmlFor="full_name" className="label">Pangalan</label>
            <input id="full_name" name="full_name" required autoComplete="name" className="field" placeholder="Juan Dela Cruz" />
          </div>
        )}
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" name="email" type="email" required autoComplete="email" className="field" placeholder="juan@email.com" />
        </div>
        <div>
          <label htmlFor="password" className="label">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={mode === "signup" ? 8 : undefined}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            className="field"
          />
          {mode === "signup" && <p className="hint">Hindi bababa sa 8 characters.</p>}
        </div>
        {state.error && <Alert tone="error">{state.error}</Alert>}
        {state.ok && <Alert tone="ok">{state.ok}</Alert>}
        <Submit>{mode === "login" ? "Mag-login" : "Gumawa ng account"}</Submit>
      </form>

      <p className="mt-6 text-center text-sm text-charcoal-400">
        {mode === "login" ? "Wala pang account?" : "May account ka na?"}{" "}
        <button type="button" onClick={() => setMode(mode === "login" ? "signup" : "login")} className="font-bold text-forest underline-offset-2 hover:underline">
          {mode === "login" ? "Mag-sign up" : "Mag-login"}
        </button>
      </p>
    </div>
  );
}
