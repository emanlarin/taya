export type ProviderId =
  | "gcash" | "maya" | "bpi" | "bdo" | "metrobank" | "unionbank" | "landbank" | "securitybank" | "other_bank" | "other";

export interface Provider {
  id: ProviderId;
  label: string;
  short: string; // badge text
  badge: string; // tailwind classes for the badge
  idLabel: string; // what the identifier is called
}

export const PROVIDERS: Provider[] = [
  { id: "gcash", label: "GCash", short: "G", badge: "bg-[#0a6cff] text-white", idLabel: "GCash number" },
  { id: "maya", label: "Maya", short: "M", badge: "bg-[#1fb26b] text-white", idLabel: "Maya number" },
  { id: "bpi", label: "BPI", short: "BPI", badge: "bg-[#a6192e] text-white", idLabel: "Account number" },
  { id: "bdo", label: "BDO", short: "BDO", badge: "bg-[#003b95] text-white", idLabel: "Account number" },
  { id: "metrobank", label: "Metrobank", short: "MB", badge: "bg-[#0b4a8f] text-white", idLabel: "Account number" },
  { id: "unionbank", label: "UnionBank", short: "UB", badge: "bg-[#e8710a] text-white", idLabel: "Account number" },
  { id: "landbank", label: "Landbank", short: "LB", badge: "bg-[#2d7a2d] text-white", idLabel: "Account number" },
  { id: "securitybank", label: "Security Bank", short: "SB", badge: "bg-[#4a2d83] text-white", idLabel: "Account number" },
  { id: "other_bank", label: "Other bank", short: "BK", badge: "bg-forest-100 text-forest", idLabel: "Account number" },
  { id: "other", label: "Other", short: "₱", badge: "bg-gold-100 text-gold-700", idLabel: "Account or ID" },
];

export const providerOf = (id: string): Provider => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[PROVIDERS.length - 1];

export const MAX_QR_BYTES = 2 * 1024 * 1024;
export const MAX_PROOF_BYTES = 4 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Verifies the real file signature, not just the claimed MIME type. */
export function sniffImage(bytes: Uint8Array): "png" | "jpg" | "webp" | null {
  if (bytes.length > 12 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes.length > 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "webp";
  return null;
}
