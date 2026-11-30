import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCategories, getGroupBundle } from "@/lib/data";
import { Avatar, BackLink, Money } from "@/components/ui";
import { displayName } from "@/lib/types";
import { DeleteExpenseButton } from "./delete-button";

export const metadata = { title: "Gastos" };
export const dynamic = "force-dynamic";

const METHOD_LABEL: Record<string, string> = {
  equal: "Pantay-pantay",
  unequal: "Hindi pantay",
  percentage: "Porsyento",
  shares: "Shares",
  itemized: "Per item",
  custom: "Custom",
  accommodation: "Per gabi",
};

export default async function ExpensePage({ params }: { params: { id: string; eid: string } }) {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const [bundle, cats] = await Promise.all([getGroupBundle(sb, params.id), getCategories(sb)]);
  if (!bundle) notFound();
  const e = bundle.expenses.find((x) => x.id === params.eid);
  if (!e) notFound();

  const prof = (id: string) => bundle.members.find((m) => m.user_id === id)?.profile;
  const me = user!.id;
  const admin = bundle.members.find((m) => m.user_id === me)?.role !== "member";
  const canEdit = e.created_by === me || admin;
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
          <p className="text-sm font-semibold text-charcoal-400">{cat ? `${cat.emoji} ${cat.label}` : "Gastos"}</p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-forest">{e.name}</h1>
          <p className="mt-2 font-display text-4xl font-extrabold"><Money centavos={e.amount_centavos} /></p>
          <p className="mt-2 text-sm text-charcoal-400">
            {new Date(e.expense_date + "T00:00").toLocaleDateString("fil-PH", { dateStyle: "long" })} · binayaran ni{" "}
            <strong>{e.paid_by === me ? "ikaw" : displayName(prof(e.paid_by))}</strong> · {METHOD_LABEL[e.split_method] ?? e.split_method}
          </p>
          {e.notes && <p className="mt-4 rounded-2xl bg-ivory-200 p-3 text-sm">{e.notes}</p>}
        </div>
      </div>

      <h2 className="mb-3 mt-8 font-display text-lg font-extrabold text-forest">Bahagi ng bawat isa</h2>
      <ul className="card divide-y divide-ivory-300">
        {e.splits.map((s) => (
          <li key={s.user_id} className="flex items-center gap-3 p-4">
            <Avatar profile={prof(s.user_id)} size={36} />
            <span className="flex-1 text-sm font-bold">{s.user_id === me ? "Ikaw" : displayName(prof(s.user_id))}</span>
            <Money centavos={s.share_centavos} className="font-bold" />
          </li>
        ))}
      </ul>

      {receiptUrl && (
        <a href={receiptUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline mt-6 w-full">
          Tingnan ang resibo
        </a>
      )}

      {canEdit && (
        <div className="mt-6 flex gap-3">
          <Link href={`/groups/${params.id}/expenses/${e.id}/edit`} className="btn btn-outline flex-1">I-edit</Link>
          <DeleteExpenseButton groupId={params.id} expenseId={e.id} />
        </div>
      )}
    </div>
  );
}
