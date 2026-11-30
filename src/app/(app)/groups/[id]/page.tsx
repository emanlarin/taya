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
  return { title: data?.name ?? "Grupo" };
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
  const nameOf = (id: string) => (id === me ? "Ikaw" : displayName(profileOf(id)));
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
    { id: "expenses", label: "Gastos" },
    { id: "balances", label: "Balanse" },
    { id: "members", label: `Miyembro (${members.length})` },
  ];

  return (
    <div>
      <BackLink href="/groups">Mga Grupo</BackLink>

      <header className="banig mb-6 rounded-xl3 p-5 text-ivory shadow-lift sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gold-300">{cat ? `${cat.emoji} ${cat.label}` : "Grupo"}</p>
            <h1 className="mt-1 break-words font-display text-2xl font-extrabold sm:text-4xl">{group.name}</h1>
            {group.description && <p className="mt-1 text-sm text-ivory/80">{group.description}</p>}
          </div>
          <Link href={`/groups/${group.id}/expenses/new`} className="btn shrink-0 bg-gold text-charcoal hover:bg-gold-300">
            + Gastos
          </Link>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl bg-ivory/10 p-3">
            <dt className="text-xs text-ivory/70">Kabuuang gastos</dt>
            <dd className="font-display text-xl font-extrabold"><Money centavos={totalSpent} /></dd>
          </div>
          <div className="rounded-2xl bg-ivory/10 p-3">
            <dt className="text-xs text-ivory/70">Balanse mo</dt>
            <dd className="font-display text-xl font-extrabold">
              {(net[me] ?? 0) === 0 ? "Okay na" : (net[me] ?? 0) > 0 ? `+${formatPHP(net[me])}` : formatPHP(net[me])}
            </dd>
          </div>
        </dl>
      </header>

      <nav className="mb-5 flex gap-1 rounded-full bg-ivory-200 p-1" aria-label="Mga seksyon ng grupo">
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
        <section aria-label="Mga gastos">
          {expenses.length === 0 ? (
            <EmptyState
              title="Wala pang gastos"
              body="Idagdag ang unang gastos — halimbawa ang kinain ninyo o ang booking ng Airbnb."
              action={<Link href={`/groups/${group.id}/expenses/new`} className="btn btn-accent">+ Magdagdag ng gastos</Link>}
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
                          {new Date(e.expense_date + "T00:00").toLocaleDateString("fil-PH", { month: "short", day: "numeric" })} · binayaran ni {nameOf(e.paid_by).toLowerCase() === "ikaw" ? "ikaw" : nameOf(e.paid_by)}
                        </span>
                      </span>
                      <span className="text-right">
                        <Money centavos={e.amount_centavos} className="block font-bold" />
                        <span className="block text-xs text-charcoal-400">
                          {mine !== undefined ? <>bahagi mo: <Money centavos={mine} /></> : "hindi ka kasali"}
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
        <section aria-label="Balanse at bayaran" className="space-y-8">
          {pending.length > 0 && (
            <div>
              <h2 className="mb-3 font-display text-lg font-extrabold text-forest">Naghihintay ng confirmation</h2>
              <ul className="card divide-y divide-ivory-300">
                {pending.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-3 p-4">
                    <span className="min-w-0 flex-1 text-sm">
                      <strong>{nameOf(s.from_user)}</strong> ang nagsabing nabayaran na si <strong>{nameOf(s.to_user)}</strong> ng{" "}
                      <Money centavos={s.amount_centavos} className="font-bold" />
                      {s.method && <span className="text-charcoal-400"> via {s.method}</span>}
                    </span>
                    <PendingActions groupId={group.id} settlementId={s.id} isReceiver={s.to_user === me} isCreator={s.created_by === me} />
                  </li>
                ))}
              </ul>
              <p className="hint">Hindi pa binibilang ang mga ito hangga&apos;t hindi kinukumpirma ng tatanggap.</p>
            </div>
          )}

          <div>
            <h2 className="mb-3 font-display text-lg font-extrabold text-forest">Sino ang taya?</h2>
            {transfers.length === 0 ? (
              <EmptyState title="Wala nang utang 🎉" body="Lahat ay okay na sa grupong ito." />
            ) : (
              <ul className="card divide-y divide-ivory-300">
                {transfers.map((t) => (
                  <li key={`${t.from}-${t.to}`} className="flex flex-wrap items-center gap-3 p-4">
                    <Avatar profile={profileOf(t.from)} size={36} />
                    <span className="min-w-0 flex-1 text-sm">
                      <strong>{nameOf(t.from)}</strong> magbabayad kay <strong>{nameOf(t.to)}</strong>
                      <span className="block"><Money centavos={t.amountCentavos} className="text-lg font-extrabold text-terracotta-600" /></span>
                    </span>
                    {t.from === me && !hasPendingFor(t.from, t.to) && (
                      <PayButton groupId={group.id} to={t.to} toName={displayName(profileOf(t.to))} amountCentavos={t.amountCentavos} />
                    )}
                    {t.to === me && <ReminderButton groupId={group.id} to={t.from} amountCentavos={t.amountCentavos} />}
                    {hasPendingFor(t.from, t.to) && <span className="chip chip-on">Naghihintay</span>}
                  </li>
                ))}
              </ul>
            )}
            <p className="hint">Pinakamaliit na bilang ng bayaran para maging zero ang lahat.</p>
          </div>

          <div>
            <h2 className="mb-3 font-display text-lg font-extrabold text-forest">Balanse ng bawat isa</h2>
            <ul className="card divide-y divide-ivory-300">
              {members.map((m) => {
                const v = net[m.user_id] ?? 0;
                return (
                  <li key={m.user_id} className="flex items-center gap-3 p-4">
                    <Avatar profile={m.profile} size={36} />
                    <span className="flex-1 text-sm font-bold">{nameOf(m.user_id)}</span>
                    <span className="text-right text-sm">
                      <span className="block text-[11px] text-charcoal-400">{v > 0 ? "Tatanggap" : v < 0 ? "Magbabayad" : "Okay na"}</span>
                      {v !== 0 && <Money centavos={Math.abs(v)} className={`font-bold ${v > 0 ? "text-forest" : "text-terracotta-600"}`} />}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {history.length > 0 && (
            <div>
              <h2 className="mb-3 font-display text-lg font-extrabold text-forest">Kasaysayan ng bayad</h2>
              <ul className="card divide-y divide-ivory-300">
                {history.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 p-4 text-sm">
                    <span className="flex-1">
                      {nameOf(s.from_user)} → {nameOf(s.to_user)}
                      <span className="block text-xs text-charcoal-400">
                        {new Date(s.created_at).toLocaleDateString("fil-PH", { month: "short", day: "numeric", year: "numeric" })}
                      </span>
                    </span>
                    <Money centavos={s.amount_centavos} className="font-bold" />
                    <span className={`chip ${s.status === "confirmed" ? "chip-on" : "chip-off"}`}>
                      {s.status === "confirmed" ? "Na-confirm" : "Tinanggihan"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {tab === "members" && (
        <section aria-label="Mga miyembro" className="space-y-6">
          {searchParams.welcome && (
            <div className="rounded-xl2 border border-gold-300 bg-gold-50 p-4 text-sm">
              <strong>Nagawa na ang grupo!</strong> I-share ang link o code sa ibaba para makasali ang mga kasama mo.
            </div>
          )}
          <InvitePanel groupId={group.id} code={group.invite_code} canRotate={isAdmin} />
          <ul className="card divide-y divide-ivory-300">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-3 p-4">
                <Avatar profile={m.profile} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{displayName(m.profile)}{m.user_id === me && " (ikaw)"}</span>
                  <span className="block text-xs text-charcoal-400">{m.role === "owner" ? "May-ari" : m.role === "admin" ? "Admin" : "Miyembro"}</span>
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
