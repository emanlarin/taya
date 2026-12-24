import { allocateByWeights, sum } from "./money";
import { SplitError } from "./split";

export interface Stay {
  userId: string;
  /** first night they sleep there: YYYY-MM-DD */
  arrival: string;
  /** morning they leave: YYYY-MM-DD (night of this date NOT counted) */
  departure: string;
}

export interface AccommodationInput {
  totalCentavos: number;
  checkIn: string;
  checkOut: string;
  stays: Stay[];
  /**
   * Optional fixed contributions (e.g. someone takes the master bedroom
   * and agrees to pay ₱3,000 flat). These are taken off the top; the rest
   * is shared by nights stayed.
   */
  fixedContributions?: Record<string, number>;
}

export interface AccommodationResult {
  nights: number;
  amounts: Record<string, number>;
  nightsStayed: Record<string, number>;
}

function parseDay(s: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new SplitError(`Invalid date: ${s}`);
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

export function nightsBetween(start: string, end: string): number {
  return parseDay(end) - parseDay(start);
}

/**
 * Night-weighted accommodation split.
 *
 * 1. The (remaining) cost is divided evenly across the booked nights.
 * 2. Each night's cost is shared equally by whoever slept there that night.
 * 3. Per-night rounding uses largest remainder, so the grand total is exact.
 */
export function splitAccommodation(input: AccommodationInput): AccommodationResult {
  const nights = nightsBetween(input.checkIn, input.checkOut);
  if (nights <= 0) throw new SplitError("Check-in must be before check-out.");
  if (!Number.isInteger(input.totalCentavos) || input.totalCentavos <= 0) {
    throw new SplitError("The amount must be more than ₱0.");
  }
  if (input.stays.length === 0) throw new SplitError("Add at least one guest.");

  const fixed = input.fixedContributions ?? {};
  const fixedTotal = sum(Object.values(fixed));
  const pool = input.totalCentavos - fixedTotal;
  if (pool < 0) throw new SplitError("Fixed contributions exceed the total.");

  const start = parseDay(input.checkIn);
  const nightsStayed: Record<string, number> = {};
  const presence: string[][] = Array.from({ length: nights }, () => []);

  // sorted so the result never depends on the order guests were picked
  for (const stay of [...input.stays].sort((x, y) => x.userId.localeCompare(y.userId))) {
    const a = parseDay(stay.arrival);
    const d = parseDay(stay.departure);
    if (a < start || d > start + nights) {
      throw new SplitError("A guest's arrival or departure is outside the booking.");
    }
    if (d <= a) throw new SplitError("Arrival must be before departure.");
    nightsStayed[stay.userId] = d - a;
    for (let night = a; night < d; night++) presence[night - start].push(stay.userId);
  }

  const empty = presence.findIndex((p) => p.length === 0);
  if (empty !== -1 && pool > 0) {
    throw new SplitError(
      "Some night has no guests. Fix the dates or adjust the booking."
    );
  }

  const amounts: Record<string, number> = {};
  for (const [id, v] of Object.entries(fixed)) amounts[id] = v;

  if (pool > 0) {
    const perNight = allocateByWeights(pool, presence.map(() => 1));
    presence.forEach((guests, night) => {
      const parts = allocateByWeights(perNight[night], guests.map(() => 1), night);
      guests.forEach((id, i) => (amounts[id] = (amounts[id] ?? 0) + parts[i]));
    });
  }

  if (sum(Object.values(amounts)) !== input.totalCentavos) {
    throw new SplitError("Internal error: accommodation total mismatch.");
  }
  return { nights, amounts, nightsStayed };
}
