import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/ui";
import { VerifyForm } from "./verify-form";

export const metadata = { title: "Verify your email" };
export const dynamic = "force-dynamic";

export default async function VerifyPage({ searchParams }: { searchParams: { email?: string; next?: string } }) {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (user) redirect("/dashboard");
  const email = (searchParams.email ?? "").slice(0, 200);
  if (!email) redirect("/login?mode=signup");
  const next = searchParams.next?.startsWith("/") && !searchParams.next.startsWith("//") ? searchParams.next : "/dashboard";
  return (
    <div className="min-h-screen bg-ivory">
      <div className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center px-5 py-10">
        <div className="mb-8"><Logo size="lg" /></div>
        <VerifyForm email={email} next={next} />
      </div>
    </div>
  );
}
