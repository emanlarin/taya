import Link from "next/link";
import { Art, HatiCoin } from "@/components/brand";
import { InviteCodeEntry } from "@/components/invite-code";
import { Credit, Logo } from "@/components/ui";

const steps = [
  { art: "group" as const, t: "Make a group", d: "Barkada, family, officemates, or a trip. Send a link or code and they're in." },
  { art: "split" as const, t: "Add and split", d: "Say who paid and who joined. Every share adds up to the last centavo." },
  { art: "settle" as const, t: "Settle up", d: "See who pays whom in the fewest payments. A payment counts when it's confirmed." },
];

const methods = ["Equal", "Unequal", "Percentage", "Shares", "By receipt item", "Custom", "Per night"];

export default function Landing() {
  return (
    <div className="min-h-screen bg-ivory">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
        <Logo />
        <div className="flex items-center gap-2">
          <Link href="/login" className="btn btn-ghost">Log in</Link>
          <Link href="/welcome" className="btn btn-primary hidden sm:inline-flex">Get started</Link>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-5xl px-5 pb-14 pt-2 sm:pt-8">
          <div className="surface-brand grid items-center gap-6 rounded-xl3 px-6 py-10 text-ivory sm:px-12 sm:py-16 md:grid-cols-[1.3fr_1fr]">
            <div>
              <h1 className="font-display text-5xl font-extrabold leading-[1.02] tracking-tight sm:text-7xl">Sino ang taya?</h1>
              <p className="mt-5 max-w-md text-lg text-ivory/85">
                Walang gulatan sa bayaran. Taya tracks who paid, who shared, and who still owes, from a ₱500 dinner to a ₱30,000 trip.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/welcome" className="btn bg-gold text-charcoal hover:bg-gold-300">Get started</Link>
                <Link href="/login" className="btn border border-ivory/30 text-ivory hover:bg-ivory/10">I already have an account</Link>
              </div>
            </div>
            <Art name="flip" className="mx-auto w-full max-w-xs text-gold-300" />
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-5 pb-14">
          <h2 className="font-display text-2xl font-extrabold text-forest sm:text-3xl">How it works</h2>
          <ol className="mt-6 grid gap-6 sm:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.t}>
                <div className="surface-soft rounded-xl2 p-3 text-forest"><Art name={s.art} className="mx-auto h-32 w-full" /></div>
                <h3 className="mt-3 font-display text-lg font-extrabold">{i + 1}. {s.t}</h3>
                <p className="mt-1 text-sm text-charcoal-400">{s.d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto grid max-w-5xl items-center gap-6 px-5 pb-20 md:grid-cols-[auto_1fr]">
          <HatiCoin parts={6} size={160} className="mx-auto" />
          <div>
            <h2 className="font-display text-2xl font-extrabold text-forest">Seven ways to hati</h2>
            <p className="mt-1 text-sm text-charcoal-400">Because not every bill is shared evenly.</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {methods.map((m) => (
                <li key={m} className="chip chip-on">{m}</li>
              ))}
            </ul>
            <div className="mt-6 max-w-sm"><InviteCodeEntry /></div>
          </div>
        </section>
      </main>

      <footer className="border-t border-ivory-300 py-8 text-center text-sm text-charcoal-400">
        <Logo /> <Credit className="mt-3" />
      </footer>
    </div>
  );
}
