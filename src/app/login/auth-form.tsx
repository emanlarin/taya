"use client";

import { useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { signIn, signUp, type ActionState } from "@/app/actions";
import { Alert } from "@/components/ui";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";

function Submit({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="btn btn-primary w-full">
      {pending ? "Please wait…" : children}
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
        {mode === "login" ? "Welcome back!" : "Join Taya"}
      </h1>
      <p className="mt-1 text-sm text-charcoal-400">
        {mode === "login" ? "Log in to see your groups." : "Free. Takes a few seconds."}
      </p>

      <form action={mode === "login" ? loginAction : signupAction} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next} />
        {mode === "signup" && (
          <div>
            <label htmlFor="full_name" className="label">Name</label>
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
            minLength={mode === "signup" ? MIN_PASSWORD_LENGTH : undefined}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            className="field"
          />
          {mode === "signup" && <p className="hint">At least {MIN_PASSWORD_LENGTH} characters. A few unrelated words works well.</p>}
        </div>
        {state.error && <Alert tone="error">{state.error}</Alert>}
        {state.ok && <Alert tone="ok">{state.ok}</Alert>}
        <Submit>{mode === "login" ? "Log in" : "Create account"}</Submit>
      </form>

      <p className="mt-6 text-center text-sm text-charcoal-400">
        {mode === "login" ? "No account yet?" : "Already have an account?"}{" "}
        <button type="button" onClick={() => setMode(mode === "login" ? "signup" : "login")} className="font-bold text-forest underline-offset-2 hover:underline">
          {mode === "login" ? "Sign up" : "Log in"}
        </button>
      </p>
    </div>
  );
}
