import { createClient } from "@/lib/supabase/server";
import { fetchExpenses, getCategories, getFavoriteKeys } from "@/lib/data";
import { FavoritesSection } from "@/components/favorites";
import { PageHeader } from "@/components/ui";
import type { Group } from "@/lib/types";

export const metadata = { title: "Favorites" };
export const dynamic = "force-dynamic";

export default async function FavoritesPage() {
  const sb = createClient();
  const [{ data }, cats, keys] = await Promise.all([
    sb.from("groups").select("*").is("archived_at", null).order("created_at", { ascending: false }),
    getCategories(sb),
    getFavoriteKeys(sb),
  ]);
  const groups = (data ?? []) as Group[];
  const favExpenseIds = keys.filter((k) => k.startsWith("expense:")).map((k) => k.slice(8));
  const { expenses } = groups.length ? await fetchExpenses(sb, { groupIds: groups.map((g) => g.id) }) : { expenses: [] };
  const cat = (id: number | null) => cats.find((c) => c.id === id);
  return (
    <div>
      <PageHeader title="Favorites" subtitle="Your starred groups and expenses." />
      <FavoritesSection
        groups={groups.map((g) => ({ id: g.id, name: g.name, emoji: cat(g.category_id)?.emoji ?? "👥", sub: cat(g.category_id)?.label ?? "Group" }))}
        expenses={expenses
          .filter((x) => favExpenseIds.includes(x.id))
          .map((x) => ({ id: x.id, groupId: x.group_id, name: x.name, emoji: cat(x.category_id)?.emoji ?? "🧾", groupName: groups.find((g) => g.id === x.group_id)?.name ?? "", amountCentavos: x.amount_centavos }))}
      />
    </div>
  );
}
