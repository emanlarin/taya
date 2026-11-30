import Link from "next/link";
import { Logo } from "@/components/ui";

const steps = [
  { n: "1", t: "Gumawa ng grupo", d: "Barkada, pamilya, officemates, o biyahe — isang grupo, isang lugar." },
  { n: "2", t: "I-invite ang kasama", d: "Magpadala ng link o code. Walang kailangang i-install ng iba." },
  { n: "3", t: "Idagdag ang gastos", d: "Piliin kung sino ang kasali. Kakalkulahin ng Taya ang bahagi ng bawat isa." },
  { n: "4", t: "Tingnan kung sino ang taya", d: "Malinaw kung sino ang may utang, kanino, at magkano — sa pinakakaunting bayaran." },
];

const methods = ["Pantay-pantay", "Hindi pantay", "Porsyento", "Shares", "Per item (resibo)", "Custom", "Per gabi (Airbnb)"];

export default function Landing() {
  return (
    <div className="min-h-screen bg-ivory">
      <div className="inabel-band" />
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <Logo />
        <div className="flex items-center gap-2">
          <Link href="/login" className="btn btn-ghost">Mag-login</Link>
          <Link href="/login?mode=signup" className="btn btn-primary hidden sm:inline-flex">Magsimula</Link>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-5xl px-5 pb-14 pt-8 sm:pt-16">
          <div className="banig relative overflow-hidden rounded-xl3 px-6 py-12 text-ivory sm:px-12 sm:py-20">
            <p className="text-sm font-semibold uppercase tracking-widest text-gold-300">Hatian na walang gulatan</p>
            <h1 className="mt-4 font-display text-5xl font-extrabold leading-[1.05] tracking-tight sm:text-7xl">
              Sino ang <span className="text-gold-300">taya</span>?
            </h1>
            <p className="mt-5 max-w-xl text-lg text-ivory/85">
              Walang gulatan sa bayaran. Fair, simple, at transparent ang hatian — mula ₱500 na kainan hanggang ₱30,000 na bakasyon.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/login?mode=signup" className="btn bg-gold text-charcoal hover:bg-gold-300">Gumawa ng grupo</Link>
              <Link href="/login" className="btn border border-ivory/30 text-ivory hover:bg-ivory/10">Mayroon na akong account</Link>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-5 pb-14">
          <h2 className="font-display text-2xl font-extrabold text-forest sm:text-3xl">Apat na hakbang lang</h2>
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
            <h2 className="font-display text-xl font-extrabold text-forest">Pitong paraan ng paghahati</h2>
            <p className="mt-1 text-sm text-charcoal-400">Eksakto hanggang sentimo — laging tugma sa total ang hatian.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {methods.map((m) => (
                <span key={m} className="chip chip-on">{m}</span>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-ivory-300 py-8 text-center text-sm text-charcoal-400">
        <Logo /> <p className="mt-2">Gawa sa Pilipinas, para sa mga Pilipino.</p>
      </footer>
    </div>
  );
}
