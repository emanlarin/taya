import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCategories, getGroupBundle } from "@/lib/data";
import { draftFromExpense } from "@/lib/expense-draft";
import { ExpenseForm } from "@/components/expense-form";
import { BackLink, PageHeader } from "@/components/ui";

export const metadata = { title: "I-edit ang gastos" };
export const dynamic = "force-dynamic";

export default async function EditExpense({ params }: { params: { id: string; eid: string } }) {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const [bundle, cats] = await Promise.all([getGroupBundle(sb, params.id), getCategories(sb)]);
  if (!bundle) notFound();
  const e = bundle.expenses.find((x) => x.id === params.eid);
  if (!e) notFound();

  return (
    <div className="mx-auto max-w-xl">
      <BackLink href={`/groups/${params.id}/expenses/${e.id}`}>Bumalik</BackLink>
      <PageHeader title="I-edit ang gastos" subtitle="Aabisuhan ang mga kasapi kapag nagbago ito." />
      <ExpenseForm
        groupId={params.id}
        expenseId={e.id}
        members={bundle.members}
        categories={cats}
        me={user!.id}
        initial={draftFromExpense(e, bundle.members.map((m) => m.user_id), user!.id)}
        existingReceipt={e.receipt_path}
      />
    </div>
  );
}
