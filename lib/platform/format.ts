// Money and dates for the platform. Money is integer paise everywhere (DIRECTION.md section 6); it is turned
// into rupees only here, and always with Indian grouping: ₹1,00,000.

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const inrFine = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 10000000 paise is "₹1,00,000". Paise show only when the amount has them. */
export function formatRupees(paise: number): string {
  if (!Number.isInteger(paise)) throw new RangeError(`paise must be an integer, got ${paise}`);
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  return `${sign}₹${abs % 100 === 0 ? inr.format(abs / 100) : inrFine.format(abs / 100)}`;
}

/** The same with its paise always shown, for an invoice: 1425000 is "₹14,250.00". */
export function exactRupees(paise: number): string {
  if (!Number.isInteger(paise)) throw new RangeError(`paise must be an integer, got ${paise}`);
  return `${paise < 0 ? "-" : ""}₹${inrFine.format(Math.abs(paise) / 100)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** `YYYY-MM-DD` of an instant, on the calendar in India (the crew's and clients' day). */
export function istDate(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** The hour of the day in India, 0 to 23. */
export const istHour = (at: Date): number => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(at));

/** Whole days from `fromIso` to `toIso`, both `YYYY-MM-DD`. Negative when `toIso` is earlier. */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}

/** `YYYY-MM-DD` shifted by whole days. */
export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** 2026-12-09 is "9 Dec". */
export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]}`;
}

/** A date that is still ahead or due: "Today", "Tomorrow", "9 Dec", and "2d late" once it has passed. */
export function dueLabel(iso: string, todayIso: string): string {
  const d = daysBetween(todayIso, iso);
  if (d < 0) return `${-d}d late`;
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  return shortDate(iso);
}

/** A date in the past: "Today", "Yesterday", "29 Nov". */
export function agoLabel(iso: string, todayIso: string): string {
  const d = daysBetween(iso, todayIso);
  if (d <= 0) return "Today";
  if (d === 1) return "Yesterday";
  return shortDate(iso);
}

/** "Dr. Priya Shetty" is Priya in a sentence. */
export const firstName = (name: string): string => name.replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/, "").split(/\s+/)[0] ?? name;

/** The same inside a sentence: "asked yesterday", "asked 31 Dec". */
export const agoWords = (iso: string, todayIso: string): string => agoLabel(iso, todayIso).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase());
