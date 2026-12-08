import { providerOf } from "@/lib/payment-providers";

export function ProviderBadge({ provider, size = 40 }: { provider: string; size?: number }) {
  const p = providerOf(provider);
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-2xl font-extrabold ${p.badge}`}
      style={{ width: size, height: size, fontSize: p.short.length > 2 ? size * 0.28 : size * 0.42 }}
    >
      {p.short}
    </span>
  );
}
