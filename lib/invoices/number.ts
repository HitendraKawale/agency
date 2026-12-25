// Invoice numbers: INV-26-27/004, and CN-26-27/001 for credit notes. Each is a series of its own for a financial
// year, April to March in India, with no gaps, so a number is only ever given when a document is issued
// (lib/invoices/write.ts).
export type Kind = "invoice" | "credit";

const prefix: Record<Kind, string> = { invoice: "INV", credit: "CN" };

/** The April the financial year of `iso` (`YYYY-MM-DD`) starts in: 2027-03-31 is 2026. */
export function yearOf(iso: string): number {
  const [year = 0, month = 0] = iso.split("-").map(Number);
  return month >= 4 ? year : year - 1;
}

const two = (n: number) => String(n % 100).padStart(2, "0");

/** 2026 is "2026-27". */
export const yearLabel = (year: number) => `${year}-${two(year + 1)}`;

/** The series of a year, the part before the slash: "INV-26-27". */
export const seriesOf = (kind: Kind, year: number) => `${prefix[kind]}-${two(year)}-${two(year + 1)}`;

export const numberOf = (kind: Kind, year: number, seq: number) => `${seriesOf(kind, year)}/${String(seq).padStart(3, "0")}`;

/** The number as a file name and a URL segment: INV-26-27/004 is INV-26-27-004. */
export const slugOf = (number: string) => number.replace("/", "-");
/** And back, for the /c link that carries one. */
export const numberFrom = (slug: string) => slug.replace(/-(\d+)$/, "/$1");

/** Where to pick up the invoice series when some were issued by hand: `seq` is the first number to give in `year`. */
export type SeriesStart = { year: number | null; seq: number };

/** The next number in a series whose highest so far is `last` (null when it has none). */
export function nextSeq(kind: Kind, year: number, last: number | null, start: SeriesStart): number {
  if (last !== null) return last + 1;
  return kind === "invoice" && start.year === year ? start.seq : 1;
}
