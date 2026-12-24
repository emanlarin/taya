"use client";

/**
 * Small HTML charts (no library). Colours come from --chart-1 / --chart-2, checked for colour-blind
 * separation in both themes. Every chart has a table view or prints its values.
 */
import { useState, type ReactNode } from "react";
import { formatPHP } from "@/lib/engine";

/** Short peso label for axes: ₱800, ₱12.5k, ₱1.2M */
export function compactPHP(centavos: number) {
  const p = centavos / 100;
  if (p >= 1_000_000) return `₱${+(p / 1_000_000).toFixed(1)}M`;
  if (p >= 1_000) return `₱${+(p / 1_000).toFixed(1)}k`;
  return `₱${Math.round(p)}`;
}

/** Horizontal magnitude bars: one hue, identity carried by the label. */
export function BarList({ rows }: { rows: { key: string; label: ReactNode; amount: number; note?: string; second?: ReactNode }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <ul className="space-y-3.5">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 break-words font-semibold">{r.label}</span>
            <span className="shrink-0 font-bold tabular-nums">
              {formatPHP(r.amount)}
              {r.note && <span className="ml-1.5 text-xs font-medium text-charcoal-400">{r.note}</span>}
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-ivory-200">
            <div className="h-full rounded-full bg-chart-1 transition-[width] duration-500 ease-out" style={{ width: `${(r.amount / max) * 100}%` }} />
          </div>
          {r.second && <div className="mt-1 text-xs text-charcoal-400">{r.second}</div>}
        </li>
      ))}
    </ul>
  );
}

function niceMax(v: number) {
  const step = 10 ** Math.floor(Math.log10(Math.max(v, 100)));
  return [1, 2, 4, 5, 10].map((m) => m * step).find((m) => m >= v)!;
}

/** Two columns per period (group spending, your share). Tap or hover a period to read it. */
export function TrendChart({ data, names }: { data: { key: string; label: string; long: string; a: number; b: number }[]; names: [string, string] }) {
  const [pick, setPick] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const i = pick !== null && pick < data.length ? pick : data.length - 1;
  const max = niceMax(Math.max(...data.map((d) => Math.max(d.a, d.b))));
  const every = Math.ceil(data.length / 6);
  const active = data[i];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <ul className="flex gap-4 text-xs font-semibold text-charcoal-500">
          {names.map((n, k) => (
            <li key={n} className="flex items-center gap-1.5">
              <span aria-hidden className={`h-2.5 w-2.5 rounded-[3px] ${k ? "bg-chart-2" : "bg-chart-1"}`} /> {n}
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setTable((v) => !v)} aria-pressed={table} className="min-h-[44px] text-xs font-bold text-forest underline-offset-2 hover:underline">
          {table ? "Show chart" : "Show as table"}
        </button>
      </div>

      {table ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-left text-xs text-charcoal-400">
                <th className="py-1.5 font-semibold">Period</th>
                <th className="py-1.5 text-right font-semibold">{names[0]}</th>
                <th className="py-1.5 text-right font-semibold">{names[1]}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.key} className="border-t border-ivory-300">
                  <td className="py-1.5">{d.long}</td>
                  <td className="py-1.5 text-right">{formatPHP(d.a)}</td>
                  <td className="py-1.5 text-right">{formatPHP(d.b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <p className="mb-3 text-sm" aria-live="polite">
            <strong>{active.long}:</strong> {formatPHP(active.a)} <span className="text-charcoal-400">{names[0].toLowerCase()},</span> {formatPHP(active.b)}{" "}
            <span className="text-charcoal-400">{names[1].toLowerCase()}</span>
          </p>
          <div className="relative ml-11 h-44">
            {[1, 0.5, 0].map((f) => (
              <div key={f} className="absolute inset-x-0 border-t border-ivory-300" style={{ bottom: `${f * 100}%` }}>
                <span className="absolute -left-11 -top-2 w-9 text-right text-[10px] text-charcoal-400">{compactPHP(max * f)}</span>
              </div>
            ))}
            <div className="absolute inset-0 flex items-end">
              {data.map((d, k) => (
                <button
                  type="button"
                  key={d.key}
                  onClick={() => setPick(k)}
                  onPointerEnter={() => setPick(k)}
                  onFocus={() => setPick(k)}
                  aria-label={`${d.long}: ${names[0]} ${formatPHP(d.a)}, ${names[1]} ${formatPHP(d.b)}`}
                  className={`flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] rounded-t-md px-px ${k === i ? "bg-forest-50" : ""}`}
                >
                  {[d.a, d.b].map((v, s) => (
                    <span
                      key={s}
                      className={`w-1/2 max-w-[14px] rounded-t-[4px] ${s ? "bg-chart-2" : "bg-chart-1"}`}
                      style={{ height: `${(v / max) * 100}%`, minHeight: v > 0 ? 2 : 0 }}
                    />
                  ))}
                </button>
              ))}
            </div>
          </div>
          <div className="ml-11 mt-1.5 flex" aria-hidden>
            {data.map((d, k) => (
              <span key={d.key} className="relative min-w-0 flex-1 text-[10px] text-charcoal-400">
                {(data.length - 1 - k) % every === 0 && <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{d.label}</span>}
                &nbsp;
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
