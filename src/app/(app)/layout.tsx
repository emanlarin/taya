import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { UiProvider } from "@/components/feedback";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { count }] = await Promise.all([
    sb.from("profiles").select("id, full_name, nickname, avatar_url").eq("id", user.id).maybeSingle(),
    sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);

  return (
    <UiProvider>
      <AppShell profile={(profile as Profile) ?? null} unread={count ?? 0}>
        {children}
      </AppShell>
    </UiProvider>
  );
}
