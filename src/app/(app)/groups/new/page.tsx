import { createClient } from "@/lib/supabase/server";
import { getCategories } from "@/lib/data";
import { BackLink, PageHeader } from "@/components/ui";
import { NewGroupForm } from "./new-group-form";

export const metadata = { title: "New group" };

export default async function NewGroup() {
  const cats = await getCategories(createClient());
  return (
    <div className="mx-auto max-w-xl">
      <BackLink href="/groups">Groups</BackLink>
      <PageHeader title="Create a group" subtitle="Then invite your friends with a link or code." />
      <NewGroupForm categories={cats.filter((c) => ["dining", "travel", "accommodation", "household", "events", "others"].includes(c.slug))} />
    </div>
  );
}
