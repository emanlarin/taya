import type { SupabaseClient } from "@supabase/supabase-js";

export interface PaymentMethod {
  id: string;
  user_id: string;
  provider: string;
  account_name: string | null;
  account_identifier: string | null;
  qr_path: string | null;
  description: string | null;
  is_default: boolean;
  /** short-lived signed URL (private bucket); null if no QR or 0003 isn't applied */
  qrUrl: string | null;
}

/** Fetches payment methods (RLS: yours + people you share a group with). Returns [] if 0003 isn't applied yet. */
export async function getPaymentMethods(sb: SupabaseClient, userIds?: string[]): Promise<PaymentMethod[]> {
  let q = sb
    .from("payment_methods")
    .select("id, user_id, provider, account_name, account_identifier, qr_path, description, is_default")
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: true });
  if (userIds) q = q.in("user_id", userIds);
  const { data, error } = await q;
  if (error || !data) return [];
  const rows = data as Omit<PaymentMethod, "qrUrl">[];
  const paths = rows.map((r) => r.qr_path).filter((p): p is string => !!p);
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await sb.storage.from("payment-qr").createSignedUrls(paths, 60 * 15);
    signed?.forEach((s) => s.path && s.signedUrl && urls.set(s.path, s.signedUrl));
  }
  return rows.map((r) => ({ ...r, qrUrl: r.qr_path ? urls.get(r.qr_path) ?? null : null }));
}

/** Signed URLs for payment proofs the current user is allowed to see (payer or receiver). */
export async function signProofs(sb: SupabaseClient, paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const { data } = await sb.storage.from("payment-proofs").createSignedUrls(paths, 60 * 15);
  data?.forEach((s) => s.path && s.signedUrl && out.set(s.path, s.signedUrl));
  return out;
}
