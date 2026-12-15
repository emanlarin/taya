import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/user";
import { Credit, PageHeader } from "@/components/ui";
import { SettingsForm } from "./settings-form";
import { signOut } from "@/app/actions";
import Link from "next/link";
import { ThemeSegmented } from "@/components/theme-controls";
import { Icon } from "@/components/icons";

export const metadata = { title: "Account" };
export const dynamic = "force-dynamic";

export default async function Settings() {
  const sb = createClient();
  const user = await getAuthUser();
  const { data: profile } = await sb
    .from("profiles")
    .select("id, full_name, nickname, avatar_url, gcash_number")
    .eq("id", user!.id)
    .maybeSingle();

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Account" subtitle={user?.email ?? undefined} />
      <SettingsForm
        profile={{
          id: user!.id,
          full_name: profile?.full_name ?? "",
          nickname: profile?.nickname ?? null,
          avatar_url: profile?.avatar_url ?? null,
          gcash_number: profile?.gcash_number ?? "",
        }}
      />
      <section className="card mt-4 p-4" aria-label="Appearance">
        <h2 className="mb-3 font-bold">Appearance</h2>
        <ThemeSegmented />
        <p className="hint">System follows your phone or computer. Your choice is remembered on this device.</p>
      </section>
      <Link href="/settings/payment-methods" className="card mt-4 flex items-center gap-3 p-4 transition hover:shadow-lift">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gold-50 text-gold-700"><Icon name="card" size={22} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">Payment methods</span>
          <span className="block text-xs text-charcoal-400">GCash, Maya and bank QR codes</span>
        </span>
        <span aria-hidden className="text-charcoal-300">→</span>
      </Link>
      <form action={signOut} className="mt-6">
        <button className="btn btn-danger w-full">Log out</button>
      </form>
      <Credit className="mt-8 text-center" />
    </div>
  );
}
