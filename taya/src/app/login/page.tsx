import { Logo } from "@/components/ui";
import { AuthForm } from "./auth-form";

export const metadata = { title: "Mag-login" };

export default function LoginPage({ searchParams }: { searchParams: { mode?: string; next?: string } }) {
  return (
    <div className="min-h-screen bg-ivory md:grid md:grid-cols-2">
      <div className="banig hidden flex-col justify-between p-12 text-ivory md:flex">
        <Logo light size="lg" />
        <div>
          <p className="font-display text-5xl font-extrabold leading-tight">Sino ang <span className="text-gold-300">taya</span>?</p>
          <p className="mt-4 max-w-sm text-ivory/80">Walang gulatan sa bayaran. Fair, simple, at transparent ang hatian.</p>
        </div>
        <div className="inabel-band rounded-full" />
      </div>
      <div className="flex min-h-screen flex-col justify-center px-5 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-8 md:hidden"><Logo size="lg" /></div>
          <AuthForm initialMode={searchParams.mode === "signup" ? "signup" : "login"} next={searchParams.next ?? "/dashboard"} />
        </div>
      </div>
    </div>
  );
}
