import { createClient } from "@/lib/supabase/server";
import { getCategories } from "@/lib/data";
import { BackLink, PageHeader } from "@/components/ui";
import { NewGroupForm } from "./new-group-form";

export const metadata = { title: "Bagong grupo" };

export default async function NewGroup() {
  const cats = await getCategories(createClient());
  return (
    <div className="mx-auto max-w-xl">
      <BackLink href="/groups">Mga Grupo</BackLink>
      <PageHeader title="Gumawa ng grupo" subtitle="Pagkatapos, i-invite ang mga kasama mo gamit ang link o code." />
      <NewGroupForm categories={cats.filter((c) => ["dining", "travel", "accommodation", "household", "events", "others"].includes(c.slug))} />
    </div>
  );
}
