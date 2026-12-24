"use client";

/** Shown instead of partial or guessed numbers when data fails to load. */
export default function AppError({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="card mx-auto max-w-md p-6 text-center">
      <p className="font-display text-lg font-extrabold text-forest">Couldn&apos;t load your data</p>
      <p className="mt-1 text-sm text-charcoal-400">Nothing was changed. Check your connection and try again.</p>
      <button className="btn btn-primary mt-4" onClick={reset}>Try again</button>
    </div>
  );
}
