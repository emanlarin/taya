"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fireConfetti, type ConfettiKind } from "@/lib/confetti";
import { Icon } from "@/components/icons";

type Tone = "success" | "error" | "info";
interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
}
export interface ConfirmOptions {
  title: string;
  body?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface Ui {
  toast: (message: string, tone?: Tone) => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  confetti: (kind?: ConfettiKind) => void;
}

const Ctx = createContext<Ui | null>(null);

export function useUi(): Ui {
  const v = useContext(Ctx);
  if (!v) throw new Error("useUi must be used inside <UiProvider>");
  return v;
}

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [dialog, setDialog] = useState<{ opts: ConfirmOptions; resolve: (v: boolean) => void } | null>(null);
  const nextId = useRef(1);

  const toast = useCallback((message: string, tone: Tone = "success") => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6000 : 4000);
  }, []);

  const confirm = useCallback(
    (opts: ConfirmOptions) => new Promise<boolean>((resolve) => setDialog({ opts, resolve })),
    []
  );

  const confetti = useCallback((kind: ConfettiKind = "paid") => fireConfetti(kind), []);

  const value = useMemo(() => ({ toast, confirm, confetti }), [toast, confirm, confetti]);

  function close(result: boolean) {
    dialog?.resolve(result);
    setDialog(null);
  }

  return (
    <Ctx.Provider value={value}>
      {children}

      {/* Toasts (top, so they never hide behind the mobile tab bar / sticky save bar) */}
      <div className="pointer-events-none fixed inset-x-0 top-16 z-[60] flex flex-col items-center gap-2 px-4 md:top-6" aria-live="polite" role="status">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`anim-pop pointer-events-auto flex max-w-sm items-start gap-2 rounded-2xl px-4 py-3 text-sm font-semibold shadow-lift ${
              t.tone === "error"
                ? "bg-terracotta-600 text-ivory"
                : t.tone === "info"
                ? "bg-charcoal text-ivory"
                : "bg-forest text-ivory"
            }`}
          >
            <Icon name={t.tone === "error" ? "alert" : t.tone === "info" ? "info" : "check-circle"} size={20} />
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {dialog && <ConfirmDialog opts={dialog.opts} onClose={close} />}
    </Ctx.Provider>
  );
}

function ConfirmDialog({ opts, onClose }: { opts: ConfirmOptions; onClose: (v: boolean) => void }) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const previous = useRef<Element | null>(null);

  useEffect(() => {
    previous.current = document.activeElement;
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(false);
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      (previous.current as HTMLElement | null)?.focus?.();
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-charcoal/45 p-4 sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose(false)}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="dlg-title" className="anim-pop card w-full max-w-sm p-6">
        <h2 id="dlg-title" className="font-display text-xl font-extrabold text-forest">{opts.title}</h2>
        {opts.body && <p className="mt-2 whitespace-pre-line text-sm text-charcoal-400">{opts.body}</p>}
        <div className="mt-6 flex gap-2">
          <button className="btn btn-outline flex-1" onClick={() => onClose(false)}>
            {opts.cancelLabel ?? "Cancel"}
          </button>
          <button ref={confirmRef} className={`btn flex-1 ${opts.danger ? "btn-accent" : "btn-primary"}`} onClick={() => onClose(true)}>
            {opts.confirmLabel ?? "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}
