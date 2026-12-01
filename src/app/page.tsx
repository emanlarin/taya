import Link from "next/link";
import { Credit, Logo } from "@/components/ui";

const steps = [
  { n: "1", t: "Create a group", d: "Barkada, family, officemates, or a trip — one group, one place." },
  { n: "2", t: "Invite your friends", d: "Send a link or code. Nothing to install." },
  { n: "3", t: "Add an expense", d: "Pick who's in. Taya computes everyone's share." },
  { n: "4", t: "See who's the taya", d: "Clear who owes who and how much — in the fewest payments." },
];

const methods = ["Equal", "Unequal", "Percentage", "Shares", "By item (receipt)", "Custom", "Per night (Airbnb)"];

export default function Landing() {
  return (
    <div className="min-h-screen bg-ivory">
      <div className="inabel-band" />
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <Logo />
        <div className="flex items-center gap-2">
          <Link href="/login" className="btn btn-ghost">Log in</Link>
          <Link href="/login?mode=signup" className="btn btn-primary hidden sm:inline-flex">Get started</Link>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-5xl px-5 pb-14 pt-8 sm:pt-16">
          <div className="banig relative overflow-hidden rounded-xl3 px-6 py-12 text-ivory sm:px-12 sm:py-20">
            <p className="text-sm font-semibold uppercase tracking-widest text-gold-300">Split bills, no awkwardness</p>
            <h1 className="mt-4 font-display text-5xl font-extrabold leading-[1.05] tracking-tight sm:text-7xl">
              Sino ang <span className="text-gold-300">taya</span>?
            </h1>
            <p className="mt-5 max-w-xl text-lg text-ivory/85">
              Walang gulatan sa bayaran. Fair, simple, at transparent ang hatian — from a ₱500 dinner to a ₱30,000 trip.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/login?mode=signup" className="btn bg-gold text-charcoal hover:bg-gold-300">Create a group</Link>
              <Link href="/login" className="btn border border-ivory/30 text-ivory hover:bg-ivory/10">I already have an account</Link>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-5 pb-14">
          <h2 className="font-display text-2xl font-extrabold text-forest sm:text-3xl">How it works</h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-2">
            {steps.map((s) => (
              <li key={s.n} className="card flex gap-4 p-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-terracotta-50 font-display text-lg font-extrabold text-terracotta-600">{s.n}</span>
                <div>
                  <h3 className="font-bold text-forest">{s.t}</h3>
                  <p className="mt-1 text-sm text-charcoal-400">{s.d}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto max-w-5xl px-5 pb-20">
          <div className="card p-6 sm:p-8">
            <h2 className="font-display text-xl font-extrabold text-forest">7 ways to split</h2>
            <p className="mt-1 text-sm text-charcoal-400">Exact to the centavo — the split always matches the total.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {methods.map((m) => (
                <span key={m} className="chip chip-on">{m}</span>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-ivory-300 py-8 text-center text-sm text-charcoal-400">
        <Logo /> <Credit className="mt-3" />
      </footer>
    </div>
  );
}
