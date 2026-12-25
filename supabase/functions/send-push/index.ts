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
  // only the database knows the secret, so anything without it is turned away
  const given = req.headers.get("x-taya-push-secret");
  if (!given) return new Response("forbidden", { status: 403 });
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  const config = async () => ((await db.rpc("push_config")).data ?? {}) as Record<string, string>;
  let cfg = await config();
  if (!cfg.taya_push_secret || given !== cfg.taya_push_secret) return new Response("forbidden", { status: 403 });
  const { id, setup } = await req.json().catch(() => ({}));

  // one-time setup: make the key pair here, so the private key only ever lives in Vault
  if (setup === true) {
    if (!cfg.taya_vapid_public) {
      const keys = webpush.generateVAPIDKeys();
      const { error } = await db.rpc("push_store_keys", { p_public: keys.publicKey, p_private: keys.privateKey });
      if (error) return new Response("could not save keys", { status: 500 });
      cfg = await config();
    }
    return Response.json({ publicKey: cfg.taya_vapid_public });
  }
  if (typeof id !== "string") return new Response("bad request", { status: 400 });
  const { data: n } = await db.from("notifications").select("id, user_id, group_id, type, title, body, data").eq("id", id).maybeSingle();
  if (!n) return new Response("not found", { status: 404 });
  const { data: subs } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", n.user_id);
  if (!subs?.length) return Response.json({ sent: 0 });

  if (!cfg.taya_vapid_public || !cfg.taya_vapid_private) return new Response("push keys not set up", { status: 500 });
  webpush.setVapidDetails(cfg.taya_push_subject || env("SUPABASE_URL"), cfg.taya_vapid_public, cfg.taya_vapid_private);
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
