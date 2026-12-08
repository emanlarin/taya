import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { computeNetBalances, planSettlements, formatPHP } from "@/lib/engine";
import { payerLabel, toRecord } from "@/lib/expense-records";
import { AutoRefresh } from "@/components/auto-refresh";
import { Avatar, EmptyState, Money } from "@/components/ui";
import { displayName, type Category, type Expense, type Group, type Profile, type Settlement } from "@/lib/types";
import { fetchExpenses, getCategories, getFavoriteKeys } from "@/lib/data";
import { FavoriteButton, FavoritesSection } from "@/components/favorites";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const me = user!.id;

  // RLS guarantees we only ever receive groups/expenses the user belongs to.
  const [{ data: groupsRaw }, cats, { data: profile }, favKeys] = await Promise.all([
    sb.from("groups").select("*").order("created_at", { ascending: false }),
    getCategories(sb),
    sb.from("profiles").select("id, full_name, nickname, avatar_url").eq("id", me).maybeSingle(),
    getFavoriteKeys(sb),
  ]);
  // Archived groups still count toward what you owe / are owed, so balances never silently disappear.
  const allGroups = (groupsRaw ?? []) as Group[];
  const groups = allGroups.filter((g) => !g.archived_at);
  const ids = allGroups.map((g) => g.id);

  let expenses: Expense[] = [];
  let settlements: Settlement[] = [];
  const names = new Map<string, Profile>();

  if (ids.length) {
    const [e, s, m] = await Promise.all([
      fetchExpenses(sb, { groupIds: ids }),
      sb.from("settlements").select("*").in("group_id", ids).order("created_at", { ascending: false }),
      sb.from("group_members").select("profiles(id, full_name, nickname, avatar_url)").in("group_id", ids),
    ]);
    expenses = e.expenses;
    settlements = (s.data ?? []) as Settlement[];
    ((m.data ?? []) as unknown as { profiles: Profile | Profile[] }[]).forEach((r) => {
      const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
      if (p) names.set(p.id, p);
    });
  }

  // Per-group net for me. Positive = others owe me; negative = I owe.
  let owedToMe = 0;
  let iOwe = 0;
  const groupNet = new Map<string, number>();
  const unpaidMine: { groupId: string; amount: number }[] = []; // my payments nobody has marked yet
  for (const g of allGroups) {
    const ge = expenses.filter((x) => x.group_id === g.id);
    const gs = settlements.filter((x) => x.group_id === g.id);
    const recs = ge.map(toRecord);
    const sr = gs.map((x) => ({ fromUser: x.from_user, toUser: x.to_user, amountCentavos: x.amount_centavos, status: x.status }));
    const net = computeNetBalances(recs, sr);
    const mine = net[me] ?? 0;
    groupNet.set(g.id, mine);
    for (const t of planSettlements(recs, sr)) {
      const claimed = gs.some((x) => x.status === "pending" && x.from_user === t.from && x.to_user === t.to);
      if (t.from === me && !claimed) unpaidMine.push({ groupId: g.id, amount: t.amountCentavos });
    }
    if (mine > 0) owedToMe += mine;
    else iOwe += -mine;
  }

  const catOf = (id: number | null) => cats.find((c: Category) => c.id === id);
  const groupName = (id: string) => allGroups.find((g) => g.id === id)?.name ?? "";
  const recentExpenses = expenses.slice(0, 5);
  const recentSettlements = settlements.filter((s) => s.status === "confirmed").slice(0, 4);
  const pendingForMe = settlements.filter((s) => s.status === "pending" && s.to_user === me);

  const favGroups = groups.map((g) => ({ id: g.id, name: g.name, emoji: catOf(g.category_id)?.emoji ?? "👥", sub: catOf(g.category_id)?.label ?? "Group" }));
  const favExpenses = expenses
    .filter((x) => favKeys.includes(`expense:${x.id}`))
    .map((x) => ({ id: x.id, groupId: x.group_id, name: x.name, emoji: catOf(x.category_id)?.emoji ?? "🧾", groupName: groupName(x.group_id), amountCentavos: x.amount_centavos }));

  return (
    <div className="space-y-8">
      <AutoRefresh seconds={40} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-charcoal-400">Hi,</p>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-forest sm:text-4xl">
            {displayName(profile as Profile)}!
          </h1>
        </div>
        <div className="flex gap-2">
          <Link href="/groups/new" className="btn btn-outline">+ New group</Link>
          {groups.length > 0 && <Link href="/groups?pick=expense" className="btn btn-accent">+ Expense</Link>}
        </div>
      </div>

      {/* Totals */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4" aria-label="Debt summary">
        <div className="banig rounded-xl2 p-5 text-ivory shadow-lift">
          <p className="text-xs font-semibold uppercase tracking-wider text-gold-300">Owed to you</p>
          <p className="mt-2 font-display text-2xl font-extrabold sm:text-4xl"><Money centavos={owedToMe} /></p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-terracotta-500">You owe</p>
          <p className="mt-2 font-display text-2xl font-extrabold text-terracotta-600 sm:text-4xl"><Money centavos={iOwe} /></p>
        </div>
      </section>

      {unpaidMine.length > 0 && (
        <div className="anim-pop rounded-xl2 border border-terracotta-200 bg-terracotta-50 p-4 text-sm">
          <strong className="text-terracotta-600">
            You have {unpaidMine.length} unpaid payment{unpaidMine.length > 1 ? "s" : ""}
          </strong>{" "}
          ({formatPHP(unpaidMine.reduce((a, x) => a + x.amount, 0))}).{" "}
          <Link href={`/groups/${unpaidMine[0].groupId}?tab=balances`} className="font-bold text-forest underline">Pay now</Link>
        </div>
      )}

      {pendingForMe.length > 0 && (
        <div className="rounded-xl2 border border-gold-300 bg-gold-50 p-4 text-sm">
          <strong className="text-gold-700">{pendingForMe.length} payment{pendingForMe.length > 1 ? "s" : ""}</strong> waiting for your confirmation.{" "}
          <Link href={`/groups/${pendingForMe[0].group_id}?tab=balances`} className="font-bold text-forest underline">View</Link>
        </div>
      )}

      {favKeys.length > 0 && (
        <section aria-label="Favorites">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl font-extrabold text-forest">⭐ Favorites</h2>
            <Link href="/favorites" className="inline-flex min-h-[44px] items-center text-sm font-bold text-forest">See all</Link>
          </div>
          <FavoritesSection groups={favGroups} expenses={favExpenses} compact />
        </section>
      )}

      {/* Groups */}
      <section>
        <h2 className="mb-3 font-display text-xl font-extrabold text-forest">Active groups</h2>
        {groups.length === 0 ? (
          <EmptyState
            title="No groups yet"
            body="Create a group for your next dinner, trip, or house expenses — then invite your friends."
            action={<Link href="/groups/new" className="btn btn-primary">Create your first group</Link>}
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {groups.map((g) => {
              const net = groupNet.get(g.id) ?? 0;
              const c = catOf(g.category_id);
              return (
                <li key={g.id} className="card flex items-center pr-1 transition hover:shadow-lift">
                  <Link href={`/groups/${g.id}`} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-4 p-4">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-50 text-2xl" aria-hidden>{c?.emoji ?? "👥"}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{g.name}</span>
                      <span className="block text-xs text-charcoal-400">{c?.label ?? "Group"}</span>
                    </span>
                    <span className="text-right text-sm">
                      {net === 0 ? <span className="text-charcoal-400">All settled</span> : (
                        <>
                          <span className="block text-[11px] text-charcoal-400">{net > 0 ? "Owed to you" : "You owe"}</span>
                          <Money centavos={Math.abs(net)} className={`font-bold ${net > 0 ? "text-forest" : "text-terracotta-600"}`} />
                        </>
                      )}
                    </span>
                  </Link>
                  <FavoriteButton kind="group" id={g.id} label={g.name} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 font-display text-xl font-extrabold text-forest">Recent expenses</h2>
          {recentExpenses.length === 0 ? (
            <p className="card p-5 text-sm text-charcoal-400">No expenses yet.</p>
          ) : (
            <ul className="card divide-y divide-ivory-300">
              {recentExpenses.map((x) => {
                const myShare = x.splits.find((s) => s.user_id === me)?.share_centavos ?? 0;
                return (
                  <li key={x.id}>
                    <Link href={`/groups/${x.group_id}/expenses/${x.id}`} className="flex items-center gap-3 p-4 hover:bg-forest-50/50">
                      <span className="text-xl" aria-hidden>{catOf(x.category_id)?.emoji ?? "🧾"}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold">{x.name}</span>
                        <span className="block truncate text-xs text-charcoal-400">
                          {groupName(x.group_id)} · {x.status === "pending" ? "not paid yet" : <>paid by {payerLabel(x, me, (id) => names.get(id))}</>}
                        </span>
                      </span>
                      <span className="text-right">
                        <Money centavos={x.amount_centavos} className="block text-sm font-bold" />
                        <span className="block text-xs text-charcoal-400">your share: <Money centavos={myShare} /></span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-3 font-display text-xl font-extrabold text-forest">Recent payments</h2>
          {recentSettlements.length === 0 ? (
            <p className="card p-5 text-sm text-charcoal-400">No confirmed payments yet.</p>
          ) : (
            <ul className="card divide-y divide-ivory-300">
              {recentSettlements.map((s) => (
                <li key={s.id} className="flex items-center gap-3 p-4">
                  <Avatar profile={names.get(s.from_user)} size={32} />
                  <span className="min-w-0 flex-1 text-sm">
                    <strong>{s.from_user === me ? "You" : displayName(names.get(s.from_user))}</strong> → <strong>{s.to_user === me ? "you" : displayName(names.get(s.to_user))}</strong>
                    <span className="block text-xs text-charcoal-400">{groupName(s.group_id)}</span>
                  </span>
                  <Money centavos={s.amount_centavos} className="text-sm font-bold" />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
