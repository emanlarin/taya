"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { applyTheme, readTheme, saveTheme, type ThemePref } from "@/lib/theme";

/** Line icons that take the current text colour, matching the nav icons. */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      {children}
    </svg>
  );
}

const OPTIONS: { id: ThemePref; label: string; icon: ReactNode }[] = [
  { id: "system", label: "System", icon: <Icon><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></Icon> },
  { id: "light", label: "Light", icon: <Icon><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></Icon> },
  { id: "dark", label: "Dark", icon: <Icon><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" /></Icon> },
];

function useTheme() {
  const [pref, setPref] = useState<ThemePref>("system");
  useEffect(() => {
    setPref(readTheme());
    // follow the OS while on "System"
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => readTheme() === "system" && applyTheme("system");
    mq.addEventListener("change", on);
    // keep other tabs in sync
    const st = (e: StorageEvent) => { if (e.key === "taya-theme") { const v = readTheme(); setPref(v); applyTheme(v); } };
    addEventListener("storage", st);
    return () => { mq.removeEventListener("change", on); removeEventListener("storage", st); };
  }, []);
  const choose = (p: ThemePref) => { setPref(p); saveTheme(p); };
  return [pref, choose] as const;
}

/** Full-width segmented control (Settings). */
export function ThemeSegmented() {
  const [pref, choose] = useTheme();
  const idx = OPTIONS.findIndex((o) => o.id === pref);
  return (
    <div role="radiogroup" aria-label="Appearance" className="relative grid grid-cols-3 rounded-full bg-ivory-200 p-1">
      <span aria-hidden className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-full bg-ivory-50 shadow-card transition-transform dark:bg-ivory-300 duration-300 ease-out" style={{ transform: `translateX(${Math.max(idx, 0) * 100}%)` }} />
      {OPTIONS.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={pref === o.id} onClick={() => choose(o.id)}
          className={`relative z-10 flex min-h-[44px] items-center justify-center gap-1.5 rounded-full text-sm font-bold transition-colors ${pref === o.id ? "text-forest" : "text-charcoal-400"}`}>
          {o.icon} {o.label}
        </button>
      ))}
    </div>
  );
}

/** Small button that slides open a menu (header / sidebar). Pure CSS transitions, so it can be interrupted mid-way. */
export function ThemeMenu({ align = "right" }: { align?: "left" | "right" }) {
  const [pref, choose] = useTheme();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("pointerdown", away); addEventListener("keydown", esc);
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", esc); };
  }, [open]);
  const current = OPTIONS.find((o) => o.id === pref)!;
  return (
    <div ref={box} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`Appearance: ${current.label}`} onClick={() => setOpen((v) => !v)}
        className="flex h-11 w-11 items-center justify-center rounded-full text-charcoal-500 transition hover:bg-forest-50 hover:text-forest active:scale-95">
        {current.icon}
      </button>
      <div role="menu" aria-hidden={!open}
        className={`absolute z-50 mt-1 w-44 origin-top rounded-2xl border border-ivory-300 bg-ivory-50 p-1.5 shadow-lift transition duration-200 ease-out ${align === "right" ? "right-0" : "left-0"} ${open ? "translate-y-0 scale-100 opacity-100" : "pointer-events-none -translate-y-2 scale-95 opacity-0"}`}>
        {OPTIONS.map((o) => (
          <button key={o.id} role="menuitemradio" aria-checked={pref === o.id} tabIndex={open ? 0 : -1} onClick={() => { choose(o.id); setOpen(false); }}
            className={`flex min-h-[44px] w-full items-center gap-2 rounded-xl px-3 text-sm font-semibold transition ${pref === o.id ? "bg-forest-50 text-forest" : "text-charcoal-500 hover:bg-ivory-200"}`}>
            {o.icon} {o.label} {pref === o.id && <span className="ml-auto" aria-hidden>✓</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
