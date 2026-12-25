// Where a whole project's money stands: what has been invoiced, less what was credited, and what the proposal still has
// to come. The Money tab, the client's Invoices page and the receipt's "What's left" say the same figures. Pure.
import type { Billable } from "./billable";
import type { InvoiceRecord } from "./record";
import { isUnpaid, owed } from "./status";

export type Totals = {
  /** everything the project comes to: issued, drafted and still to invoice */
  totalPaise: number;
  /** what came in, TDS included */
  paidPaise: number;
  tdsPaise: number;
  /** issued and not paid yet */
  owedPaise: number;
  /** of that, past its date */
  overduePaise: number;
  /** drafted, or not started */
  toComePaise: number;
};

export function totalsOf(invoices: readonly InvoiceRecord[], billables: readonly Pick<Billable, "amountPaise" | "monthly">[]): Totals {
  const t: Totals = { totalPaise: 0, paidPaise: 0, tdsPaise: 0, owedPaise: 0, overduePaise: 0, toComePaise: 0 };
  for (const i of invoices) {
    if (i.kind === "credit") continue;
    t.totalPaise += i.totalPaise - i.creditedPaise;
    t.paidPaise += i.receivedPaise + i.tdsPaise;
    t.tdsPaise += i.tdsPaise;
    if (i.state === "draft") t.toComePaise += i.totalPaise;
    if (isUnpaid(i.state)) t.owedPaise += owed(i);
    if (i.state === "overdue") t.overduePaise += owed(i);
  }
  for (const b of billables) {
    if (b.monthly) continue;
    t.totalPaise += b.amountPaise;
    t.toComePaise += b.amountPaise;
  }
  return t;
}
