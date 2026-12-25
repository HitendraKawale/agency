// What a signed proposal still lets us invoice: its payments that have no live invoice, or the next month of a monthly
// plan, each with the words its invoice starts with. A live invoice is any that isn't fully credited, drafts included,
// so nothing is billed twice. Pure.
import { formatRupees } from "@/lib/platform/format";
import { paymentAmounts, paymentLabel, total, whenLabel, type Content, type Plan } from "@/lib/proposals/content";

export type Agreed = { number: string; content: Content; plan: Plan };

export type Billable = {
  /** the payment's id in the proposal, or `month:2` */
  paymentId: string;
  /** "Design sign-off", "Month 2" */
  title: string;
  /** "30% at design sign-off", "Month 2" */
  label: string;
  amountPaise: number;
  /** the next month of a monthly plan, which has no end: it can be billed, but no total counts it */
  monthly: boolean;
  /** the invoice's one line, and its note */
  description: string;
  note: string;
};

const and = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** Every payment on a fixed price, in order. */
function fixed({ number, content: c }: Agreed): Billable[] {
  const amounts = paymentAmounts(c);
  const all = c.payments.map((p, i) => ({ p, paise: amounts[i] ?? 0 }));
  return all.map(({ p, paise }, i) => {
    const later = all.slice(i + 1).map((x) => `${formatRupees(x.paise)} ${whenLabel(x.p)}`);
    return {
      paymentId: p.id,
      title: p.when.trim(),
      label: paymentLabel(p),
      amountPaise: paise,
      monthly: false,
      description: `${c.title.trim()}, ${paymentLabel(p)}`,
      note: [`${p.share}% of ${formatRupees(total(c))}, proposal ${number}.`, ...(later.length ? [`Still to come: ${and(later)}.`] : [])].join("\n"),
    };
  });
}

function month({ number, content: c }: Agreed, n: number): Billable | null {
  if (!c.monthly) return null;
  const { pricePaise, days } = c.monthly;
  return {
    paymentId: `month:${n}`,
    title: `Month ${n}`,
    label: `Month ${n}`,
    amountPaise: pricePaise,
    monthly: true,
    description: `${c.title.trim()}, month ${n}, ${days} ${days === 1 ? "day" : "days"} of work`,
    note: `${formatRupees(pricePaise)} a month, proposal ${number}.`,
  };
}

const monthOf = (paymentId: string) => (paymentId.startsWith("month:") ? Number(paymentId.slice(6)) : 0);

/** What can be invoiced now, in order. `live` is the payment ids that have a live invoice. */
export function billables(agreed: Agreed, live: readonly string[]): Billable[] {
  if (agreed.plan === "fixed") return fixed(agreed).filter((b) => b.amountPaise > 0 && !live.includes(b.paymentId));
  // a month whose invoice was credited in full, and the one after the last billed
  const next = Math.max(0, ...live.map(monthOf)) + 1;
  return Array.from({ length: next }, (_, i) => month(agreed, i + 1)).filter((b): b is Billable => b !== null && !live.includes(b.paymentId));
}

/** "₹1,74,000 still to invoice, 30% at go-live": what a fixed price has left, under a payment. */
export function stillToCome(left: readonly Billable[]): string | undefined {
  const fixedOnly = left.filter((b) => !b.monthly);
  const [first] = fixedOnly;
  if (!first) return undefined;
  const paise = fixedOnly.reduce((sum, b) => sum + b.amountPaise, 0);
  return `${formatRupees(paise)} still to invoice${fixedOnly.length === 1 ? `, ${first.label}` : ""}`;
}
