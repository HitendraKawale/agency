// What a proposal says, as one typed object: the draft being written and every version sent are this shape
// (lib/db/schema.ts keeps both as jsonb). Pure: the builder, the client's pages, the email and the server all
// work out totals, payments and what is still missing from here. Money is integer paise; dates are `YYYY-MM-DD`.
//
// Every line, phase, need and payment has an id that stays with it from version to version, so the compare
// (./compare.ts) can tell a line that was reworded from one that was swapped.
import { Schema } from "effect";
import { addDays, shortDate } from "@/lib/platform/format";

const text = (max: number) => Schema.String.check(Schema.isMaxLength(max));
const day = Schema.NullOr(Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/), Schema.makeFilter((s) => (Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? "a real date" : undefined))));
const whole = (max: number) => Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 0, maximum: max }));
const paise = whole(1_000_000_000_00);
const list = <S extends Schema.Top>(item: S, max: number) => Schema.Array(item).check(Schema.isMaxLength(max));

const Line = Schema.Struct({
  id: text(40),
  title: text(120),
  /** the one line the client reads under the title */
  note: text(400),
  /** null until it is priced; 0 is included at no charge */
  pricePaise: Schema.NullOr(paise),
});
export type Line = typeof Line.Type;

const Phase = Schema.Struct({
  id: text(40),
  name: text(60),
  startIso: day,
  endIso: day,
  note: text(200),
  lines: list(Line, 40),
});
export type Phase = typeof Phase.Type;

const Need = Schema.Struct({ id: text(40), label: text(120), dateIso: day });
export type Need = typeof Need.Type;

/** A share of the fixed price. The first is invoiced when they accept, so it has no date of its own. */
const Payment = Schema.Struct({ id: text(40), when: text(60), share: whole(100), aboutIso: day });
export type Payment = typeof Payment.Type;

const Monthly = Schema.Struct({ pricePaise: paise, days: whole(31), months: whole(60) });
export type Monthly = typeof Monthly.Type;

export const Content = Schema.Struct({
  title: text(120),
  intro: text(1200),
  phases: list(Phase, 12),
  /** one thing per line */
  notIncluded: text(2000),
  needs: list(Need, 30),
  needsNote: text(600),
  payments: list(Payment, 12),
  /** the other way to pay, which the client can pick when accepting; null when there is only the fixed price */
  monthly: Schema.NullOr(Monthly),
  validUntilIso: day,
  revisions: text(600),
  afterLaunch: text(600),
  /** case studies on /showcase, by slug */
  projects: list(text(60), 6),
});
export type Content = typeof Content.Type;

/** The two ways to pay, and what the client picked. */
export const plans = ["fixed", "monthly"] as const;
export type Plan = (typeof plans)[number];

/** A new proposal: the three phases, 40/30/30 and the usual terms, with everything about this client left to write. */
export const starter = (title: string): Content => ({
  title,
  intro: "",
  phases: ["Discovery", "Build", "Launch"].map((name) => ({ id: name.toLowerCase(), name, startIso: null, endIso: null, note: "", lines: [] })),
  notIncluded: "Writing your content.\nTranslation.\nPhotography.\nPaid ads.\nHosting bills after launch.",
  needs: [],
  needsNote: "Late access or sign-off moves launch by the same number of days.",
  payments: [
    { id: "start", when: "To start", share: 40, aboutIso: null },
    { id: "design", when: "Design sign-off", share: 30, aboutIso: null },
    { id: "golive", when: "Go-live", share: 30, aboutIso: null },
  ],
  monthly: null,
  validUntilIso: null,
  revisions: "Two rounds on the designs. Fixes to anything in this proposal are never charged.",
  afterLaunch: "30 days of small changes and a year of bug fixes, at no charge. The code, the accounts and the design files are yours.",
  projects: [],
});

/** How long a version stands when the crew takes the usual: 30 days from today. */
export const usualValidity = (todayIso: string) => addDays(todayIso, 30);

export const phaseTotal = (p: Phase): number => p.lines.reduce((sum, l) => sum + (l.pricePaise ?? 0), 0);
/** The fixed price: the sum of the scope's lines, never typed. */
export const total = (c: Content): number => c.phases.reduce((sum, p) => sum + phaseTotal(p), 0);

export const shares = (c: Content): number => c.payments.reduce((sum, p) => sum + p.share, 0);

/** Each payment's amount, to the paisa. They add up to the total when the shares add to 100: the last takes the rounding. */
export function paymentAmounts(c: Content): number[] {
  const whole = total(c);
  const amounts = c.payments.map((p) => Math.round((whole * p.share) / 100));
  if (shares(c) !== 100 || amounts.length === 0) return amounts;
  const before = amounts.slice(0, -1).reduce((sum, a) => sum + a, 0);
  return [...amounts.slice(0, -1), whole - before];
}

/** The first day of the first phase and the last day of the last, from the phases that have dates. */
export function span(c: Content): { startIso: string | null; endIso: string | null } {
  const starts = c.phases.flatMap((p) => p.startIso ?? []).sort();
  const ends = c.phases.flatMap((p) => p.endIso ?? []).sort();
  return { startIso: starts[0] ?? null, endIso: ends.at(-1) ?? null };
}

/** "6 Oct to 16 Dec", or what is known of it; "" with no dates. */
export function rangeLabel(startIso: string | null, endIso: string | null): string {
  if (startIso && endIso) return `${shortDate(startIso)} to ${shortDate(endIso)}`;
  if (startIso) return `From ${shortDate(startIso)}`;
  return endIso ? `Until ${shortDate(endIso)}` : "";
}

/** What isn't included, one thing each. */
export const notIncludedItems = (c: Content): string[] => c.notIncluded.split("\n").map((s) => s.trim()).filter(Boolean);

/** A PDF is noir with the heat colours, or black on white paper for a printer. */
export type PdfLook = "colour" | "bw";
/** What a PDF link asks for, out of its address. Anything unknown is the colour one, shown in the browser. */
export const pdfAsk = (query: URLSearchParams): { look: PdfLook; save: boolean } => ({ look: query.get("look") === "bw" ? "bw" : "colour", save: query.has("save") });
export const pdfName = (number: string, version: number, { look, save }: { look: PdfLook; save: boolean }) => `${save ? "attachment" : "inline"}; filename="${number}-v${version}${look === "bw" ? "-bw" : ""}.pdf"`;

/** Where a sent version is a PDF. */
export const proposalPdfHref = (projectId: string, version: number) => `/c/${projectId}/proposal/pdf?version=${version}`;

/** What the client agrees to pay in all: the fixed price, or the least a monthly plan comes to. */
export const planTotal = (c: Content, plan: Plan): number => (plan === "monthly" && c.monthly ? c.monthly.pricePaise * c.monthly.months : total(c));

/** When a payment falls, inside a sentence: "to start", "at design sign-off". */
export const whenLabel = (p: Payment): string => {
  const when = p.when.trim();
  const lower = when.charAt(0).toLowerCase() + when.slice(1);
  return /^(to|on|at|after|before|when)\b/i.test(when) ? lower : `at ${lower}`;
};

/** "40% to start" and "30% at design sign-off", in the client's words. */
export const paymentLabel = (p: Payment): string => `${p.share}% ${whenLabel(p)}`;

/** Minutes to read it, at 200 words a minute. */
export function readingMinutes(c: Content): number {
  const words = [c.title, c.intro, c.notIncluded, c.needsNote, c.revisions, c.afterLaunch, ...c.needs.map((n) => n.label), ...c.payments.map((p) => p.when), ...c.phases.flatMap((p) => [p.name, p.note, ...p.lines.flatMap((l) => [l.title, l.note])])]
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export const sections = [
  { id: "intro", label: "Introduction" },
  { id: "scope", label: "Scope of work" },
  { id: "dates", label: "Dates" },
  { id: "needs", label: "What we need from them" },
  { id: "payments", label: "Payments" },
  { id: "terms", label: "Terms" },
  { id: "projects", label: "Recent projects" },
] as const;
export type SectionId = (typeof sections)[number]["id"];

export type Problem = { section: SectionId; text: string };

/** What stops a draft from being sent, in the outline's order. Empty when it can go. */
export function problems(c: Content, todayIso: string): Problem[] {
  const out: Problem[] = [];
  const add = (section: SectionId, text: string) => void out.push({ section, text });
  if (!c.title.trim()) add("intro", "Give it a title");
  if (!c.intro.trim()) add("intro", "Write the introduction");

  const lines = c.phases.flatMap((p) => p.lines);
  if (lines.some((l) => !l.title.trim())) add("scope", "A line has no title");
  const unpriced = lines.filter((l) => l.pricePaise === null && l.title.trim());
  if (unpriced[0]) add("scope", unpriced.length === 1 ? `Price "${unpriced[0].title.trim()}"` : `Price ${unpriced.length} lines`);
  if (total(c) === 0 && unpriced.length === 0) add("scope", "Add a priced line");

  if (c.phases.length === 0) add("dates", "Add a phase");
  if (c.phases.some((p) => !p.name.trim())) add("dates", "A phase has no name");
  for (const p of c.phases) {
    const name = p.name.trim() || "A phase";
    if (!p.startIso || !p.endIso) add("dates", `${name} needs both dates`);
    else if (p.endIso < p.startIso) add("dates", `${name} ends before it starts`);
  }

  if (c.needs.some((n) => !n.label.trim() || !n.dateIso)) add("needs", "Each thing we need has a name and a date");

  if (c.payments.length === 0) add("payments", "Add a payment");
  else if (shares(c) !== 100) add("payments", `The shares add up to ${shares(c)}%, not 100%`);
  if (c.payments.some((p) => !p.when.trim() || p.share === 0)) add("payments", "Each payment has a name and a share");
  if (c.monthly && (c.monthly.pricePaise === 0 || c.monthly.days === 0 || c.monthly.months === 0)) add("payments", "Finish the monthly price, or remove it");

  if (!c.validUntilIso) add("terms", "Set how long it is valid");
  else if (c.validUntilIso < todayIso) add("terms", "It is valid until a date that has passed");
  return out;
}

/** "LC-02": the client's initials and the next free number for them. `taken` is every number in use. */
export function nextNumber(clientName: string, taken: readonly string[]): string {
  const words = clientName.normalize("NFKD").toUpperCase().replace(/[^A-Z0-9 ]/g, "").split(/\s+/).filter(Boolean);
  const [first = "", second = ""] = words;
  const prefix = second ? first.charAt(0) + second.charAt(0) : first.slice(0, 2) || "BL";
  const highest = taken.reduce((max, n) => {
    const [p, digits] = n.split("-");
    return p === prefix ? Math.max(max, Number(digits) || 0) : max;
  }, 0);
  return `${prefix}-${String(highest + 1).padStart(2, "0")}`;
}
