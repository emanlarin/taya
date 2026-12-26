"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { getQuickAddData, saveExpense } from "@/app/actions";
import { Icon, CategoryIcon } from "@/components/icons";
import { Alert, Avatar, Money } from "@/components/ui";
import { useUi } from "@/components/feedback";
import { ItemsEditor, PerPerson } from "@/components/split-inputs";
import dynamic from "next/dynamic";
import { MAX_RECEIPT_BYTES } from "@/lib/receipt";
import { draftToSplit, emptyDraft, type DraftMethod, type ExpenseDraft } from "@/lib/expense-draft";
import { applyScan, defaultDraft, remember, type Remembered } from "@/lib/quick-add";
import { formatPHP, SplitError } from "@/lib/engine";
import { displayName, type QuickAddData } from "@/lib/types";

const ReceiptScanner = dynamic(() => import("@/components/receipt-scanner").then((m) => m.ReceiptScanner), {
  loading: () => <div className="skeleton h-11" />,
});

const METHODS: { id: DraftMethod; label: string }[] = [
  { id: "equal", label: "Equal" },
  { id: "unequal", label: "Unequal" },
  { id: "percentage", label: "%" },
  { id: "shares", label: "Shares" },
  { id: "itemized", label: "By item" },
];

interface Pending { groupId: string; name: string; amountCentavos: number }
interface Ctx {
  open: (groupId?: string) => void;
  /** the expense being saved right now, shown in lists before the server confirms it */
  pending: Pending | null;
}
const QuickCtx = createContext<Ctx | null>(null);

export function useQuickAdd(): Ctx {
  const v = useContext(QuickCtx);
  if (!v) throw new Error("useQuickAdd must be used inside <QuickAddProvider>");
  return v;
}

// remembered choices are a convenience: a browser that blocks storage just gets the plain defaults
const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};
const savedFor = (groupId: string): Remembered => {
  try {
    return JSON.parse(read(`taya-quick:${groupId}`) ?? "{}");
  } catch {
    return {};
  }
};

/** The full expense form has its own save bar, so the floating button stays out of its way. */
export const isExpenseForm = (path: string) => /\/expenses\/(new|[^/]+\/edit)$/.test(path);

export function QuickAddProvider({ children }: { children: ReactNode }) {
  const ui = useUi();
  const path = usePathname();
  const [isOpen, setOpen] = useState(false);
  const [data, setData] = useState<QuickAddData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [groupId, setGroupId] = useState("");
  const [d, setD] = useState<ExpenseDraft>(() => emptyDraft([], ""));
  const [file, setFile] = useState<File | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [, start] = useTransition();
  const busy = useRef(false);
  const uploaded = useRef<{ groupId: string; file: File; path: string } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const dataRef = useRef<QuickAddData | null>(null);
  const groupRef = useRef("");
  const amountNow = useRef("");
  amountNow.current = d.amount;

  /** switch group: people start from that group's defaults, what was typed stays */
  const choose = useCallback((next: QuickAddData, id: string) => {
    const group = next.groups.find((g) => g.id === id);
    if (!group) return;
    groupRef.current = id;
    setGroupId(id);
    const base = defaultDraft(group.members.map((m) => m.user_id), next.me, savedFor(id));
    setD((p) => ({
      ...base,
      name: p.name,
      amount: p.amount,
      categoryId: p.categoryId,
      date: p.paidBy ? p.date : base.date,
      notes: p.notes,
      items: p.items.map((i) => ({ ...i, assignedTo: [] })),
      extra: p.extra,
    }));
  }, []);

  const open = useCallback(
    (wanted?: string) => {
      if (busy.current) return;
      setOpen(true);
      setLoadError(null);
      setError(null);
      const here = wanted ?? path.match(/^\/groups\/(?!new(?:\/|$))([^/]+)/)?.[1];
      const apply = (next: QuickAddData) => {
        const ids = next.groups.map((g) => g.id);
        const id = [here, groupRef.current, read("taya-quick:group") ?? "", ids[0]].find((x) => x && ids.includes(x));
        // keep a half-typed entry if we're still on the same group
        if (id && (id !== groupRef.current || !amountNow.current)) choose(next, id);
      };
      if (dataRef.current) apply(dataRef.current);
      // always refetch: members and groups may have changed since last time
      getQuickAddData()
        .then((res) => {
          if ("error" in res) return setLoadError(res.error);
          dataRef.current = res;
          setData(res);
          apply(res);
        })
        .catch(() => setLoadError("Couldn't load your groups. Check your connection and try again."));
    },
    [path, choose]
  );

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // wait a frame so the sheet is visible and focusable
    const t = setTimeout(() => (amountRef.current ?? panel.current)?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      if (e.key !== "Tab" || !panel.current) return;
      const f = [...panel.current.querySelectorAll<HTMLElement>("button:not(:disabled), input, select, textarea, a[href], summary")].filter((el) => el.offsetParent !== null);
      if (!f.length) return;
      const [first, last] = [f[0], f[f.length - 1]];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [isOpen, close]);

  // the amount field appears after the first load
  useEffect(() => {
    if (isOpen && data) amountRef.current?.focus();
  }, [isOpen, !!data]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!pending) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending]);

  const group = data?.groups.find((g) => g.id === groupId);
  const members = group?.members ?? [];
  const nameOf = (id: string) => displayName(members.find((m) => m.user_id === id)?.profile);
  const set = <K extends keyof ExpenseDraft>(k: K, v: ExpenseDraft[K]) => {
    setError(null);
    setD((p) => ({ ...p, [k]: v }));
  };

  // the same engine the server uses; the server recomputes on save anyway
  const preview = useMemo(() => {
    try {
      return { ok: true as const, ...draftToSplit(d) };
    } catch (e) {
      return { ok: false as const, error: e instanceof SplitError ? e.message : "Can't compute the split." };
    }
  }, [d]);

  function save() {
    if (!data || !group || !preview.ok || busy.current) return;
    const name = d.name.trim();
    if (!name) return setError("Enter a name for the expense.");
    if (file && file.size > MAX_RECEIPT_BYTES) return setError("Receipt must be 5MB or smaller.");
    busy.current = true;
    const snapshot = { draft: d, groupId: group.id, file, memberIds: members.map((m) => m.user_id) };
    const amountCentavos = preview.totalCentavos;
    setError(null);
    setPending({ groupId: group.id, name, amountCentavos });
    setOpen(false); // optimistic: the list shows it as "Saving…" right away

    const fail = (message: string) => {
      setPending(null);
      setError(message);
      setOpen(true); // nothing typed is lost
      ui.toast(message, "error");
    };

    start(async () => {
      try {
        let receiptPath: string | null = null;
        if (snapshot.file) {
          const done = uploaded.current;
          if (done && done.file === snapshot.file && done.groupId === snapshot.groupId) receiptPath = done.path;
          else {
            const safe = snapshot.file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
            const path = `${snapshot.groupId}/${crypto.randomUUID()}/${safe}`;
            const { createClient } = await import("@/lib/supabase/client"); // only needed with a receipt
            const up = await createClient().storage.from("receipts").upload(path, snapshot.file, { contentType: snapshot.file.type });
            if (up.error) return fail("Couldn't upload the receipt, so nothing was saved. Try again or remove the photo.");
            uploaded.current = { groupId: snapshot.groupId, file: snapshot.file, path };
            receiptPath = path;
          }
        }
        const res = await saveExpense(snapshot.groupId, null, snapshot.draft, receiptPath);
        if (res.error) return fail(res.error);
        write(`taya-quick:${snapshot.groupId}`, JSON.stringify(remember(snapshot.draft, snapshot.memberIds)));
        write("taya-quick:group", snapshot.groupId);
        setPending(null);
        setFile(null);
        uploaded.current = null;
        setD(defaultDraft(snapshot.memberIds, data.me, savedFor(snapshot.groupId)));
        ui.toast(`Ayos! ${name} · ${formatPHP(amountCentavos)} saved.`);
      } catch {
        // the request may or may not have reached the server, so don't promise either
        fail("Couldn't confirm the save. Check the group's list before trying again so it isn't added twice.");
      } finally {
        busy.current = false;
      }
    });
  }

  const value = useMemo<Ctx>(() => ({ open, pending }), [open, pending]);
  const included = preview.ok ? Object.entries(preview.splits) : [];

  return (
    <QuickCtx.Provider value={value}>
      {children}

      {!isExpenseForm(path) && (
        <button
          type="button"
          onClick={() => open()}
          disabled={!!pending}
          className="btn btn-accent fixed bottom-8 right-8 z-30 hidden !px-6 !shadow-lift md:inline-flex"
        >
          {pending ? <Spinner /> : <Icon name="plus" size={20} />} {pending ? "Saving…" : "Add expense"}
        </button>
      )}

      {/* stays mounted so a half-typed entry survives closing and failed saves */}
      <div
        className={`fixed inset-0 z-50 flex items-end justify-center transition-[visibility,background-color] duration-300 md:items-center md:p-6 ${isOpen ? "visible bg-charcoal/45" : "invisible bg-transparent"}`}
        onMouseDown={(e) => e.target === e.currentTarget && close()}
      >
        <div
          ref={panel}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-title"
          className={`flex max-h-[92dvh] w-full flex-col rounded-t-3xl border border-ivory-300 bg-ivory-50 shadow-lift outline-none transition duration-300 ease-[cubic-bezier(.2,.8,.2,1)] md:max-w-lg md:rounded-3xl ${isOpen ? "translate-y-0 opacity-100" : "translate-y-full md:translate-y-8 md:opacity-0"}`}
        >
          <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-3">
            <h2 id="quick-title" className="font-display text-xl font-extrabold text-forest">Add expense</h2>
            <button type="button" aria-label="Close" onClick={close} className="flex h-11 w-11 items-center justify-center rounded-full text-2xl text-charcoal-400 hover:bg-forest-50">×</button>
          </div>

          {!data ? (
            <div className="space-y-3 p-5">
              {loadError ? (
                <>
                  <Alert tone="error">{loadError}</Alert>
                  <button type="button" className="btn btn-outline w-full" onClick={() => open()}>Try again</button>
                </>
              ) : (
                <><div className="skeleton h-14" /><div className="skeleton h-11" /><div className="skeleton h-11" /></>
              )}
            </div>
          ) : data.groups.length === 0 ? (
            <div className="p-5 text-center">
              <p className="font-display text-lg font-bold text-forest">Walang ambagan dito... yet!</p>
              <p className="mt-1 text-sm text-charcoal-400">Create or join a group first, then add expenses to it.</p>
              <Link href="/groups/new" className="btn btn-primary mt-4" onClick={close}>Create a group</Link>
            </div>
          ) : (
            <form
              className="flex min-h-0 flex-col"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <div className="min-h-0 space-y-4 overflow-y-auto px-5 pb-4">
                {data.groups.length > 1 && (
                  <select aria-label="Group" className="field !min-h-[44px] !py-2 font-semibold" value={groupId} onChange={(e) => choose(data, e.target.value)}>
                    {data.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                )}

                {scanning ? (
                  <ReceiptScanner
                    onFile={setFile}
                    onUse={(r) => {
                      setD((p) => applyScan(p, r));
                      setError(null);
                      setScanning(false);
                    }}
                    onCancel={() => setScanning(false)}
                  />
                ) : (
                  <>
                    <div>
                      <label htmlFor="q-amount" className="label">Amount</label>
                      <div className="relative">
                        <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-bold text-charcoal-400">₱</span>
                        <input ref={amountRef} id="q-amount" inputMode="decimal" autoComplete="off" className="field !py-3 pl-10 text-3xl font-extrabold" placeholder="0.00" value={d.amount} onChange={(e) => set("amount", e.target.value)} />
                      </div>
                      <button type="button" className="mt-1 inline-flex min-h-[44px] items-center gap-2 text-sm font-bold text-forest" onClick={() => setScanning(true)}>
                        <Icon name="camera" size={18} /> Scan receipt instead
                      </button>
                    </div>

                    <div>
                      <label htmlFor="q-name" className="label">What's the expense?</label>
                      <input id="q-name" className="field" required maxLength={120} autoComplete="off" placeholder="e.g. Dinner at Jollibee" value={d.name} onChange={(e) => set("name", e.target.value)} />
                    </div>

                    <fieldset>
                      <legend className="label">Who paid?</legend>
                      <div className="flex flex-wrap gap-2">
                        {members.map((m) => (
                          <Chip key={m.user_id} on={d.payerMode === "one" && d.paidBy === m.user_id} onClick={() => setD((p) => ({ ...p, payerMode: "one", paidBy: m.user_id }))}>
                            <Avatar profile={m.profile} size={20} /> {m.user_id === data.me ? "Me" : nameOf(m.user_id)}
                          </Chip>
                        ))}
                        <Chip on={d.payerMode === "nobody"} onClick={() => set("payerMode", "nobody")}>Not paid yet</Chip>
                      </div>
                    </fieldset>

                    {d.method !== "itemized" && (
                      <fieldset>
                        <div className="flex items-center justify-between">
                          <legend className="label !mb-0">Split with {d.participants.length} of {members.length}</legend>
                          <button type="button" className="min-h-[44px] rounded-full px-3 text-xs font-bold text-forest hover:bg-forest-50" onClick={() => set("participants", d.participants.length === members.length ? [] : members.map((m) => m.user_id))}>
                            {d.participants.length === members.length ? "Clear" : "Everyone"}
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {members.map((m) => {
                            const on = d.participants.includes(m.user_id);
                            return (
                              <Chip key={m.user_id} on={on} onClick={() => set("participants", on ? d.participants.filter((x) => x !== m.user_id) : [...d.participants, m.user_id])}>
                                {on ? <Icon name="check-circle" size={18} /> : <Avatar profile={m.profile} size={18} />} {nameOf(m.user_id)}
                              </Chip>
                            );
                          })}
                        </div>
                      </fieldset>
                    )}

                    <div role="radiogroup" aria-label="Split method" className="flex gap-1 rounded-full bg-ivory-200 p-1">
                      {METHODS.map((m) => (
                        <button key={m.id} type="button" role="radio" aria-checked={d.method === m.id} onClick={() => set("method", m.id)}
                          className={`min-h-[44px] flex-1 whitespace-nowrap rounded-full px-1 text-xs font-bold transition sm:text-sm ${d.method === m.id ? "bg-forest-100 text-forest shadow-card" : "text-charcoal-400"}`}>
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {d.method === "unequal" && <PerPerson ids={d.participants} nameOf={nameOf} values={d.amounts} onChange={(v) => set("amounts", v)} prefix="₱" placeholder="0.00" inputMode="decimal" />}
                    {d.method === "percentage" && <PerPerson ids={d.participants} nameOf={nameOf} values={d.percents} onChange={(v) => set("percents", v)} suffix="%" placeholder="0" inputMode="decimal" />}
                    {d.method === "shares" && <PerPerson ids={d.participants} nameOf={nameOf} values={d.shares} onChange={(v) => set("shares", v)} suffix="shares" placeholder="1" inputMode="decimal" />}
                    {d.method === "itemized" && <ItemsEditor items={d.items} extra={d.extra} members={members} nameOf={nameOf} onItems={(v) => set("items", v)} onExtra={(v) => set("extra", v)} />}

                    <div aria-live="polite" className="surface-soft rounded-2xl border border-forest-200 p-3">
                      {preview.ok ? (
                        <>
                          <ul className="space-y-1 text-sm">
                            {included.map(([id, c]) => (
                              <li key={id} className="flex justify-between gap-3">
                                <span className="min-w-0 truncate">{id === data.me ? "You" : nameOf(id)}</span>
                                <Money centavos={c} className="font-bold" />
                              </li>
                            ))}
                          </ul>
                          {preview.status === "pending" && <p className="hint !text-gold-700">Not paid yet: balances change once someone marks it paid.</p>}
                        </>
                      ) : (
                        <p className="text-sm text-charcoal-400">{d.amount.trim() ? preview.error : "Enter an amount to see everyone's share."}</p>
                      )}
                    </div>

                    <details className="rounded-2xl border border-ivory-300 px-3">
                      <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-bold text-forest">
                        More details (optional){file ? " · receipt attached" : ""}
                      </summary>
                      <div className="space-y-3 pb-3">
                        <div className="flex flex-wrap gap-2" role="group" aria-label="Category">
                          {data.categories.map((c) => (
                            <Chip key={c.id} on={d.categoryId === c.id} onClick={() => set("categoryId", d.categoryId === c.id ? null : c.id)}>
                              <CategoryIcon slug={c.slug} size={18} /> {c.label}
                            </Chip>
                          ))}
                        </div>
                        <label className="label !mb-0">Date<input type="date" className="field mt-1" value={d.date} onChange={(e) => set("date", e.target.value)} /></label>
                        <label className="label !mb-0">Notes<textarea rows={2} maxLength={1000} className="field mt-1" value={d.notes} onChange={(e) => set("notes", e.target.value)} /></label>
                        <label className="label !mb-0">Receipt photo
                          <input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm file:mr-3 file:min-h-[44px] file:rounded-full file:border-0 file:bg-forest-50 file:px-4 file:font-semibold file:text-forest" />
                        </label>
                        {file && <p className="hint">{file.name} <button type="button" className="min-h-[44px] font-bold text-terracotta-600" onClick={() => setFile(null)}>Remove</button></p>}
                        <Link href={`/groups/${groupId}/expenses/new`} className="inline-flex min-h-[44px] items-center text-sm font-bold text-forest underline" onClick={close}>
                          Several payers or per-night split? Open the full form
                        </Link>
                      </div>
                    </details>
                  </>
                )}
              </div>

              {!scanning && (
                <div className="pb-safe border-t border-ivory-300 px-5 pt-3">
                  {error && <p role="alert" className="mb-2 text-sm font-semibold text-terracotta-600">{error}</p>}
                  {preview.ok && !d.name.trim() && <p className="mb-2 text-xs font-semibold text-terracotta-600">Enter a name for the expense.</p>}
                  <button type="submit" className="btn btn-primary mb-1 w-full" disabled={!preview.ok || !d.name.trim() || !group}>
                    {preview.ok ? `Save ${formatPHP(preview.totalCentavos)}` : "Save"}
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </QuickCtx.Provider>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`chip ${on ? "chip-on" : "chip-off"}`}>
      {children}
    </button>
  );
}

export const Spinner = () => <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />;

/** A link to the full form that opens quick add instead when scripts are running. */
export function QuickAddButton({ groupId, className, children }: { groupId: string; className: string; children: ReactNode }) {
  const { open } = useQuickAdd();
  return (
    <Link
      href={`/groups/${groupId}/expenses/new`}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        open(groupId);
      }}
    >
      {children}
    </Link>
  );
}

/** Rows for what is still being saved. Balances are left alone until the database confirms. */
export function PendingExpense({ groupId }: { groupId?: string }) {
  const { pending } = useQuickAdd();
  if (!pending || (groupId && pending.groupId !== groupId)) return null;
  return (
    <div role="status" className="card anim-pop mb-3 flex items-center gap-3 p-4 opacity-80">
      <span className="flex h-9 w-9 items-center justify-center text-forest"><Spinner /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{pending.name}</span>
        <span className="block text-xs text-charcoal-400">Saving…</span>
      </span>
      <Money centavos={pending.amountCentavos} className="font-extrabold" />
    </div>
  );
}
