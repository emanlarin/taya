import { createClient } from "@/lib/supabase/server";
import { Credit, PageHeader } from "@/components/ui";
import { SettingsForm } from "./settings-form";
import { signOut } from "@/app/actions";

export const metadata = { title: "Account" };
export const dynamic = "force-dynamic";

export default async function Settings() {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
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
      <form action={signOut} className="mt-6">
        <button className="btn btn-danger w-full">Mag-logout</button>
      </form>
      <Credit className="mt-8 text-center" />
    </div>
  );
}
