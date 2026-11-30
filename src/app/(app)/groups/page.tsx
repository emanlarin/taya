import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCategories } from "@/lib/data";
import { EmptyState, PageHeader } from "@/components/ui";
import { JoinForm } from "@/components/join-form";
import type { Group } from "@/lib/types";

export const metadata = { title: "Mga Grupo" };
export const dynamic = "force-dynamic";

export default async function GroupsPage({ searchParams }: { searchParams: { pick?: string } }) {
  const sb = createClient();
  const [{ data }, cats] = await Promise.all([
    sb.from("groups").select("*").is("archived_at", null).order("created_at", { ascending: false }),
    getCategories(sb),
  ]);
  const groups = (data ?? []) as Group[];
  const picking = searchParams.pick === "expense";

  return (
    <div>
      <PageHeader
        title={picking ? "Saang grupo ang gastos?" : "Mga Grupo"}
        subtitle={picking ? "Pumili ng grupo para madagdagan ng gastos." : "Lahat ng hatian mo, isang lugar."}
        action={<Link href="/groups/new" className="btn btn-primary">+ Bagong grupo</Link>}
      />
      {groups.length === 0 ? (
        <EmptyState title="Wala pang grupo" body="Gumawa ng bago, o sumali gamit ang invite code mula sa kaibigan mo." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {groups.map((g) => (
            <li key={g.id}>
              <Link
                href={picking ? `/groups/${g.id}/expenses/new` : `/groups/${g.id}`}
                className="card flex items-center gap-4 p-4 transition hover:shadow-lift"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-50 text-2xl" aria-hidden>
                  {cats.find((c) => c.id === g.category_id)?.emoji ?? "👥"}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-bold">{g.name}</span>
                  {g.description && <span className="block truncate text-xs text-charcoal-400">{g.description}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <section className="card mt-8 p-5">
        <h2 className="font-display text-lg font-extrabold text-forest">May invite code ka?</h2>
        <JoinForm />
      </section>
    </div>
  );
}
