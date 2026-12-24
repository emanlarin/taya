import Link from "next/link";
import { Art } from "@/components/brand";
import { Logo } from "@/components/ui";
import { AuthForm } from "./auth-form";

export const metadata = { title: "Log in" };

export default function LoginPage({ searchParams }: { searchParams: { mode?: string; next?: string } }) {
  return (
    <div className="min-h-screen bg-ivory md:grid md:grid-cols-2">
      <div className="surface-brand hidden flex-col justify-between p-12 text-ivory md:flex">
        <Logo light size="lg" />
        <Art name="flip" className="mx-auto w-full max-w-xs text-gold-300" />
        <div>
          <p className="font-display text-5xl font-extrabold leading-tight">Sino ang taya?</p>
          <p className="mt-4 max-w-sm text-ivory/80">Walang gulatan sa bayaran. Fair, simple, at transparent ang hatian.</p>
        </div>
      </div>
      <div className="flex min-h-screen flex-col justify-center px-5 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-8 md:hidden"><Logo size="lg" /></div>
          {searchParams.next?.startsWith("/join/") && (
            <p className="surface-soft mb-5 rounded-2xl p-3 text-sm font-semibold">You&apos;ve been invited to a group. Log in or sign up, then confirm to join.</p>
          )}
          <AuthForm initialMode={searchParams.mode === "signup" ? "signup" : "login"} next={searchParams.next ?? "/dashboard"} />
          <p className="mt-2 text-center text-sm">
            <Link href="/welcome" className="inline-flex min-h-[44px] items-center font-semibold text-charcoal-400 underline-offset-2 hover:underline">New here? See how Taya works</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
