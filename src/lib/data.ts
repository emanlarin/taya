import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category, Expense, Group, Member, Profile, Settlement } from "./types";

type RawExpense = Omit<Expense, "splits" | "payments" | "status"> & {
  status?: "pending" | "paid";
  expense_splits?: Expense["splits"];
  expense_payments?: Expense["payments"];
};

/** Turns a raw DB row into an Expense. Old rows (no payment rows) fall back to paid_by. */
export function normalizeExpense(r: RawExpense): Expense {
  const { expense_splits, expense_payments, ...rest } = r;
  const status = r.status ?? "paid";
  let payments = expense_payments ?? [];
  if (status === "paid" && payments.length === 0 && r.paid_by) {
    payments = [{ user_id: r.paid_by, amount_centavos: r.amount_centavos }];
  }
  return { ...rest, status, payments, splits: expense_splits ?? [] };
}

/**
 * Loads expenses with splits + payers. If the database hasn't had migration
 * 0002 applied yet, it falls back to the old shape so the app keeps working.
 */
export async function fetchExpenses(
  sb: SupabaseClient,
  filter: { groupId?: string; groupIds?: string[] }
): Promise<{ expenses: Expense[]; upgraded: boolean }> {
  const build = (cols: string) => {
    let q = sb.from("expenses").select(cols);
    if (filter.groupId) q = q.eq("group_id", filter.groupId);
    if (filter.groupIds) q = q.in("group_id", filter.groupIds);
    return q.order("expense_date", { ascending: false }).order("created_at", { ascending: false });
  };
  const full = await build("*, expense_splits(user_id, share_centavos, covered_by), expense_payments(user_id, amount_centavos)");
  if (!full.error) return { expenses: ((full.data ?? []) as unknown as RawExpense[]).map(normalizeExpense), upgraded: true };
  const legacy = await build("*, expense_splits(user_id, share_centavos)");
  return { expenses: ((legacy.data ?? []) as unknown as RawExpense[]).map(normalizeExpense), upgraded: false };
}

const CATEGORY_ORDER = ["food", "accommodation", "transportation", "groceries", "entertainment", "others"];

/** The six simple categories, always in the same order. */
export async function getCategories(sb: SupabaseClient): Promise<Category[]> {
  const { data } = await sb.from("categories").select("id,slug,label,emoji").order("id");
  const rank = (slug: string) => {
    const i = CATEGORY_ORDER.indexOf(slug);
    return i === -1 ? 99 : i;
  };
  return ((data ?? []) as Category[]).sort((a, b) => rank(a.slug) - rank(b.slug));
}

/** "group:<id>" / "expense:<id>" keys. Empty if the favorites table isn't there yet (migration 0004). */
export async function getFavoriteKeys(sb: SupabaseClient): Promise<string[]> {
  const { data, error } = await sb.from("favorites").select("kind, target_id").order("created_at", { ascending: false });
  if (error || !data) return [];
  return (data as { kind: string; target_id: string }[]).map((f) => `${f.kind}:${f.target_id}`);
}

export async function getGroupBundle(sb: SupabaseClient, groupId: string) {
  const [g, m, ex, s] = await Promise.all([
    sb.from("groups").select("*").eq("id", groupId).maybeSingle(),
    sb
      .from("group_members")
      .select("user_id, role, profiles(id, full_name, nickname, avatar_url)")
      .eq("group_id", groupId),
    fetchExpenses(sb, { groupId }),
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

  return {
    group: g.data as Group,
    members,
    expenses: ex.expenses,
    upgraded: ex.upgraded,
    settlements: (s.data ?? []) as Settlement[],
  };
}
