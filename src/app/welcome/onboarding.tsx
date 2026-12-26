"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { computeSplit, formatPHP } from "@/lib/engine";
import { Art, HatiCoin } from "@/components/brand";
import { InviteCodeEntry } from "@/components/invite-code";
import { Logo } from "@/components/ui";
import { Icon } from "@/components/icons";

const TITLES = ["Sino ang taya?", "Start with a group", "Add an expense, split it", "Settle up, both sides agree"];

export function Onboarding({ signedIn }: { signedIn: boolean }) {
  const [step, setStep] = useState(0);
  const touch = useRef<number | null>(null);
  const last = TITLES.length - 1;
  const go = (n: number) => setStep(Math.max(0, Math.min(last, n)));

  return (
    <div className="flex min-h-[100dvh] flex-col bg-ivory">
      <header className="mx-auto flex w-full max-w-md items-center justify-between px-5 pt-4">
        <Logo />
        {step < last && (
          <Link href={signedIn ? "/dashboard" : "/login?mode=signup"} className="btn btn-ghost">Skip</Link>
        )}
      </header>

      <main
        className="mx-auto flex w-full max-w-md flex-1 flex-col px-5"
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          const dx = e.changedTouches[0].clientX - (touch.current ?? e.changedTouches[0].clientX);
          if (Math.abs(dx) > 60) go(step + (dx < 0 ? 1 : -1));
        }}
      >
        {/* key: each screen slides in when you move to it */}
        <section key={step} className="anim-slide flex flex-1 flex-col justify-center py-4" aria-live="polite">
          {step === 0 && (
            <div className="surface-brand mb-6 rounded-xl3 px-6 py-6 text-gold-300">
              <Art name="flip" className="mx-auto w-full max-w-[17rem]" />
            </div>
          )}
          {step === 1 && <Art name="group" className="mx-auto mb-4 w-56 text-forest" />}
          <h1 className={`text-balance font-display font-extrabold tracking-tight text-forest ${step === 0 ? "text-4xl sm:text-5xl" : "text-3xl"}`}>{TITLES[step]}</h1>
          {step === 0 && (
            <p className="mt-3 text-base text-charcoal-500">
              Who&apos;s covering this one? Taya keeps track when your barkada, family, or officemates pay for each other, so nobody has to remember or guess.
            </p>
          )}
          {step === 1 && (
            <>
              <p className="mt-3 text-charcoal-500">One group for the trip, the house, or the Friday dinners. Make one and share its link, or join a friend&apos;s with their code.</p>
              <ul className="mt-5 space-y-3 text-sm">
                <li className="card flex items-center gap-3 p-4"><Badge icon="group" /> <span><strong>Create a group</strong>, then send the invite link</span></li>
                <li className="card flex items-center gap-3 p-4"><Badge icon="ticket" /> <span><strong>Join a group</strong> with an invite code</span></li>
              </ul>
            </>
          )}
          {step === 2 && <SplitDemo />}
          {step === 3 && <SettleDemo />}
        </section>

        <footer className="pb-safe pb-5">
          <div className="mb-4 flex justify-center gap-1" role="group" aria-label="Screens">
            {TITLES.map((t, i) => (
              <button key={t} type="button" onClick={() => go(i)} aria-label={t} aria-current={i === step ? "step" : undefined} className="flex h-8 w-8 items-center justify-center">
                <span className={`h-2 rounded-full transition-all duration-300 ${i === step ? "w-6 bg-forest" : "w-2 bg-charcoal-200"}`} />
              </button>
            ))}
          </div>

          {step < last ? (
            <div className="flex gap-2">
              {step > 0 && <button type="button" className="btn btn-outline" onClick={() => go(step - 1)}>Back</button>}
              <button type="button" className="btn btn-primary flex-1" onClick={() => go(step + 1)}>{step === 0 ? "Show me how" : "Next"}</button>
            </div>
          ) : signedIn ? (
            <div className="space-y-2">
              <Link href="/groups/new" className="btn btn-primary w-full">Create a group</Link>
              <InviteCodeEntry />
              <Link href="/dashboard" className="btn btn-ghost w-full">Go to my dashboard</Link>
            </div>
          ) : (
            <div className="space-y-2">
              <Link href="/login?mode=signup" className="btn btn-primary w-full">Create a free account</Link>
              <InviteCodeEntry />
              <Link href="/login" className="btn btn-ghost w-full">I already have an account</Link>
            </div>
          )}
        </footer>
      </main>
    </div>
  );
}

const Badge = ({ icon }: { icon: string }) => (
  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-forest-50 text-forest"><Icon name={icon} /></span>
);

const FRIENDS = ["You", "Ana", "Ben", "Carlo"];
const EXAMPLE = 120_000; // ₱1,200

/** Practice split using the real split engine. Nothing is saved. */
function SplitDemo() {
  const [inside, setInside] = useState(FRIENDS);
  const shares = computeSplit({ method: "equal", totalCentavos: EXAMPLE, participants: inside });
  return (
    <>
      <p className="mt-3 text-charcoal-500">Example: you paid {formatPHP(EXAMPLE)} for dinner. Tap to leave someone out.</p>
      <HatiCoin key={inside.length} parts={inside.length} size={132} className="anim-pop mx-auto my-3" />
      <ul className="card divide-y divide-ivory-300">
        {FRIENDS.map((f) => {
          const on = inside.includes(f);
          return (
            <li key={f}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => setInside((v) => (on ? (v.length > 1 ? v.filter((x) => x !== f) : v) : [...v, f]))}
                className="flex min-h-[48px] w-full items-center gap-3 px-4 py-2 text-left text-sm active:bg-forest-50"
              >
                <span className={`flex h-6 w-6 items-center justify-center rounded-full border ${on ? "border-forest bg-forest text-ivory" : "border-charcoal-200"}`}>{on && <Icon name="check" size={14} />}</span>
                <span className="flex-1 font-semibold">{f}</span>
                <span className={`font-bold tabular-nums ${on ? "" : "text-charcoal-300"}`}>{formatPHP(on ? shares[f] : 0)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="hint">Also split by amount, percentage, shares, receipt items, or nights stayed.</p>
    </>
  );
}

/** Practice settlement: a payment only counts once the receiver confirms it. */
function SettleDemo() {
  const [state, setState] = useState<"unpaid" | "waiting" | "paid">("unpaid");
  return (
    <>
      <p className="mt-3 text-charcoal-500">Example: Ana owes you. She marks it as sent, you confirm you got it. Only then does the balance change.</p>
      <Art name="settle" className="mx-auto my-4 w-56 text-forest" />
      <div className="card p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold">Ana pays you</span>
          <span className={`font-display text-xl font-extrabold tabular-nums ${state === "paid" ? "text-forest" : "text-terracotta-600"}`}>{formatPHP(30_000)}</span>
        </div>
        <div key={state} className="anim-pop mt-3">
          {state === "unpaid" && <button type="button" className="btn btn-outline w-full" onClick={() => setState("waiting")}>As Ana: mark as sent</button>}
          {state === "waiting" && <button type="button" className="btn btn-accent w-full" onClick={() => setState("paid")}>As you: confirm it arrived</button>}
          {state === "paid" && (
            <p className="flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-forest-50 text-sm font-bold text-forest">
              <Icon name="check-circle" size={18} /> Settled. Walang utang!
              <button type="button" className="ml-2 min-h-[44px] underline" onClick={() => setState("unpaid")}>Replay</button>
            </p>
          )}
        </div>
      </div>
    </>
  );
}
