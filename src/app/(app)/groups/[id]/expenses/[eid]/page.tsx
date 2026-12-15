import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/user";
import { getCategories, getGroupBundle } from "@/lib/data";
import { Avatar, BackLink, Money } from "@/components/ui";
import { payerLabel } from "@/lib/expense-records";
import { PayBillButton } from "../../pay-bill";
import { displayName } from "@/lib/types";
import { DeleteExpenseButton } from "./delete-button";
import { FavoriteButton } from "@/components/favorites";
import { CategoryIcon } from "@/components/icons";

export const metadata = { title: "Expense" };
export const dynamic = "force-dynamic";

const METHOD_LABEL: Record<string, string> = {
  equal: "Equal",
  unequal: "Unequal",
  percentage: "Percentage",
  shares: "Shares",
  itemized: "By item",
  custom: "Custom",
  accommodation: "Per night",
};

export default async function ExpensePage({ params }: { params: { id: string; eid: string } }) {
  const sb = createClient();
  const user = await getAuthUser();
  const [bundle, cats] = await Promise.all([getGroupBundle(sb, params.id), getCategories(sb)]);
  if (!bundle) notFound();
  const e = bundle.expenses.find((x) => x.id === params.eid);
  if (!e) notFound();

  const prof = (id: string) => bundle.members.find((m) => m.user_id === id)?.profile;
  const me = user!.id;
  const admin = bundle.members.find((m) => m.user_id === me)?.role !== "member";
  const canEdit = !bundle.group.archived_at && (e.created_by === me || admin);
  const cat = cats.find((c) => c.id === e.category_id);

  let receiptUrl: string | null = null;
  if (e.receipt_path) {
    const { data } = await sb.storage.from("receipts").createSignedUrl(e.receipt_path, 60 * 10);
    receiptUrl = data?.signedUrl ?? null;
  }

  return (
    <div className="mx-auto max-w-xl">
      <BackLink href={`/groups/${params.id}`}>{bundle.group.name}</BackLink>
      <div className="card overflow-hidden">
        <div className="inabel-band" />
        <div className="p-5 sm:p-6">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-charcoal-400">{cat && <CategoryIcon slug={cat.slug} size={16} />}{cat ? cat.label : "Expense"}</p>
          <div className="mt-1 flex items-start justify-between gap-2">
            <h1 className="font-display text-2xl font-extrabold text-forest">{e.name}</h1>
            <FavoriteButton kind="expense" id={e.id} label={e.name} className="-mr-2 -mt-1" />
          </div>
          <p className="mt-2 font-display text-4xl font-extrabold"><Money centavos={e.amount_centavos} /></p>
          <p className="mt-2 text-sm text-charcoal-400">
            {new Date(e.expense_date + "T00:00").toLocaleDateString("en-PH", { dateStyle: "long" })} · {e.status === "pending" ? <strong>not paid yet</strong> : <>paid by <strong>{payerLabel(e, me, prof)}</strong></>} · {METHOD_LABEL[e.split_method] ?? e.split_method}
          </p>
          {e.status === "pending" && !bundle.group.archived_at && (
            <div className="mt-4 rounded-2xl border border-gold-300 bg-gold-50 p-4">
              <p className="text-sm"><strong className="text-gold-700">Pending bill.</strong> Nobody has paid this yet, so it doesn&apos;t affect balances.</p>
              <div className="mt-3">
                <PayBillButton groupId={params.id} expenseId={e.id} amountCentavos={e.amount_centavos} me={me} members={bundle.members.map((m) => ({ id: m.user_id, name: displayName(m.profile) }))} />
              </div>
            </div>
          )}
          {e.status !== "pending" && e.payments.length > 1 && (
            <ul className="mt-4 space-y-1 rounded-2xl bg-ivory-200 p-3 text-sm">
              {e.payments.map((p) => (
                <li key={p.user_id} className="flex justify-between"><span>{p.user_id === me ? "You" : displayName(prof(p.user_id))} paid</span><Money centavos={p.amount_centavos} className="font-bold" /></li>
              ))}
            </ul>
          )}
          {e.notes && <p className="mt-4 rounded-2xl bg-ivory-200 p-3 text-sm">{e.notes}</p>}
        </div>
      </div>

      <h2 className="mb-3 mt-8 font-display text-lg font-extrabold text-forest">Everyone's share</h2>
      <ul className="card divide-y divide-ivory-300">
        {e.splits.map((s) => (
          <li key={s.user_id} className="flex items-center gap-3 p-4">
            <Avatar profile={prof(s.user_id)} size={36} />
            <span className="min-w-0 flex-1 text-sm">
              <span className="block font-bold">{s.user_id === me ? "You" : displayName(prof(s.user_id))}</span>
              {s.covered_by && <span className="block text-xs text-charcoal-400">covered by {s.covered_by === me ? "you" : displayName(prof(s.covered_by))}</span>}
            </span>
            <Money centavos={s.share_centavos} className="font-bold" />
          </li>
        ))}
      </ul>

      {receiptUrl && (
        <a href={receiptUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline mt-6 w-full">
          View receipt
        </a>
      )}

      {canEdit && (
        <div className="mt-6 flex gap-3">
          <Link href={`/groups/${params.id}/expenses/${e.id}/edit`} className="btn btn-outline flex-1">Edit</Link>
          <DeleteExpenseButton groupId={params.id} expenseId={e.id} />
        </div>
      )}
    </div>
  );
}
