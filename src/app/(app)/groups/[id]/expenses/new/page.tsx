import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCategories, getGroupBundle } from "@/lib/data";
import { emptyDraft } from "@/lib/expense-draft";
import { ExpenseForm } from "@/components/expense-form";
import { BackLink, PageHeader } from "@/components/ui";

export const metadata = { title: "Bagong gastos" };
export const dynamic = "force-dynamic";

export default async function NewExpense({ params }: { params: { id: string } }) {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const [bundle, cats] = await Promise.all([getGroupBundle(sb, params.id), getCategories(sb)]);
  if (!bundle) notFound();
  const ids = bundle.members.map((m) => m.user_id);

  return (
    <div className="mx-auto max-w-xl">
      <BackLink href={`/groups/${params.id}`}>{bundle.group.name}</BackLink>
      <PageHeader title="Magdagdag ng gastos" subtitle="Ilagay ang detalye, at kakalkulahin ng Taya ang bahagi ng bawat isa." />
      <ExpenseForm
        groupId={params.id}
        expenseId={null}
        members={bundle.members}
        categories={cats}
        me={user!.id}
        initial={emptyDraft(ids, user!.id)}
        existingReceipt={null}
      />
    </div>
  );
}
