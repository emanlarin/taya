/** Instant skeleton while a page loads, so navigation never feels frozen. */
export default function Loading() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-2">
        <div className="h-4 w-24 rounded-full bg-ivory-300" />
        <div className="h-9 w-64 rounded-2xl bg-ivory-300" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="h-28 rounded-xl2 bg-forest-100" />
        <div className="h-28 rounded-xl2 bg-ivory-200" />
      </div>
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-4 rounded-xl2 bg-ivory-200 p-4">
            <div className="h-12 w-12 rounded-2xl bg-ivory-300" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-1/2 rounded-full bg-ivory-300" />
              <div className="h-3 w-1/3 rounded-full bg-ivory-300" />
            </div>
            <div className="h-5 w-16 rounded-full bg-ivory-300" />
          </div>
        ))}
      </div>
    </div>
  );
}
