import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/user";
import { getCategories, getGroupBundle } from "@/lib/data";
import { formatPHP } from "@/lib/engine";
import { buildLedger } from "@/lib/ledger";
import { ExpenseRow, personName } from "@/components/expense-views";
import { Avatar, BackLink, EmptyState, Money, ProgressBar, StatusChip, timeAgo } from "@/components/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { displayName } from "@/lib/types";
import { FavoriteButton } from "@/components/favorites";
import { PendingExpense, QuickAddButton } from "@/components/quick-add";
import { PayBillButton } from "./pay-bill";
import { PayFlow } from "./pay-flow";
import { GroupSettings, type BalanceInfo } from "./group-settings";
import { recordsCsv } from "@/lib/records-csv";
import { GroupPhoto } from "./group-photo";
import { getPaymentMethods, signProofs } from "@/lib/payment-data";
import { InvitePanel, MemberActions, PaymentWatcher, PendingActions, ReminderButton, SettledCelebration, type ClaimInfo } from "./group-client";
import { CategoryIcon, Icon } from "@/components/icons";

export const dynamic = "force-dynamic";

type Tab = "expenses" | "balances" | "members" | "settings";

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
  const user = await getAuthUser();
  const me = user!.id;

  const tab: Tab = (["expenses", "balances", "members", "settings"] as const).includes(searchParams.tab as Tab)
    ? (searchParams.tab as Tab)
    : searchParams.welcome
    ? "members"
    : "expenses";

  // One round trip. Extras only load for the tab that shows them (the default tab stays light).
  const [bundle, cats, infoRes, auditRes] = await Promise.all([
    getGroupBundle(sb, params.id),
    getCategories(sb),
    tab === "settings" ? sb.rpc("group_balance_info", { p_group: params.id }) : null,
    tab === "settings"
      ? sb.from("group_audit_log").select("action, actor, created_at, details").eq("group_id", params.id).order("created_at", { ascending: false }).limit(5)
      : null,
  ]);
  if (!bundle) notFound(); // also what a non-member sees: RLS hides the group entirely
  const { group, members, expenses, settlements, upgraded } = bundle;

  const profileOf = (id: string) => members.find((m) => m.user_id === id)?.profile;
  const nameOf = (id: string) => personName(id, me, profileOf);
  const myRole = members.find((m) => m.user_id === me)?.role ?? "member";
  const isAdmin = myRole === "owner" || myRole === "admin";
  const cat = cats.find((c) => c.id === group.category_id);

  const archived = !!group.archived_at;
  const balanceInfo = (!infoRes || infoRes.error ? null : infoRes.data) as BalanceInfo | null;
  const audit = (!auditRes || auditRes.error ? [] : auditRes.data ?? []) as { action: string; actor: string | null; created_at: string; details: Record<string, string> }[];
  const [allMethods, proofUrls] =
    tab === "balances"
      ? await Promise.all([
          getPaymentMethods(sb, members.map((m) => m.user_id).filter((id) => id !== me)),
          signProofs(sb, settlements.map((s) => s.receipt_path).filter((p): p is string => !!p)),
        ])
      : [[], new Map<string, string>()];
  const methodsOf = (uid: string) => allMethods.filter((m) => m.user_id === uid);
  const ledger = buildLedger(expenses, settlements);
  const { net, plan: transfers, pendingBills, pendingClaims: pending, confirmed: confirmedSettlements } = ledger;
  const payerOptions = members.map((m) => ({ id: m.user_id, name: displayName(m.profile) }));
  const history = settlements.filter((s) => s.status !== "pending");
  const claimsFor = (from: string, to: string) => pending.filter((s) => s.from_user === from && s.to_user === to);
  const unpaidTransfers = transfers.filter((t) => t.remainingCentavos > 0);
  const waitingCount = pending.length;
  const orphanPending = pending.filter((s) => !transfers.some((t) => t.from === s.from_user && t.to === s.to_user));
  const totalOwed = transfers.reduce((a, t) => a + t.amountCentavos, 0);
  const settledAmount = confirmedSettlements.reduce((a, s) => a + s.amount_centavos, 0);
  const progressPct = totalOwed + settledAmount > 0 ? (settledAmount / (totalOwed + settledAmount)) * 100 : 0;
  // people involved in my payments first, then largest amounts
  const sortedTransfers = [...transfers].sort(
    (a, b) =>
      Number(b.from === me || b.to === me) - Number(a.from === me || a.to === me) || b.amountCentavos - a.amountCentavos
  );
  // current members, plus anyone who left while money is still attached to them
  const balanceIds = [...new Set([...members.map((m) => m.user_id), ...Object.keys(net).filter((id) => net[id] !== 0)])];
  const myNet = net[me] ?? 0;
  const months = new Map<string, typeof expenses>();
  for (const e of expenses) {
    const label = new Date(e.expense_date + "T00:00").toLocaleDateString("en-PH", { month: "long", year: "numeric" });
    months.set(label, [...(months.get(label) ?? []), e]);
  }
  const claims: ClaimInfo[] = settlements.map((s) => ({
    id: s.id,
    status: s.status,
    fromId: s.from_user,
    toId: s.to_user,
    fromName: displayName(profileOf(s.from_user)),
    toName: displayName(profileOf(s.to_user)),
    amountCentavos: s.amount_centavos,
  }));

  const tabs: { id: Tab; label: string }[] = [
    { id: "expenses", label: "Expenses" },
    { id: "balances", label: "Balances" },
    { id: "members", label: `Members (${members.length})` },
  ];

  return (
    <div>
      <AutoRefresh />
      <PaymentWatcher claims={claims} me={me} />
      {transfers.length === 0 && confirmedSettlements.length > 0 && <SettledCelebration groupId={group.id} settledCount={confirmedSettlements.length} />}
      <BackLink href="/groups">Groups</BackLink>
      {archived && (
        <div className="anim-pop mb-4 rounded-xl2 border border-ivory-300 bg-ivory-200 p-4 text-sm">
          <strong className="inline-flex items-center gap-1.5"><Icon name="archive" size={16} /> This group is archived.</strong> Expenses are read-only. Payments can still be settled.
          {myRole === "owner" && <> <Link href={`/groups/${group.id}?tab=settings`} className="font-bold text-forest underline">Restore it</Link></>}
        </div>
      )}

      <header className="surface-brand mb-6 rounded-xl3 p-5 text-ivory shadow-lift sm:p-7">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
              <GroupPhoto groupId={group.id} name={group.name} photoUrl={group.photo_url} canEdit={isAdmin} />
            </div>
          <div className="flex shrink-0 items-center gap-1">
            <FavoriteButton kind="group" id={group.id} label={group.name} className="text-ivory hover:!bg-ivory/10" />
            {!archived && (
              <QuickAddButton groupId={group.id} className="btn bg-gold text-charcoal hover:bg-gold-300">
                + Expense
              </QuickAddButton>
            )}
            <Link href={`/groups/${group.id}?tab=settings`} aria-label="Group settings" className="flex h-11 w-11 items-center justify-center rounded-full text-ivory transition hover:bg-ivory/10 active:scale-95">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
            </Link>
          </div>
        </div>
        <div className="mt-3 min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-gold-300">{cat && <CategoryIcon slug={cat.slug} size={16} />}{cat ? cat.label : "Group"}</p>
            <h1 className="mt-1 break-words font-display text-2xl font-extrabold sm:text-4xl">{group.name}</h1>
            {group.description && <p className="mt-1 text-sm text-ivory/80">{group.description}</p>}
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl bg-ivory/10 p-3">
            <dt className="text-xs text-ivory/70">Total spent</dt>
            <dd className="font-display text-xl font-extrabold"><Money centavos={ledger.spentCentavos} /></dd>
            {pendingBills.length > 0 && <dd className="text-[11px] text-ivory/70">+ {formatPHP(ledger.pendingBillsCentavos)} not paid yet</dd>}
          </div>
          <div className="rounded-2xl bg-ivory/10 p-3">
            <dt className="text-xs text-ivory/70">{myNet > 0 ? "You get back" : myNet < 0 ? "You owe" : "Your balance"}</dt>
            <dd className="font-display text-xl font-extrabold">{myNet === 0 ? "All settled" : formatPHP(Math.abs(myNet))}</dd>
          </div>
        </dl>
      </header>

      {expenses.length > 0 && (
        <Link href={`/analytics?group=${group.id}`} className="-mt-3 mb-3 inline-flex min-h-[44px] items-center gap-2 text-sm font-bold text-forest">
          <Icon name="chart" size={18} /> Group analytics
        </Link>
      )}

      <nav className="mb-5 flex gap-1 rounded-full bg-ivory-200 p-1" aria-label="Group sections">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={`/groups/${group.id}?tab=${t.id}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={`flex-1 whitespace-nowrap rounded-full px-2 py-2.5 text-center text-sm font-bold transition ${
              tab === t.id ? "bg-ivory-50 text-forest shadow-card" : "text-charcoal-400 hover:text-forest"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {ledger.broken.length > 0 && (
        <p role="alert" className="mb-5 rounded-2xl bg-terracotta-50 p-3 text-sm text-terracotta-700">
          <strong>Check these records, their amounts don&apos;t add up:</strong>{" "}
          {ledger.broken.map((e, i) => (
            <span key={e.id}>{i > 0 && ", "}<Link className="font-bold underline" href={`/groups/${group.id}/expenses/${e.id}`}>{e.name}</Link></span>
          ))}
        </p>
      )}

      {tab === "expenses" && (
        <section aria-label="Expenses" className="space-y-6">
          {!upgraded && (
            <p className="rounded-2xl bg-gold-50 p-3 text-sm text-gold-700">
              Pending bills and multiple payers need a one-time database update. Ask the app owner to run migration 0002.
            </p>
          )}
          {pendingBills.length > 0 && (
            <div>
              <h2 className="mb-1 font-display text-lg font-extrabold text-forest">Bills to pay</h2>
              <p className="mb-3 text-xs text-charcoal-400">
                {pendingBills.length} bill{pendingBills.length > 1 ? "s" : ""} ({formatPHP(ledger.pendingBillsCentavos)}) not paid yet. Balances change once someone pays.
              </p>
              <ul className="card divide-y divide-ivory-300 border-gold-300">
                {pendingBills.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-3 p-4">
                    <Link href={`/groups/${group.id}/expenses/${e.id}`} className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{e.name}</span>
                      <span className="block text-xs text-charcoal-400">
                        <Money centavos={e.amount_centavos} /> · your share: <Money centavos={e.splits.find((x) => x.user_id === me)?.share_centavos ?? 0} />
                      </span>
                    </Link>
                    <PayBillButton groupId={group.id} expenseId={e.id} amountCentavos={e.amount_centavos} me={me} members={payerOptions} compact />
                  </li>
                ))}
              </ul>
            </div>
          )}
          <PendingExpense groupId={group.id} />
          {expenses.length === 0 ? (
            <EmptyState
              art="split"
              title="Wala pang gastos. Simulan na ang first ambagan!"
              body="Add your first expense, like a dinner or the Airbnb booking."
              action={archived ? undefined : <QuickAddButton groupId={group.id} className="btn btn-accent">+ Add an expense</QuickAddButton>}
            />
          ) : (
            <div className="space-y-5">
              {[...months].map(([month, list]) => (
                <div key={month}>
                  <h2 className="mb-2 px-1 text-sm font-bold text-charcoal-400">{month}</h2>
                  <ul className="card divide-y divide-ivory-300">
                    {list.map((e) => (
                      <ExpenseRow
                        key={e.id}
                        expense={e}
                        me={me}
                        profileOf={profileOf}
                        categorySlug={cats.find((c) => c.id === e.category_id)?.slug}
                        action={<FavoriteButton kind="expense" id={e.id} label={e.name} />}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "balances" && (
        <section aria-label="Balances and payments" className="space-y-8">
          {/* Progress summary: makes "nobody has paid yet" visible */}
          {(totalOwed > 0 || settledAmount > 0) && (
            <div className="card p-5">
              <div className="grid grid-cols-3 gap-3 text-center">
                <Stat label="Unpaid" value={unpaidTransfers.length} tone="terracotta" />
                <Stat label="Waiting" value={waitingCount} tone="gold" />
                <Stat label="Paid" value={confirmedSettlements.length} tone="forest" />
              </div>
              <div className="mt-4">
                <ProgressBar value={progressPct} label="Settled so far" />
                <p className="mt-2 text-xs text-charcoal-400">
                  <strong className="text-forest"><Money centavos={settledAmount} /></strong> paid ·{" "}
                  <strong className="text-terracotta-600"><Money centavos={totalOwed} /></strong> still to go
                </p>
              </div>
            </div>
          )}

          <div>
            <h2 className="mb-3 font-display text-lg font-extrabold text-forest">Who&apos;s the taya?</h2>
            {transfers.length === 0 ? (
              <div className="surface-soft anim-pop rounded-xl2 border border-forest-200 px-6 py-10 text-center">
                <p className="font-display text-2xl font-extrabold text-forest"><span className="mr-1 inline-flex align-middle text-forest"><Icon name="check-circle" size={26} /></span>All settled</p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-charcoal-400">
                  {expenses.length === 0 ? "Add an expense to get started." : "Everyone is even in this group. Walang utang!"}
                </p>
              </div>
            ) : (
              <ul className="card divide-y divide-ivory-300">
                {sortedTransfers.map((t) => {
                  const claims = claimsFor(t.from, t.to);
                  const mine = t.from === me || t.to === me;
                  return (
                    <li key={`${t.from}-${t.to}`} className={`flex flex-wrap items-center gap-3 p-4 ${mine ? "bg-gold-50/40" : ""}`}>
                      <Avatar profile={profileOf(t.from)} size={40} />
                      <span className="min-w-0 flex-1 text-sm">
                        <strong>{nameOf(t.from)}</strong> {t.from === me ? "pay" : "pays"} <strong>{nameOf(t.to)}</strong>
                        <span className="mt-0.5 block text-xl font-extrabold text-terracotta-600"><Money centavos={t.amountCentavos} /></span>
                        {claims.length === 0 && <span className="mt-1.5 block"><StatusChip status="unpaid" /></span>}
                      </span>

                      {claims.length === 0 &&
                        (t.from === me ? (
                          <PayFlow groupId={group.id} to={t.to} toName={nameOf(t.to)} amountCentavos={t.amountCentavos} methods={methodsOf(t.to)} />
                        ) : t.to === me ? (
                          <ReminderButton groupId={group.id} to={t.from} toName={nameOf(t.from)} amountCentavos={t.amountCentavos} />
                        ) : null)}

                      {/* each claim shows ITS amount: that is what "Got it" confirms */}
                      {claims.map((claim) => (
                        <div key={claim.id} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl bg-ivory-200 p-3">
                          <span className="min-w-0 text-sm">
                            <span className="block font-bold"><Money centavos={claim.amount_centavos} /> sent</span>
                            <span className="mt-1 flex flex-wrap items-center gap-2">
                              <StatusChip status="waiting" />
                              <span className="text-xs text-charcoal-400">marked {timeAgo(claim.created_at)}{claim.method ? ` · ${claim.method}` : ""}</span>
                              {claim.receipt_path && proofUrls.get(claim.receipt_path) && (
                                <a href={proofUrls.get(claim.receipt_path)} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-forest underline">View receipt</a>
                              )}
                            </span>
                          </span>
                          <PendingActions groupId={group.id} settlementId={claim.id} isReceiver={claim.to_user === me} isCreator={claim.created_by === me} />
                        </div>
                      ))}
                      {t.claimedCentavos > 0 && t.claimedCentavos !== t.amountCentavos && (
                        <p className="w-full text-xs font-semibold text-terracotta-600">
                          {t.claimedCentavos < t.amountCentavos
                            ? `${formatPHP(t.remainingCentavos)} will still be owed after this is confirmed.`
                            : `This is ${formatPHP(t.claimedCentavos - t.amountCentavos)} more than what is now owed. If confirmed, the extra is owed back.`}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="hint">Fewest payments needed to settle everyone. A payment only counts after the receiver confirms it.</p>
          </div>

          {orphanPending.length > 0 && (
            <div>
              <h2 className="mb-3 font-display text-lg font-extrabold text-forest">Other payments waiting for confirmation</h2>
              <ul className="card divide-y divide-ivory-300">
                {orphanPending.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-3 p-4">
                    <span className="min-w-0 flex-1 text-sm">
                      <strong>{nameOf(s.from_user)}</strong> {s.from_user === me ? "say you" : "says they"} paid <strong>{nameOf(s.to_user)}</strong>{" "}
                      <Money centavos={s.amount_centavos} className="font-bold" />
                      <span className="mt-1.5 flex flex-wrap items-center gap-2">
                        <StatusChip status="waiting" />
                        {s.receipt_path && proofUrls.get(s.receipt_path!) && (
                          <a href={proofUrls.get(s.receipt_path!)} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-forest underline">View receipt</a>
                        )}
                      </span>
                    </span>
                    <PendingActions groupId={group.id} settlementId={s.id} isReceiver={s.to_user === me} isCreator={s.created_by === me} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <h2 className="mb-1 font-display text-lg font-extrabold text-forest">Everyone&apos;s balance</h2>
            <p className="mb-3 text-xs text-charcoal-400">Tap a name to see how it&apos;s computed.</p>
            <ul className="card divide-y divide-ivory-300">
              {balanceIds.map((id) => {
                const t = ledger.totals[id] ?? { paid: 0, share: 0, sent: 0, received: 0, net: 0 };
                const v = t.net;
                return (
                  <li key={id}>
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center gap-3 p-4">
                        <Avatar profile={profileOf(id)} size={36} />
                        <span className="min-w-0 flex-1 truncate text-sm font-bold">{nameOf(id)}</span>
                        <span className="text-right text-sm">
                          <span className="block text-[11px] text-charcoal-400">{v > 0 ? "Gets back" : v < 0 ? "Owes" : "All settled"}</span>
                          {v !== 0 && <Money centavos={Math.abs(v)} className={`font-extrabold ${v > 0 ? "text-forest" : "text-terracotta-600"}`} />}
                        </span>
                        <span aria-hidden className="text-charcoal-300 transition-transform group-open:rotate-90">›</span>
                      </summary>
                      <dl className="space-y-1 bg-ivory-100 px-4 py-3 text-sm">
                        <Line label="Paid for bills" value={formatPHP(t.paid)} />
                        <Line label="Own share of bills" value={`− ${formatPHP(t.share)}`} />
                        {t.sent > 0 && <Line label="Payments sent" value={`+ ${formatPHP(t.sent)}`} />}
                        {t.received > 0 && <Line label="Payments received" value={`− ${formatPHP(t.received)}`} />}
                        <div className="border-t border-ivory-300 pt-1 font-extrabold">
                          <Line label="Balance" value={formatPHP(v)} />
                        </div>
                      </dl>
                    </details>
                  </li>
                );
              })}
            </ul>
            {balanceIds.length > members.length && <p className="hint">A former member still has a balance. They can rejoin with the invite code to settle it.</p>}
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
                        {s.method ? ` · ${s.method}` : ""}
                      </span>
                    </span>
                    <Money centavos={s.amount_centavos} className="font-bold" />
                    {s.status === "confirmed" ? <StatusChip status="paid" /> : <span className="chip chip-off !min-h-0 !py-1 text-xs">Not received</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {tab === "settings" && (
        <section aria-label="Group settings" className="space-y-5">
          <GroupSettings
            groupId={group.id}
            groupName={group.name}
            role={myRole}
            archived={archived}
            info={balanceInfo}
            myNetCentavos={myNet}
            myPendingClaims={pending.filter((x) => x.from_user === me || x.to_user === me).length}
            otherMembers={members.filter((m) => m.user_id !== me).map((m) => ({ id: m.user_id, name: displayName(m.profile) }))}
            csv={recordsCsv(expenses, settlements, (id) => displayName(profileOf(id)))}
          />
          {audit.length > 0 && (
            <div>
              <h2 className="mb-2 font-display text-lg font-extrabold text-forest">Recent changes</h2>
              <ul className="card divide-y divide-ivory-300 text-sm">
                {audit.map((a, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 p-4">
                    <span>
                      <strong>{a.actor === me ? "You" : displayName(profileOf(a.actor ?? ""))}</strong>{" "}
                      {{ archived: "archived the group", restored: "restored the group", deleted: "deleted the group", member_left: "left the group", member_removed: "removed a member", ownership_transferred: "transferred ownership" }[a.action] ?? a.action}
                    </span>
                    <span className="shrink-0 text-xs text-charcoal-400">{timeAgo(a.created_at)}</span>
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
                {m.user_id === me ? (
                  m.role !== "owner" && <Link href={`/groups/${group.id}?tab=settings`} className="inline-flex min-h-[44px] items-center rounded-full px-3 text-sm font-bold text-terracotta-600 hover:bg-terracotta-50">Leave…</Link>
                ) : (
                  <MemberActions groupId={group.id} userId={m.user_id} canRemove={isAdmin && m.role !== "owner"} />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: "terracotta" | "gold" | "forest" }) {
  const color = { terracotta: "text-terracotta-600", gold: "text-gold-700", forest: "text-forest" }[tone];
  return (
    <div className="rounded-2xl bg-ivory-100 py-3">
      <p className={`font-display text-3xl font-extrabold ${color}`}>{value}</p>
      <p className="text-xs font-semibold text-charcoal-400">{label}</p>
    </div>
  );
}
