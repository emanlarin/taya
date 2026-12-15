import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/user";
import { getCategories, getGroupBundle } from "@/lib/data";
import { emptyDraft } from "@/lib/expense-draft";
import { ExpenseForm } from "@/components/expense-form";
import { BackLink, PageHeader } from "@/components/ui";

export const metadata = { title: "New expense" };
export const dynamic = "force-dynamic";

export default async function NewExpense({ params }: { params: { id: string } }) {
  const sb = createClient();
  const user = await getAuthUser();
  const [bundle, cats] = await Promise.all([getGroupBundle(sb, params.id), getCategories(sb)]);
  if (!bundle) notFound();
  if (bundle.group.archived_at) redirect(`/groups/${params.id}`); // archived groups are read-only
  const ids = bundle.members.map((m) => m.user_id);

  return (
    <div className="mx-auto max-w-xl">
      <BackLink href={`/groups/${params.id}`}>{bundle.group.name}</BackLink>
      <PageHeader title="Add an expense" subtitle="Enter the details and Taya computes everyone's share." />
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
