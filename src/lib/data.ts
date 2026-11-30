import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category, Expense, Group, Member, Profile, Settlement } from "./types";

export async function getCategories(sb: SupabaseClient): Promise<Category[]> {
  const { data } = await sb.from("categories").select("id,slug,label,emoji").order("id");
  return (data ?? []) as Category[];
}

export async function getGroupBundle(sb: SupabaseClient, groupId: string) {
  const [g, m, e, s] = await Promise.all([
    sb.from("groups").select("*").eq("id", groupId).maybeSingle(),
    sb
      .from("group_members")
      .select("user_id, role, profiles(id, full_name, nickname, avatar_url)")
      .eq("group_id", groupId),
    sb
      .from("expenses")
      .select("*, expense_splits(user_id, share_centavos)")
      .eq("group_id", groupId)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false }),
    sb.from("settlements").select("*").eq("group_id", groupId).order("created_at", { ascending: false }),
  ]);

  if (!g.data) return null;

  const members: Member[] = ((m.data ?? []) as unknown as {
    user_id: string;
    role: Member["role"];
    profiles: Profile | Profile[];
  }[]).map((r) => ({
    user_id: r.user_id,
    role: r.role,
    profile: Array.isArray(r.profiles) ? r.profiles[0] : r.profiles,
  }));

  const expenses: Expense[] = ((e.data ?? []) as unknown as (Omit<Expense, "splits"> & {
    expense_splits: Expense["splits"];
  })[]).map(({ expense_splits, ...rest }) => ({ ...rest, splits: expense_splits ?? [] }));

  return {
    group: g.data as Group,
    members,
    expenses,
    settlements: (s.data ?? []) as Settlement[],
  };
}
