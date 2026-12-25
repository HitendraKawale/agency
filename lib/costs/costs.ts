// What a client pays each month to keep what we built running: hosting, a database, domains, line by line. A line is never
// edited: changing one ends it and adds another, so what it was stays on record. Pure.
export type CostLine = { id: number; label: string; note: string; monthlyPaise: number };

export type Costs = {
  /** the ones that run now, in the order they were added */
  lines: CostLine[];
  /** the day the project went live, or will; null until the crew sets it */
  launchedIso: string | null;
};

export type CostFields = { label: string; note: string; monthlyPaise: number };

export const MAX_LABEL = 60;
export const MAX_COST_NOTE = 120;
/** ₹1 crore a month */
const MAX_MONTHLY = 10_000_000_00;

export const monthlyTotal = (lines: readonly Pick<CostLine, "monthlyPaise">[]) => lines.reduce((sum, l) => sum + l.monthlyPaise, 0);

/** Why a line can't be kept as it is, or null. The form and the server both ask. */
export function costProblem(f: Omit<CostFields, "monthlyPaise"> & { monthlyPaise: number | null }): string | null {
  if (!f.label.trim()) return "Say what it is for.";
  if (f.label.trim().length > MAX_LABEL) return `Keep the name to ${MAX_LABEL} characters.`;
  if (f.note.trim().length > MAX_COST_NOTE) return `Keep the note to ${MAX_COST_NOTE} characters.`;
  if (f.monthlyPaise === null || !Number.isInteger(f.monthlyPaise) || f.monthlyPaise <= 0 || f.monthlyPaise > MAX_MONTHLY) return "Give it an amount for a month.";
  return null;
}
