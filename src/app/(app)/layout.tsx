import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { UiProvider } from "@/components/feedback";
import { createClient } from "@/lib/supabase/server";
import { getAuthUser } from "@/lib/supabase/user";
import type { Profile } from "@/lib/types";
import { FavoritesProvider } from "@/components/favorites";
import { getFavoriteKeys } from "@/lib/data";
import { PushSync } from "@/components/push-card";
import { QuickAddProvider } from "@/components/quick-add";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sb = createClient();
  const user = await getAuthUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { count }, favKeys] = await Promise.all([
    sb.from("profiles").select("id, full_name, nickname, avatar_url").eq("id", user.id).maybeSingle(),
    sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    getFavoriteKeys(sb),
  ]);

  return (
    <UiProvider>
      <FavoritesProvider initial={favKeys}>
        <PushSync />
        <QuickAddProvider>
          <AppShell profile={(profile as Profile) ?? null} unread={count ?? 0}>
            {children}
          </AppShell>
        </QuickAddProvider>
      </FavoritesProvider>
    </UiProvider>
  );
}
