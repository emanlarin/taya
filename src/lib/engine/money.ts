/**
 * Money helpers. All amounts inside the engine are INTEGER CENTAVOS
 * (₱1.00 = 100). Floating-point pesos never enter calculations.
 */

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

/** Largest amount Taya accepts (₱1,000,000,000.00). Keeps every sum well inside exact integer range. */
export const MAX_CENTAVOS = 100_000_000_000;

/** Parse a user-typed peso value ("1,250.50", 1250.5, "₱300") into centavos. */
export function toCentavos(input: string | number): number {
  if (typeof input === "number") {
    if (!Number.isFinite(input)) throw new MoneyError("Invalid amount.");
    return limit(Math.round(input * 100));
  }
  const raw = input.replace(/[₱\s]/g, "").replace(/^PHP/i, "");
  // Commas are only thousands separators: "12,50" must not silently become ₱1,250.
  if (raw.includes(",") && !/^-?\d{1,3}(,\d{3})+(\.\d{0,2})?$/.test(raw)) {
    throw new MoneyError("Check the commas. Use a dot for centavos, like 1,250.50");
  }
  const cleaned = raw.replace(/,/g, "").replace(/^(-?)\./, "$10.");
  if (!/^-?\d+(\.\d{0,2})?$/.test(cleaned)) {
    throw new MoneyError("Invalid amount. Use a format like 1250.50");
  }
  const negative = cleaned.startsWith("-");
  const [whole, frac = ""] = cleaned.replace("-", "").split(".");
  const centavos = parseInt(whole, 10) * 100 + parseInt(frac.padEnd(2, "0") || "0", 10);
  return limit(negative ? -centavos : centavos);
}

function limit(centavos: number): number {
  if (Math.abs(centavos) > MAX_CENTAVOS) throw new MoneyError("That amount is too large.");
  return centavos;
}

export function formatPHP(centavos: number, opts: { showSign?: boolean } = {}): string {
  const abs = Math.abs(centavos);
  const pesos = Math.floor(abs / 100);
  const cents = abs % 100;
  const body = pesos.toLocaleString("en-PH") + "." + String(cents).padStart(2, "0");
  const sign = centavos < 0 ? "-" : opts.showSign && centavos > 0 ? "+" : "";
  return `${sign}₱${body}`;
}

/**
 * Largest-remainder allocation. Splits `total` centavos across `weights`
 * proportionally. Guarantees:  sum(result) === total  (exactly).
 *
 * `offset` rotates who wins ties for leftover centavos, so repeated
 * splits do not always favour the first person in the list.
 */
export function allocateByWeights(total: number, weights: number[], offset = 0): number[] {
  if (!Number.isInteger(total)) throw new MoneyError("Total must be integer centavos.");
  if (weights.length === 0) throw new MoneyError("Nobody is included in the split.");
  if (weights.some((w) => !Number.isFinite(w) || w < 0)) {
    throw new MoneyError("Weights must be non-negative numbers.");
  }
  const sumW = weights.reduce((a, b) => a + b, 0);
  if (sumW <= 0) throw new MoneyError("At least one person needs a share.");

  // Scale fractional weights to integers so BigInt math stays exact.
  const scale = weights.some((w) => !Number.isInteger(w)) ? 1_000_000 : 1;
  const iw = weights.map((w) => BigInt(Math.round(w * scale)));
  const isum = iw.reduce((a, b) => a + b, 0n);
  const sign = total < 0 ? -1n : 1n;
  const absTotal = BigInt(Math.abs(total));

  const floors: bigint[] = [];
  const rems: bigint[] = [];
  iw.forEach((w) => {
    const num = absTotal * w;
    floors.push(num / isum);
    rems.push(num % isum);
  });
  let leftover = Number(absTotal - floors.reduce((a, b) => a + b, 0n));

  const n = weights.length;
  const order = weights
    .map((_, i) => i)
    .filter((i) => iw[i] > 0n)
    .sort((a, b) => {
      if (rems[b] !== rems[a]) return rems[b] > rems[a] ? 1 : -1;
      const ra = (a - offset + n * 1000) % n;
      const rb = (b - offset + n * 1000) % n;
      return ra - rb;
    });

  const result = floors.map((f) => Number(f));
  for (let k = 0; leftover > 0; k = (k + 1) % order.length) {
    result[order[k]] += 1;
    leftover -= 1;
  }
  return result.map((r) => Number(sign) * r);
}

export function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}
