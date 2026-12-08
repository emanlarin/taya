import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getCategories } from "@/lib/data";
import { EmptyState, PageHeader } from "@/components/ui";
import { JoinForm } from "@/components/join-form";
import { FavoriteButton } from "@/components/favorites";
import { ArchivedGroups } from "./archived-groups";
import type { Group } from "@/lib/types";

export const metadata = { title: "Groups" };
export const dynamic = "force-dynamic";

export default async function GroupsPage({ searchParams }: { searchParams: { pick?: string } }) {
  const sb = createClient();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const [{ data }, cats, { data: archivedRaw }, { data: myRoles }] = await Promise.all([
    sb.from("groups").select("*").is("archived_at", null).order("created_at", { ascending: false }),
    getCategories(sb),
    sb.from("groups").select("*").not("archived_at", "is", null).order("archived_at", { ascending: false }),
    sb.from("group_members").select("group_id, role").eq("user_id", user!.id),
  ]);
  const roleOf = new Map(((myRoles ?? []) as { group_id: string; role: string }[]).map((r) => [r.group_id, r.role]));
  const archivedItems = ((archivedRaw ?? []) as Group[]).map((g) => ({
    id: g.id,
    name: g.name,
    emoji: cats.find((c) => c.id === g.category_id)?.emoji ?? "👥",
    archivedAt: g.archived_at ?? g.created_at,
    isOwner: roleOf.get(g.id) === "owner",
  }));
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
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-forest-50 text-2xl" aria-hidden>
                  {cats.find((c) => c.id === g.category_id)?.emoji ?? "👥"}
                </span>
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
      {!picking && <ArchivedGroups items={archivedItems} />}
      <section className="card mt-8 p-5">
        <h2 className="font-display text-lg font-extrabold text-forest">Have an invite code?</h2>
        <JoinForm />
      </section>
    </div>
  );
}
