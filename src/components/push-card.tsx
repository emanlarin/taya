"use client";

import { useEffect, useState } from "react";
import { Coin } from "@/components/brand";
import { useUi } from "@/components/feedback";
import { disablePush, enablePush, previewPush, pushState, syncPush, type PushState } from "@/lib/push";

/** Re-saves this device's subscription once per visit. Renders nothing. */
export function PushSync() {
  useEffect(() => {
    syncPush().catch(() => {});
  }, []);
  return null;
}

const COPY: Record<Exclude<PushState, "unconfigured">, { title: string; body: string }> = {
  off: { title: "Huwag magpahuli sa ambagan!", body: "Get a notification on this device when there's a new gastos or bayad, even when Taya is closed." },
  on: { title: "Naka-on ang notifications", body: "This device will get Taya's updates." },
  blocked: { title: "Naka-block ang notifications", body: "Allow notifications for this site in your browser or phone settings, then come back." },
  install: { title: "Sa iPhone: i-add muna ang Taya", body: "In Safari, tap Share, then Add to Home Screen. Open Taya from there and turn on notifications." },
  unsupported: { title: "Hindi pa puwede rito", body: "This browser doesn't support push notifications. Your alerts still appear on this page." },
};

export function PushCard() {
  const ui = useUi();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    pushState().then(setState).catch(() => setState("unsupported"));
  }, []);

  // nothing to offer until the app owner has added the push key
  if (!state || state === "unconfigured") return null;

  async function run(action: () => Promise<{ state: PushState; error?: string }>) {
    setBusy(true);
    try {
      const r = await action();
      setState(r.state);
      if (r.error) ui.toast(r.error, "error");
    } catch {
      ui.toast("Couldn't change notifications on this device. Try again.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Push notifications" className="surface-soft anim-pop mb-4 flex items-start gap-3 rounded-2xl border border-forest-200 p-4">
      <Coin size={36} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <h2 className="font-display font-extrabold text-forest">{COPY[state].title}</h2>
        <p className="text-sm text-charcoal-400">{COPY[state].body}</p>
        {state === "off" && (
          <button type="button" className="btn btn-primary mt-3" disabled={busy} onClick={() => run(enablePush)}>
            {busy ? "Sandali lang…" : "I-on ang notifications"}
          </button>
        )}
        {state === "on" && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-outline" onClick={() => previewPush().catch(() => ui.toast("Couldn't show the sample.", "error"))}>
              Show a sample
            </button>
            <button
              type="button"
              className="min-h-[44px] rounded-full px-3 text-sm font-bold text-terracotta-600"
              disabled={busy}
              onClick={() => run(async () => (await disablePush(), { state: "off" as const }))}
            >
              Turn off on this device
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
