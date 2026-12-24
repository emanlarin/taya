export default function Loading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading analytics">
      <div className="skeleton h-9 w-44" />
      <div className="skeleton h-11 w-full !rounded-full" />
      <div className="skeleton h-40 !rounded-xl2" />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="skeleton h-64 !rounded-xl2" />
        <div className="skeleton h-64 !rounded-xl2" />
      </div>
    </div>
  );
}
