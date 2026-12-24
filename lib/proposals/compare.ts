// What changed between two versions of a proposal, worked out from the two and never written by hand: the price
// and dates first, then each line that came in, went out or was repriced. `also` names the sections whose words
// changed without any of that, so "Everything else is the same" is only ever said when it is true.
import { daysBetween, formatRupees, shortDate } from "@/lib/platform/format";
import { notIncludedItems, paymentAmounts, span, total, type Content, type Line } from "./content";

export type Change = { label: string; before: string; after: string; delta: string; tone: "none" | "good" | "attention" };
export type Comparison = { changes: Change[]; also: string[] };

const more = (paise: number) => `${formatRupees(Math.abs(paise))} ${paise > 0 ? "more" : "less"}`;
const price = (l: Line) => (l.pricePaise ? formatRupees(l.pricePaise) : "Included");

/** "7 days sooner", "1 day later". */
function moved(fromIso: string, toIso: string): string {
  const d = daysBetween(fromIso, toIso);
  const n = Math.abs(d);
  return `${n} ${n === 1 ? "day" : "days"} ${d > 0 ? "later" : "sooner"}`;
}

function dateChange(label: string, from: string | null, to: string | null): Change | null {
  if (!from || !to || from === to) return null;
  return { label, before: shortDate(from), after: shortDate(to), delta: moved(from, to), tone: to > from ? "attention" : "good" };
}

export function compare(from: Content, to: Content): Comparison {
  const changes: Change[] = [];
  const [was, now] = [total(from), total(to)];
  if (was !== now) changes.push({ label: "Price", before: formatRupees(was), after: formatRupees(now), delta: more(now - was), tone: now > was ? "attention" : "good" });

  const [startWas, startNow] = [paymentAmounts(from)[0], paymentAmounts(to)[0]];
  const [shareWas, shareNow] = [from.payments[0]?.share, to.payments[0]?.share];
  if (startWas !== undefined && startNow !== undefined && startWas !== startNow) {
    changes.push({ label: "To start", before: formatRupees(startWas), after: formatRupees(startNow), delta: shareWas === shareNow ? `Still ${shareNow}%` : `${shareNow}%, was ${shareWas}%`, tone: "none" });
  }

  const monthly = (c: Content) => (c.monthly ? `${formatRupees(c.monthly.pricePaise)} a month` : "Not offered");
  if (monthly(from) !== monthly(to)) changes.push({ label: "By the month", before: monthly(from), after: monthly(to), delta: to.monthly ? `${to.monthly.days} days a month` : "One price only", tone: "none" });

  const [a, b] = [span(from), span(to)];
  for (const c of [dateChange("Start", a.startIso, b.startIso), dateChange("Go live", a.endIso, b.endIso)]) if (c) changes.push(c);

  const lines = (c: Content) => new Map(c.phases.flatMap((p) => p.lines).map((l) => [l.id, l]));
  const [old, fresh] = [lines(from), lines(to)];
  for (const l of fresh.values()) {
    const before = old.get(l.id);
    if (!before) changes.push({ label: l.title, before: "Not included", after: "Included", delta: l.note || price(l), tone: "good" });
    else if (before.pricePaise !== l.pricePaise) changes.push({ label: l.title, before: price(before), after: price(l), delta: more((l.pricePaise ?? 0) - (before.pricePaise ?? 0)), tone: "none" });
  }
  for (const l of old.values()) if (!fresh.has(l.id)) changes.push({ label: l.title, before: "Included", after: "Not included", delta: l.pricePaise ? `It was ${price(l)}` : "Taken out", tone: "none" });

  return { changes, also: otherChanges(from, to) };
}

/** The sections with a difference that no line of the compare shows. */
function otherChanges(from: Content, to: Content): string[] {
  // what the changes above already say is left out of each section's comparison
  const parts: [string, (c: Content) => unknown][] = [
    ["introduction", (c) => [c.title, c.intro]],
    ["scope", (c) => c.phases.map((p) => [p.name, p.lines.filter((l) => shared(from, to, l.id)).map((l) => [l.id, l.title, l.note])])],
    ["dates", (c) => inner(c)],
    ["what isn't included", (c) => notIncludedItems(c)],
    ["what we need from you", (c) => [c.needs.map((n) => [n.label, n.dateIso]), c.needsNote]],
    ["payments", (c) => [c.payments.map((p) => [p.when, p.share, p.aboutIso]), c.monthly && [c.monthly.days, c.monthly.months]]],
    ["terms", (c) => [c.revisions, c.afterLaunch]],
    ["recent projects", (c) => c.projects],
  ];
  return parts.filter(([, of]) => JSON.stringify(of(from)) !== JSON.stringify(of(to))).map(([name]) => name);
}

const has = (c: Content, id: string) => c.phases.some((p) => p.lines.some((l) => l.id === id));
const shared = (a: Content, b: Content, id: string) => has(a, id) && has(b, id);

/** Each phase's note and dates, without the overall start and end. */
function inner(c: Content) {
  const { startIso, endIso } = span(c);
  return c.phases.map((p) => [p.note, p.startIso === startIso ? "" : p.startIso, p.endIso === endIso ? "" : p.endIso]);
}
