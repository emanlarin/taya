import { getAuthUser } from "@/lib/supabase/user";
import { Onboarding } from "./onboarding";

export const metadata = { title: "Welcome" };
export const dynamic = "force-dynamic";

export default async function Welcome() {
  const user = await getAuthUser();
  return <Onboarding signedIn={!!user} />;
}
