"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import {
  addDays, byCategory, byGroup, change, contributions, outstanding, patterns, paymentsIn, periodFor,
  settlementDate, totals, trend, MAX_BUCKETS, WEEKDAYS, type RangeId,
} from "@/lib/analytics";
import { formatPHP } from "@/lib/engine";
import { BarList, TrendChart } from "@/components/charts";
import { Art } from "@/components/brand";
import { CategoryIcon, Icon } from "@/components/icons";
import { Avatar, GroupAvatar } from "@/components/ui";
import { displayName, type Category, type Expense, type Group, type Profile, type Settlement } from "@/lib/types";

const RANGES: { id: RangeId; label: string }[] = [
  { id: "month", label: "This month" },
  { id: "last-month", label: "Last month" },
  { id: "3m", label: "3 months" },
  { id: "6m", label: "6 months" },
  { id: "year", label: "This year" },
  { id: "all", label: "All time" },
  { id: "custom", label: "Custom" },
];

const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + "T00:00:00Z").toLocaleDateString("en-PH", { ...o, timeZone: "UTC" });
const day = (d: string) => fmt(d, { month: "short", day: "numeric", year: "numeric" });

export function AnalyticsView({
  me, today, groups, categories, people, expenses, settlements, initialGroup,
}: {
  me: string;
  today: string;
  groups: Pick<Group, "id" | "name" | "photo_url" | "archived_at">[];
  categories: Category[];
  people: Record<string, Profile>;
  expenses: Expense[];
  settlements: Settlement[];
  initialGroup: string;
}) {
  const [range, setRange] = useState<RangeId>(expenses.some((e) => e.expense_date.slice(0, 7) === today.slice(0, 7)) ? "month" : "all");
  const [custom, setCustom] = useState({ from: addDays(today, -29), to: today });
  const [groupId, setGroupId] = useState(initialGroup);
  const [measure, setMeasure] = useState<"group" | "share">("group");
  const [unitPick, setUnit] = useState<"week" | "month" | null>(null);
  const [allHistory, setAllHistory] = useState(false);
  const [allBalances, setAllBalances] = useState(false);

  if (expenses.length === 0 && settlements.length === 0) {
    return (
      <div className="card px-6 py-12 text-center">
        <Art name="split" className="mx-auto w-40" />
        <p className="mt-4 font-display text-lg font-bold">Nothing to chart yet</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-charcoal-400">Add an expense in any group and your spending shows up here.</p>
        <Link href={groups.length ? "/groups?pick=expense" : "/groups/new"} className="btn btn-primary mt-5">
          {groups.length ? "Add an expense" : "Create a group"}
        </Link>
      </div>
    );
  }

  const inScope = <T extends { group_id: string }>(list: T[]) => (groupId ? list.filter((x) => x.group_id === groupId) : list);
  const ex = inScope(expenses);
  const st = inScope(settlements);
  const { current, previous } = periodFor(range, today, custom);
  const now = totals(ex, me, current);
  const before = previous ? totals(ex, me, previous) : null;
  const cats = byCategory(ex, me, current, measure);
  const autoUnit = range === "month" || range === "last-month" ? "week" : "month";
  const unit = unitPick ?? autoUnit;
  const series = trend(ex, me, current, unit, today);
  const groupRows = byGroup(expenses, me, current);
  const people_ = contributions(ex, current);
  const balance = outstanding(expenses, settlements, me, groupId ? [groupId] : groups.map((g) => g.id));
  const payments = paymentsIn(st, me, current);
  const habits = patterns(ex, current);

  const nameOf = (id: string) => (id === me ? "You" : displayName(people[id]));
  const groupOf = (id: string) => groups.find((g) => g.id === id);
  const catOf = (id: number | null) => categories.find((c) => c.id === id);
  const periodText =
    current.from && current.to ? `${day(current.from)} to ${day(current.to)}` : current.from ? `From ${day(current.from)}` : current.to ? `Up to ${day(current.to)}` : "All your records";
  const later = current.to === today ? ex.filter((e) => e.status !== "pending" && e.expense_date > today).length : 0;

  return (
    <div className="space-y-6">
      {/* Filters: one place, applies to everything except "right now" balances */}
      <div className="space-y-3">
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button key={r.id} type="button" aria-pressed={range === r.id} onClick={() => { setRange(r.id); setUnit(null); }}
              className={`chip shrink-0 ${range === r.id ? "chip-on" : "chip-off"}`}>
              {r.label}
            </button>
          ))}
        </div>
        {range === "custom" && (
          <div className="grid grid-cols-2 gap-3 sm:max-w-md">
            {(["from", "to"] as const).map((k) => (
              <label key={k} className="label mb-0 min-w-0">
                {k === "from" ? "From" : "To"}
                <input type="date" className="field mt-1 min-w-0" value={custom[k]} onChange={(e) => e.target.value && setCustom({ ...custom, [k]: e.target.value })} />
              </label>
            ))}
          </div>
        )}
        <label className="block sm:max-w-xs">
          <span className="sr-only">Group</span>
          <select className="field" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">All groups</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}{g.archived_at ? " (archived)" : ""}</option>
            ))}
          </select>
        </label>
        <p className="text-xs text-charcoal-400" aria-live="polite">{periodText}</p>
      </div>

      {/* The period */}
      <section aria-label="Spending in this period" className="surface-brand rounded-xl3 p-5 text-ivory shadow-lift sm:p-7">
        <p className="text-sm font-semibold text-ivory/80">{groupId ? "This group spent" : "Your groups spent"}</p>
        <p className="mt-1 font-display text-4xl font-extrabold tracking-tight tabular-nums sm:text-5xl">{formatPHP(now.group)}</p>
        <Delta now={now.group} before={before?.group} />
        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-ivory/20 pt-4">
          <div className="min-w-0">
            <dt className="text-xs text-ivory/75">Your share of it</dt>
            <dd className="font-display text-xl font-extrabold tabular-nums">{formatPHP(now.share)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-ivory/75">You paid for bills</dt>
            <dd className="font-display text-xl font-extrabold tabular-nums">{formatPHP(now.paid)}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-ivory/75">
          {now.count} paid expense{now.count === 1 ? "" : "s"}. Bills nobody has paid yet aren&apos;t counted
          {later > 0 ? `, and neither ${later === 1 ? "is 1 expense" : `are ${later} expenses`} dated after today` : ""}.
        </p>
      </section>

      {/* Right now */}
      <Panel title="Balances right now" note="Not affected by the date filter">
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0 rounded-2xl bg-forest-50 p-3">
            <p className="text-xs font-semibold text-charcoal-500">Owed to you</p>
            <p className="font-display text-xl font-extrabold text-forest tabular-nums">{formatPHP(balance.owedToMe)}</p>
          </div>
          <div className="min-w-0 rounded-2xl bg-terracotta-50 p-3">
            <p className="text-xs font-semibold text-charcoal-500">You owe</p>
            <p className="font-display text-xl font-extrabold text-terracotta-600 tabular-nums">{formatPHP(balance.iOwe)}</p>
          </div>
        </div>
        {balance.transfers.length === 0 ? (
          <p className="mt-3 text-sm text-charcoal-400">All settled. Nothing to collect or pay.</p>
        ) : (
          <ul className="mt-2 divide-y divide-ivory-300">
            {balance.transfers.slice(0, allBalances ? undefined : 4).map((t) => (
              <li key={`${t.groupId}-${t.from}-${t.to}`}>
                <Link href={`/groups/${t.groupId}?tab=balances`} className="flex items-center gap-3 py-3">
                  <Avatar profile={people[t.from === me ? t.to : t.from]} size={32} />
                  <span className="min-w-0 flex-1 text-sm">
                    <strong>{t.from === me ? `You pay ${displayName(people[t.to])}` : `${displayName(people[t.from])} pays you`}</strong>
                    <span className="block truncate text-xs text-charcoal-400">
                      {groupOf(t.groupId)?.name}{t.waiting > 0 ? `, ${formatPHP(t.waiting)} waiting for confirmation` : ""}
                    </span>
                  </span>
                  <span className={`text-sm font-bold tabular-nums ${t.from === me ? "text-terracotta-600" : "text-forest"}`}>{formatPHP(t.amount)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {balance.transfers.length > 4 && (
          <button type="button" className="btn btn-ghost w-full" onClick={() => setAllBalances((v) => !v)}>
            {allBalances ? "Show fewer" : `Show all ${balance.transfers.length}`}
          </button>
        )}
        {balance.pendingBills > 0 && (
          <p className="mt-2 rounded-2xl bg-gold-50 p-3 text-xs text-gold-700">
            {formatPHP(balance.pendingBills)} in bills is still unpaid (your share {formatPHP(balance.pendingBillsMyShare)}). Balances change once someone pays.
          </p>
        )}
      </Panel>

      {now.count === 0 ? (
        <div className="card p-6 text-center">
          <p className="font-bold">No paid expenses in this period</p>
          <p className="mt-1 text-sm text-charcoal-400">Pick a wider date range to see your charts.</p>
          {range !== "all" && <button type="button" className="btn btn-outline mt-4" onClick={() => setRange("all")}>Show all time</button>}
        </div>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Spending over time" action={<Toggle label="Group by" value={unit} onChange={setUnit} options={[["week", "Weekly"], ["month", "Monthly"]]} />}>
              <TrendChart
                key={`${unit}-${range}-${groupId}`}
                names={["Group spending", "Your share"]}
                data={series.buckets.map((b) => ({
                  key: b.start, a: b.group, b: b.share,
                  label: unit === "week" ? fmt(b.start, { month: "short", day: "numeric" }) : fmt(b.start, { month: "short" }),
                  long: unit === "week" ? `Week of ${fmt(b.start, { month: "short", day: "numeric" })}` : fmt(b.start, { month: "long", year: "numeric" }),
                }))}
              />
              {series.clipped && <p className="hint">Showing the latest {MAX_BUCKETS[unit]} {unit}s.</p>}
            </Panel>

            <Panel title="By category" action={<Toggle label="Measure" value={measure} onChange={setMeasure} options={[["group", "Group"], ["share", "Your share"]]} />}>
              {cats.length === 0 ? (
                <p className="text-sm text-charcoal-400">You had no share in any expense in this period.</p>
              ) : (
                <BarList
                  rows={cats.map((c) => ({
                    key: String(c.categoryId),
                    label: <span className="inline-flex items-center gap-2"><CategoryIcon slug={catOf(c.categoryId)?.slug} size={16} />{catOf(c.categoryId)?.label ?? "No category"}</span>,
                    amount: c.amount,
                    note: `${c.percent}%`,
                    second: `${c.count} expense${c.count === 1 ? "" : "s"}`,
                  }))}
                />
              )}
            </Panel>
          </div>

          {habits && (
            <Panel title="Your patterns">
              <ul className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                {habits.category && (
                  <Habit icon="receipt">Most frequent: <strong>{catOf(habits.category.key)?.label ?? "No category"}</strong>, {habits.category.count} of {habits.count} expenses</Habit>
                )}
                <Habit icon="cash">Average expense: <strong>{formatPHP(habits.average)}</strong></Habit>
                <Habit icon="alert">
                  Biggest: <Link className="font-bold underline" href={`/groups/${habits.biggest.group_id}/expenses/${habits.biggest.id}`}>{habits.biggest.name}</Link>, {formatPHP(habits.biggest.amount_centavos)}
                </Habit>
                {habits.weekday && <Habit icon="clock">Most expenses fall on a <strong>{WEEKDAYS[habits.weekday.key]}</strong></Habit>}
                {habits.payer && (
                  <Habit icon="star"><strong>{nameOf(habits.payer.key)}</strong> {habits.payer.key === me ? "pay" : "pays"} the bill most often, {habits.payer.count} times</Habit>
                )}
              </ul>
            </Panel>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Who paid, and whose share" note={groupId ? undefined : "Across all your groups"}>
              <BarList
                rows={people_.map((p) => ({
                  key: p.userId,
                  label: <span className="inline-flex items-center gap-2"><Avatar profile={people[p.userId]} size={24} />{nameOf(p.userId)}</span>,
                  amount: p.paid,
                  note: "paid",
                  second: `Own share ${formatPHP(p.share)}. ${p.paid > p.share ? `Covered ${formatPHP(p.paid - p.share)} for others` : p.paid < p.share ? `${formatPHP(p.share - p.paid)} was covered by others` : "Paid exactly their share"}.`,
                }))}
              />
            </Panel>

            {!groupId && (
              <Panel title="Groups compared">
                <BarList
                  rows={groupRows.map((g) => ({
                    key: g.groupId,
                    label: (
                      <button type="button" onClick={() => setGroupId(g.groupId)} className="inline-flex min-h-[28px] items-center gap-2 text-left hover:underline">
                        <GroupAvatar name={groupOf(g.groupId)?.name ?? "Group"} photoUrl={groupOf(g.groupId)?.photo_url} size={24} className="!rounded-lg" />
                        {groupOf(g.groupId)?.name ?? "Group"}
                      </button>
                    ),
                    amount: g.group,
                    second: `Your share ${formatPHP(g.share)}, ${g.count} expense${g.count === 1 ? "" : "s"}`,
                  }))}
                />
              </Panel>
            )}
          </div>
        </>
      )}

      <Panel title="Settlement history" note="Your payments in this period">
        <p className="text-sm">
          Confirmed: <strong className="tabular-nums">{formatPHP(payments.sent)}</strong> sent, <strong className="tabular-nums">{formatPHP(payments.received)}</strong> received.
        </p>
        {payments.history.length === 0 ? (
          <p className="mt-2 text-sm text-charcoal-400">No payments marked in this period.</p>
        ) : (
          <ul className="mt-2 divide-y divide-ivory-300">
            {payments.history.slice(0, allHistory ? undefined : 6).map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <strong>{nameOf(s.from_user)}</strong> paid <strong>{s.to_user === me ? "you" : nameOf(s.to_user)}</strong>
                  <span className="block truncate text-xs text-charcoal-400">{day(settlementDate(s))}, {groupOf(s.group_id)?.name}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={`block font-bold tabular-nums ${s.status === "rejected" ? "line-through opacity-60" : ""}`}>{formatPHP(s.amount_centavos)}</span>
                  <span className={`text-xs font-semibold ${s.status === "confirmed" ? "text-forest" : s.status === "pending" ? "text-gold-700" : "text-terracotta-600"}`}>
                    {s.status === "confirmed" ? "Confirmed" : s.status === "pending" ? "Waiting" : "Not confirmed"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {payments.history.length > 6 && (
          <button type="button" className="btn btn-ghost mt-2 w-full" onClick={() => setAllHistory((v) => !v)}>
            {allHistory ? "Show fewer" : `Show all ${payments.history.length}`}
          </button>
        )}
      </Panel>
    </div>
  );
}

function Delta({ now, before }: { now: number; before?: number }) {
  if (before === undefined) return null;
  const c = change(now, before);
  if (!c) return <p className="mt-1 text-sm text-ivory/75">No spending in the period before to compare with.</p>;
  if (c.diff === 0) return <p className="mt-1 text-sm text-ivory/75">Same as the period before.</p>;
  return (
    <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-ivory/15 px-3 py-1 text-sm font-semibold">
      <span aria-hidden>{c.diff > 0 ? "▲" : "▼"}</span>
      {Math.abs(c.percent)}% {c.diff > 0 ? "more" : "less"} than the period before ({formatPHP(before)})
    </p>
  );
}

function Panel({ title, note, action, children }: { title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="card min-w-0 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-extrabold">{title}</h2>
          {note && <p className="text-xs text-charcoal-400">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Toggle<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-full bg-ivory-200 p-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={`min-h-[36px] rounded-full px-3 text-xs font-bold transition ${value === v ? "bg-ivory-50 text-forest shadow-card dark:bg-ivory-300" : "text-charcoal-400"}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

function Habit({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold-50 text-gold-700"><Icon name={icon} size={16} /></span>
      <span className="min-w-0 pt-1">{children}</span>
    </li>
  );
}
