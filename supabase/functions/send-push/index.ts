// Sends one saved notification to its owner's devices. Runs on Supabase (Deno),
// called only by the database trigger in migration 0009. The service-role key is
// provided by Supabase to this function and never leaves it.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const env = (k: string) => Deno.env.get(k) ?? "";

/** Where tapping the notification goes. Mirrors the Alerts page. */
function pathOf(n: { type: string; group_id: string | null; data: Record<string, unknown> | null }) {
  if (!n.group_id) return "/dashboard";
  if (n.type === "payment_marked" || n.type === "settlement_reminder") return `/groups/${n.group_id}?tab=balances`;
  const expense = n.data?.expense_id;
  return (n.type === "expense_added" || n.type === "expense_updated") && typeof expense === "string"
    ? `/groups/${n.group_id}/expenses/${expense}`
    : `/groups/${n.group_id}`;
}

Deno.serve(async (req) => {
  // the request carries only an id, and only the database knows the secret
  const secret = env("TAYA_PUSH_SECRET");
  if (!secret || req.headers.get("x-taya-push-secret") !== secret) return new Response("forbidden", { status: 403 });
  const { id } = await req.json().catch(() => ({}));
  if (typeof id !== "string") return new Response("bad request", { status: 400 });

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  const { data: n } = await db.from("notifications").select("id, user_id, group_id, type, title, body, data").eq("id", id).maybeSingle();
  if (!n) return new Response("not found", { status: 404 });
  const { data: subs } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", n.user_id);
  if (!subs?.length) return Response.json({ sent: 0 });

  webpush.setVapidDetails(env("VAPID_SUBJECT"), env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
  // push payloads are small, so long text is trimmed
  const payload = JSON.stringify({
    title: String(n.title).slice(0, 120),
    body: String(n.body ?? "").slice(0, 300),
    url: pathOf(n),
    tag: n.id,
  });

  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24 });
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // the device unsubscribed or the subscription expired: forget it
        if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("id", s.id);
        else console.error("push failed", status ?? (e as Error).message);
      }
    })
  );
  return Response.json({ sent });
});
