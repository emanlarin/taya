/**
 * Supabase returns at most ~1000 rows per request and says nothing when it cuts the list off,
 * which would make totals silently wrong. This reads every page.
 */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null; count: number | null }>,
  size = 1000
): Promise<{ data: T[]; error: { message: string; code?: string } | null }> {
  const all: T[] = [];
  for (;;) {
    const { data, error, count } = await page(all.length, all.length + size - 1);
    if (error) return { data: [], error };
    const rows = (data ?? []) as T[];
    all.push(...rows);
    if (rows.length === 0 || all.length >= (count ?? all.length)) return { data: all, error: null };
  }
}
