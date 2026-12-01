import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCategories, getGroupBundle } from "@/lib/data";
import { computeNetBalances, simplifyDebts, formatPHP } from "@/lib/engine";
import { Avatar, BackLink, EmptyState, Money } from "@/components/ui";
import { displayName } from "@/lib/types";
import { InvitePanel, MemberActions, PayButton, PendingActions, ReminderButton } from "./group-client";

export const dynamic = "force-dynamic";

type Tab = "expenses" | "balances" | "members";

export async function generateMetadata({ params }: { params: { id: string } }) {
  const sb = createClient();
  const { data } = await sb.from("groups").select("name").eq("id", params.id).maybeSingle();
  return { title: data?.name ?? "Group" };
}

export default async function GroupPage({
  params,
  searchParams,
}: {
  params: { id: string };
  searchParams: { tab?: string; welcome?: string };
}) {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const me = user!.id;

  const [bundle, cats] = await Promise.all([getGroupBundle(sb, params.id), getCategories(sb)]);
  if (!bundle) notFound(); // also what a non-member sees: RLS hides the group entirely
  const { group, members, expenses, settlements } = bundle;

  const tab: Tab = (["expenses", "balances", "members"] as const).includes(searchParams.tab as Tab)
    ? (searchParams.tab as Tab)
    : searchParams.welcome
    ? "members"
    : "expenses";

  const profileOf = (id: string) => members.find((m) => m.user_id === id)?.profile;
  const nameOf = (id: string) => (id === me ? "You" : displayName(profileOf(id)));
  const myRole = members.find((m) => m.user_id === me)?.role ?? "member";
  const isAdmin = myRole === "owner" || myRole === "admin";
  const cat = cats.find((c) => c.id === group.category_id);

  const net = computeNetBalances(
    expenses.map((e) => ({
      id: e.id,
      paidBy: e.paid_by,
      amountCentavos: e.amount_centavos,
      splits: Object.fromEntries(e.splits.map((s) => [s.user_id, s.share_centavos])),
    })),
    settlements.map((s) => ({ fromUser: s.from_user, toUser: s.to_user, amountCentavos: s.amount_centavos, status: s.status }))
  );
  const transfers = simplifyDebts(net);
  const totalSpent = expenses.reduce((a, e) => a + e.amount_centavos, 0);
  const pending = settlements.filter((s) => s.status === "pending");
  const history = settlements.filter((s) => s.status !== "pending");
  const hasPendingFor = (from: string, to: string) => pending.some((s) => s.from_user === from && s.to_user === to);

  const tabs: { id: Tab; label: string }[] = [
    { id: "expenses", label: "Expenses" },
    { id: "balances", label: "Balances" },
    { id: "members", label: `Members (${members.length})` },
  ];

  return (
    <div>
      <BackLink href="/groups">Groups</BackLink>

      <header className="banig mb-6 rounded-xl3 p-5 text-ivory shadow-lift sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gold-300">{cat ? `${cat.emoji} ${cat.label}` : "Group"}</p>
            <h1 className="mt-1 break-words font-display text-2xl font-extrabold sm:text-4xl">{group.name}</h1>
            {group.description && <p className="mt-1 text-sm text-ivory/80">{group.description}</p>}
          </div>
          <Link href={`/groups/${group.id}/expenses/new`} className="btn shrink-0 bg-gold text-charcoal hover:bg-gold-300">
            + Expense
          </Link>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl bg-ivory/10 p-3">
            <dt className="text-xs text-ivory/70">Total spent</dt>
            <dd className="font-display text-xl font-extrabold"><Money centavos={totalSpent} /></dd>
          </div>
          <div className="rounded-2xl bg-ivory/10 p-3">
            <dt className="text-xs text-ivory/70">Your balance</dt>
            <dd className="font-display text-xl font-extrabold">
              {(net[me] ?? 0) === 0 ? "All settled" : (net[me] ?? 0) > 0 ? `+${formatPHP(net[me])}` : formatPHP(net[me])}
            </dd>
          </div>
        </dl>
      </header>

      <nav className="mb-5 flex gap-1 rounded-full bg-ivory-200 p-1" aria-label="Group sections">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={`/groups/${group.id}?tab=${t.id}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={`flex-1 rounded-full px-3 py-2.5 text-center text-sm font-bold transition ${
              tab === t.id ? "bg-ivory-50 text-forest shadow-card" : "text-charcoal-400 hover:text-forest"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "expenses" && (
        <section aria-label="Expenses">
          {expenses.length === 0 ? (
            <EmptyState
              title="No expenses yet"
              body="Add your first expense — like a dinner or the Airbnb booking."
              action={<Link href={`/groups/${group.id}/expenses/new`} className="btn btn-accent">+ Add an expense</Link>}
            />
          ) : (
            <ul className="card divide-y divide-ivory-300">
              {expenses.map((e) => {
                const mine = e.splits.find((s) => s.user_id === me)?.share_centavos;
                return (
                  <li key={e.id}>
                    <Link href={`/groups/${group.id}/expenses/${e.id}`} className="flex items-center gap-3 p-4 hover:bg-forest-50/50">
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-forest-50 text-xl" aria-hidden>
                        {cats.find((c) => c.id === e.category_id)?.emoji ?? "🧾"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{e.name}</span>
                        <span className="block truncate text-xs text-charcoal-400">
                          {new Date(e.expense_date + "T00:00").toLocaleDateString("en-PH", { month: "short", day: "numeric" })} · paid by {nameOf(e.paid_by).toLowerCase() === "you" ? "you" : nameOf(e.paid_by)}
                        </span>
                      </span>
                      <span className="text-right">
                        <Money centavos={e.amount_centavos} className="block font-bold" />
                        <span className="block text-xs text-charcoal-400">
                          {mine !== undefined ? <>your share: <Money centavos={mine} /></> : "not included"}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {tab === "balances" && (
        <section aria-label="Balances and payments" className="space-y-8">
          {pending.length > 0 && (
            <div>
              <h2 className="mb-3 font-display text-lg font-extrabold text-forest">Waiting for confirmation</h2>
              <ul className="card divide-y divide-ivory-300">
                {pending.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-3 p-4">
                    <span className="min-w-0 flex-1 text-sm">
                      <strong>{nameOf(s.from_user)}</strong> says they paid <strong>{nameOf(s.to_user)}</strong>{" "}
                      <Money centavos={s.amount_centavos} className="font-bold" />
                      {s.method && <span className="text-charcoal-400"> via {s.method}</span>}
                    </span>
                    <PendingActions groupId={group.id} settlementId={s.id} isReceiver={s.to_user === me} isCreator={s.created_by === me} />
                  </li>
                ))}
              </ul>
              <p className="hint">These don&apos;t count until the receiver confirms.</p>
            </div>
          )}

          <div>
            <h2 className="mb-3 font-display text-lg font-extrabold text-forest">Sino ang taya?</h2>
            {transfers.length === 0 ? (
              <EmptyState title="All settled 🎉" body="Everyone is even in this group." />
            ) : (
              <ul className="card divide-y divide-ivory-300">
                {transfers.map((t) => (
                  <li key={`${t.from}-${t.to}`} className="flex flex-wrap items-center gap-3 p-4">
                    <Avatar profile={profileOf(t.from)} size={36} />
                    <span className="min-w-0 flex-1 text-sm">
                      <strong>{nameOf(t.from)}</strong> pays <strong>{nameOf(t.to)}</strong>
                      <span className="block"><Money centavos={t.amountCentavos} className="text-lg font-extrabold text-terracotta-600" /></span>
                    </span>
                    {t.from === me && !hasPendingFor(t.from, t.to) && (
                      <PayButton groupId={group.id} to={t.to} toName={displayName(profileOf(t.to))} amountCentavos={t.amountCentavos} />
                    )}
                    {t.to === me && <ReminderButton groupId={group.id} to={t.from} amountCentavos={t.amountCentavos} />}
                    {hasPendingFor(t.from, t.to) && <span className="chip chip-on">Pending</span>}
                  </li>
                ))}
              </ul>
            )}
            <p className="hint">Fewest payments needed to settle everyone.</p>
          </div>

          <div>
            <h2 className="mb-3 font-display text-lg font-extrabold text-forest">Everyone's balance</h2>
            <ul className="card divide-y divide-ivory-300">
              {members.map((m) => {
                const v = net[m.user_id] ?? 0;
                return (
                  <li key={m.user_id} className="flex items-center gap-3 p-4">
                    <Avatar profile={m.profile} size={36} />
                    <span className="flex-1 text-sm font-bold">{nameOf(m.user_id)}</span>
                    <span className="text-right text-sm">
                      <span className="block text-[11px] text-charcoal-400">{v > 0 ? "Gets back" : v < 0 ? "Owes" : "All settled"}</span>
                      {v !== 0 && <Money centavos={Math.abs(v)} className={`font-bold ${v > 0 ? "text-forest" : "text-terracotta-600"}`} />}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {history.length > 0 && (
            <div>
              <h2 className="mb-3 font-display text-lg font-extrabold text-forest">Payment history</h2>
              <ul className="card divide-y divide-ivory-300">
                {history.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 p-4 text-sm">
                    <span className="flex-1">
                      {nameOf(s.from_user)} → {nameOf(s.to_user)}
                      <span className="block text-xs text-charcoal-400">
                        {new Date(s.created_at).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}
                      </span>
                    </span>
                    <Money centavos={s.amount_centavos} className="font-bold" />
                    <span className={`chip ${s.status === "confirmed" ? "chip-on" : "chip-off"}`}>
                      {s.status === "confirmed" ? "Confirmed" : "Declined"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {tab === "members" && (
        <section aria-label="Members" className="space-y-6">
          {searchParams.welcome && (
            <div className="rounded-xl2 border border-gold-300 bg-gold-50 p-4 text-sm">
              <strong>Group created!</strong> Share the link or code below so your friends can join.
            </div>
          )}
          <InvitePanel groupId={group.id} code={group.invite_code} canRotate={isAdmin} />
          <ul className="card divide-y divide-ivory-300">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-3 p-4">
                <Avatar profile={m.profile} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{displayName(m.profile)}{m.user_id === me && " (you)"}</span>
                  <span className="block text-xs text-charcoal-400">{m.role === "owner" ? "Owner" : m.role === "admin" ? "Admin" : "Member"}</span>
                </span>
                <MemberActions groupId={group.id} userId={m.user_id} isMe={m.user_id === me} canRemove={isAdmin && m.role !== "owner" && m.user_id !== me} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
