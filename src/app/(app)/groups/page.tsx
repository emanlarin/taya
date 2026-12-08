import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, GroupAvatar, PageHeader } from "@/components/ui";
import { JoinForm } from "@/components/join-form";
import { FavoriteButton } from "@/components/favorites";
import type { Group } from "@/lib/types";

export const metadata = { title: "Groups" };
export const dynamic = "force-dynamic";

export default async function GroupsPage({ searchParams }: { searchParams: { pick?: string } }) {
  const sb = createClient();
  const { data } = await sb.from("groups").select("*").is("archived_at", null).order("created_at", { ascending: false });
  const groups = (data ?? []) as Group[];
  const picking = searchParams.pick === "expense";

  return (
    <div>
      <PageHeader
        title={picking ? "Which group is it for?" : "Groups"}
        subtitle={picking ? "Pick a group to add an expense to." : "All your splits, one place."}
        action={<Link href="/groups/new" className="btn btn-primary">+ New group</Link>}
      />
      {groups.length === 0 ? (
        <EmptyState title="No groups yet" body="Create one, or join with an invite code from a friend." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {groups.map((g) => (
            <li key={g.id} className="card flex items-center pr-1 transition hover:shadow-lift">
              <Link
                href={picking ? `/groups/${g.id}/expenses/new` : `/groups/${g.id}`}
                className="flex min-h-[44px] min-w-0 flex-1 items-center gap-4 p-4"
              >
                <GroupAvatar name={g.name} photoUrl={g.photo_url} />
                <span className="min-w-0">
                  <span className="block truncate font-bold">{g.name}</span>
                  {g.description && <span className="block truncate text-xs text-charcoal-400">{g.description}</span>}
                </span>
              </Link>
              {!picking && <FavoriteButton kind="group" id={g.id} label={g.name} />}
            </li>
          ))}
        </ul>
      )}
      <section className="card mt-8 p-5">
        <h2 className="font-display text-lg font-extrabold text-forest">Have an invite code?</h2>
        <JoinForm />
      </section>
    </div>
  );
}
