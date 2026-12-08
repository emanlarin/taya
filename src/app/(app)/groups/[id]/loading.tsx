/** Group page skeleton: header card, tabs, rows. Shown instantly while data loads. */
export default function GroupLoading() {
  return (
    <div aria-busy="true" aria-label="Loading group">
      <div className="skeleton mb-3 h-5 w-20" />
      <div className="skeleton mb-6 h-40 !rounded-xl3" />
      <div className="skeleton mb-5 h-12 !rounded-full" />
      <div className="card divide-y divide-ivory-300">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3 p-4">
            <div className="skeleton h-11 w-11" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-4 w-2/5" />
              <div className="skeleton h-3 w-1/4" />
            </div>
            <div className="skeleton h-5 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
