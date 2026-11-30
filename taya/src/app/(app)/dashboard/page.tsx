import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { computeNetBalances } from "@/lib/engine";
import { Avatar, EmptyState, Money } from "@/components/ui";
import { displayName, type Category, type Expense, type Group, type Profile, type Settlement } from "@/lib/types";
import { getCategories } from "@/lib/data";

export const metadata = { title: "Home" };
export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const me = user!.id;

  // RLS guarantees we only ever receive groups/expenses the user belongs to.
  const [{ data: groupsRaw }, cats, { data: profile }] = await Promise.all([
    sb.from("groups").select("*").is("archived_at", null).order("created_at", { ascending: false }),
    getCategories(sb),
    sb.from("profiles").select("id, full_name, nickname, avatar_url").eq("id", me).maybeSingle(),
  ]);
  const groups = (groupsRaw ?? []) as Group[];
  const ids = groups.map((g) => g.id);

  let expenses: Expense[] = [];
  let settlements: Settlement[] = [];
  const names = new Map<string, Profile>();

  if (ids.length) {
    const [e, s, m] = await Promise.all([
      sb.from("expenses").select("*, expense_splits(user_id, share_centavos)").in("group_id", ids).order("created_at", { ascending: false }),
      sb.from("settlements").select("*").in("group_id", ids).order("created_at", { ascending: false }),
      sb.from("group_members").select("profiles(id, full_name, nickname, avatar_url)").in("group_id", ids),
    ]);
    expenses = ((e.data ?? []) as unknown as (Omit<Expense, "splits"> & { expense_splits: Expense["splits"] })[]).map(
      ({ expense_splits, ...r }) => ({ ...r, splits: expense_splits ?? [] })
    );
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
  for (const g of groups) {
    const ge = expenses.filter((x) => x.group_id === g.id);
    const gs = settlements.filter((x) => x.group_id === g.id);
    const net = computeNetBalances(
      ge.map((x) => ({
        id: x.id,
        paidBy: x.paid_by,
        amountCentavos: x.amount_centavos,
        splits: Object.fromEntries(x.splits.map((p) => [p.user_id, p.share_centavos])),
      })),
      gs.map((x) => ({ fromUser: x.from_user, toUser: x.to_user, amountCentavos: x.amount_centavos, status: x.status }))
    );
    const mine = net[me] ?? 0;
    groupNet.set(g.id, mine);
    if (mine > 0) owedToMe += mine;
    else iOwe += -mine;
  }

  const catOf = (id: number | null) => cats.find((c: Category) => c.id === id);
  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? "";
  const recentExpenses = expenses.slice(0, 5);
  const recentSettlements = settlements.filter((s) => s.status === "confirmed").slice(0, 4);
  const pendingForMe = settlements.filter((s) => s.status === "pending" && s.to_user === me);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-charcoal-400">Mabuhay,</p>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-forest sm:text-4xl">
            {displayName(profile as Profile)}!
          </h1>
        </div>
        <div className="flex gap-2">
          <Link href="/groups/new" className="btn btn-outline">+ Bagong grupo</Link>
          {groups.length > 0 && <Link href="/groups?pick=expense" className="btn btn-accent">+ Gastos</Link>}
        </div>
      </div>

      {/* Totals */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4" aria-label="Buod ng utang">
        <div className="banig rounded-xl2 p-5 text-ivory shadow-lift">
          <p className="text-xs font-semibold uppercase tracking-wider text-gold-300">Utang sa iyo</p>
          <p className="mt-2 font-display text-2xl font-extrabold sm:text-4xl"><Money centavos={owedToMe} /></p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-terracotta-500">Utang mo</p>
          <p className="mt-2 font-display text-2xl font-extrabold text-terracotta-600 sm:text-4xl"><Money centavos={iOwe} /></p>
        </div>
      </section>

      {pendingForMe.length > 0 && (
        <div className="rounded-xl2 border border-gold-300 bg-gold-50 p-4 text-sm">
          <strong className="text-gold-700">{pendingForMe.length} bayad</strong> ang naghihintay ng confirmation mo.{" "}
          <Link href={`/groups/${pendingForMe[0].group_id}?tab=balances`} className="font-bold text-forest underline">Tingnan</Link>
        </div>
      )}

      {/* Groups */}
      <section>
        <h2 className="mb-3 font-display text-xl font-extrabold text-forest">Mga aktibong grupo</h2>
        {groups.length === 0 ? (
          <EmptyState
            title="Wala ka pang grupo"
            body="Gumawa ng grupo para sa susunod ninyong kainan, biyahe, o gastusin sa bahay — tapos i-invite ang kasama mo."
            action={<Link href="/groups/new" className="btn btn-primary">Gumawa ng unang grupo</Link>}
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {groups.map((g) => {
              const net = groupNet.get(g.id) ?? 0;
              const c = catOf(g.category_id);
              return (
                <li key={g.id}>
                  <Link href={`/groups/${g.id}`} className="card flex items-center gap-4 p-4 transition hover:shadow-lift">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-50 text-2xl" aria-hidden>{c?.emoji ?? "👥"}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{g.name}</span>
                      <span className="block text-xs text-charcoal-400">{c?.label ?? "Grupo"}</span>
                    </span>
                    <span className="text-right text-sm">
                      {net === 0 ? <span className="text-charcoal-400">Okay na</span> : (
                        <>
                          <span className="block text-[11px] text-charcoal-400">{net > 0 ? "Utang sa iyo" : "Utang mo"}</span>
                          <Money centavos={Math.abs(net)} className={`font-bold ${net > 0 ? "text-forest" : "text-terracotta-600"}`} />
                        </>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 font-display text-xl font-extrabold text-forest">Kamakailang gastos</h2>
          {recentExpenses.length === 0 ? (
            <p className="card p-5 text-sm text-charcoal-400">Wala pang naidagdag na gastos.</p>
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
                          {groupName(x.group_id)} · binayaran ni {x.paid_by === me ? "ikaw" : displayName(names.get(x.paid_by))}
                        </span>
                      </span>
                      <span className="text-right">
                        <Money centavos={x.amount_centavos} className="block text-sm font-bold" />
                        <span className="block text-xs text-charcoal-400">bahagi mo: <Money centavos={myShare} /></span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-3 font-display text-xl font-extrabold text-forest">Kamakailang bayad</h2>
          {recentSettlements.length === 0 ? (
            <p className="card p-5 text-sm text-charcoal-400">Wala pang nakumpirmang bayad.</p>
          ) : (
            <ul className="card divide-y divide-ivory-300">
              {recentSettlements.map((s) => (
                <li key={s.id} className="flex items-center gap-3 p-4">
                  <Avatar profile={names.get(s.from_user)} size={32} />
                  <span className="min-w-0 flex-1 text-sm">
                    <strong>{s.from_user === me ? "Ikaw" : displayName(names.get(s.from_user))}</strong> → <strong>{s.to_user === me ? "ikaw" : displayName(names.get(s.to_user))}</strong>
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
