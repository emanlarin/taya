import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/user";
import { formatPHP } from "@/lib/engine";
import { buildLedger } from "@/lib/ledger";
import { ExpenseRow } from "@/components/expense-views";
import { AutoRefresh } from "@/components/auto-refresh";
import { Avatar, EmptyState, Money, GroupAvatar } from "@/components/ui";
import { displayName, type Category, type Expense, type Group, type Profile } from "@/lib/types";
import { fetchExpenses, fetchSettlements, getCategories, getFavoriteKeys } from "@/lib/data";
import { FavoriteButton, FavoritesSection } from "@/components/favorites";
import { Icon } from "@/components/icons";
import { Art, HatiCoin } from "@/components/brand";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const sb = createClient();
  const user = await getAuthUser();
  const me = user!.id;

  // RLS guarantees we only ever receive groups/expenses the user belongs to.
  const [{ data: groupsRaw, error: groupsError }, cats, { data: profile }, favKeys, e, settlements, m] = await Promise.all([
    sb.from("groups").select("*").order("created_at", { ascending: false }),
    getCategories(sb),
    sb.from("profiles").select("id, full_name, nickname, avatar_url").eq("id", me).maybeSingle(),
    getFavoriteKeys(sb),
    fetchExpenses(sb, {}),
    fetchSettlements(sb),
    sb.from("group_members").select("profiles(id, full_name, nickname, avatar_url)"),
  ]);
  if (groupsError) throw new Error(`Couldn't load groups: ${groupsError.message}`);
  // Archived groups still count toward what you owe / are owed, so balances never silently disappear.
  const allGroups = (groupsRaw ?? []) as Group[];
  const groups = allGroups.filter((g) => !g.archived_at);

  const expenses: Expense[] = e.expenses;
  const names = new Map<string, Profile>();
  ((m.data ?? []) as unknown as { profiles: Profile | Profile[] }[]).forEach((r) => {
    const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
    if (p) names.set(p.id, p);
  });

  // Per-group net for me. Positive = others owe me; negative = I owe.
  let owedToMe = 0;
  let iOwe = 0;
  const groupNet = new Map<string, number>();
  const unpaidMine: { groupId: string; amount: number }[] = []; // my payments nobody has marked yet
  for (const g of allGroups) {
    const ledger = buildLedger(
      expenses.filter((x) => x.group_id === g.id),
      settlements.filter((x) => x.group_id === g.id)
    );
    const mine = ledger.net[me] ?? 0;
    groupNet.set(g.id, mine);
    for (const t of ledger.plan) {
      if (t.from === me && t.remainingCentavos > 0) unpaidMine.push({ groupId: g.id, amount: t.remainingCentavos });
    }
    if (mine > 0) owedToMe += mine;
    else iOwe += -mine;
  }

  const catOf = (id: number | null) => cats.find((c: Category) => c.id === id);
  const groupName = (id: string) => allGroups.find((g) => g.id === id)?.name ?? "";
  const recentExpenses = expenses.slice(0, 5);
  const recentSettlements = settlements.filter((s) => s.status === "confirmed").slice(0, 4);
  const pendingForMe = settlements.filter((s) => s.status === "pending" && s.to_user === me);

  const favGroups = groups.map((g) => ({ id: g.id, name: g.name, photoUrl: g.photo_url, sub: catOf(g.category_id)?.label ?? "Group" }));
  const favExpenses = expenses
    .filter((x) => favKeys.includes(`expense:${x.id}`))
    .map((x) => ({ id: x.id, groupId: x.group_id, name: x.name, slug: catOf(x.category_id)?.slug ?? "", groupName: groupName(x.group_id), amountCentavos: x.amount_centavos }));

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

      {allGroups.length === 0 && (
        <section className="surface-brand rounded-xl3 p-6 text-ivory">
          <Art name="group" className="mx-auto w-48 text-gold-300" />
          <h2 className="mt-3 font-display text-2xl font-extrabold">Start your first group</h2>
          <p className="mt-1 text-sm text-ivory/80">Create one and invite friends, or join theirs with a code.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/groups/new" className="btn bg-gold text-charcoal hover:bg-gold-300">Create a group</Link>
            <Link href="/groups" className="btn border border-ivory/30 text-ivory">Join with a code</Link>
            <Link href="/welcome" className="btn text-ivory underline">See how it works</Link>
          </div>
        </section>
      )}

      {allGroups.length > 0 && (
        <>
      {/* Totals */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4" aria-label="Debt summary">
        <div className="surface-brand rounded-xl2 p-5 text-ivory shadow-lift">
          <p className="text-sm font-semibold text-ivory/80">Owed to you</p>
          <p className="mt-2 font-display text-2xl font-extrabold sm:text-4xl"><Money centavos={owedToMe} /></p>
        </div>
        <div className="card p-5">
          <p className="text-sm font-semibold text-charcoal-500">You owe</p>
          <p className="mt-2 font-display text-2xl font-extrabold text-terracotta-600 sm:text-4xl"><Money centavos={iOwe} /></p>
        </div>
      </section>

      {expenses.length > 0 && (
        <Link href="/analytics" className="card flex min-h-[44px] items-center gap-3 p-4 transition hover:shadow-lift">
          <HatiCoin parts={4} size={44} className="shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">See where the money went</span>
            <span className="block text-xs text-charcoal-400">Your share, trends, categories and payments</span>
          </span>
          <span aria-hidden className="text-charcoal-300">›</span>
        </Link>
      )}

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
            <h2 className="flex items-center gap-2 font-display text-xl font-extrabold text-forest"><Icon name="star" size={20} className="text-gold" /> Favorites</h2>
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
                <li key={g.id} className="card flex min-w-0 items-center pr-1 transition hover:shadow-lift">
                  <Link href={`/groups/${g.id}`} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-4 p-4">
                    <GroupAvatar name={g.name} photoUrl={g.photo_url} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 break-words font-bold">{g.name}</span>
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
        <section className="min-w-0">
          <h2 className="mb-3 font-display text-xl font-extrabold text-forest">Recent expenses</h2>
          {recentExpenses.length === 0 ? (
            <p className="card p-5 text-sm text-charcoal-400">No expenses yet.</p>
          ) : (
            <ul className="card divide-y divide-ivory-300">
              {recentExpenses.map((x) => (
                <ExpenseRow
                  key={x.id}
                  expense={x}
                  me={me}
                  profileOf={(id) => names.get(id)}
                  categorySlug={catOf(x.category_id)?.slug}
                  context={groupName(x.group_id)}
                />
              ))}
            </ul>
          )}
        </section>

        <section className="min-w-0">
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
        </>
      )}
    </div>
  );
}
