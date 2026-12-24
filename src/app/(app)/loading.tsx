import { Coin } from "@/components/brand";

/** Instant skeleton inside the app shell (the nav stays put), so navigation never feels frozen. */
export default function Loading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <Coin size={36} className="anim-flip mx-auto !animate-[flip_1.4s_ease-in-out_infinite]" />
      <div className="space-y-2">
        <div className="skeleton h-4 w-24" />
        <div className="skeleton h-9 w-64" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="skeleton h-28 !rounded-xl2" />
        <div className="skeleton h-28 !rounded-xl2" />
      </div>
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card flex items-center gap-4 p-4">
            <div className="skeleton h-12 w-12" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-4 w-1/2" />
              <div className="skeleton h-3 w-1/3" />
            </div>
            <div className="skeleton h-5 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
