/**
 * One way of showing an expense, used by the lists, the expense page and the form preview, so the
 * total, who paid, each share and who owes always look (and are calculated) the same.
 * No hooks: works in server and client components.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { formatPHP, sum } from "@/lib/engine";
import { positionOn } from "@/lib/ledger";
import { payerLabel } from "@/lib/expense-records";
import { displayName, type Expense, type Profile } from "@/lib/types";
import { Avatar, Money } from "@/components/ui";
import { CategoryBadge, Icon } from "@/components/icons";

export const METHOD_LABEL: Record<string, string> = {
  equal: "Split equally",
  unequal: "Exact amounts",
  percentage: "By percentage",
  shares: "By shares",
  itemized: "By item",
  custom: "Custom split",
  accommodation: "Per night",
};

type ProfileOf = (id: string) => Profile | undefined;

/** "You", a name, or "Former member" for someone who has left the group. */
export function personName(id: string, me: string, profileOf: ProfileOf) {
  if (id === me) return "You";
  const p = profileOf(id);
  return p ? displayName(p) : "Former member";
}

export const shortDate = (d: string) => new Date(d + "T00:00").toLocaleDateString("en-PH", { month: "short", day: "numeric" });

export function AvatarStack({ ids, profileOf, max = 4 }: { ids: string[]; profileOf: ProfileOf; max?: number }) {
  return (
    <span className="flex items-center -space-x-1.5" aria-hidden>
      {ids.slice(0, max).map((id) => (
        <span key={id} className="flex rounded-full bg-ivory-50 ring-2 ring-ivory-50">
          <Avatar profile={profileOf(id)} size={20} />
        </span>
      ))}
      {ids.length > max && <span className="pl-3 text-[11px] font-bold text-charcoal-400">+{ids.length - max}</span>}
    </span>
  );
}

/** "You lent ₱900" / "You owe ₱300" for this bill. Always a word, never colour alone. */
function MyPart({ expense, me }: { expense: Expense; me: string }) {
  const mine = positionOn(expense, me);
  if (!mine.involved) return <span className="text-charcoal-400">Not included</span>;
  if (expense.status === "pending") return <span className="text-gold-700">Your share {formatPHP(mine.share)}</span>;
  if (mine.net > 0) return <span className="font-bold text-forest">You lent {formatPHP(mine.net)}</span>;
  if (mine.net < 0) return <span className="font-bold text-terracotta-600">You owe {formatPHP(-mine.net)}</span>;
  return <span className="text-charcoal-400">You&apos;re even</span>;
}

export function ExpenseRow({
  expense: e,
  me,
  profileOf,
  categorySlug,
  context,
  action,
}: {
  expense: Expense;
  me: string;
  profileOf: ProfileOf;
  categorySlug?: string;
  /** e.g. the group name on the dashboard */
  context?: string;
  action?: ReactNode;
}) {
  const people = e.splits.map((s) => s.user_id);
  return (
    <li className="flex items-center pr-1">
      <Link href={`/groups/${e.group_id}/expenses/${e.id}`} className="flex min-w-0 flex-1 items-start gap-3 p-4 hover:bg-forest-50/50">
        <CategoryBadge slug={categorySlug} size={36} />
        <span className="min-w-0 flex-1">
          {/* line 1: what and how much */}
          <span className="flex items-baseline justify-between gap-3">
            <span className="line-clamp-2 min-w-0 break-words font-bold">{e.name}</span>
            <Money centavos={e.amount_centavos} className="shrink-0 font-extrabold" />
          </span>
          {/* line 2: who paid */}
          <span className="mt-0.5 block break-words text-xs text-charcoal-500">
            {e.status === "pending" ? (
              <span className="rounded-full bg-gold-50 px-2 py-0.5 font-bold text-gold-700">Not paid yet</span>
            ) : (
              <>Paid by <strong>{payerLabel(e, me, profileOf)}</strong></>
            )}
            <span className="text-charcoal-400"> · {shortDate(e.expense_date)}{context ? ` · ${context}` : ""}</span>
          </span>
          {/* line 3: who is in it and what it means for me */}
          <span className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
            <span className="flex items-center gap-2 text-charcoal-400">
              <AvatarStack ids={people} profileOf={profileOf} />
              {people.length} {people.length === 1 ? "person" : "people"}
            </span>
            <MyPart expense={e} me={me} />
          </span>
        </span>
      </Link>
      {action}
    </li>
  );
}

type Item = { name: string; amountCentavos: number; assignedTo: string[] };

/** The input that produced a person's share, e.g. "30%" or "2 of 3 nights". */
function basisFor(e: BreakdownExpense, id: string): string | null {
  const m = e.split_meta as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  switch (e.split_method) {
    case "percentage":
      return m.percents?.[id] !== undefined ? `${m.percents[id]}%` : null;
    case "shares":
      return m.shares?.[id] !== undefined ? `${m.shares[id]} ${m.shares[id] === 1 ? "share" : "shares"}` : null;
    case "custom":
      return m.fixed?.[id] !== undefined ? "Fixed amount" : "Splits the rest";
    case "accommodation": {
      const nights = m.nightsStayed?.[id];
      if (nights === undefined) return null;
      const fixed = m.fixed?.[id] ? ` + ${formatPHP(m.fixed[id])} fixed` : "";
      return `${nights} of ${m.nights} ${m.nights === 1 ? "night" : "nights"}${fixed}`;
    }
    case "itemized": {
      const names = ((m.items ?? []) as Item[]).filter((i) => i.assignedTo.includes(id)).map((i) => i.name);
      return names.length ? names.join(", ") : null;
    }
    default:
      return null;
  }
}

export type BreakdownExpense = Pick<Expense, "status" | "amount_centavos" | "payments" | "splits" | "split_method" | "split_meta">;

export function ExpenseBreakdown({ expense: e, me, profileOf }: { expense: BreakdownExpense; me: string; profileOf: ProfileOf }) {
  const name = (id: string) => personName(id, me, profileOf);
  const pending = e.status === "pending";
  const mine = positionOn(e, me);
  const byName = (a: string, b: string) => Number(b === me) - Number(a === me) || name(a).localeCompare(name(b));
  const splits = [...e.splits].sort((a, b) => byName(a.user_id, b.user_id));
  const payments = [...e.payments].sort((a, b) => b.amount_centavos - a.amount_centavos);
  // someone who fronted money without having a share still needs to appear
  const extraPayers = pending ? [] : payments.filter((p) => !e.splits.some((s) => s.user_id === p.user_id));
  const shares = sum(splits.map((s) => s.share_centavos));
  const items = e.split_method === "itemized" ? (((e.split_meta as { items?: Item[] }).items ?? []) as Item[]) : [];
  const extra = e.amount_centavos - sum(items.map((i) => i.amountCentavos));

  const result = (net: number, you: boolean) =>
    net > 0 ? (
      <span className="text-forest">{you ? "You get" : "Gets"} back {formatPHP(net)}</span>
    ) : net < 0 ? (
      <span className="text-terracotta-600">{you ? "You owe" : "Owes"} {formatPHP(-net)}</span>
    ) : (
      <span className="text-charcoal-400">Even</span>
    );

  return (
    <div className="space-y-5">
      {mine.involved && !pending && (
        <dl className="grid grid-cols-3 divide-x divide-ivory-300 rounded-2xl border border-ivory-300 bg-ivory-50 py-3 text-center">
          <Figure label="You paid" value={formatPHP(mine.paid)} />
          <Figure label="Your share" value={formatPHP(mine.share)} />
          <Figure
            label={mine.net > 0 ? "You get back" : mine.net < 0 ? "You owe" : "Balance"}
            value={mine.net === 0 ? "Even" : formatPHP(Math.abs(mine.net))}
            className={mine.net > 0 ? "text-forest" : mine.net < 0 ? "text-terracotta-600" : ""}
          />
        </dl>
      )}

      {!pending && (
        <section aria-label="Paid by">
          <Heading icon="cash" title="Paid by" />
          <ul className="card divide-y divide-ivory-300">
            {payments.map((p) => (
              <li key={p.user_id} className="flex items-center gap-3 px-4 py-3">
                <Avatar profile={profileOf(p.user_id)} size={32} />
                <span className="min-w-0 flex-1 truncate text-sm font-bold">{name(p.user_id)}</span>
                <Money centavos={p.amount_centavos} className="text-sm font-extrabold" />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Shares">
        <Heading icon="group" title={`${METHOD_LABEL[e.split_method] ?? "Split"} · ${splits.length} ${splits.length === 1 ? "person" : "people"}`} />
        <ul className="card divide-y divide-ivory-300 overflow-hidden">
          {splits.map((s) => {
            const basis = basisFor(e, s.user_id);
            const pos = positionOn(e, s.user_id);
            return (
              <li key={s.user_id} className="flex items-start gap-3 px-4 py-3">
                <Avatar profile={profileOf(s.user_id)} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{name(s.user_id)}</span>
                  {basis && <span className="block break-words text-xs text-charcoal-400">{basis}</span>}
                  {s.covered_by && <span className="block text-xs text-charcoal-400">Covered by {s.covered_by === me ? "you" : name(s.covered_by)}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <Money centavos={s.share_centavos} className="block text-sm font-extrabold" />
                  {!pending && <span className="block text-xs font-semibold">{result(pos.net, s.user_id === me)}</span>}
                </span>
              </li>
            );
          })}
          {extraPayers.map((p) => (
            <li key={p.user_id} className="flex items-center gap-3 px-4 py-3 text-xs font-semibold">
              <Avatar profile={profileOf(p.user_id)} size={32} />
              <span className="min-w-0 flex-1 truncate">{name(p.user_id)} <span className="text-charcoal-400">(no share)</span></span>
              {result(p.amount_centavos, p.user_id === me)}
            </li>
          ))}
          <li className="flex items-center justify-between gap-3 bg-ivory-100 px-4 py-3 text-sm">
            <span className="inline-flex items-center gap-1.5 font-semibold text-forest">
              <Icon name={shares === e.amount_centavos ? "check-circle" : "alert"} size={16} />
              {shares === e.amount_centavos ? "Shares add up to the total" : "Shares don't match the total"}
            </span>
            <Money centavos={shares} className="font-extrabold" />
          </li>
        </ul>
      </section>

      {items.length > 0 && (
        <details className="card group overflow-hidden">
          <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-bold text-forest">
            <span className="flex items-center gap-2"><Icon name="receipt" size={18} /> Items ({items.length})</span>
            <span aria-hidden className="text-charcoal-300 transition-transform duration-200 group-open:rotate-90">›</span>
          </summary>
          <ul className="divide-y divide-ivory-300 border-t border-ivory-300 text-sm">
            {items.map((i, idx) => (
              <li key={idx} className="flex items-start justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="block break-words font-semibold">{i.name}</span>
                  <span className="block text-xs text-charcoal-400">{i.assignedTo.map(name).join(", ")}</span>
                </span>
                <Money centavos={i.amountCentavos} className="shrink-0 font-bold" />
              </li>
            ))}
            {extra > 0 && (
              <li className="flex items-start justify-between gap-3 px-4 py-3">
                <span>
                  <span className="block font-semibold">Tax, service charge, tip</span>
                  <span className="block text-xs text-charcoal-400">Shared in proportion to items</span>
                </span>
                <Money centavos={extra} className="font-bold" />
              </li>
            )}
          </ul>
        </details>
      )}
    </div>
  );
}

function Heading({ icon, title }: { icon: string; title: string }) {
  return (
    <h2 className="mb-2 flex items-center gap-2 font-display text-base font-extrabold text-forest">
      <Icon name={icon} size={18} /> {title}
    </h2>
  );
}

function Figure({ label, value, className = "" }: { label: string; value: string; className?: string }) {
  return (
    <div className="min-w-0 px-1.5">
      <dt className="text-[11px] font-semibold text-charcoal-400">{label}</dt>
      <dd className={`mt-0.5 break-words text-sm font-extrabold tabular-nums sm:text-base ${className}`}>{value}</dd>
    </div>
  );
}
