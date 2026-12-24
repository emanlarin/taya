import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "./fetch-all";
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

/** The database predates migration 0002 (no payment rows / covered_by yet). */
const isOldSchema = (code?: string) => ["PGRST200", "PGRST205", "42703", "42P01"].includes(code ?? "");

/**
 * Loads expenses with splits + payers. Only a missing migration 0002 falls back to the old shape.
 * Any other failure is thrown: showing balances from partial data is worse than showing an error.
 */
export async function fetchExpenses(
  sb: SupabaseClient,
  filter: { groupId?: string; groupIds?: string[] },
  /** only the columns balances and analytics need (no notes, receipts or split details) */
  slim = false
): Promise<{ expenses: Expense[]; upgraded: boolean }> {
  const load = (cols: string) =>
    fetchAll<RawExpense>((from, to) => {
      let q = sb.from("expenses").select(cols, { count: "exact" });
      if (filter.groupId) q = q.eq("group_id", filter.groupId);
      if (filter.groupIds) q = q.in("group_id", filter.groupIds);
      return q
        .order("expense_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to);
    });
  const base = slim ? "id, group_id, name, amount_centavos, category_id, expense_date, paid_by, created_at" : "*";
  const full = await load(`${base}${slim ? ", status" : ""}, expense_splits(user_id, share_centavos, covered_by), expense_payments(user_id, amount_centavos)`);
  if (!full.error) return { expenses: full.data.map(normalizeExpense), upgraded: true };
  if (!isOldSchema(full.error.code)) throw new Error(`Couldn't load expenses: ${full.error.message}`);
  const legacy = await load(`${base}, expense_splits(user_id, share_centavos)`);
  if (legacy.error) throw new Error(`Couldn't load expenses: ${legacy.error.message}`);
  return { expenses: legacy.data.map(normalizeExpense), upgraded: false };
}

export async function fetchSettlements(sb: SupabaseClient, groupId?: string): Promise<Settlement[]> {
  const res = await fetchAll<Settlement>((from, to) => {
    let q = sb.from("settlements").select("*", { count: "exact" });
    if (groupId) q = q.eq("group_id", groupId);
    return q.order("created_at", { ascending: false }).order("id").range(from, to);
  });
  if (res.error) throw new Error(`Couldn't load payments: ${res.error.message}`);
  return res.data;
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
    fetchSettlements(sb, groupId),
  ]);

  if (!g.data) return null;
  if (m.error) throw new Error(`Couldn't load members: ${m.error.message}`);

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
    settlements: s,
  };
}
