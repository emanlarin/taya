"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { draftToSplit, type ExpenseDraft } from "@/lib/expense-draft";
import { SplitError, toCentavos, MoneyError } from "@/lib/engine";

export interface ActionState {
  error?: string;
  ok?: string;
}

const siteUrl = () => process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

/** Only allow same-site relative redirects. */
function safeNext(next: FormDataEntryValue | null): string {
  const n = typeof next === "string" ? next : "";
  return n.startsWith("/") && !n.startsWith("//") ? n : "/dashboard";
}

// ---------------------------------------------------------------- auth
export async function signIn(_: ActionState, form: FormData): Promise<ActionState> {
  const sb = createClient();
  const { error } = await sb.auth.signInWithPassword({
    email: String(form.get("email") ?? "").trim(),
    password: String(form.get("password") ?? ""),
  });
  if (error) return { error: "Wrong email or password. Try again." };
  redirect(safeNext(form.get("next")));
}

export async function signUp(_: ActionState, form: FormData): Promise<ActionState> {
  const sb = createClient();
  const fullName = String(form.get("full_name") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!fullName) return { error: "Please enter your name." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };

  const { data, error } = await sb.auth.signUp({
    email: String(form.get("email") ?? "").trim(),
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: `${siteUrl()}/auth/callback?next=${encodeURIComponent(safeNext(form.get("next")))}`,
    },
  });
  if (error) return { error: error.message };
  if (!data.session) {
    return { ok: "Check your email and click the link to verify your account." };
  }
  redirect(safeNext(form.get("next")));
}

export async function signOut() {
  const sb = createClient();
  await sb.auth.signOut();
  redirect("/");
}

// ---------------------------------------------------------------- profile
export async function updateProfile(_: ActionState, form: FormData): Promise<ActionState> {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const full_name = String(form.get("full_name") ?? "").trim();
  const nickname = String(form.get("nickname") ?? "").trim() || null;
  const gcash_number = String(form.get("gcash_number") ?? "").trim() || null;
  let avatar_url: string | undefined;

  const file = form.get("avatar");
  if (file instanceof File && file.size > 0) {
    if (!file.type.startsWith("image/")) return { error: "Please upload an image file." };
    if (file.size > 2 * 1024 * 1024) return { error: "Image must be 2MB or smaller." };
    const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${user.id}/avatar-${Date.now()}.${ext}`;
    const up = await sb.storage.from("avatars").upload(path, file, { upsert: false, contentType: file.type });
    if (up.error) return { error: "Couldn't upload the photo. Try again." };
    avatar_url = sb.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  }

  if (!full_name) return { error: "Name is required." };
  const { error } = await sb
    .from("profiles")
    .update({ full_name, nickname, gcash_number, updated_at: new Date().toISOString(), ...(avatar_url ? { avatar_url } : {}) })
    .eq("id", user.id);
  if (error) return { error: "Couldn't save. Try again." };
  revalidatePath("/", "layout");
  return { ok: "Profile saved." };
}

// ---------------------------------------------------------------- groups
export async function createGroup(_: ActionState, form: FormData): Promise<ActionState> {
  const sb = createClient();
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Give your group a name." };
  const cat = Number(form.get("category_id")) || null;
  const { data, error } = await sb.rpc("create_group", {
    p_name: name,
    p_description: String(form.get("description") ?? "").trim() || null,
    p_category: cat,
  });
  if (error) return { error: "Couldn't create the group. Try again." };
  redirect(`/groups/${data}?welcome=1`);
}

export async function joinGroup(_: ActionState, form: FormData): Promise<ActionState> {
  const sb = createClient();
  const code = String(form.get("code") ?? "").trim();
  if (!code) return { error: "Enter the invite code." };
  const { data, error } = await sb.rpc("join_group_by_code", { p_code: code });
  if (error) return { error: "Invalid invite code. Ask the person who invited you." };
  redirect(`/groups/${data}`);
}

export async function removeMember(groupId: string, userId: string) {
  const sb = createClient();
  await sb.from("group_members").delete().eq("group_id", groupId).eq("user_id", userId);
  revalidatePath(`/groups/${groupId}`);
}

export async function leaveGroup(groupId: string) {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/login");
  await sb.from("group_members").delete().eq("group_id", groupId).eq("user_id", user.id);
  redirect("/dashboard");
}

export async function rotateInviteCode(groupId: string) {
  const sb = createClient();
  await sb.rpc("rotate_invite_code", { p_group: groupId });
  revalidatePath(`/groups/${groupId}`);
}

// ---------------------------------------------------------------- expenses
/**
 * The client shows a live preview, but this action RECOMPUTES the split from
 * the raw draft with the same engine and sends only the server-computed
 * result to Postgres (which re-checks the sum again). The browser is never
 * trusted for the numbers.
 */
export async function saveExpense(
  groupId: string,
  expenseId: string | null,
  draft: ExpenseDraft,
  receiptPath: string | null
): Promise<ActionState & { id?: string }> {
  const sb = createClient();
  try {
    if (!draft.name.trim()) return { error: "Enter an expense name." };
    const { totalCentavos, splits, meta, status, payments, coveredBy } = draftToSplit(draft);

    const { data, error } = await sb.rpc("save_expense_v2", {
      p_expense_id: expenseId,
      p_group: groupId,
      p_name: draft.name.trim(),
      p_amount: totalCentavos,
      p_category: draft.categoryId,
      p_date: draft.date,
      p_status: status,
      p_method: draft.method,
      p_meta: meta,
      p_notes: draft.notes.trim() || null,
      p_receipt: receiptPath,
      p_splits: Object.entries(splits).map(([user_id, share_centavos]) => ({
        user_id,
        share_centavos,
        ...(coveredBy[user_id] ? { covered_by: coveredBy[user_id] } : {}),
      })),
      p_payments: payments.map((p) => ({ user_id: p.userId, amount_centavos: p.amountCentavos })),
    });
    if (error) return { error: friendlyDbError(error.message) };
    revalidatePath(`/groups/${groupId}`);
    revalidatePath("/dashboard");
    return { id: data as string };
  } catch (e) {
    if (e instanceof SplitError || e instanceof MoneyError) return { error: e.message };
    return { error: "Something went wrong. Try again." };
  }
}

/** Anyone in the group can record who paid a pending bill. */
export async function markExpensePaid(
  groupId: string,
  expenseId: string,
  payments: { userId: string; amountCentavos: number }[],
  covers: { userId: string; coveredBy: string }[] = []
): Promise<ActionState> {
  const sb = createClient();
  const { error } = await sb.rpc("mark_expense_paid", {
    p_expense_id: expenseId,
    p_payments: payments.map((p) => ({ user_id: p.userId, amount_centavos: p.amountCentavos })),
    p_covers: covers.map((c) => ({ user_id: c.userId, covered_by: c.coveredBy })),
  });
  if (error) {
    if (error.message.includes("already marked")) return { error: "Someone already marked this bill as paid." };
    return { error: friendlyDbError(error.message) };
  }
  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/dashboard");
  return { ok: "Marked as paid" };
}

export async function deleteExpense(groupId: string, expenseId: string) {
  const sb = createClient();
  await sb.from("expenses").delete().eq("id", expenseId).eq("group_id", groupId);
  revalidatePath(`/groups/${groupId}`);
  redirect(`/groups/${groupId}`);
}

function friendlyDbError(msg: string): string {
  if (msg.includes("save_expense_v2") || msg.includes("schema cache")) {
    return "The database needs the latest update (run supabase/migrations/0002 in Supabase), then try again.";
  }
  if (msg.includes("Someone must have paid")) return "Pick who paid, or mark the bill as not paid yet.";
  if (msg.includes("did not pay")) return "A person can only be covered by someone who paid.";
  if (msg.includes("not allowed") || msg.includes("Not a member")) return "You don't have access to this group.";
  if (msg.includes("do not add up")) return "The split doesn't match the total. Try again.";
  if (msg.includes("not in this group")) return "Someone in this split isn't a group member.";
  return "Couldn't save the expense. Try again.";
}

// ---------------------------------------------------------------- settlements
/** Payer says "I paid". This is only a CLAIM until the receiver confirms. */
export async function markPaid(
  groupId: string,
  toUser: string,
  amountCentavos: number,
  method: string
): Promise<ActionState> {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/login");
  if (!Number.isInteger(amountCentavos) || amountCentavos <= 0) return { error: "Invalid amount." };

  // Don't allow two open claims for the same person (avoids double counting once confirmed).
  const { data: existing } = await sb
    .from("settlements")
    .select("id")
    .eq("group_id", groupId)
    .eq("from_user", user.id)
    .eq("to_user", toUser)
    .eq("status", "pending")
    .limit(1);
  if (existing && existing.length > 0) {
    return { error: "You already marked this as paid. Waiting for them to confirm." };
  }

  const { error } = await sb.from("settlements").insert({
    group_id: groupId,
    from_user: user.id,
    to_user: toUser,
    amount_centavos: amountCentavos,
    method: method || null,
    created_by: user.id,
    status: "pending",
  });
  if (error) return { error: "Couldn't mark it as paid. Try again." };
  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/dashboard");
  return { ok: "Marked as paid" };
}

/** Receiver confirms (or rejects) a payment claim. Only then do balances change. */
export async function respondSettlement(groupId: string, settlementId: string, accept: boolean): Promise<ActionState> {
  const sb = createClient();
  const { data, error } = await sb
    .from("settlements")
    .update({ status: accept ? "confirmed" : "rejected" })
    .eq("id", settlementId)
    .eq("status", "pending")
    .select("id");
  if (error || !data || data.length === 0) {
    return { error: "Couldn't update this payment. It may already be handled." };
  }
  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/dashboard");
  return { ok: accept ? "confirmed" : "rejected" };
}

export async function cancelSettlement(groupId: string, settlementId: string): Promise<ActionState> {
  const sb = createClient();
  const { data, error } = await sb
    .from("settlements")
    .delete()
    .eq("id", settlementId)
    .eq("status", "pending")
    .select("id");
  if (error || !data || data.length === 0) return { error: "Couldn't cancel. It may already be confirmed." };
  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/dashboard");
  return { ok: "Cancelled" };
}

export async function sendReminder(groupId: string, toUser: string, amountCentavos: number): Promise<ActionState> {
  const sb = createClient();
  const { error } = await sb.rpc("send_settlement_reminder", {
    p_group: groupId,
    p_to: toUser,
    p_amount: amountCentavos,
  });
  if (error) return { error: error.message.includes("Nakapag") ? "You already sent a reminder today." : "Couldn't send the reminder." };
  return { ok: "Reminder sent." };
}

// ---------------------------------------------------------------- notifications
export async function markAllNotificationsRead() {
  const sb = createClient();
  await sb.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  revalidatePath("/notifications");
  revalidatePath("/", "layout");
}

export async function parsePesos(v: string): Promise<number | null> {
  try {
    return toCentavos(v);
  } catch {
    return null;
  }
}
