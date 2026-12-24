import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/user";
import { getCategories, getGroupBundle } from "@/lib/data";
import { draftFromExpense, toStoredSplit } from "@/lib/expense-draft";
import { ExpenseForm } from "@/components/expense-form";
import { BackLink, PageHeader } from "@/components/ui";

export const metadata = { title: "Edit expense" };
export const dynamic = "force-dynamic";

export default async function EditExpense({ params }: { params: { id: string; eid: string } }) {
  const sb = createClient();
  const user = await getAuthUser();
  const [bundle, cats] = await Promise.all([getGroupBundle(sb, params.id), getCategories(sb)]);
  if (!bundle) notFound();
  if (bundle.group.archived_at) redirect(`/groups/${params.id}`); // archived groups are read-only
  const e = bundle.expenses.find((x) => x.id === params.eid);
  if (!e) notFound();

  return (
    <div className="mx-auto max-w-xl">
      <BackLink href={`/groups/${params.id}/expenses/${e.id}`}>Back</BackLink>
      <PageHeader title="Edit expense" subtitle="Group members will be notified of the change." />
      <ExpenseForm
        groupId={params.id}
        expenseId={e.id}
        members={bundle.members}
        categories={cats}
        me={user!.id}
        initial={draftFromExpense(e, bundle.members.map((m) => m.user_id), user!.id)}
        existingReceipt={e.receipt_path}
        stored={toStoredSplit(e)}
      />
    </div>
  );
}
