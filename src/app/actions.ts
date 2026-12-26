"use server";

import { passwordProblem } from "@/lib/password";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { draftToSplit, toStoredSplit, type ExpenseDraft, type StoredSplit } from "@/lib/expense-draft";
import { fetchExpenses, fetchSettlements, getCategories } from "@/lib/data";
import { getAuthUser } from "@/lib/supabase/user";
import type { Member, NotificationPrefs, Profile, QuickAddData } from "@/lib/types";
import { buildLedger } from "@/lib/ledger";
import { formatPHP, SplitError, toCentavos, MoneyError } from "@/lib/engine";
import { IMAGE_TYPES, MAX_PROOF_BYTES, MAX_QR_BYTES, PROVIDERS, sniffImage } from "@/lib/payment-providers";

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
  // a new account with nowhere particular to go gets the short tour; invite links go straight to the group
  const wanted = safeNext(form.get("next"));
  const next = wanted === "/dashboard" ? "/welcome" : wanted;
  if (!fullName) return { error: "Please enter your name." };
  const email = String(form.get("email") ?? "").trim();
  const problem = passwordProblem(password, { name: fullName, email });
  if (problem) return { error: problem };

  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { error: error.message };
  if (!data.session) {
    return { ok: "Check your email and click the link to verify your account." };
  }
  redirect(next);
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

/** The public URL of a group photo ends with its storage path: <group_id>/<file>. */
const groupPhotoPath = (url: string | null | undefined) => url?.split("/group-photos/")[1];

export async function setGroupPhoto(groupId: string, form: FormData): Promise<ActionState> {
  const sb = createClient();
  const file = form.get("photo");
  if (!(file instanceof Blob) || file.size === 0) return { error: "Choose a photo first." };
  if (file.size > 2 * 1024 * 1024) return { error: "Image must be 2MB or smaller." };
  const ext = sniffImage(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
  if (!ext) return { error: "Please upload a JPG, PNG or WebP image." };

  const { data: old, error: readError } = await sb.from("groups").select("photo_url").eq("id", groupId).maybeSingle();
  if (readError) return { error: "The database needs the latest update (run supabase/migrations/0005), then try again." };

  const path = `${groupId}/${crypto.randomUUID()}.${ext}`;
  const up = await sb.storage.from("group-photos").upload(path, file, { contentType: ext === "jpg" ? "image/jpeg" : `image/${ext}` });
  if (up.error) return { error: "Couldn't upload. Only the group owner or an admin can change the photo." };

  const photo_url = sb.storage.from("group-photos").getPublicUrl(path).data.publicUrl;
  const { data, error } = await sb.from("groups").update({ photo_url }).eq("id", groupId).select("id");
  if (error || !data?.length) {
    await sb.storage.from("group-photos").remove([path]);
    return { error: "Couldn't save the photo. Try again." };
  }
  const oldPath = groupPhotoPath(old?.photo_url);
  if (oldPath) await sb.storage.from("group-photos").remove([oldPath]);
  revalidatePath("/", "layout");
  return { ok: "Saved" };
}

export async function removeGroupPhoto(groupId: string): Promise<ActionState> {
  const sb = createClient();
  const { data: old } = await sb.from("groups").select("photo_url").eq("id", groupId).maybeSingle();
  const { data, error } = await sb.from("groups").update({ photo_url: null }).eq("id", groupId).select("id");
  if (error || !data?.length) return { error: "Couldn't remove the photo." };
  const oldPath = groupPhotoPath(old?.photo_url);
  if (oldPath) await sb.storage.from("group-photos").remove([oldPath]);
  revalidatePath("/", "layout");
  return { ok: "Removed" };
}

export async function joinGroup(_: ActionState, form: FormData): Promise<ActionState> {
  const sb = createClient();
  const code = String(form.get("code") ?? "").trim();
  if (!code) return { error: "Enter the invite code." };
  const { data, error } = await sb.rpc("join_group_by_code", { p_code: code });
  if (error) return { error: "Invalid invite code. Ask the person who invited you." };
  redirect(`/groups/${data}`);
}

/** Friendly text for the group-management rules enforced by migration 0005. */
function groupError(msg: string, who: "me" | "them" = "me"): string {
  if (msg.includes("schema cache") || msg.includes("does not exist") || msg.includes("Could not find the function"))
    return "Group management needs a database update (run migration 0005 in Supabase).";
  if (msg.includes("OUTSTANDING")) return "Balances changed while you were deciding. Please review and try again.";
  if (msg.includes("ARCHIVE_FIRST")) return "Archive this group first, then delete it.";
  if (msg.includes("PENDING_CLAIMS")) return "Some payments are still waiting for confirmation. Confirm or cancel them first.";
  if (msg.includes("NAME_MISMATCH")) return "The name doesn't match. Type the group name exactly.";
  if (msg.includes("ALREADY")) return "This group is already archived.";
  if (msg.includes("OWNER")) return "The owner can't leave. Transfer ownership to someone else first.";
  if (msg.includes("BALANCE")) return who === "me" ? "Settle your balance before leaving the group." : "This member still has an unsettled balance.";
  if (msg.includes("PENDING")) return who === "me" ? "A payment of yours is waiting for confirmation. Wait for it first." : "A payment of theirs is waiting for confirmation.";
  if (msg.includes("BILL")) return who === "me" ? "You're part of a bill that hasn't been paid yet. Settle it first." : "They're part of a bill that hasn't been paid yet.";
  if (msg.includes("Only the owner")) return "Only the owner can do that.";
  if (msg.includes("another member")) return "Pick another member of this group.";
  return "Something went wrong. Try again.";
}

export async function removeMember(groupId: string, userId: string): Promise<ActionState> {
  const sb = createClient();
  const { data, error } = await sb.from("group_members").delete().eq("group_id", groupId).eq("user_id", userId).select("user_id");
  if (error) return { error: groupError(error.message, "them") };
  if (!data?.length) return { error: "You can't remove this member." };
  revalidatePath(`/groups/${groupId}`);
  return { ok: "Member removed." };
}

/** Leave without redirecting, so the client can navigate instantly and roll back on error. */
export async function leaveGroup(groupId: string): Promise<ActionState> {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await sb.from("group_members").delete().eq("group_id", groupId).eq("user_id", user.id).select("user_id");
  if (error) return { error: groupError(error.message, "me") };
  if (!data?.length) return { error: "You're not a member of this group." };
  revalidatePath("/groups");
  revalidatePath("/dashboard");
  return { ok: "You left the group." };
}

export async function archiveGroup(groupId: string, force: boolean): Promise<ActionState> {
  const sb = createClient();
  const { error } = await sb.rpc("archive_group", { p_group: groupId, p_force: force });
  if (error) return { error: groupError(error.message) };
  revalidatePath("/groups");
  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/dashboard");
  return { ok: "Group archived." };
}

export async function restoreGroup(groupId: string): Promise<ActionState> {
  const sb = createClient();
  const { error } = await sb.rpc("restore_group", { p_group: groupId });
  if (error) return { error: groupError(error.message) };
  revalidatePath("/groups");
  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/dashboard");
  return { ok: "Group restored." };
}

export async function deleteGroup(groupId: string, typedName: string, force: boolean): Promise<ActionState> {
  const sb = createClient();
  const { error } = await sb.rpc("delete_group", { p_group: groupId, p_name: typedName, p_force: force });
  if (error) return { error: groupError(error.message) };
  revalidatePath("/groups");
  revalidatePath("/dashboard");
  return { ok: "Group deleted." };
}

export async function transferOwnership(groupId: string, userId: string): Promise<ActionState> {
  const sb = createClient();
  const { error } = await sb.rpc("transfer_group_ownership", { p_group: groupId, p_user: userId });
  if (error) return { error: groupError(error.message) };
  revalidatePath(`/groups/${groupId}`);
  return { ok: "Ownership transferred." };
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
    const name = draft.name.trim().slice(0, 120);
    if (!name) return { error: "Enter an expense name." };
    // When editing, read what is saved from the database (never from the browser).
    let stored: StoredSplit | undefined;
    if (expenseId) {
      const { data: old } = await sb
        .from("expenses")
        .select("split_method, amount_centavos, split_meta, expense_splits(user_id, share_centavos)")
        .eq("id", expenseId)
        .eq("group_id", groupId)
        .maybeSingle();
      if (old) stored = toStoredSplit({ ...old, splits: old.expense_splits });
    }
    const { totalCentavos, splits, meta, status, payments, coveredBy } = draftToSplit(draft, stored);

    const { data, error } = await sb.rpc("save_expense_v2", {
      p_expense_id: expenseId,
      p_group: groupId,
      p_name: name,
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
    revalidateBalances();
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
  revalidateBalances();
  return { ok: "Marked as paid" };
}

/** Balances show on the dashboard, group, expense and favorites pages: refresh them all together. */
function revalidateBalances() {
  revalidatePath("/", "layout");
}

const FORMER_MEMBER =
  "Someone in this expense has left the group. Changing it would reopen their balance, so ask them to rejoin first.";

function friendlyDbError(msg: string): string {
  if (msg.includes("save_expense_v2") || msg.includes("schema cache")) {
    return "The database needs the latest update (run supabase/migrations/0002 in Supabase), then try again.";
  }
  if (msg.includes("FORMER_MEMBER")) return FORMER_MEMBER;
  if (msg.includes("ARCHIVED")) return "This group is archived. Restore it to change expenses.";
  if (msg.includes("Someone must have paid")) return "Pick who paid, or mark the bill as not paid yet.";
  if (msg.includes("did not pay")) return "A person can only be covered by someone who paid.";
  if (msg.includes("not allowed") || msg.includes("Not a member")) return "You don't have access to this group.";
  if (msg.includes("do not add up")) return "The split doesn't match the total. Try again.";
  if (msg.includes("not in this group")) return "Someone in this split isn't a group member.";
  return "Couldn't save the expense. Try again.";
}

// ---------------------------------------------------------------- settlements
/**
 * A claim can't be larger than what is owed right now. Recomputed on the server from the database,
 * so a screen left open while expenses were edited can't record an outdated amount.
 */
async function checkClaim(sb: ReturnType<typeof createClient>, groupId: string, from: string, to: string, amount: number) {
  const [{ expenses }, settlements] = await Promise.all([fetchExpenses(sb, { groupId }), fetchSettlements(sb, groupId)]);
  const due = buildLedger(expenses, settlements).plan.find((t) => t.from === from && t.to === to)?.amountCentavos ?? 0;
  if (amount <= due) return null;
  revalidateBalances();
  return due === 0
    ? "Balances changed: you no longer owe this person. Refresh to see the latest."
    : `Balances changed: you now owe ${formatPHP(due)}. Refresh and try again.`;
}

const ALREADY_CLAIMED = "You already marked this as paid. Waiting for them to confirm.";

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
    return { error: ALREADY_CLAIMED };
  }

  const stale = await checkClaim(sb, groupId, user.id, toUser, amountCentavos);
  if (stale) return { error: stale };

  const { error } = await sb.from("settlements").insert({
    group_id: groupId,
    from_user: user.id,
    to_user: toUser,
    amount_centavos: amountCentavos,
    method: method || null,
    created_by: user.id,
    status: "pending",
  });
  if (error) return { error: error.code === "23505" ? ALREADY_CLAIMED : "Couldn't mark it as paid. Try again." };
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
  revalidateBalances();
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
  revalidateBalances();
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
/** What the quick-add sheet needs: the groups you can add to, with their members. RLS limits both. */
export async function getQuickAddData(): Promise<QuickAddData | { error: string }> {
  const sb = createClient();
  const user = await getAuthUser();
  if (!user) return { error: "Please sign in again." };
  const [g, m, categories] = await Promise.all([
    sb.from("groups").select("id, name").is("archived_at", null).order("created_at", { ascending: false }),
    sb.from("group_members").select("group_id, user_id, role, profiles(id, full_name, nickname, avatar_url)"),
    getCategories(sb),
  ]);
  if (g.error || m.error) return { error: "Couldn't load your groups. Check your connection and try again." };
  const rows = (m.data ?? []) as unknown as (Omit<Member, "profile"> & { group_id: string; profiles: Profile | Profile[] })[];
  return {
    me: user.id,
    categories,
    groups: ((g.data ?? []) as { id: string; name: string }[]).map((group) => ({
      ...group,
      members: rows
        .filter((r) => r.group_id === group.id)
        .map((r) => ({ user_id: r.user_id, role: r.role, profile: (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) })),
    })),
  };
}

export async function markNotificationRead(id: string) {
  const sb = createClient();
  await sb.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
  revalidatePath("/", "layout");
}

export async function saveNotificationPrefs(prefs: NotificationPrefs): Promise<ActionState> {
  const sb = createClient();
  const user = await getAuthUser();
  if (!user) return { error: "Please sign in again." };
  // only the known switches are written, and only on your own row (RLS enforces it too)
  const row = {
    user_id: user.id,
    expense_added: !!prefs.expense_added,
    expense_changes: !!prefs.expense_changes,
    settlements: !!prefs.settlements,
    reminders: !!prefs.reminders,
    only_involved: !!prefs.only_involved,
    updated_at: new Date().toISOString(),
  };
  const { error } = await sb.from("notification_preferences").upsert(row, { onConflict: "user_id" });
  return error ? { error: "Couldn't save your notification settings." } : { ok: "Saved." };
}

export async function savePushSubscription(sub: { endpoint: string; p256dh: string; auth: string }): Promise<ActionState> {
  const sb = createClient();
  const { error } = await sb.rpc("save_push_subscription", { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth });
  return error ? { error: "Couldn't turn on notifications for this device." } : { ok: "Saved." };
}

export async function removePushSubscription(endpoint: string) {
  const sb = createClient();
  await sb.from("push_subscriptions").delete().eq("endpoint", endpoint); // RLS: your own rows only
}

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

// ---------------------------------------------------------------- payment methods
async function validImage(file: File, maxBytes: number): Promise<{ ext: string; bytes: Uint8Array } | { error: string }> {
  if (!IMAGE_TYPES.includes(file.type)) return { error: "Please use a PNG, JPG or WebP image." };
  if (file.size > maxBytes) return { error: `Image must be ${Math.round(maxBytes / 1024 / 1024)}MB or smaller.` };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) return { error: "That file doesn't look like a real image." };
  return { ext: kind, bytes };
}

/** Add or edit one of MY payment methods. The QR is stored untouched in a private bucket. */
export async function savePaymentMethod(_: ActionState, form: FormData): Promise<ActionState> {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const id = String(form.get("id") ?? "") || null;
  const provider = String(form.get("provider") ?? "");
  if (!PROVIDERS.some((p) => p.id === provider)) return { error: "Pick a payment app or bank." };
  const account_name = String(form.get("account_name") ?? "").trim() || null;
  const account_identifier = String(form.get("account_identifier") ?? "").trim() || null;
  const description = String(form.get("description") ?? "").trim() || null;
  const removeQr = form.get("remove_qr") === "1";
  const makeDefault = form.get("is_default") === "on";

  let existingQr: string | null = null;
  if (id) {
    const { data: row } = await sb.from("payment_methods").select("qr_path").eq("id", id).eq("user_id", user.id).maybeSingle();
    if (!row) return { error: "Couldn't find that payment method." };
    existingQr = row.qr_path;
  }

  let qr_path: string | null = removeQr ? null : existingQr;
  const file = form.get("qr");
  let uploaded: string | null = null;
  if (file instanceof File && file.size > 0) {
    const v = await validImage(file, MAX_QR_BYTES);
    if ("error" in v) return { error: v.error };
    uploaded = `${user.id}/${crypto.randomUUID()}.${v.ext}`;
    const up = await sb.storage.from("payment-qr").upload(uploaded, v.bytes, { contentType: file.type, upsert: false });
    if (up.error) return { error: "Couldn't upload the QR code. Try again." };
    qr_path = uploaded;
  }
  if (!qr_path && !account_identifier) return { error: "Add a QR code or an account number so people can pay you." };

  const payload = { provider, account_name, account_identifier, description, qr_path, ...(makeDefault ? { is_default: true } : {}) };
  const res = id
    ? await sb.from("payment_methods").update(payload).eq("id", id).eq("user_id", user.id)
    : await sb.from("payment_methods").insert({ ...payload, user_id: user.id });
  if (res.error) {
    if (uploaded) await sb.storage.from("payment-qr").remove([uploaded]);
    return { error: res.error.message.includes("payment_methods") && res.error.message.includes("does not exist") ? "Database update needed (run migration 0003)." : "Couldn't save. Try again." };
  }
  // tidy: drop the replaced / removed QR file
  if (existingQr && existingQr !== qr_path) await sb.storage.from("payment-qr").remove([existingQr]);
  revalidatePath("/settings/payment-methods");
  revalidatePath("/groups", "layout");
  return { ok: id ? "Saved." : "Payment method added." };
}

export async function deletePaymentMethod(id: string): Promise<ActionState> {
  const sb = createClient();
  const { data } = await sb.from("payment_methods").delete().eq("id", id).select("qr_path");
  if (!data || data.length === 0) return { error: "Couldn't delete it." };
  const path = data[0].qr_path as string | null;
  if (path) await sb.storage.from("payment-qr").remove([path]);
  revalidatePath("/settings/payment-methods");
  revalidatePath("/groups", "layout");
  return { ok: "Deleted." };
}

export async function setDefaultPaymentMethod(id: string): Promise<ActionState> {
  const sb = createClient();
  const { data, error } = await sb.from("payment_methods").update({ is_default: true }).eq("id", id).select("id");
  if (error || !data?.length) return { error: "Couldn't set the default." };
  revalidatePath("/settings/payment-methods");
  return { ok: "Default updated." };
}

/**
 * Payer: "I've paid". Creates ONE pending claim (the existing settlement flow), optionally with the
 * method used and a receipt. Nothing changes in balances until the receiver confirms.
 */
export async function submitPayment(_: ActionState, form: FormData): Promise<ActionState> {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const groupId = String(form.get("group_id") ?? "");
  const toUser = String(form.get("to_user") ?? "");
  const methodId = String(form.get("method_id") ?? "") || null;
  const amount = Number(form.get("amount_centavos"));
  const methodLabel = String(form.get("method_label") ?? "").slice(0, 40) || null;
  if (!groupId || !toUser || !Number.isInteger(amount) || amount <= 0) return { error: "Invalid payment." };

  let proof: { ext: string; bytes: Uint8Array; type: string } | null = null;
  const file = form.get("receipt");
  if (file instanceof File && file.size > 0) {
    const v = await validImage(file, MAX_PROOF_BYTES);
    if ("error" in v) return { error: v.error };
    proof = { ...v, type: file.type };
  }

  const { data: existing } = await sb
    .from("settlements").select("id").eq("group_id", groupId).eq("from_user", user.id).eq("to_user", toUser).eq("status", "pending").limit(1);
  if (existing && existing.length > 0) return { error: ALREADY_CLAIMED };

  const stale = await checkClaim(sb, groupId, user.id, toUser, amount);
  if (stale) return { error: stale };

  const { data: row, error } = await sb
    .from("settlements")
    .insert({ group_id: groupId, from_user: user.id, to_user: toUser, amount_centavos: amount, method: methodLabel, created_by: user.id, status: "pending" })
    .select("id")
    .single();
  if (error || !row) return { error: error?.code === "23505" ? ALREADY_CLAIMED : "Couldn't mark it as paid. Try again." };

  let warn = "";
  if (proof) {
    const path = `${row.id}/${crypto.randomUUID()}.${proof.ext}`;
    const up = await sb.storage.from("payment-proofs").upload(path, proof.bytes, { contentType: proof.type, upsert: false });
    if (up.error) warn = " (the receipt couldn't be uploaded)";
    else {
      const at = await sb.rpc("attach_payment_proof", { p_settlement: row.id, p_method: methodId, p_receipt: path });
      if (at.error) warn = " (the receipt couldn't be attached)";
    }
  } else if (methodId) {
    await sb.rpc("attach_payment_proof", { p_settlement: row.id, p_method: methodId, p_receipt: null });
  }
  revalidateBalances();
  return { ok: `Marked as paid${warn}` };
}

// ---------------------------------------------------------------- favorites
export async function setFavorite(kind: "group" | "expense", targetId: string, on: boolean): Promise<ActionState> {
  if (kind !== "group" && kind !== "expense") return { error: "Invalid favorite." };
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { error: "Please log in again." };
  const res = on
    ? await sb.from("favorites").upsert({ user_id: user.id, kind, target_id: targetId }, { onConflict: "user_id,kind,target_id", ignoreDuplicates: true })
    : await sb.from("favorites").delete().eq("user_id", user.id).eq("kind", kind).eq("target_id", targetId);
  if (res.error) {
    return { error: res.error.message.includes("favorites") && res.error.message.includes("exist") ? "Favorites need a database update (run migration 0004)." : "Couldn't update favorites. Try again." };
  }
  return { ok: "Saved" };
}

/** Delete without redirecting, so the client can navigate instantly and sync in the background. */
export async function removeExpense(groupId: string, expenseId: string): Promise<ActionState> {
  const sb = createClient();
  const { data, error } = await sb.from("expenses").delete().eq("id", expenseId).eq("group_id", groupId).select("id");
  if (error?.message.includes("FORMER_MEMBER")) return { error: FORMER_MEMBER };
  if (error?.message.includes("ARCHIVED")) return { error: "This group is archived. Restore it to change expenses." };
  if (error || !data?.length) return { error: "Couldn't delete the expense." };
  revalidateBalances();
  return { ok: "Deleted" };
}
