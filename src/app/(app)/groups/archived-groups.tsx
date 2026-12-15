"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { restoreGroup } from "@/app/actions";
import { useUi } from "@/components/feedback";
import { GroupAvatar } from "@/components/ui";
import { Icon } from "@/components/icons";

export interface ArchivedItem {
  id: string;
  name: string;
  photoUrl: string | null;
  archivedAt: string;
  isOwner: boolean;
}

/** Archived groups with one-tap restore. The row leaves the list instantly; if the server says no it comes back. */
export function ArchivedGroups({ items }: { items: ArchivedItem[] }) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const router = useRouter();
  const ui = useUi();
  const shown = items.filter((i) => !hidden.has(i.id));
  if (items.length === 0) return null;

  async function restore(i: ArchivedItem) {
    setHidden((p) => new Set(p).add(i.id)); // optimistic
    ui.toast(`${i.name} restored.`);
    const r = await restoreGroup(i.id);
    if (r.error) {
      setHidden((p) => { const n = new Set(p); n.delete(i.id); return n; }); // roll back
      ui.toast(r.error, "error");
    } else router.refresh();
  }

  return (
    <details className="group card mt-8 overflow-hidden" open={shown.length > 0 && items.length <= 3}>
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 font-display text-lg font-extrabold text-forest">
        <span className="flex items-center gap-2"><Icon name="archive" size={20} /> Archived groups <span className="ml-1 rounded-full bg-ivory-200 px-2 py-0.5 text-xs font-bold text-charcoal-400">{shown.length}</span></span>
        <span aria-hidden className="text-charcoal-300 transition-transform duration-200 group-open:rotate-90">›</span>
      </summary>
      {shown.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-charcoal-400">Nothing archived.</p>
      ) : (
        <ul className="divide-y divide-ivory-300 border-t border-ivory-300">
          {shown.map((i) => (
            <li key={i.id} className="anim-pop flex items-center gap-2 pr-3">
              <Link href={`/groups/${i.id}`} className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 p-4">
                <GroupAvatar name={i.name} photoUrl={i.photoUrl} size={44} className="opacity-80" />
                <span className="min-w-0">
                  <span className="block truncate font-bold">{i.name}</span>
                  <span className="block text-xs text-charcoal-400">Archived {new Date(i.archivedAt).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}</span>
                </span>
              </Link>
              {i.isOwner && <button className="btn btn-outline !px-4" onClick={() => restore(i)}>Restore</button>}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
