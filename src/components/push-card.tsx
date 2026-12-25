"use client";

import { useEffect, useState } from "react";
import { Coin } from "@/components/brand";
import { useUi } from "@/components/feedback";
import { disablePush, enablePush, pushState, syncPush, type PushState } from "@/lib/push";

/** Re-saves this device's subscription once per visit. Renders nothing. */
export function PushSync() {
  useEffect(() => {
    syncPush().catch(() => {});
  }, []);
  return null;
}

// lets the card and the settings row stay in step when either one changes things
const CHANGED = "taya:push";

function usePush() {
  const ui = useUi();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const read = () => pushState().then(setState).catch(() => setState("unsupported"));
    read();
    window.addEventListener(CHANGED, read);
    return () => window.removeEventListener(CHANGED, read);
  }, []);

  async function run(action: () => Promise<{ state: PushState; error?: string }>, done: string) {
    setBusy(true);
    try {
      const r = await action();
      const unchanged = r.state === state;
      setState(r.state);
      if (r.error) ui.toast(r.error, "error");
      else if (!unchanged && r.state !== "blocked") ui.toast(done);
      window.dispatchEvent(new Event(CHANGED));
    } catch {
      ui.toast("Couldn't change notifications on this device. Try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  return { state, busy, run };
}

const COPY: Record<Exclude<PushState, "unconfigured" | "on">, { title: string; body: string }> = {
  off: { title: "Huwag magpahuli sa ambagan!", body: "Get a notification on this device when there's a new gastos or bayad, even when Taya is closed." },
  blocked: { title: "Naka-block ang notifications", body: "Allow notifications for this site in your browser or phone settings, then come back." },
  install: { title: "Sa iPhone: i-add muna ang Taya", body: "In Safari, tap Share, then Add to Home Screen. Open Taya from there and turn on notifications." },
  unsupported: { title: "Hindi pa puwede rito", body: "This browser doesn't support push notifications. Your alerts still appear on this page." },
};

/** The invitation to turn push on. Gone once this device has it. */
export function PushCard() {
  const { state, busy, run } = usePush();

  // nothing to show when it's already on, or until the app owner has added the push key
  if (!state || state === "on" || state === "unconfigured") return null;

  return (
    <section aria-label="Push notifications" className="surface-soft anim-pop mb-4 flex items-start gap-3 rounded-2xl border border-forest-200 p-4">
      <Coin size={36} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <h2 className="font-display font-extrabold text-forest">{COPY[state].title}</h2>
        <p className="text-sm text-charcoal-400">{COPY[state].body}</p>
        {state === "off" && (
          <button
            type="button"
            className="btn btn-primary mt-3"
            disabled={busy}
            onClick={() => run(enablePush, "Naka-on na ang notifications!")}
          >
            {busy ? "Sandali lang…" : "I-on ang notifications"}
          </button>
        )}
      </div>
    </section>
  );
}

/** Lives inside Notification settings, so push can still be turned off on this device. */
export function PushDeviceRow() {
  const { state, busy, run } = usePush();
  if (state !== "on") return null;

  return (
    <div className="flex min-h-[56px] items-center gap-3 border-b border-ivory-300 py-2">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">Push on this device</span>
        <span className="block text-xs text-charcoal-400">On</span>
      </span>
      <button
        type="button"
        className="min-h-[44px] shrink-0 rounded-full px-3 text-sm font-bold text-terracotta-600"
        disabled={busy}
        onClick={() => run(async () => (await disablePush(), { state: "off" as const }), "Push turned off on this device.")}
      >
        Turn off
      </button>
    </div>
  );
}
