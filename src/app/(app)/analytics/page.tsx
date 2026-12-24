import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/user";
import { fetchExpenses, fetchSettlements, getCategories } from "@/lib/data";
import { manilaDate } from "@/lib/analytics";
import { PageHeader } from "@/components/ui";
import type { Group, Profile } from "@/lib/types";
import { AnalyticsView } from "./analytics-view";

export const metadata = { title: "Analytics" };
export const dynamic = "force-dynamic";

export default async function AnalyticsPage({ searchParams }: { searchParams: { group?: string } }) {
  const sb = createClient();
  const user = await getAuthUser();
  const me = user!.id;

  // Every query runs as the signed-in user, so RLS limits the rows to their own groups.
  // One load; the filters then work in the browser without asking the database again.
  const [{ data: groupsRaw, error: groupsError }, cats, e, settlements, m] = await Promise.all([
    sb.from("groups").select("id, name, photo_url, archived_at").order("created_at", { ascending: false }),
    getCategories(sb),
    fetchExpenses(sb, {}, true),
    fetchSettlements(sb),
    sb.from("group_members").select("profiles(id, full_name, nickname, avatar_url)"),
  ]);
  // "photo_url" is missing before migration 0005; fall back rather than fail
  let groups = groupsRaw as Pick<Group, "id" | "name" | "photo_url" | "archived_at">[] | null;
  if (groupsError) {
    const retry = await sb.from("groups").select("*").order("created_at", { ascending: false });
    if (retry.error) throw new Error(`Couldn't load groups: ${retry.error.message}`);
    groups = retry.data as Group[];
  }
  if (m.error) throw new Error(`Couldn't load members: ${m.error.message}`);

  const people: Record<string, Profile> = {};
  for (const r of (m.data ?? []) as unknown as { profiles: Profile | Profile[] }[]) {
    const p = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
    if (p) people[p.id] = p;
  }

  return (
    <div>
      <PageHeader title="Analytics" subtitle="Where the money went, and who's still the taya." />
      <AnalyticsView
        me={me}
        today={manilaDate()}
        groups={groups ?? []}
        categories={cats}
        people={people}
        expenses={e.expenses}
        settlements={settlements}
        initialGroup={groups?.some((g) => g.id === searchParams.group) ? searchParams.group! : ""}
      />
    </div>
  );
}
