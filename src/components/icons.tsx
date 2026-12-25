import type { ReactNode } from "react";

/**
 * Minimal line icons (24x24, 1.8 stroke, currentColor), so they follow the theme in light and dark.
 * Use <Icon name="..." /> instead of emoji.
 */
const PATHS: Record<string, ReactNode> = {
  // categories
  utensils: <path d="M7 3v7a2 2 0 0 1-4 0V3M5 3v18M17 3c-2.2 1.6-3 4-3 7 0 2 1 3 3 3v8" />,
  bed: (
    <>
      <path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6" />
      <circle cx="7" cy="11.5" r="1.5" />
    </>
  ),
  car: (
    <>
      <path d="M4 17h16v-3.2a2 2 0 0 0-.3-1L17.8 9.6a2 2 0 0 0-1.7-1H7.9a2 2 0 0 0-1.7 1l-1.9 3.2a2 2 0 0 0-.3 1V17zM6.5 17v2M17.5 17v2" />
      <circle cx="8" cy="13.5" r=".6" fill="currentColor" />
      <circle cx="16" cy="13.5" r=".6" fill="currentColor" />
    </>
  ),
  cart: (
    <>
      <path d="M3 4h2.4l2 10.5h10.2L19.5 7H6.3" />
      <circle cx="9" cy="19" r="1.2" />
      <circle cx="17" cy="19" r="1.2" />
    </>
  ),
  ticket: <path d="M3 9V7h18v2a3 3 0 0 0 0 6v2H3v-2a3 3 0 0 0 0-6zM14 7v2M14 11v2M14 15v2" />,
  dots: (
    <>
      <circle cx="5.5" cy="12" r="1.4" fill="currentColor" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.4" fill="currentColor" />
    </>
  ),
  // general
  camera: (
    <>
      <path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  pin: <path d="M9 3h6l-1 6 3.5 3.5h-11L10 9zM12 12.500V21" />,
  plus: <path d="M12 5v14M5 12h14" />,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M2 20h20" />,
  receipt: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  bell: <path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0" />,
  send: <path d="M7 17L17 7M8 7h9v9" />,
  "check-circle": (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l3 3 5-6" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  alert: <path d="M12 3.5l9.5 16.5h-19zM12 10v4.5M12 17.5h.01" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  pencil: <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z" />,
  mail: <path d="M3 6h18v12H3zM3 7l9 6.5L21 7" />,
  card: <path d="M3 6h18v12H3zM3 10h18M7 15h3" />,
  cash: (
    <>
      <path d="M3 7h18v10H3z" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  bank: <path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" />,
  archive: <path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  star: <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" />,
  group: (
    <>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 6a3 3 0 0 1 0 5.8M17.5 14.2A5.5 5.5 0 0 1 21 19" />
    </>
  ),
};

export type IconName = keyof typeof PATHS | (string & {});

export function Icon({ name, size = 20, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`shrink-0 ${className}`}
    >
      {PATHS[name] ?? PATHS.dots}
    </svg>
  );
}

const CATEGORY_ICON: Record<string, IconName> = {
  food: "utensils",
  accommodation: "bed",
  transportation: "car",
  groceries: "cart",
  entertainment: "ticket",
  others: "dots",
};

/** Icon for a category by its slug (falls back to a receipt for old/unknown categories). */
export function CategoryIcon({ slug, size = 20, className = "" }: { slug?: string | null; size?: number; className?: string }) {
  return <Icon name={(slug && CATEGORY_ICON[slug]) || "receipt"} size={size} className={className} />;
}

/** Tinted rounded square holding a category icon (used in lists). */
export function CategoryBadge({ slug, size = 44 }: { slug?: string | null; size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-2xl bg-forest-50 text-forest" style={{ width: size, height: size }}>
      <CategoryIcon slug={slug} size={Math.round(size * 0.48)} />
    </span>
  );
}
